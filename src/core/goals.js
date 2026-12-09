// 시나리오 목표, 미션, 업계 순위, 칭호
import { AP, AIRPORTS } from '../data/airports.js';
import { SCENARIO, TITLES } from '../data/scenarios.js';
import { CLASSES } from '../data/aircraft.js';
import { addAircraft, acValue } from './fleet.js';
import { openRoute, defaultFares } from './routes.js';
import { marketDemand } from './demand.js';
import { rivalFleetSize, rivalValue } from './ai.js';
import { companyValue, ownPct } from './invest.js';
import { grantRights } from './rights.js';
import { isPartner } from './alliance.js';
import { challengeMult } from './challenge.js';
import { boardFire, NO_FIRE_MULT } from './board.js';
import { clamp, dist, money, notify, sum } from './util.js';

export const MISSIONS = [
  { id: 'first_route', name: '첫 취항', reward: 2e6, pts: 10, check: (S) => S.routes.length >= 1 },
  { id: 'long_haul', name: '8,000km 넘는 장거리 노선 운항', reward: 5e6, pts: 20, check: (S) => S.routes.some((r) => r.last && r.last.d >= 8000 && r.last.freq > 0) },
  { id: 'bases3', name: '거점 3곳 운영', reward: 5e6, pts: 20, check: (S) => S.bases.length >= 3 },
  { id: 'fleet10', name: '기단 10대', reward: 10e6, pts: 30, check: (S) => S.fleet.filter((a) => a.deliver === 0).length >= 10 },
  { id: 'premium', name: '퍼스트 클래스 승객 태우기', reward: 4e6, pts: 15, check: (S) => S.routes.some((r) => r.last && r.last.pax.f + r.last.xfer.f > 1) },
  { id: 'xfer1k', name: '주간 환승객 1,000명', reward: 6e6, pts: 25, check: (S, sm) => sm.xferPax >= 1000 },
  { id: 'pax10k', name: '주간 승객 10,000명', reward: 10e6, pts: 30, check: (S, sm) => sm.pax >= 10000 },
  { id: 'profit12', name: '12주 연속 흑자', reward: 8e6, pts: 30, check: (S) => S.history.length >= 12 && S.history.slice(-12).every((h) => h.profit > 0) },
  { id: 'continents', name: '6대륙 취항', reward: 15e6, pts: 40, check: (S) => new Set(S.routes.flatMap((r) => [AP[r.a].continent, AP[r.b].continent])).size >= 6 },
  { id: 'rank1', name: '업계 승객 순위 1위', reward: 15e6, pts: 50, check: (S) => ranking(S)[0].isPlayer },
  { id: 'pax50k', name: '주간 승객 50,000명', reward: 30e6, pts: 80, check: (S, sm) => sm.pax >= 50000 },
  { id: 'cargo500', name: '주간 화물 500톤', reward: 6e6, pts: 25, check: (S, sm) => sm.cargoT >= 500 },
  { id: 'subs3', name: '자회사 3곳 운영', reward: 8e6, pts: 30, check: (S) => Object.keys(S.subs).length >= 3 },
  { id: 'fuelSave', name: '연료 탱크 2,000톤 비축', reward: 3e6, pts: 15, check: (S) => S.fuelTank.stock >= 2000 },
  { id: 'merger', name: '경쟁 항공사 인수합병', reward: 20e6, pts: 60, check: (S) => S.merged > 0 },
];

export function fleetValue(S) {
  return sum(S.fleet.filter((a) => a.own), acValue);
}

export function playerPax(S) {
  return S.summary ? S.summary.pax : 0;
}

/** 업계 순위 (주간 승객 기준) */
export function ranking(S) {
  const rows = [{
    name: S.name, code: S.code, color: S.color, isPlayer: true, lcc: S.lcc?.name,
    pax: playerPax(S), routes: S.routes.length, fleet: S.fleet.length,
    profit: S.lastWeek ? S.lastWeek.profit : 0, value: companyValue(S),
  }];
  for (const ai of S.rivals) {
    const fleet = rivalFleetSize(ai);
    rows.push({
      name: ai.name, code: ai.code, color: ai.color, isPlayer: false, model: ai.model, alliance: ai.alliance, partner: isPartner(S, ai),
      pax: sum(ai.routes, (rr) => (rr.last ? rr.last.pax : 0)), routes: ai.routes.length, fleet,
      profit: ai.weekProfit, value: rivalValue(ai), stake: ai.playerStake,
    });
  }
  return rows.sort((a, b) => b.pax - a.pax);
}

export function titleIndex(pax) {
  let i = 0;
  TITLES.forEach((t, k) => { if (pax >= t.pax) i = k; });
  return i;
}

