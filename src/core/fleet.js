// 기단: 신조 주문(대기열·계약금)·리스·중고·처분·좌석 구성·운용 시간, 제조사 인도 지연
import { T, TYPES, defaultConfig, makeConfig, isWidebody } from '../data/aircraft.js';
import { AP, REG_PREFIX } from '../data/airports.js';
import { TURN_H } from './constants.js';
import { utilH, bm } from './effects.js';
import { notify, money, rand, randRange, pick, dist } from './util.js';
import { nextId } from './state.js';
import { canOrderNew, typeAvailable, yearOf } from './era.js';
import { hasMod, familyBlocker, claimFamily } from './challenge.js';

export const LEASE_DELIVERY_WEEKS = 3;
export const RECONFIG_COST = 300e3;
/** 신조 주문 계약금 비율. 나머지는 인도할 때 낸다 */
export const DEPOSIT = 0.2;

export const blockHours = (d, t) => d / t.speed + 0.5;
export const roundTripHours = (d, t) => 2 * blockHours(d, t) + 2 * TURN_H;

export function findAc(S, id) {
  return S.fleet.find((a) => a.id === id);
}

/** 이번 주 띄울 수 있는가: 인도 완료, 정비·고장·운항 정지 아님, 조종사 배치됨 */
export const isAvailable = (a) => a.deliver === 0 && !(a.down > 0) && !a.nocrew;

/** 항공기가 이번 주에 쓰고 있는 운항 시간 */
export function usedHours(S, acId, exceptRouteId = null) {
  let h = 0;
  for (const as of S.assign) {
    if (as.ac !== acId || as.route === exceptRouteId) continue;
    const r = S.routes.find((x) => x.id === as.route);
    if (!r) continue;
    h += as.freq * roundTripHours(dist(AP[r.a], AP[r.b]), T[findAc(S, acId).type]);
  }
  return h;
}

/** 이 항공기가 노선(거리 d)에 추가로 띄울 수 있는 최대 주간 왕복 횟수 */
export function maxFreqOn(S, acId, d, exceptRouteId = null) {
  const a = findAc(S, acId);
  const t = T[a.type];
  if (t.range < d) return 0;
  const free = utilH(S, a) - usedHours(S, acId, exceptRouteId);
  return Math.max(0, Math.floor(free / roundTripHours(d, t) + 1e-9));
}

export function acValue(a) {
  return T[a.type].price * Math.pow(0.955, a.age / 52);
}

/** 주간 보유 비용: 소유는 감가상각, 리스는 리스료 */
export function weeklyOwnCost(a) {
  const t = T[a.type];
  return a.own ? (t.price * 0.045) / 52 : (t.lease * 12) / 52;
}

function newReg(S) {
  S.regN++;
  const p = REG_PREFIX[AP[S.hub].country] || `${S.code}-`;
  if (p === 'N') return `N${S.regN}${S.code}`;
  if (p.endsWith('-')) return `${p}${S.code}${S.regN}`;
  return `${p}${8000 + S.regN}`;
}

/** 사업 유형(브랜드)에 맞는 기본 좌석 구성 */
export function modelConfig(S, t, brand = 'main') {
  const def = defaultConfig(t);
  const cfg = bm(S, brand).cfg;
  if (cfg === 'all-y') return makeConfig(t, 0, 0);
  if (cfg === 'hybrid') return makeConfig(t, Math.round(def.j * 0.6), 0);
  return def;
}

export function addAircraft(S, type, own, deliver, age = 0, base = S.hub, brand = 'main') {
  const a = { id: nextId(S), type, own, age, deliver, down: 0, cond: 100, reg: newReg(S), cfg: modelConfig(S, T[type], brand), base, spare: false, brand };
  S.fleet.push(a);
  return a;
}

export function newPrice(S, typeId) {
  const t = T[typeId];
  const d = S.mods.discount;
  return d && d.type === typeId ? t.price * (1 - d.pct) : t.price;
}

/** 대량 주문 할인 (신조 구매만) */
export function bulkDiscount(qty) {
  return qty >= 10 ? 0.12 : qty >= 5 ? 0.08 : qty >= 3 ? 0.05 : 0;
}

