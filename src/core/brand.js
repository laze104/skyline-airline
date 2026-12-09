// 저가 항공 자회사 브랜드 (예: 대한항공의 진에어). 본사와 따로 LCC 방식으로 운영한다.
// 노선과 항공기마다 브랜드가 있고, 자회사 노선은 자회사 항공기만 띄운다. 평판도 따로 쌓인다
import { T } from '../data/aircraft.js';
import { MODEL } from '../data/rivals.js';
import { modelConfig, findAc, RECONFIG_COST } from './fleet.js';
import { defaultFares, findRoute, routeDist } from './routes.js';
import { clamp, money, notify, sum } from './util.js';

export const LCC_SETUP = 40e6;
export const LCC_WEEKLY = 60e3;
export const LCC_MIN_ROUTES = 4;
export const REBRAND_ROUTE = 1e6;

export const brandOf = (x) => x.brand || 'main';
export const isLccBrand = (S, x) => !!S.lcc && brandOf(x) === 'lcc';
export const brandName = (S, brand) => (brand === 'lcc' && S.lcc ? S.lcc.name : S.name);
export const brandCode = (S, brand) => (brand === 'lcc' && S.lcc ? S.lcc.code : S.code);
export const brandColor = (S, brand) => (brand === 'lcc' && S.lcc ? S.lcc.color : S.color);

export function lccBlocker(S) {
  if (S.lcc) return '이미 저가 자회사가 있습니다.';
  if ((S.model || 'fsc') === 'lcc') return '본사가 이미 저비용 항공사입니다.';
  if (S.routes.length < LCC_MIN_ROUTES) return `노선이 ${LCC_MIN_ROUTES}개 이상 있어야 합니다.`;
  if (S.cash < LCC_SETUP) return `설립 자금이 부족합니다 (${money(LCC_SETUP)}).`;
  return null;
}

/** 자회사 설립 */
export function foundLcc(S, { name, code, color }) {
  const why = lccBlocker(S);
  if (why) { notify(S, why, 'bad'); return false; }
  name = String(name || '').trim().slice(0, 24) || `${S.name} 에어`;
  code = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || `${S.code[0]}J`;
  S.cash -= LCC_SETUP;
  S.lcc = { name, code, color: color || '#22c55e', rep: 40, since: S.week };
  notify(S, `저가 자회사 ${name}(${code})을(를) 세웠습니다. 함대 탭에서 항공기를 넘기고, 노선 탭에서 노선을 자회사로 옮기거나 새 노선을 자회사 이름으로 여세요.`, 'good');
  return true;
}

/** 항공기 브랜드 이관 (노선에서 빠져 있어야 한다). 좌석을 새 브랜드에 맞게 개조한다 */
export function setAcBrand(S, acId, brand) {
  const a = findAc(S, acId);
  if (!a || (brand === 'lcc' && !S.lcc) || brandOf(a) === brand) return false;
  if (S.assign.some((x) => x.ac === acId)) { notify(S, '노선에 배정된 항공기는 옮길 수 없습니다. 먼저 노선에서 빼세요.', 'bad'); return false; }
  if (S.cash < RECONFIG_COST) { notify(S, `좌석 개조 비용이 부족합니다 (${money(RECONFIG_COST)}).`, 'bad'); return false; }
  S.cash -= RECONFIG_COST;
  a.brand = brand;
  a.cfg = modelConfig(S, T[a.type], brand);
  notify(S, `${a.reg}을(를) ${brandName(S, brand)}(으)로 넘기고 좌석을 개조했습니다 (${money(RECONFIG_COST)}).`, 'good');
  return true;
}

/** 노선 브랜드 변경: 다른 브랜드 항공기는 노선에서 빠지고 운임이 새 브랜드 기본값으로 바뀐다 */
export function setRouteBrand(S, routeId, brand) {
  const r = findRoute(S, routeId);
  if (!r || (brand === 'lcc' && !S.lcc) || brandOf(r) === brand) return false;
  if (S.cash < REBRAND_ROUTE) { notify(S, `브랜드 전환 비용이 부족합니다 (${money(REBRAND_ROUTE)}).`, 'bad'); return false; }
  S.cash -= REBRAND_ROUTE;
  r.brand = brand;
  r.fares = defaultFares(routeDist(r), S, brand);
  const out = S.assign.filter((x) => x.route === r.id && brandOf(findAc(S, x.ac)) !== brand);
  S.assign = S.assign.filter((x) => !out.includes(x));
  r.sat = 60;
  notify(S, `${r.a} ⇄ ${r.b} 노선을 ${brandName(S, brand)}(으)로 넘겼습니다.${out.length ? ` 다른 브랜드 항공기 ${out.length}대는 빠졌으니 새로 배정하세요.` : ''}`, out.length ? 'bad' : 'good');
  return true;
}

/** 자회사를 본사로 흡수한다 (모든 노선·항공기가 본사 브랜드로 돌아온다. 좌석은 그대로) */
export function absorbLcc(S) {
  if (!S.lcc) return false;
  for (const r of S.routes) if (r.brand === 'lcc') { r.brand = 'main'; }
  for (const a of S.fleet) if (a.brand === 'lcc') a.brand = 'main';
  notify(S, `${S.lcc.name}을(를) 본사로 흡수했습니다.`, 'info');
  S.lcc = null;
  return true;
}

/** 자회사 평판: 노선망·정시성·만족도·광고 쪽으로 천천히 움직인다 */
export function lccWeekly(S) {
  if (!S.lcc) return;
  const rs = S.routes.filter((r) => r.brand === 'lcc');
  const sat = rs.length ? sum(rs, (r) => r.sat ?? 60) / rs.length : 60;
  const target = 40 + Math.min(8, rs.length * 0.6) + MODEL.lcc.rep + (S.up.marketing > 0 ? 7 : 0)
    + clamp(((S.ops?.otp ?? 0.85) - 0.85) * 30, -6, 3) + (sat - 60) * 0.15;
  S.lcc.rep = clamp(S.lcc.rep + (target - S.lcc.rep) * 0.05, 0, 100);
}
