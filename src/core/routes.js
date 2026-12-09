// 노선: 개설·단항·항공기 배정 (브랜드·출발 시간대·슬롯)
import { AP } from '../data/airports.js';
import { T, CLASSES } from '../data/aircraft.js';
import { OPEN_ROUTE_BASE } from './constants.js';
import { refFare } from './demand.js';
import { findAc, isAvailable, maxFreqOn } from './fleet.js';
import { dist, notify, money, pairKey } from './util.js';
import { nextId } from './state.js';
import { freeSlots } from './bases.js';
import { missingRights } from './rights.js';
import { bm } from './effects.js';
import { autoBank, bankAllowed, buySlots, freeAirportSlots, slotNeeds } from './schedule.js';

const brandOf = (x) => x?.brand || 'main';

export const MIN_ROUTE_KM = 200;

export const routeDist = (r) => dist(AP[r.a], AP[r.b]);
export const findRoute = (S, id) => S.routes.find((r) => r.id === id);
export const routeAssign = (S, r) => S.assign.filter((x) => x.route === r.id);

/** 노선의 주간 왕복 횟수 (운휴 중인 항공기 제외) */
export function routeFreq(S, r, { activeOnly = true } = {}) {
  let f = 0;
  for (const as of routeAssign(S, r)) {
    const a = findAc(S, as.ac);
    if (!activeOnly || (a && isAvailable(a))) f += as.freq;
  }
  return f;
}

/** 편도 기준 주간 좌석 공급 (등급별) */
export function routeCapacity(S, r) {
  const cap = { y: 0, j: 0, f: 0 };
  const strike = S.mods.strike > 0 ? 0.5 : 1;
  for (const as of routeAssign(S, r)) {
    const a = findAc(S, as.ac);
    if (!a || !isAvailable(a)) continue;
    for (const c of CLASSES) cap[c] += a.cfg[c] * as.freq * strike;
  }
  return cap;
}

/** 기본 운임: 기준 운임에 사업 유형 배율(LCC는 낮게)을 곱한다 */
export function defaultFares(d, S = null, brand = 'main') {
  const m = S ? bm(S, brand).fare : 1;
  return { y: Math.round(refFare(d, 'y') * m), j: Math.round(refFare(d, 'j') * m), f: Math.round(refFare(d, 'f') * m) };
}

export function routeOpenFee(a, b) {
  return OPEN_ROUTE_BASE + (AP[a].pop + AP[b].pop) * 12e3;
}

export function hasRoute(S, a, b) {
  const k = pairKey(a, b);
  return S.routes.some((r) => pairKey(r.a, r.b) === k);
}

/**
 * 노선 개설
 * @param {{a:string,b:string, assign:{ac:number,freq:number}[], fares?:object, auto?:{on:boolean,target:number}}} o
 */
export function openRoute(S, o) {
  const d = dist(AP[o.a], AP[o.b]);
  if (!S.bases.includes(o.a) && !S.bases.includes(o.b)) return fail(S, '노선은 거점 공항 중 한 곳을 지나야 합니다.');
  if (d < MIN_ROUTE_KM) return fail(S, `두 공항이 너무 가깝습니다 (${Math.round(d)}km).`);
  if (hasRoute(S, o.a, o.b)) return fail(S, '이미 운항 중인 노선입니다.');
  const need = missingRights(S, o.a, o.b);
  if (need.length) return fail(S, `${need.join('·')} 운수권이 없습니다. 대외 탭에서 그 나라 당국에 허가를 신청하세요.`);
  if (!o.assign.length) return fail(S, '투입할 항공기를 한 대 이상 고르세요.');
  const brand = o.brand === 'lcc' && S.lcc ? 'lcc' : 'main';
  if (o.assign.some((x) => brandOf(findAc(S, x.ac)) !== brand)) return fail(S, '다른 브랜드 소속 항공기는 이 노선에 띄울 수 없습니다. 함대 탭에서 브랜드를 옮기세요.');
  const fee = routeOpenFee(o.a, o.b);
  const freq = o.assign.reduce((s, x) => s + x.freq, 0);
  const slotCost = slotNeeds(S, o.a, o.b, freq).reduce((s, x) => s + x.cost, 0);
  if (S.cash < fee + slotCost) return fail(S, `노선 개설 비용이 부족합니다 (${money(fee + slotCost)}${slotCost ? `, 슬롯 ${money(slotCost)} 포함` : ''}).`);
  S.cash -= fee;
  const bank = o.bank != null && bankAllowed(o.a, o.b, o.bank) ? o.bank : autoBank(S, o.a, o.b, freq);
  const r = {
    id: nextId(S), a: o.a, b: o.b, brand, bank, sat: 60,
    fares: o.fares ? { ...o.fares } : defaultFares(d, S, brand),
    auto: o.auto ? { ...o.auto } : { on: true, target: S.settings.autoTarget },
    cargoRate: o.cargoRate ?? 1, promo: 0,
    hist: [], last: null, opened: S.week,
  };
  S.routes.push(r);
  for (const x of o.assign) setAssign(S, r.id, x.ac, x.freq, { quiet: true });
  notify(S, `${r.a} ⇄ ${r.b} 취항! 주 ${routeFreq(S, r, { activeOnly: false })}회 운항합니다.`, 'good');
  return r;
}