/** 제조사 생산 대기 기간(주): 기종 크기, 출시 직후 인기, 이미 밀린 우리 주문 */
export function orderLead(S, typeId) {
  const t = T[typeId];
  const base = typeId === 'a388' || typeId === 'b748' ? 18 : isWidebody(t) ? 26 : (t.seats || 0) > 100 ? 22 : 12;
  const launch = yearOf(S) - t.eis <= 2 ? 12 : 0;
  const queued = S.fleet.filter((a) => a.type === typeId && a.own && a.deliver > 0 && a.due > 0).length;
  const lead = base + launch + Math.floor(queued / 2);
  return S.perks?.includes('maker') ? Math.ceil(lead * 0.75) : lead;
}
/** 리스사 보유 물량: 출시 직후 기종은 리스 물건이 적어 오래 걸린다 */
export const leaseLead = (S, typeId) => LEASE_DELIVERY_WEEKS + (yearOf(S) - T[typeId].eis <= 1 ? 6 : 0);

/** 신조 주문(own=true) 또는 리스. 신조는 계약금만 내고 대기열에 들어가며, 잔금은 인도 때 낸다 */
export function acquire(S, typeId, own, qty = 1, brand = 'main') {
  const t = T[typeId];
  qty = Math.max(1, Math.round(qty));
  if (brand === 'lcc' && !S.lcc) brand = 'main';
  if (!typeAvailable(S, t)) return fail(S, `${t.name}은(는) ${t.eis}년에 나옵니다.`);
  if (own && !canOrderNew(S, t)) return fail(S, `${t.name}은(는) 생산이 끝난 기종이라 신조로 살 수 없습니다. 리스하거나 중고 시장을 보세요.`);
  if (!own && hasMod(S, 'noLease')) return fail(S, '리스 금지 규칙: 신조 주문이나 중고 구매만 할 수 있습니다.');
  const fam = familyBlocker(S, typeId);
  if (fam) return fail(S, fam);
  const unit = own ? newPrice(S, typeId) * (1 - bulkDiscount(qty)) : t.lease * 2; // 리스 보증금 2개월
  const cost = unit * qty * (own ? DEPOSIT : 1);
  if (S.cash < cost) return fail(S, `현금이 부족합니다. 필요 금액 ${money(cost)}.`);
  S.cash -= cost;
  claimFamily(S, typeId);
  const wk = own ? orderLead(S, typeId) : leaseLead(S, typeId);
  // 신조는 한 달에 두 대씩 나눠서 인도된다
  const list = Array.from({ length: qty }, (_, i) => {
    const a = addAircraft(S, typeId, own, own ? wk + Math.floor(i / 2) * 4 : wk, 0, S.hub, brand);
    if (own) a.due = unit * (1 - DEPOSIT);
    return a;
  });
  const disc = own && bulkDiscount(qty) ? ` (대량 주문 할인 ${Math.round(bulkDiscount(qty) * 100)}%)` : '';
  const last = own ? wk + Math.floor((qty - 1) / 2) * 4 : wk;
  notify(S, own
    ? `${t.name} ${qty > 1 ? `${qty}대 ` : ''}신조 주문 완료${disc}. 계약금 ${money(cost)}, 잔금 ${money(unit * qty * (1 - DEPOSIT))}은 인도 때 냅니다. ${wk === last ? `${wk}주` : `${wk}~${last}주`} 뒤 인도.`
    : `${t.name} ${qty > 1 ? `${qty}대 ` : ''}리스 계약 완료. 보증금 ${money(cost)}, ${wk}주 뒤 인도됩니다.`, 'good');
  return qty === 1 ? list[0] : list;
}

/** 인도되는 항공기의 잔금. 현금이 모자라면 항공기 담보 대출로 메운다 */
export function payOnDelivery(S, a) {
  if (!a.due) return;
  const due = a.due;
  a.due = 0;
  if (S.cash >= due) { S.cash -= due; return; }
  const loan = due - Math.max(0, S.cash);
  S.cash -= due - loan;
  S.debt += loan;
  notify(S, `${a.reg} 인도 잔금이 모자라 ${money(loan)}를 항공기 담보 대출로 냈습니다.`, 'bad');
}

/** 주문 취소: 계약금은 돌려받지 못한다 */
export function cancelOrder(S, acId) {
  const a = findAc(S, acId);
  if (!a || !a.own || !(a.deliver > 0) || !a.due) return false;
  S.fleet = S.fleet.filter((x) => x !== a);
  S.assign = S.assign.filter((x) => x.ac !== acId);
  notify(S, `${T[a.type].name} 주문 1대를 취소했습니다. 계약금은 돌려받지 못합니다.`, 'bad');
  return true;
}

