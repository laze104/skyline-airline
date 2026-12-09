// 투자: 자회사, 우리 회사 주식(증자·자사주 매입), 경쟁사 지분·인수합병
import { floatPct, ownerType } from './takeover.js';
import { AP } from '../data/airports.js';
import { T } from '../data/aircraft.js';
import { SUB, SUBSIDIARIES, SUB_MAX_LEVEL, subCost } from '../data/subsidiaries.js';
import { utilH } from './effects.js';
import { grantRights } from './rights.js';
import { refFare } from './demand.js';
import { acValue, addAircraft, roundTripHours } from './fleet.js';
import { hasRoute } from './routes.js';
import { ensureBase, baseDepartures, GATE_SLOTS, basedAt } from './bases.js';
import { rivalValue, peaceful } from './ai.js';
import { staffUpPilots } from './crew.js';
import { autoBank, grantUsedSlots } from './schedule.js';
import { nextId } from './state.js';
import { dist, money, notify, sum } from './util.js';

/* ---------- 자회사 ---------- */
const invested = (id, l) => sum(Array.from({ length: l }, (_, k) => subCost(id, k + 1)));

export function buySub(S, id) {
  const l = S.subs[id] || 0;
  if (!SUB[id] || l >= SUB_MAX_LEVEL) return false;
  const c = subCost(id, l + 1);
  if (S.cash < c) { notify(S, `자금이 부족합니다 (${money(c)}).`, 'bad'); return false; }
  S.cash -= c;
  S.subs[id] = l + 1;
  notify(S, `${SUB[id].name} ${l ? `${l + 1}단계로 확장` : '설립'}. ${SUB[id].desc(l + 1)}.`, 'good');
  return true;
}

export function sellSub(S, id) {
  const l = S.subs[id] || 0;
  if (!l) return false;
  const v = invested(id, l) * 0.7;
  S.cash += v;
  delete S.subs[id];
  notify(S, `${SUB[id].name}을(를) ${money(v)}에 매각했습니다.`);
  return true;
}

export const subIncome = (S, sm) => sum(SUBSIDIARIES, (s) => (S.subs[s.id] ? s.income(S, S.subs[s.id], sm) : 0));
export const subsValue = (S) => sum(Object.entries(S.subs), ([id, l]) => invested(id, l) * 0.7);

/* ---------- 우리 회사 주식 ---------- */
export const ISSUE_COOLDOWN = 13;
/** 증자로 대표 지분이 이 아래로 내려갈 수는 없다 */
export const MIN_CONTROL = 0.3;
/** 대표+우호 지분이 이 아래면 적대적 인수 위험 */
export const SAFE_CONTROL = 0.5;
const heldByOthers = (E) => sum(Object.values(E.holders || {}), (h) => h.shares);
const friendlyShares = (E) => sum(Object.values(E.holders || {}).filter((h) => h.friendly), (h) => h.shares);

export const ownFleetValue = (S) => sum(S.fleet.filter((a) => a.own), acValue);
export const stakesValue = (S) => sum(S.rivals, (ai) => ai.playerStake * rivalValue(ai));

/** 기업 가치: 순자산 + 최근 8주 평균 이익의 3년치 */
export function companyValue(S) {
  const h = S.history.slice(-8);
  const avg = h.length ? sum(h, (x) => x.profit) / h.length : 0;
  return Math.max(10e6, S.cash - S.debt + ownFleetValue(S) + subsValue(S) + stakesValue(S) + Math.max(0, avg) * 52 * 3);
}
export const sharePrice = (S) => companyValue(S) / S.equity.shares;
export const ownPct = (S) => S.equity.own / S.equity.shares;

/** 증자를 막는 사유 */
export function issueBlocker(S) {
  const E = S.equity;
  if (S.mods.govLoan > 0 && S.debt > 0) return '정부 긴급 대출을 다 갚기 전에는 유상증자를 할 수 없습니다.';
  if (S.week - E.lastIssue < ISSUE_COOLDOWN) return `증자는 ${ISSUE_COOLDOWN}주에 한 번만 할 수 있습니다.`;
  if (E.own / (E.shares * 1.1) < MIN_CONTROL) return `대표 지분이 ${Math.round(MIN_CONTROL * 100)}% 아래로 내려가는 증자는 할 수 없습니다.`;
  return null;
}
/** 대표 + 우호 지분율 */
export const controlShare = (S) => (S.equity.own + friendlyShares(S.equity)) / S.equity.shares;