export function closeRoute(S, id) {
  const r = findRoute(S, id);
  if (!r) return;
  S.routes = S.routes.filter((x) => x !== r);
  S.assign = S.assign.filter((x) => x.route !== id);
  notify(S, `${r.a} ⇄ ${r.b} 노선을 단항했습니다. 항공기는 대기 상태로 돌아갑니다.`);
}

/** 항공기 a 를 노선 r 에 주 freq 회 배정. 0 이면 배정 해제. 운용 시간 한도 안으로 자른다 */
export function setAssign(S, routeId, acId, freq, { quiet = false, autoSlots = true } = {}) {
  const r = findRoute(S, routeId);
  const a = findAc(S, acId);
  if (!r || !a) return 0;
  if (brandOf(a) !== brandOf(r)) { if (!quiet) notify(S, `${a.reg}은(는) 다른 브랜드 소속이라 이 노선에 띄울 수 없습니다.`, 'bad'); return 0; }
  const maxH = maxFreqOn(S, acId, routeDist(r), routeId);
  const maxG = Math.min(freeSlots(S, r.a, routeId, acId), freeSlots(S, r.b, routeId, acId));
  let f = Math.max(0, Math.min(Math.round(freq), maxH, maxG));
  // 슬롯 조정 공항: 모자란 슬롯은 살 수 있으면 사고, 아니면 편수를 줄인다
  let slotShort = null;
  for (const code of [r.a, r.b]) {
    const free = freeAirportSlots(S, code, routeId, acId);
    if (free >= f) continue;
    if (autoSlots && buySlots(S, code, f - free, true)) continue;
    f = Math.min(f, free);
    slotShort = code;
  }
  S.assign = S.assign.filter((x) => !(x.route === routeId && x.ac === acId));
  if (f > 0) S.assign.push({ route: routeId, ac: acId, freq: f });
  if (!quiet && f < freq) {
    notify(S, slotShort ? `${slotShort} 공항 슬롯이 부족해 주 ${f}회로 맞췄습니다. 슬롯을 살 자금이 필요합니다.`
      : maxG < maxH ? `거점 게이트가 부족해 주 ${f}회로 맞췄습니다. 경영 탭에서 게이트를 늘리세요.`
        : `${a.reg}의 운용 시간이 부족해 주 ${f}회로 맞췄습니다.`, slotShort || maxG < maxH ? 'bad' : 'info');
  }
  return f;
}

/** 노선에 투입 가능한 항공기 (항속거리와 남은 운용 시간 기준) */
export function assignableAircraft(S, r) {
  const d = routeDist(r);
  const used = new Set(routeAssign(S, r).map((x) => x.ac));
  return S.fleet.filter((a) => !used.has(a.id) && a.deliver === 0 && brandOf(a) === brandOf(r) && T[a.type].range >= d && maxFreqOn(S, a.id, d) > 0);
}

/** 노선 광고: 8주 동안 이 노선 상품 매력도 +12% */
export const PROMO_WEEKS = 8;
export const promoCost = (r) => 150e3 + (AP[r.a].pop + AP[r.b].pop) * 20e3;
export function startPromo(S, id) {
  const r = findRoute(S, id);
  if (!r || r.promo > 0) return false;
  const c = promoCost(r);
  if (S.cash < c) return !!fail(S, `광고비가 부족합니다 (${money(c)}).`);
  S.cash -= c;
  r.promo = PROMO_WEEKS;
  notify(S, `${r.a} ⇄ ${r.b} 노선 광고 시작 (${money(c)}). ${PROMO_WEEKS}주 동안 매력도 +12%.`, 'good');
  return true;
}

export function setCargoRate(S, id, v) {
  const r = findRoute(S, id);
  if (r) r.cargoRate = Math.max(0.5, Math.min(2, Math.round(v * 100) / 100));
}

function fail(S, msg) {
  notify(S, msg, 'bad');
  return null;
}
