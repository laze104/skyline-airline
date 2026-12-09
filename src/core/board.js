// 이사회: 분기(13주)마다 목표 3개를 주고 평가한다. 신임이 바닥나면 CEO가 해임된다
import { AP } from '../data/airports.js';
import { avgSat } from './service.js';
import { companyValue } from './invest.js';
import { playerAirports } from './dominance.js';
import { clamp, money, notify, rand, sum } from './util.js';

export const QUARTER = 13;
export const TRUST_START = 60;
const MISS_PENALTY = { easy: 4, normal: 6, hard: 8, expert: 10 };
const MET_GAIN = 8, PERFECT_GAIN = 6;
/** 목표의 80% 이상을 채웠으면 벌점이 절반 */
const NEAR = 0.8;
/** 첫 1년(4분기)은 해임하지 않는다 */
export const GRACE_QUARTERS = 4;
export const XP_PER_GOAL = 25, XP_PERFECT = 40;
/** 해임 규칙을 끄면 점수 배율이 줄어든다 */
export const NO_FIRE_MULT = 0.85;

const int = (n) => Math.round(n).toLocaleString();
const delivered = (S) => S.fleet.filter((a) => a.deliver === 0).length;
const countries = (S) => new Set(S.routes.flatMap((r) => [AP[r.a].country, AP[r.b].country])).size;
const avgLf = (S) => { const rs = S.routes.filter((r) => r.last && r.last.freq > 0); return rs.length ? sum(rs, (r) => r.last.lf) / rs.length : 0; };
const activeRoutes = (S) => S.routes.filter((r) => r.last && r.last.freq > 0).length;
const weeklyRev = (S) => (S.lastWeek ? S.lastWeek.rev : 0);

/**
 * 목표 종류. make 는 분기 시작 시점 상태로 목표치를 정하고, value 는 지금 값을 돌려준다.
 * 'lte' 가 참이면 값이 목표 이하일 때 달성이다.
 */
export const GOAL_KINDS = {
  profit: {
    w: 3, ok: () => true,
    make: (S) => { const lq = S.board?.lastProfit; return Math.max(1e6, lq > 0 ? lq * 1.12 : weeklyRev(S) * QUARTER * 0.03); },
    value: (S) => S.board.acc.profit, label: (t) => `분기 누적 이익 ${money(t)}`, fmt: (v) => money(v),
  },
  pax: {
    w: 3, ok: (S) => S.routes.length > 0,
    make: (S) => { const b = S.summary?.pax || 0; return Math.max(b * 1.1, b + 800); },
    value: (S) => S.summary?.pax || 0, label: (t) => `주간 승객 ${int(t)}명`, fmt: (v) => `${int(v)}명`,
  },
  routes: {
    w: 2, ok: () => true,
    make: (S) => S.routes.length + (S.routes.length < 10 ? 2 : 3),
    value: (S) => S.routes.length, label: (t) => `노선 ${t}개 운항`, fmt: (v) => `${v}개`,
  },
  otp: {
    w: 1.5, ok: (S) => activeRoutes(S) >= 2,
    make: () => 0.92, value: (S) => S.ops?.otp ?? 1, label: () => '정시율 92% 이상', fmt: (v) => `${Math.round(v * 100)}%`,
  },
  rep: {
    w: 1.5, ok: (S) => S.rep < 90,
    make: (S) => Math.min(95, Math.round(S.rep) + 4), value: (S) => S.rep, label: (t) => `평판 ${t}`, fmt: (v) => `${Math.round(v)}`,
  },
  sat: {
    w: 1.5, ok: (S) => activeRoutes(S) >= 2,
    make: (S) => clamp(Math.round(avgSat(S)) + 5, 65, 90), value: (S) => avgSat(S), label: (t) => `승객 만족도 ${t}`, fmt: (v) => `${Math.round(v)}`,
  },
  lf: {
    w: 1.5, ok: (S) => activeRoutes(S) >= 3,
    make: () => 0.82, value: avgLf, label: () => '평균 탑승률 82%', fmt: (v) => `${Math.round(v * 100)}%`,
  },
  dom: {
    w: 2, ok: (S) => activeRoutes(S) >= 3,
    make: (S) => playerAirports(S).length + 1, value: (S) => playerAirports(S).length, label: (t) => `공항 ${t}곳 장악`, fmt: (v) => `${v}곳`,
  },
  countries: {
    w: 1.5, ok: (S) => S.routes.length >= 1,
    make: (S) => countries(S) + 1, value: countries, label: (t) => `${t}개 나라 취항`, fmt: (v) => `${v}개국`,
  },
  debt: {
    w: 2, ok: (S) => S.debt > 20e6, lte: true,
    make: (S) => S.debt * 0.75, value: (S) => S.debt, label: (t) => `부채 ${money(t)} 이하로`, fmt: (v) => money(v),
  },
  value: {
    w: 1.5, ok: (S) => S.week > 26,
    make: (S) => companyValue(S) * 1.1, value: companyValue, label: (t) => `기업 가치 ${money(t)}`, fmt: (v) => money(v),
  },
  cargo: {
    w: 1, ok: (S) => (S.summary?.cargoT || 0) > 20,
    make: (S) => Math.max(S.summary.cargoT * 1.15, S.summary.cargoT + 30), value: (S) => S.summary?.cargoT || 0, label: (t) => `주간 화물 ${int(t)}톤`, fmt: (v) => `${int(v)}톤`,
  },
  fleet: {
    w: 1.5, ok: () => true,
    make: (S) => delivered(S) + 2, value: delivered, label: (t) => `운용 항공기 ${t}대`, fmt: (v) => `${v}대`,
  },
};