/** 유상증자: 발행 주식 10%를 신주로 시장에 팔아 자금을 모은다. 늘어난 유통 주식은 라이벌이 사 모을 수 있다 */
export function issueShares(S) {
  const E = S.equity;
  const why = issueBlocker(S);
  if (why) { notify(S, why, 'bad'); return false; }
  const n = E.shares * 0.1;
  const raised = n * sharePrice(S) * 0.95;
  E.shares += n;
  E.lastIssue = S.week;
  S.cash += raised;
  const warn = controlShare(S) < SAFE_CONTROL ? ' 대표+우호 지분이 50% 아래라 적대적 인수에 노출됩니다. 제휴사 우호 지분을 늘려 두세요.' : '';
  notify(S, `유상증자로 ${money(raised)}를 조달했습니다. 대표 지분율 ${Math.round(ownPct(S) * 100)}%.${warn}`, warn ? 'bad' : 'good');
  return true;
}

/** 자사주 매입·소각: 외부 주주 지분을 5%p 사들인다 */
export function buyback(S) {
  const E = S.equity;
  const float = E.shares - E.own - heldByOthers(E);
  if (float <= 1) { notify(S, '시장에 유통되는 주식이 없습니다.', 'bad'); return false; }
  const n = Math.min(float, E.shares * 0.05);
  const cost = n * sharePrice(S) * 1.05;
  if (S.cash < cost) { notify(S, `자금이 부족합니다 (${money(cost)}).`, 'bad'); return false; }
  S.cash -= cost;
  E.shares -= n;
  notify(S, `자사주 매입·소각 ${money(cost)}. 대표 지분율 ${Math.round(ownPct(S) * 100)}%.`, 'good');
  return true;
}

/* ---------- 경쟁사 지분·인수합병 ---------- */
export const STAKE_STEP = 0.05;
export const BOARD_STAKE = 0.2; // 이 지분 이상이면 경쟁사가 우리에게 가격 전쟁을 걸지 않는다
export const MERGE_STAKE = 0.51;

// 많이 살수록 시장에 남은 물량이 줄어 값이 오른다
export const stakeCost = (ai) => rivalValue(ai) * STAKE_STEP * (1 + ai.playerStake * 0.9);
export const stakeSaleValue = (ai) => rivalValue(ai) * STAKE_STEP * 0.95;
// 남은 소액·대표 주주 지분을 웃돈 10%에 사들인다 (대표 지분이 남아 있으면 더 비싸다)
export const mergeCost = (ai) => ((1 - ai.playerStake) * 1.1 + (ai.own?.insider || 0) * 0.3) * rivalValue(ai);
const findAi = (S, id) => S.rivals.find((x) => x.id === id);

export function buyStake(S, aiId) {
  const ai = findAi(S, aiId);
  if (!ai || ai.playerStake >= 0.75) return false;
  if (floatPct(ai) < STAKE_STEP - 1e-6) { notify(S, `${ai.name} 주식이 시장에 더 없습니다. 나머지는 ${ownerType(ai).label}·우호 주주가 쥐고 있어 공개매수로 설득해야 합니다.`, 'bad'); return false; }
  const c = stakeCost(ai);
  if (S.cash < c) { notify(S, `자금이 부족합니다 (${money(c)}).`, 'bad'); return false; }
  S.cash -= c;
  const before = ai.playerStake;
  ai.playerStake = Math.round((ai.playerStake + STAKE_STEP) * 100) / 100;
  let msg = `${ai.name} 지분 5%를 ${money(c)}에 샀습니다. 보유 ${Math.round(ai.playerStake * 100)}%.`;
  if (before < BOARD_STAKE && ai.playerStake >= BOARD_STAKE) msg += ' 이사회 의석을 얻어 이제 우리와 가격 전쟁을 하지 않습니다.';
  if (before < MERGE_STAKE && ai.playerStake >= MERGE_STAKE) msg += ' 경영권을 확보했습니다. 인수합병을 진행할 수 있습니다.';
  ai.rivalry = Math.min(100, (ai.rivalry || 0) + (peaceful(S, ai) ? 2 : 6));
  notify(S, msg, 'good');
  return true;
}

