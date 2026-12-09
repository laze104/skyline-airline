// 수익 관리와 고객 만족
// - 수익 관리 시스템(0~3단계): 탑승률이 높은 노선에서 비싼 운임 등급을 남겨 팔아 여객 수입을 올린다
// - 오버부킹: 노쇼를 예상해 좌석보다 더 판다. 너무 많이 팔면 탑승 거절 보상과 평판 손실
// - 노선별 고객 만족도: 서비스·좌석·혼잡·정시성·탑승 거절·운임 가성비로 정해지고, 상품 매력도와 평판에 반영된다
import { AP } from '../data/airports.js';
import { refFare } from './demand.js';
import { baseInfo, bm } from './effects.js';
import { clamp, money, notify, sum } from './util.js';

export const RM_MAX = 3;
export const rmCost = (lvl) => [8e6, 20e6, 40e6][lvl] ?? Infinity;
export const OVERBOOK_MAX = 0.12;
export const SAT_START = 60;

export function buyRm(S) {
  const lvl = S.up.rm || 0;
  if (lvl >= RM_MAX) return false;
  const c = rmCost(lvl);
  if (S.cash < c) { notify(S, `자금이 부족합니다 (${money(c)}).`, 'bad'); return false; }
  S.cash -= c;
  S.up.rm = lvl + 1;
  notify(S, `수익 관리 시스템 ${S.up.rm}단계 도입. 붐비는 노선의 여객 수입이 최대 +${S.up.rm * 3}% 늘어납니다.`, 'good');
  return true;
}

export function setOverbook(S, v) {
  S.settings.overbook = clamp(Math.round(v * 100) / 100, 0, OVERBOOK_MAX);
}

/** 노선 고객 만족도 목표 (0~100) */
export function satTarget(S, r) {
  const L = r.last;
  if (!L) return SAT_START;
  const lcc = r.brand === 'lcc' && S.lcc;
  const m = bm(S, r.brand);
  const ops = S.ops?.byRoute?.[r.id];
  const legs = ops ? Math.max(1, ops.legs) : 1;
  const lounge = lcc ? 0 : Math.max(baseInfo(S, r.a).lounge, baseInfo(S, r.b).lounge);
  // 저비용 항공사 승객은 기대치가 낮아 같은 서비스에도 덜 실망한다
  const expect = { lcc: 6, hybrid: 2, fsc: 0 }[lcc ? 'lcc' : S.model || 'fsc'] ?? 0;
  const value = clamp(((refFare(L.d) * m.fare) / Math.max(1, r.fares.y) - 1) * 25, -10, 10);
  const t = 58 + expect + 5 * ((lcc ? 2 : S.up.service) - 2) + 60 * ((L.comfort ?? 1) - 0.97) + 4 * lounge
    + (S.up.ffp && !lcc ? 2 : 0) + (S.up.wifi ? 3 : 0)
    - Math.max(0, L.lf - 0.95) * 200
    - (L.paxDir ? (L.denied / 2 / L.paxDir) * 400 : 0)
    - (ops ? (ops.cx / legs) * 120 + (ops.delayed / legs) * 40 : 0)
    + ((L.acCond ?? 90) - 85) * 0.25 + value;
  return clamp(t, 0, 100);
}

export function satWeekly(S) {
  for (const r of S.routes) {
    if (!r.last) continue;
    const s = r.sat ?? SAT_START;
    r.sat = Math.round((s + (satTarget(S, r) - s) * 0.2) * 10) / 10;
  }
}

/** 브랜드 평균 만족도 (승객 수 가중) */
export function avgSat(S, brand = 'main') {
  const rs = S.routes.filter((r) => (r.brand || 'main') === brand && r.last);
  const w = sum(rs, (r) => r.last.paxDir || 0);
  return w ? sum(rs, (r) => (r.sat ?? SAT_START) * (r.last.paxDir || 0)) / w : SAT_START;
}

/** 만족도 낮은 노선 (화면 경고용) */
export const unhappyRoutes = (S) => S.routes.filter((r) => r.last && (r.sat ?? SAT_START) < 45).map((r) => `${r.a}-${r.b}`);

/** 기업 출장 계약 선택지에 쓸 노선 (비즈니스석이 있는 본사 노선) */
export const corporateCandidates = (S) => S.routes.filter((r) => (r.brand || 'main') === 'main' && r.last && r.last.cap.j > 0 && r.last.freq >= 5);
export const corporateName = (S, r) => `${AP[r.a].city}·${AP[r.b].city} 지역 대기업`;
