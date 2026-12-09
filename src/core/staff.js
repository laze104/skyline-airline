// 인력: 직군별 급여 수준과 사기. 급여를 아끼면 비용은 줄지만 사기가 떨어져 품질 저하·파업 위험
import { subLevel } from './effects.js';
import { clamp, notify, rand } from './util.js';

export const PAY_MIN = 0.8;
export const PAY_MAX = 1.4;
export const ROLES = { pilot: '조종사', cabin: '객실 승무원', mech: '정비사' };

export function setPay(S, role, v) {
  if (!ROLES[role]) return;
  S.staff[role] = clamp(Math.round(v * 20) / 20, PAY_MIN, PAY_MAX);
}

export function moraleTarget(S) {
  const s = S.staff;
  const avg = (s.pilot + s.cabin + s.mech) / 3;
  let t = 62 + 90 * (avg - 1) + 5 * subLevel(S, 'academy');
  if (S.lastWeek && S.lastWeek.profit < 0) t -= 4;
  if (S.negWeeks > 0) t -= 10;
  return clamp(t, 0, 100);
}

export function staffWeekly(S) {
  const s = S.staff;
  s.morale = clamp(s.morale + (moraleTarget(S) - s.morale) * 0.15, 0, 100);
  if (s.morale < 35 && !(S.mods.strike > 0) && S.fleet.length >= 3 && rand(S) < 0.04 * (S.diff?.events ?? 1)) {
    S.mods.strike = 1;
    S.rep = Math.max(0, S.rep - 4);
    notify(S, `직원 사기 저하로 파업이 일어났습니다! 다음 주 좌석 공급이 절반으로 줄어듭니다. 평판 -4.`, 'bad');
  }
}
