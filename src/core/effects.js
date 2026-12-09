// 사업 유형·투자·자회사·인력·난이도·거점 시설이 비용과 품질에 주는 효과를 한곳에 모은다
import { MODEL } from '../data/rivals.js';
import { UTIL_H } from './constants.js';

export const subLevel = (S, id) => S.subs?.[id] || 0;
const diffCost = (S) => S.diff?.cost ?? 1;
/** 플레이어가 고른 사업 유형 (lcc / hybrid / fsc) */
export const pm = (S) => MODEL[S.model || 'fsc'];
/** 브랜드별 사업 유형: 저가 자회사 브랜드는 항상 LCC 방식으로 운영한다 */
export const bm = (S, brand) => (brand === 'lcc' && S.lcc ? MODEL.lcc : pm(S));
/** 브랜드 평판 */
export const brandRep = (S, brand) => (brand === 'lcc' && S.lcc ? S.lcc.rep : S.rep);
/** 항공기 1대의 주간 최대 운항 시간 (LCC는 회항이 빨라 더 오래 띄운다). a 를 주면 그 항공기 브랜드 기준 */
export const utilH = (S, a = null) => UTIL_H * bm(S, a?.brand).util;
const staff = (S) => S.staff || { pilot: 1, cabin: 1, mech: 1, morale: 70 };

/** 거점 시설 (거점이 아닌 공항은 모두 0) */
export const baseInfo = (S, code) => S.baseInfo?.[code] || { gates: 0, stands: 0, lounge: 0, hangar: 0 };
export const hangarCount = (S) => S.bases.filter((b) => baseInfo(S, b).hangar).length;

export const fx = {
  /** 승무원 비용 배율 (급여·훈련원·노조 협상·난이도) */
  crew: (S, m = pm(S)) => S.mods.crewMult * (staff(S).pilot * 0.6 + staff(S).cabin * 0.4) * (1 - 0.04 * subLevel(S, 'academy')) * m.crew * diffCost(S),
  /** 정비비 배율 (정비 센터·MRO·정비사 급여·난이도) */
  maint: (S, m = pm(S)) => (1 - 0.12 * S.up.maint) * (1 - 0.08 * subLevel(S, 'mro')) * (0.7 + 0.3 * staff(S).mech) * m.maint * diffCost(S),
  /** 공항 이용료 배율 */
  fees: (S, m = pm(S)) => (1 - 0.06 * subLevel(S, 'ground')) * m.fees * diffCost(S),
  /** 기내 서비스 비용 배율 */
  svc: (S, m = pm(S)) => (1 - 0.08 * subLevel(S, 'catering')) * m.svc,
  /** 판매 수수료율 */
  commission: (S, m = pm(S)) => ((6 - 1.2 * subLevel(S, 'travel')) / 100) * m.commission,
  /** 화물 톤당 처리비 배율 */
  cargoHandling: (S) => 1 - 0.15 * subLevel(S, 'cargoTerminal'),
  /** 항공기 마모 속도 배율 (MRO·정비사 급여·격납고) */
  wear: (S) => (1 - 0.1 * subLevel(S, 'mro')) * (1.3 - 0.3 * staff(S).mech) * (1 - 0.08 * Math.min(3, hangarCount(S))),
  /** 객실 승무원 급여가 서비스 품질에 주는 효과 */
  cabinQuality: (S) => 0.9 + 0.1 * Math.min(1.4, staff(S).cabin),
  /** 사기가 낮으면 서비스 품질 저하 */
  moraleQuality: (S) => 0.92 + 0.08 * (staff(S).morale / 100),
};
