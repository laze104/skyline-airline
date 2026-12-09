// 항공기 상태: 비행할수록 닳고, 상태가 나쁘면 고장·품질 저하. 정비 점검으로 되돌린다
import { T } from '../data/aircraft.js';
import { fx } from './effects.js';
import { isAvailable, usedHours } from './fleet.js';
import { money, notify, rand } from './util.js';

export const COND_WARN = 60;
export const WEAR_PER_HOUR = 0.02;
export const checkCost = (a) => T[a.type].price * 0.003;
export const cond = (a) => a.cond ?? 100;

/** 이번 주 비행한 만큼 상태를 깎는다 (정산 직후, 운휴 해제 전에 호출) */
export function wearWeek(S) {
  const w = fx.wear(S);
  for (const a of S.fleet) {
    if (!isAvailable(a)) continue;
    const h = usedHours(S, a.id);
    a.cond = Math.max(0, cond(a) - h * WEAR_PER_HOUR * w * (1 + (a.age / 52) * 0.03));
  }
}

/** 상태가 나쁜 항공기는 고장이 난다 */
export function breakdowns(S) {
  for (const a of S.fleet) {
    if (!isAvailable(a) || cond(a) >= COND_WARN || usedHours(S, a.id) <= 0) continue;
    if (rand(S) >= (COND_WARN - cond(a)) * 0.005) continue;
    const cost = T[a.type].price * 0.002;
    a.down = rand(S) < 0.3 ? 2 : 1;
    a.cond = Math.min(100, cond(a) + 10);
    S.cash -= cost;
    S.rep = Math.max(0, S.rep - 1);
    notify(S, `${a.reg} 기체 고장! ${a.down}주 운휴, 수리비 ${money(cost)}, 평판 -1. 정비 점검을 미루지 마세요.`, 'bad');
  }
}

/** 정비 점검: 1주 운휴하고 상태를 100으로 되돌린다 */
export function startCheck(S, acId, quiet = false) {
  const a = S.fleet.find((x) => x.id === acId);
  if (!a || a.deliver > 0 || a.down > 0) return false;
  const c = checkCost(a);
  if (S.cash < c) { if (!quiet) notify(S, `정비 비용이 부족합니다 (${money(c)}).`, 'bad'); return false; }
  S.cash -= c;
  a.down = 1;
  a.check = true;
  a.cond = 100;
  if (!quiet) notify(S, `${a.reg} 정비 점검 시작 (${money(c)}). 다음 주 1주 동안 운휴합니다.`);
  return true;
}

/** 자동 정비: 상태가 기준 아래로 떨어진 항공기를 점검에 보낸다 */
export function autoMaint(S) {
  if (!S.settings.autoMaint) return;
  const list = S.fleet.filter((a) => isAvailable(a) && cond(a) < S.settings.maintAt);
  let n = 0;
  for (const a of list) if (startCheck(S, a.id, true)) n++;
  if (n) notify(S, `자동 정비: ${n}대를 점검에 보냈습니다.`);
}

export const avgCond = (S) => {
  const list = S.fleet.filter((a) => a.deliver === 0);
  return list.length ? list.reduce((s, a) => s + cond(a), 0) / list.length : 100;
};