/** 제조사 사정: 가끔 인도가 몇 주씩 밀리거나(보상금 지급), 특정 엔진에 점검 지시가 내려진다 */
export function makerWeekly(S) {
  const ev = S.diff?.events ?? 1;
  const pending = S.fleet.filter((a) => a.own && a.deliver > 2 && a.due > 0);
  if (pending.length && rand(S) < 0.025 * ev) {
    const type = pick(S, pending).type;
    const hit = pending.filter((a) => a.type === type);
    const wk = Math.round(randRange(S, 4, 12));
    for (const a of hit) a.deliver += wk;
    const comp = hit.length * 0.4e6;
    S.cash += comp;
    notify(S, `${T[type].maker} 생산 차질로 ${T[type].name} ${hit.length}대 인도가 ${wk}주 늦어집니다. 지연 보상금 ${money(comp)}를 받았습니다.`, 'bad');
  }
  const byType = {};
  for (const a of S.fleet) if (a.deliver === 0) (byType[a.type] ||= []).push(a);
  const big = Object.entries(byType).filter(([, l]) => l.length >= 3);
  if (big.length && rand(S) < 0.006 * ev) {
    const [type, list] = pick(S, big);
    const ids = list.filter(() => rand(S) < 0.25).map((a) => a.id);
    if (!ids.length) ids.push(list[0].id);
    const wk = Math.round(randRange(S, 2, 5));
    S.groundings.push({ ids, until: S.week + wk, label: `${T[type].name} 엔진 점검` });
    notify(S, `엔진 제작사가 ${T[type].name} 일부 엔진에 긴급 점검을 지시했습니다. 우리 항공기 ${ids.length}대가 ${wk}주 동안 묶입니다.`, 'bad');
  }
}

/** 중고 시장 매물 갱신 (8주마다) */
export function refreshUsedMarket(S) {
  const y = yearOf(S);
  const pool = TYPES.filter((t) => (t.seats > 80 || t.cargo >= 20) && y - t.eis >= 3);
  S.used = Array.from({ length: 5 }, () => {
    const t = pick(S, pool);
    const age = Math.round(randRange(S, 2, Math.min(20, y - t.eis)));
    return { id: nextId(S), type: t.id, age, cond: Math.round(randRange(S, 62, 95)), price: Math.round(t.price * Math.pow(0.955, age) * randRange(S, 0.78, 0.95)) };
  });
  S.usedRefresh = S.week + 8;
}

export function buyUsed(S, offerId) {
  const o = S.used.find((x) => x.id === offerId);
  if (!o) return null;
  if (S.cash < o.price) return fail(S, `현금이 부족합니다. 필요 금액 ${money(o.price)}.`);
  const fam = familyBlocker(S, o.type);
  if (fam) return fail(S, fam);
  S.cash -= o.price;
  claimFamily(S, o.type);
  S.used = S.used.filter((x) => x !== o);
  const a = addAircraft(S, o.type, true, 1, o.age * 52);
  a.cond = o.cond ?? 80;
  notify(S, `중고 ${T[o.type].name} (기령 ${o.age}년) 구매. 다음 주 인도됩니다.`, 'good');
  return a;
}

export function dispose(S, acId) {
  const a = findAc(S, acId);
  if (!a) return false;
  if (S.assign.some((x) => x.ac === acId)) return !!fail(S, '운항 중인 항공기입니다. 먼저 노선에서 빼주세요.');
  if (a.own) {
    const v = acValue(a) * 0.92;
    S.cash += v;
    notify(S, `${a.reg} 매각: ${money(v)} 회수`, 'good');
  } else {
    const fee = ((T[a.type].lease * 12) / 52) * 4;
    S.cash -= fee;
    notify(S, `${a.reg} 리스 조기 반납 위약금 ${money(fee)}`, 'bad');
  }
  S.fleet = S.fleet.filter((x) => x !== a);
  return true;
}

export function setConfig(S, acId, j, f) {
  const a = findAc(S, acId);
  if (S.cash < RECONFIG_COST) return fail(S, '좌석 개조 비용이 부족합니다.');
  S.cash -= RECONFIG_COST;
  a.cfg = makeConfig(T[a.type], j, f);
  notify(S, `${a.reg} 좌석 개조 완료: 퍼스트 ${a.cfg.f} · 비즈니스 ${a.cfg.j} · 이코노미 ${a.cfg.y}`, 'good');
  return true;
}

/** 이번 주에 쓸 수 있는 대기(운용 시간이 남은) 항공기 */
export function aircraftWithFreeHours(S, d) {
  return S.fleet.filter((a) => isAvailable(a) && maxFreqOn(S, a.id, d) > 0);
}

export function utilization(S, acId) {
  return usedHours(S, acId) / utilH(S, findAc(S, acId));
}

function fail(S, msg) {
  notify(S, msg, 'bad');
  return null;
}

