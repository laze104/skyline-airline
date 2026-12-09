// 운수권: 외국 공항에 취항하려면 그 나라 항공 당국의 허가가 필요하다
import { AIRPORTS, AP, authority } from '../data/airports.js';
import { allianceRightsBonus } from './alliance.js';
import { clamp, money, notify, rand, randRange } from './util.js';

/** EU·스위스는 하나의 공동 항공 시장이라 역내 항공사는 서로 허가가 필요 없다 */
export const COMMON_MARKET = ['프랑스', '독일', '네덜란드', '스페인', '이탈리아', '스위스', '오스트리아', '체코', '덴마크', '핀란드', '그리스', '포르투갈'];
/** 심사가 까다로운 나라 (승인 확률 보정) */
export const STRICTNESS = { 중국: -0.15, 미국: -0.1, 러시아: -0.2, 인도: -0.1, 일본: -0.05 };
export const RETRY_WEEKS = 8;

export { authority };
export const homeCountry = (S) => authority(AP[S.hub].country);

export const countryPop = (country) => AIRPORTS.filter((a) => authority(a.country) === country).reduce((s, a) => s + a.pop, 0);
export const rightsFee = (country) => Math.round(0.5e6 + countryPop(country) * 0.1e6);

/** 이 나라에 운항하는 데 허가가 필요 없는가 */
export function rightsFree(S, country) {
  const home = homeCountry(S);
  country = authority(country);
  return country === home || (COMMON_MARKET.includes(home) && COMMON_MARKET.includes(country));
}

/** 'home' | 'granted' | 'pending' | 'denied' | 'none' */
export function rightsStatus(S, country) {
  country = authority(country);
  if (rightsFree(S, country)) return 'home';
  return S.rights?.[country]?.status || 'none';
}

export const hasRights = (S, country) => ['home', 'granted'].includes(rightsStatus(S, country));
export const airportAllowed = (S, code) => hasRights(S, AP[code].country);

/** 노선 개설에 필요한데 아직 없는 운수권 국가 목록 */
export function missingRights(S, a, b) {
  return [...new Set([AP[a].country, AP[b].country].map(authority))].filter((c) => !hasRights(S, c));
}

/** 승인 확률: 평판·얼라이언스 회원사의 본국·나라별 심사 강도 */
export function approvalChance(S, country) {
  country = authority(country);
  const perk = S.perks?.includes('diplomat') ? 0.12 : 0;
  return clamp(0.45 + S.rep / 200 + allianceRightsBonus(S, country) + (STRICTNESS[country] || 0) + perk, 0.05, 0.97);
}

export function canApply(S, country) {
  country = authority(country);
  const st = rightsStatus(S, country);
  if (st === 'home' || st === 'granted') return '이미 운항할 수 있습니다.';
  if (st === 'pending') return '심사 중입니다.';
  const r = S.rights[country];
  if (st === 'denied' && S.week < r.retry) return `${r.retry - S.week}주 뒤에 다시 신청할 수 있습니다.`;
  if (S.cash < rightsFee(country)) return `신청 비용이 부족합니다 (${money(rightsFee(country))}).`;
  return null;
}

/** 운수권 신청: 비용을 내고 4~10주 심사를 기다린다 */
export function applyRights(S, country) {
  country = authority(country);
  const why = canApply(S, country);
  if (why) { notify(S, why, 'bad'); return false; }
  const fee = rightsFee(country);
  S.cash -= fee;
  const weeks = Math.round(randRange(S, 4, 10));
  S.rights[country] = { status: 'pending', applied: S.week, until: S.week + weeks };
  notify(S, `${country} 항공 당국에 운수권을 신청했습니다 (${money(fee)}). 심사에 약 ${weeks}주 걸립니다. 승인 가능성 ${Math.round(approvalChance(S, country) * 100)}%.`);
  return true;
}

/** 즉시 허가 (회생 시나리오의 물려받은 노선, 인수합병) */
export function grantRights(S, country) {
  country = authority(country);
  if (rightsFree(S, country)) return;
  S.rights[country] = { status: 'granted', applied: S.week, until: S.week };
}

export function rightsWeekly(S) {
  for (const [country, r] of Object.entries(S.rights)) {
    if (r.status !== 'pending' || S.week < r.until) continue;
    if (rand(S) < approvalChance(S, country)) {
      r.status = 'granted';
      notify(S, `${country} 운수권 승인! 이제 ${country} 공항에 취항할 수 있습니다.`, 'good');
    } else {
      r.status = 'denied';
      r.retry = S.week + RETRY_WEEKS;
      notify(S, `${country} 당국이 운수권 신청을 거절했습니다. ${RETRY_WEEKS}주 뒤 다시 신청할 수 있습니다. 평판을 높이거나 얼라이언스에 가입하면 유리합니다.`, 'bad');
    }
  }
}
