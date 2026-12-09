// 목표 탑승률 자동 유지: 등급마다 운임을 조금씩 올리고 내려 목표 탑승률에 맞춘다
import { CLASSES } from '../data/aircraft.js';
import { refFare } from './demand.js';
import { clamp } from './util.js';

export const AUTO_BAND = 0.03; // 목표 ±3%p 안이면 운임을 그대로 둔다
export const FARE_MIN = 0.35; // 기준 운임 대비 하한
export const FARE_MAX = 3.0; // 기준 운임 대비 상한

/** 한 등급의 다음 주 운임. lf 는 0~1, 좌석이 꽉 차면(=1) 놓친 수요가 있다고 보고 올린다 */
export function nextFare(fare, lf, target, ref) {
  const gap = lf - target;
  if (Math.abs(gap) <= AUTO_BAND && lf < 0.999) return fare;
  const step = clamp(Math.abs(gap) * 0.5 + 0.01, 0.01, 0.1);
  const f = gap > 0 || lf >= 0.999 ? fare * (1 + step) : fare * (1 - step);
  return clamp(Math.round(f), Math.round(ref * FARE_MIN), Math.round(ref * FARE_MAX));
}

export function applyAutopilot(S) {
  for (const r of S.routes) {
    if (!r.auto?.on || !r.last) continue;
    for (const c of CLASSES) {
      const lf = r.last.lfc[c];
      if (lf == null) continue;
      r.fares[c] = nextFare(r.fares[c], lf, r.auto.target, refFare(r.last.d, c));
    }
  }
}
