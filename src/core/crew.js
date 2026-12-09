// 조종사: 기종 자격(타입 레이팅)별 인원. 자격 있는 조종사가 모자라면 그 항공기는 뜨지 못한다.
// 채용 시장의 조종사 수에는 한계가 있고(급여가 높을수록 빨리 늘어난다), 다른 기종 자격으로 전환 훈련할 수 있다
import { T, RATING, ratingOf, pilotsPerAc } from '../data/aircraft.js';
import { usedHours } from './fleet.js';
import { money, notify, sum } from './util.js';

export const HIRE_WEEKS = 3;
export const HIRE_COST = 50e3; // 1명 채용·기종 훈련비
export const TRAIN_WEEKS = 6;
export const TRAIN_COST = 25e3; // 1명 기종 전환 훈련비
export const STANDBY_COST = 3e3; // 배정받지 못한 조종사 1명의 주간 대기 급여
export const POOL_START = 140;
export const POOL_MAX = 420;
export const POOL_REGEN = 12; // 주간 신규 구직자 (급여 1.0 기준)

const ratingName = (r) => RATING[r]?.name || r;
export const pilots = (S, r) => S.pilots?.[r] || 0;
/** 훈련·채용 중인 인원 */
export const pilotsPending = (S, r) => sum(S.pilotQueue.filter((q) => q.rating === r), (q) => q.n);
/** 필요한 조종사 수. horizon 주 안에 인도될 항공기까지 센다 */
export const pilotNeed = (S, r, horizon = 0) => sum(S.fleet.filter((a) => a.deliver <= horizon && ratingOf(a.type) === r), (a) => pilotsPerAc(T[a.type]));
/** 쓰고 있는 기종 자격 목록 (보유·주문 중 기종, 조종사가 있는 자격) */
export const activeRatings = (S) => Object.keys(RATING).filter((r) => pilots(S, r) || pilotsPending(S, r) || pilotNeed(S, r, 999));

const payFactor = (S) => (S.staff?.pilot ?? 1) ** 2;
export const hireCost = (S) => HIRE_COST * (S.staff?.pilot ?? 1);

export function hirePilots(S, r, n, auto = false) {
  n = Math.min(Math.round(n), Math.floor(S.pilotPool));
  if (!RATING[r]) return 0;
  if (n <= 0) { if (!auto) notify(S, '지금은 채용 시장에 조종사가 없습니다. 급여를 올리면 지원자가 늘어납니다.', 'bad'); return 0; }
  const c = n * hireCost(S);
  if (S.cash < c) { if (!auto) notify(S, `채용 비용이 부족합니다 (${money(c)}).`, 'bad'); return 0; }
  S.cash -= c;
  S.pilotPool -= n;
  S.pilotQueue.push({ rating: r, n, until: S.week + HIRE_WEEKS, kind: 'hire' });
  notify(S, `${ratingName(r)} 조종사 ${n}명 채용 (${money(c)}). ${HIRE_WEEKS}주 뒤 투입됩니다.${auto ? ' (자동 채용)' : ''}`, 'info');
  return n;
}

/** 기종 전환 훈련: from 자격 조종사 n명을 to 자격으로 바꾼다 */
export function trainPilots(S, from, to, n) {
  n = Math.min(Math.round(n), pilots(S, from));
  if (!RATING[to] || from === to || n <= 0) return 0;
  const c = n * TRAIN_COST;
  if (S.cash < c) { notify(S, `훈련 비용이 부족합니다 (${money(c)}).`, 'bad'); return 0; }
  S.cash -= c;
  S.pilots[from] -= n;
  S.pilotQueue.push({ rating: to, n, until: S.week + TRAIN_WEEKS, kind: 'train', from });
  notify(S, `${ratingName(from)} 조종사 ${n}명이 ${ratingName(to)} 전환 훈련에 들어갔습니다 (${money(c)}, ${TRAIN_WEEKS}주).`, 'info');
  return n;
}

/** 남는 조종사를 내보낸다 (위로금 4주치) */
export function releasePilots(S, r, n) {
  n = Math.min(Math.round(n), pilots(S, r));
  if (n <= 0) return 0;
  S.pilots[r] -= n;
  S.cash -= n * STANDBY_COST * 4;
  S.pilotPool = Math.min(POOL_MAX, S.pilotPool + n);
  S.staff.morale = Math.max(0, S.staff.morale - Math.min(10, n * 0.3));
  notify(S, `${ratingName(r)} 조종사 ${n}명을 내보냈습니다. 사기가 떨어졌습니다.`, 'bad');
  return n;
}

/** 게임 시작·인수합병 때 필요한 만큼 조종사를 바로 채운다 */
export function staffUpPilots(S, extra = 1.1) {
  for (const r of Object.keys(RATING)) {
    const need = Math.ceil(pilotNeed(S, r, 999) * extra);
    if (need > pilots(S, r)) S.pilots[r] = need;
  }
}

/**
 * 매주 정산 전에 호출: 훈련·채용 완료, 구직자 증가, 자동 채용, 조종사 배치(모자라면 a.nocrew).
 * 대기 급여를 돌려준다
 */
export function crewWeekly(S) {
  const done = S.pilotQueue.filter((q) => q.until <= S.week);
  S.pilotQueue = S.pilotQueue.filter((q) => q.until > S.week);
  for (const q of done) {
    S.pilots[q.rating] = pilots(S, q.rating) + q.n;
    if (q.kind === 'train') notify(S, `${ratingName(q.rating)} 전환 훈련을 마친 조종사 ${q.n}명이 투입됐습니다.`, 'good');
  }
  S.pilotPool = Math.min(POOL_MAX, S.pilotPool + POOL_REGEN * payFactor(S));
  // 급여가 낮거나 사기가 떨어지면 4주마다 일부가 떠난다
  if (S.week % 4 === 0 && ((S.staff.pilot ?? 1) < 1 || S.staff.morale < 45)) {
    for (const r of Object.keys(S.pilots)) {
      const k = Math.floor(pilots(S, r) * 0.02);
      if (k > 0) { S.pilots[r] -= k; notify(S, `${ratingName(r)} 조종사 ${k}명이 더 좋은 조건을 찾아 떠났습니다.`, 'bad'); }
    }
  }
  if (S.settings.autoPilots) {
    for (const r of Object.keys(RATING)) {
      const short = pilotNeed(S, r, HIRE_WEEKS + 1) - pilots(S, r) - pilotsPending(S, r);
      if (short > 0) hirePilots(S, r, short, true);
    }
  }
  let idle = 0;
  for (const r of Object.keys(RATING)) {
    // 일이 많은 항공기부터 조종사를 배치한다
    const list = S.fleet.filter((a) => a.deliver === 0 && ratingOf(a.type) === r)
      .sort((x, y) => usedHours(S, y.id) - usedHours(S, x.id));
    let left = pilots(S, r);
    let grounded = 0;
    for (const a of list) {
      const need = pilotsPerAc(T[a.type]);
      const was = a.nocrew;
      a.nocrew = left < need;
      if (a.nocrew) grounded++; else left -= need;
      if (a.nocrew && !was && usedHours(S, a.id) > 0) notify(S, `${a.reg}: ${ratingName(r)} 자격 조종사가 모자라 이번 주 뜨지 못합니다. 조종사를 채용하거나 전환 훈련을 하세요.`, 'bad');
    }
    if (!grounded) idle += left;
  }
  return idle * STANDBY_COST;
}