export function score(S) {
  const pts = sum(MISSIONS.filter((m) => S.missions[m.id]), (m) => m.pts);
  // 난이도가 높을수록 점수 배율이 크다
  const d = S.diff || {};
  const mult = clamp(1 + ((d.rivals ?? 12) - 12) * 0.04 + ((d.aggression ?? 1) - 1) * 0.3 + (1 - (d.cash ?? 1)) * 0.4 + ((d.cost ?? 1) - 1) * 1.5 + (1 - (d.demand ?? 1)) * 1.5, 0.4, 3);
  return Math.round(((companyValue(S) * ownPct(S)) / 1e6 + pts) * mult * scoreMods(S));
}

/** 도전 규칙(+), 시작 특성(-), 해임 규칙 끔(-) */
export function scoreMods(S) {
  return challengeMult(S) * (1 - 0.05 * (S.perks?.length || 0)) * (boardFire(S) ? 1 : NO_FIRE_MULT);
}

export function checkMissions(S, sm) {
  for (const m of MISSIONS) {
    if (S.missions[m.id] || !m.check(S, sm)) continue;
    S.missions[m.id] = S.week;
    S.cash += m.reward;
    S.xpGain = (S.xpGain || 0) + m.pts;
    notify(S, `미션 달성: ${m.name}! 보상 ${money(m.reward)}`, 'good');
  }
}

/** 시나리오 시작 조건 적용 */
export function setupScenario(S) {
  if (S.scenario.id !== 'rescue') return;
  const hub = AP[S.hub];
  const ages = [12, 13, 11, 15];
  ['b738', 'b738', 'b738', 'b763'].forEach((type, i) => addAircraft(S, type, false, 0, ages[i] * 52));
  const dests = AIRPORTS.filter((a) => a.code !== S.hub && dist(hub, a) > 800 && dist(hub, a) < 5000)
    .sort((x, y) => marketDemand(S, hub, y) - marketDemand(S, hub, x)).slice(0, 3);
  const keepCash = S.cash;
  S.cash = 1e9; // 물려받은 노선이라 개설비 없음, 운수권도 이미 있다
  dests.forEach((a, i) => {
    grantRights(S, a.country);
    const fares = defaultFares(dist(hub, a), S);
    for (const c of CLASSES) fares[c] = Math.round(fares[c] * 0.65);
    openRoute(S, { a: S.hub, b: a.code, assign: [{ ac: S.fleet[i].id, freq: 14 }], fares, auto: { on: false, target: 0.85 } });
  });
  S.cash = keepCash;
  S.inbox.length = 0;
  S.news.length = 0;
  notify(S, '회생 작전: 운임이 너무 낮고 기단이 낡았습니다. 적자 노선부터 손보세요.', 'bad');
}

export function scenarioProgress(S) {
  const sc = SCENARIO[S.scenario.id];
  const left = sc.deadline ? Math.max(0, sc.deadline - S.week + 1) : null;
  const sm = S.summary || { pax: 0 };
  switch (sc.id) {
    case 'asia': return { left, items: [
      { label: '주간 승객 25,000명', ok: sm.pax >= 25000, value: `${Math.round(sm.pax).toLocaleString()}명` },
      { label: '승객 순위 1위', ok: ranking(S)[0].isPlayer, value: `${ranking(S).findIndex((r) => r.isPlayer) + 1}위` },
    ] };
    case 'rescue': return { left, items: [
      { label: '부채 0', ok: S.debt <= 0, value: money(S.debt) },
      { label: '현금 $50M', ok: S.cash >= 50e6, value: money(S.cash) },
    ] };
    case 'oil': return { left, items: [
      { label: '누적 흑자', ok: S.scenario.cumProfit > 0, value: money(S.scenario.cumProfit, true) },
      { label: '노선 12개', ok: S.routes.length >= 12, value: `${S.routes.length}개` },
    ] };
    default: return { left: null, items: [] };
  }
}

/** 시나리오 판정. 결과가 났으면 S.scenario.result 를 채운다 */
export function checkScenario(S) {
  const sc = SCENARIO[S.scenario.id];
  if (S.scenario.done || sc.id === 'free') return;
  if (S.lastWeek) S.scenario.cumProfit += S.lastWeek.profit;
  const p = scenarioProgress(S);
  const allOk = p.items.every((i) => i.ok);
  const finish = (result, msg) => {
    S.scenario.done = true;
    S.scenario.result = { result, msg, week: S.week, score: score(S) };
    if (result === 'win') S.xpGain = (S.xpGain || 0) + 150;
  };
  if (sc.id === 'oil') {
    if (S.week >= sc.deadline) {
      S.fuelBase = 0.85;
      finish(allOk ? 'win' : 'lose', allOk ? '오일 쇼크를 이겨냈습니다!' : '오일 쇼크를 넘기지 못했습니다.');
    }
    return;
  }
  if (allOk) finish('win', `${sc.name} 목표 달성!`);
  else if (S.week >= sc.deadline) finish('lose', `${sc.name} 기한이 끝났습니다.`);
}
