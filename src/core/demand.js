// 여객 수요 모델
import { growth } from './era.js';
import { clamp, dist } from './util.js';

/** 등급별 기준 운임(편도, USD) */
export function refFare(d, c = 'y') {
  const y = 48 + 0.078 * d;
  if (c === 'y') return y;
  if (c === 'j') return y * (d < 1500 ? 2.2 : 3.2);
  return y * (d < 1500 ? 3.0 : 5.5);
}

/** 거리에 따른 등급별 수요 비중 */
export function classFrac(d) {
  const j = d < 1500 ? 0.05 : d < 4000 ? 0.08 : 0.12;
  const f = d >= 6000 ? 0.02 : 0.004;
  return { y: 1 - j - f, j, f };
}

/** 등급별 가격 탄력성: 이코노미가 가장 가격에 민감 */
export const ELASTICITY = { y: 1.5, j: 1.0, f: 0.8 };

// 점유율 = K * A / (W0 + ΣA). W0 는 게임에 등장하지 않는 다른 항공사·교통수단
export const SHARE_K = 0.5;
export const SHARE_W0 = 1.5;
export const TRANSFER_K = 0.35; // 환승 여정은 직항보다 덜 선호됨

function distFactor(d) {
  if (d < 500) return 0.35 + (0.65 * d) / 500;
  return Math.exp(-(d - 500) / 10000);
}

/**
 * 공항 위도에 따른 계절 수요. 북반구 온대는 여름 성수기, 남반구는 반대,
 * 열대는 북반구 겨울(피한·건기)이 성수기. 아시아 설 연휴와 연말 연휴는 전 세계적으로 붐빈다
 */
export function seasonMult(week, A = null) {
  const wk = (week - 1) % 52;
  const s = Math.sin(((wk - 14) / 52) * 2 * Math.PI); // 27주 무렵 최고
  const lat = A ? A.lat : 40;
  let m = lat > 23 ? 1 + 0.12 * s : lat < -23 ? 1 - 0.1 * s : 1 - 0.06 * s;
  if (A?.continent === '아시아' && wk >= 3 && wk <= 5) m *= 1.08;
  if (wk >= 50) m *= 1.06;
  return m;
}
export const routeSeason = (week, A, B) => (seasonMult(week, A) + seasonMult(week, B)) / 2;

/** 이벤트가 이 공항에 해당하는지 (나라·여러 나라·대륙) */
const hits = (e, X) => e.country === X.country || e.countries?.includes(X.country) || e.continent === X.continent;

/** 수요 이벤트 배율. cargo 이면 화물 수요용 (여객 전용 이벤트는 빼고 화물 전용 이벤트를 넣는다) */
export function eventMult(S, A, B, cargo = false) {
  let m = 1;
  for (const e of S.demandEvents) {
    if (cargo ? e.pax : e.cargoOnly) continue;
    if (e.all || hits(e, A) || hits(e, B)) m *= e.mult;
  }
  return m;
}

/** 두 공항 사이 주간 편도 전체 시장 수요(명) */
export function marketDemand(S, A, B) {
  const d = dist(A, B);
  return 210 * Math.sqrt(A.pop * B.pop) * distFactor(d) * (A.country === B.country ? 1.2 : 1)
    * routeSeason(S.week, A, B) * eventMult(S, A, B) * growth(S) * (S.diff?.demand ?? 1);
}

/* ---------- 화물 ---------- */
// 화물 허브 성격이 강한 공항 가중치
const CARGO_HUB = { HKG: 1.8, ICN: 1.5, PVG: 1.5, DXB: 1.5, SIN: 1.3, FRA: 1.4, NRT: 1.3, TPE: 1.3, LAX: 1.2, ORD: 1.3, MIA: 1.2, AMS: 1.2, DOH: 1.3, CDG: 1.1, LHR: 1.1, JFK: 1.1, CAN: 1.3, SZX: 1.2, ATL: 1.1 };
const cargoIndex = (A) => A.pop * (CARGO_HUB[A.code] || 1);

/** 화물 기준 운임 (USD/톤) */
export const refCargoRate = (d) => 750 + 0.27 * d;
export const CARGO_ELASTICITY = 1.2;
export const CARGO_HANDLING = 140; // 톤당 처리비

/** 두 공항 사이 주간 편도 화물 수요(톤) */
export function cargoDemand(S, A, B) {
  const d = dist(A, B);
  const f = d < 1000 ? 0.4 + (0.6 * d) / 1000 : Math.exp(-(d - 1000) / 20000);
  const terminal = 1 + 0.06 * (S.subs?.cargoTerminal || 0);
  return 42 * Math.sqrt(cargoIndex(A) * cargoIndex(B)) * f * eventMult(S, A, B, true) * growth(S) * (S.diff?.demand ?? 1) * terminal;
}

/** 운항 횟수 효과: 주 7회를 기준으로 자주 띄울수록 선호 */
export const freqFactor = (freq) => clamp(Math.pow(Math.max(freq, 1) / 7, 0.3), 0.5, 1.4);

/** 항공사 상품 매력도 */
export function attractiveness(quality, fare, ref, c) {
  return quality * Math.pow(ref / Math.max(fare, 1), ELASTICITY[c]);
}

export const shareOf = (A, sumA) => (SHARE_K * A) / (SHARE_W0 + sumA);