export function sellStake(S, aiId) {
  const ai = findAi(S, aiId);
  if (!ai || ai.playerStake <= 0) return false;
  const v = stakeSaleValue(ai);
  S.cash += v;
  ai.playerStake = Math.max(0, Math.round((ai.playerStake - STAKE_STEP) * 100) / 100);
  notify(S, `${ai.name} 지분 5%를 ${money(v)}에 팔았습니다.`);
  return true;
}

/** 보유 지분 배당 (주간) */
export const dividendIncome = (S) => sum(S.rivals, (ai) => ai.playerStake * Math.max(0, ai.weekProfit) * 0.3);

/** 인수합병: 경쟁사의 노선·항공기(리스)·허브를 넘겨받고 남은 지분을 사들인다 */
export function merge(S, aiId) {
  const ai = findAi(S, aiId);
  if (!ai || ai.playerStake < MERGE_STAKE) return false;
  const c = mergeCost(ai);
  if (S.cash < c) { notify(S, `인수 자금이 부족합니다 (${money(c)}).`, 'bad'); return false; }
  S.cash -= c;
  if (ai.cash < 0) S.debt += -ai.cash; // 피인수사의 부채를 떠안는다
  for (const h of ai.hubs) if (!S.bases.includes(h)) { S.bases.push(h); ensureBase(S, h, 1); }
  for (const rr of ai.routes) { grantRights(S, AP[rr.a].country); grantRights(S, AP[rr.b].country); } // 피인수사의 운수권 승계
  let routes = 0, planes = 0;
  for (const rr of ai.routes) {
    if (hasRoute(S, rr.a, rr.b)) continue;
    const d = dist(AP[rr.a], AP[rr.b]);
    const t = T[rr.type];
    const perAc = Math.floor(utilH(S) / roundTripHours(d, t));
    if (perAc < 1) continue;
    const fares = {};
    for (const k of ['y', 'j', 'f']) fares[k] = Math.round(refFare(d, k) * rr.fareMult[k]);
    const r = { id: nextId(S), a: rr.a, b: rr.b, brand: 'main', bank: autoBank(S, rr.a, rr.b, rr.freq), sat: 60, fares, cargoRate: 1, auto: { on: true, target: S.settings.autoTarget }, hist: [], last: null, opened: S.week, promo: 0 };
    S.routes.push(r);
    routes++;
    let left = rr.freq;
    while (left > 0) {
      const a = addAircraft(S, rr.type, false, 0, 6 * 52, ai.hubs.includes(rr.a) ? rr.a : ai.hub);
      a.cfg = { ...rr.cfg };
      const f = Math.min(perAc, left);
      S.assign.push({ route: r.id, ac: a.id, freq: f });
      left -= f;
      planes++;
    }
  }
  // 넘겨받은 편수·항공기에 맞게 게이트와 주기장을 확보
  for (const code of S.bases) {
    const b = ensureBase(S, code, 1);
    b.gates = Math.max(b.gates, Math.ceil(baseDepartures(S, code) / GATE_SLOTS));
    b.stands = Math.max(b.stands || 0, basedAt(S, code).length);
  }
  S.rivals = S.rivals.filter((x) => x !== ai);
  S.goneRivals.push(ai.id);
  const held = S.equity.holders[ai.id]; // 피인수사가 가진 우리 주식은 소각
  if (held) { S.equity.shares -= held.shares; delete S.equity.holders[ai.id]; }
  staffUpPilots(S, 1); // 피인수사 조종사 승계
  grantUsedSlots(S); // 피인수사 슬롯 승계
  S.merged = (S.merged || 0) + 1;
  notify(S, `${ai.name} 인수합병 완료! 노선 ${routes}개, 항공기 ${planes}대(리스), 허브 ${ai.hubs.join('·')}를 넘겨받았습니다.`, 'good');
  return true;
}