/** 첫 분기는 시작을 돕는 고정 목표 */
const FIRST = [
  { kind: 'routes', target: 3 },
  { kind: 'pax', target: 1500 },
  { kind: 'fleet', target: 3 },
];

export const goalMet = (S, g) => { const v = GOAL_KINDS[g.kind].value(S); return GOAL_KINDS[g.kind].lte ? v <= g.target : v >= g.target; };
export const goalLabel = (g) => GOAL_KINDS[g.kind].label(g.target);
export const goalValue = (S, g) => GOAL_KINDS[g.kind].fmt(GOAL_KINDS[g.kind].value(S));
/** 진행률 0~1 (부채처럼 줄여야 하는 목표는 시작값 대비) */
export function goalProgress(S, g) {
  const K = GOAL_KINDS[g.kind], v = K.value(S);
  if (K.lte) return g.base > g.target ? clamp((g.base - v) / (g.base - g.target), 0, 1) : v <= g.target ? 1 : 0;
  return g.target > 0 ? clamp(v / g.target, 0, 1) : 1;
}

function makeGoals(S) {
  if (S.board.q === 1) return FIRST.map((g) => ({ ...g, base: 0 }));
  const pool = Object.entries(GOAL_KINDS).filter(([, K]) => K.ok(S));
  const goals = [];
  while (goals.length < 3 && pool.length) {
    const tot = sum(pool, ([, K]) => K.w);
    let x = rand(S) * tot, i = 0;
    while (x > pool[i][1].w && i < pool.length - 1) { x -= pool[i][1].w; i++; }
    const [kind, K] = pool.splice(i, 1)[0];
    goals.push({ kind, target: K.make(S), base: K.value(S) });
  }
  return goals;
}

export function initBoard(S) {
  S.board = { trust: TRUST_START, q: 1, start: S.week, goals: [], acc: { profit: 0 }, lastProfit: 0, streak: 0, met: 0, total: 0, perfect: 0, report: null };
  S.board.goals = makeGoals(S);
}

export const weeksLeft = (S) => Math.max(0, S.board.start + QUARTER - S.week);
export const boardFire = (S) => S.settings.boardFire !== false;
/** 분기 말이 가까운데 아직 못 채운 목표 수 (메뉴 배지) */
export const boardAlerts = (S) => (S.board && weeksLeft(S) <= 3 ? S.board.goals.filter((g) => !goalMet(S, g)).length : 0);

/** 분기 보너스: 매출 규모에 비례 */
const bonusPerGoal = (S) => clamp(weeklyRev(S) * 0.5, 0.5e6, 20e6);

/** 매주 정산 뒤에 부른다. 분기가 끝나면 평가하고 다음 분기 목표를 낸다 */
export function boardWeekly(S, profit) {
  const B = S.board;
  if (!B) return;
  B.acc.profit += profit;
  if (S.week + 1 - B.start < QUARTER) return;
  const results = B.goals.map((g) => ({ label: goalLabel(g), value: goalValue(S, g), ok: goalMet(S, g), near: goalProgress(S, g) >= NEAR }));
  const met = results.filter((r) => r.ok).length;
  const perfect = met === results.length;
  const pen = MISS_PENALTY[S.diff?.preset] ?? MISS_PENALTY.normal;
  const from = B.trust;
  const miss = sum(results.filter((r) => !r.ok), (r) => (r.near ? pen / 2 : pen));
  B.trust = clamp(B.trust + met * MET_GAIN - miss + (perfect ? PERFECT_GAIN : 0), B.q <= GRACE_QUARTERS ? 10 : 0, 100);
  const bonus = met * bonusPerGoal(S);
  S.cash += bonus;
  B.met += met; B.total += results.length;
  B.streak = perfect ? B.streak + 1 : 0;
  if (perfect) B.perfect++;
  S.xpGain = (S.xpGain || 0) + met * XP_PER_GOAL + (perfect ? XP_PERFECT : 0);
  B.report = { q: B.q, results, met, perfect, from, to: B.trust, bonus, shown: false };
  B.lastProfit = B.acc.profit;
  const fired = boardFire(S) && B.trust <= 0;
  if (fired) {
    S.over = true;
    S.overReason = '이사회가 분기 목표를 거듭 놓친 책임을 물어 CEO를 해임했습니다.';
    S.overKind = 'fired';
  } else if (B.trust < 25) notify(S, `이사회 신임이 ${Math.round(B.trust)}까지 떨어졌습니다. 다음 분기에도 목표를 놓치면 해임될 수 있습니다.`, 'bad');
  B.q++;
  B.start = S.week + 1;
  B.acc = { profit: 0 };
  B.goals = makeGoals(S);
}
