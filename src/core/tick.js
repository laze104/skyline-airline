// 한 주 진행: 조종사 배치·운항 정지 → 운항 차질 → 연료 → 정산·공항 점령 → 자동 운임 → 경쟁사·지분 → 기단·정비·인력 → 대외(운수권·얼라이언스·슬롯) → 만족도 → 시장·이벤트 → 목표·이사회 평가 → 시대 진행
import { AP, AIRPORTS } from '../data/airports.js';
import { T } from '../data/aircraft.js';
import { TITLES } from '../data/scenarios.js';
import { solveWeek } from './network.js';
import { applyAutopilot } from './autopilot.js';
import { aiWeekly, createRival } from './ai.js';
import { overhead } from './business.js';
import { maybeTriggerChoice } from './choices.js';
import { checkMissions, checkScenario, titleIndex, ranking, score } from './goals.js';
import { refreshUsedMarket, usedHours, weeklyOwnCost, payOnDelivery, makerWeekly } from './fleet.js';
import { hasRoute } from './routes.js';
import { preSolveFuel, postSolveFuel, autoBuyFuel } from './fuel.js';
import { wearWeek, breakdowns, autoMaint, avgCond } from './maintenance.js';
import { staffWeekly } from './staff.js';
import { planDisruptions, settleDisruptions, endDisruptions } from './ops.js';
import { rightsWeekly } from './rights.js';
import { allianceWeekly } from './alliance.js';
import { subIncome, dividendIncome } from './invest.js';
import { subLevel, utilH, pm } from './effects.js';
import { crewWeekly } from './crew.js';
import { applyGroundings, costCut, eraYearly, historyWeekly, weeklyInterest } from './era.js';
import { equityWeekly } from './equity.js';
import { slotsWeekly } from './schedule.js';
import { avgSat, satWeekly } from './service.js';
import { lccWeekly } from './brand.js';
import { dominanceWeekly } from './dominance.js';
import { boardWeekly } from './board.js';
import { checkChallenge } from './challenge.js';
import { takeoverDefenseWeekly } from './takeover.js';
import { clamp, money, notify, pick, rand, randRange, sum } from './util.js';

const DEMAND_EVENTS = [
  (S, c) => { S.demandEvents.push({ country: c, mult: 1.3, weeks: 12, label: `${c} 관광 붐` }); return [`${c} 관광 붐! 12주 동안 ${c} 노선 수요 +30%.`, 'good']; },
  (S) => { S.fuel *= 1 + 0.22 * (S.diff?.fuelVol ?? 1); return ['중동 정세 불안으로 유가가 급등했습니다.', 'bad']; },
  (S) => { S.fuel *= 0.86; return ['산유국 증산 합의로 유가가 14% 내렸습니다. 연료를 사둘 기회입니다.', 'good']; },
  (S, c) => { S.demandEvents.push({ country: c, mult: 0.7, weeks: 6, label: `${c} 기상 악화`, weather: true }); return [`${c} 일대 기상 악화로 6주 동안 수요 -30%, 지연·결항이 늘어납니다.`, 'bad']; },
  (S) => { S.demandEvents.push({ all: true, mult: 1.1, weeks: 8, label: '글로벌 여행 수요 회복' }); return ['글로벌 여행 수요 회복! 8주 동안 전 노선 수요 +10%.', 'good']; },
  (S, c) => { S.demandEvents.push({ country: c, mult: 1.5, weeks: 4, label: `${c} 국제 박람회` }); return [`${c}에서 대형 박람회가 열립니다. 4주 동안 수요 +50%.`, 'good']; },
  (S) => { S.demandEvents.push({ all: true, mult: 0.88, weeks: 10, label: '세계 경기 둔화' }); return ['세계 경기 둔화로 10주 동안 전 노선 수요 -12%.', 'bad']; },
];

function randomCountry(S) {
  const served = [...new Set(S.routes.flatMap((r) => [AP[r.a].country, AP[r.b].country]))];
  return pick(S, served.length ? served : [...new Set(AIRPORTS.map((a) => a.country))]);
}

function settleSubsidy(S) {
  const sub = S.mods.subsidy;
  if (!sub) return 0;
  if (!sub.active) {
    if (S.bases.some((b) => hasRoute(S, b, sub.code))) {
      sub.active = true;
      notify(S, `${sub.code} 노선 보조금 지급이 시작됐습니다. 주 ${money(sub.amount)}.`, 'good');
    } else if (S.week > sub.deadline) {
      S.mods.subsidy = null;
      notify(S, `${sub.code} 노선 보조금 제안이 기한을 넘겨 취소됐습니다.`);
      return 0;
    } else return 0;
  }
  sub.weeks--;
  if (sub.weeks <= 0) { S.mods.subsidy = null; notify(S, '노선 보조금 지급이 끝났습니다.'); }
  return sub.amount;
}

/** 한 주를 진행한다. 선택 이벤트가 열려 있거나 게임이 끝났으면 아무것도 하지 않는다 */
export function tick(S) {
  if (S.over || S.choice) return false;
  const D = S.diff;

  // 0) 조종사 배치, 당국 운항 정지
  const standby = crewWeekly(S);
  applyGroundings(S);

  // 1) 운항 차질과 대체 투입 → 정산
  planDisruptions(S);
  preSolveFuel(S);
  const sm = solveWeek(S);
  postSolveFuel(S, sm.kg);
  const disrupt = settleDisruptions(S);
  let idle = 0;
  for (const a of S.fleet) {
    if (a.deliver > 0) continue;
    idle += weeklyOwnCost(a) * Math.max(0, 1 - usedHours(S, a.id) / utilH(S, a));
  }
  const oh = overhead(S) * costCut(S) + standby;
  const interest = weeklyInterest(S);
  const subsidy = settleSubsidy(S);
  const subInc = subIncome(S, sm);
  const divs = dividendIncome(S);
  const cost = sm.fuel + sm.crew + sm.maint + sm.fees + sm.svc + sm.handling + sm.own + idle + oh + interest + disrupt;
  const profit = sm.rev + subsidy + subInc + divs - cost;
  S.cash += profit;
  S.summary = sm;
  dominanceWeekly(S);
  S.lastWeek = { ...sm, idle, oh, standby, interest, disrupt, subsidy, subInc, divs, cost, profit };
  S.history.push({ w: S.week, rev: sm.rev, cost, profit, cash: S.cash, pax: sm.pax, cargo: sm.cargoT });
  if (S.history.length > 156) S.history.shift();

  // 2) 자동 운임, 경쟁사, 우리 회사 지분
  applyAutopilot(S);
  aiWeekly(S);
  takeoverDefenseWeekly(S);
  equityWeekly(S);

  // 3) 기단: 마모 → 인도·운휴·노후화 → 고장 → 자동 정비
  wearWeek(S);
  endDisruptions(S);
  for (const a of S.fleet) {
    if (a.deliver > 0) {
      a.deliver--;
      if (a.deliver === 0) { payOnDelivery(S, a); notify(S, `${T[a.type].name} (${a.reg}) 인도 완료. 노선에 배정하세요.`, 'good'); }
    } else a.age++;
    if (a.down > 0 && --a.down === 0) a.check = false;
  }
  breakdowns(S);
  autoMaint(S);
  makerWeekly(S);
  staffWeekly(S);
  for (const r of S.routes) if (r.promo > 0) r.promo--;
  rightsWeekly(S);
  allianceWeekly(S);
  slotsWeekly(S);
  satWeekly(S);
  lccWeekly(S);

  // 4) 시장 환경
  S.fuel = clamp(S.fuel * Math.exp(randRange(S, -0.035, 0.035) * D.fuelVol) + (S.fuelBase - S.fuel) * 0.04, 0.45, 2.4);
  S.fuelHist.push(Math.round(S.fuel * 1000) / 1000);
  if (S.fuelHist.length > 52) S.fuelHist.shift();
  autoBuyFuel(S);
  if (S.up.hedge > 0 && --S.up.hedge === 0) notify(S, '연료 고정 계약이 끝났습니다.');
  if (S.up.marketing > 0) S.up.marketing--;
  if (S.mods.strike > 0) S.mods.strike--;
  if (S.mods.discount && S.week >= S.mods.discount.until) S.mods.discount = null;
  const corp = S.mods.corporate;
  if (corp && (S.week >= corp.until || !S.routes.some((r) => r.id === corp.route))) { S.mods.corporate = null; notify(S, '법인 출장 계약이 끝났습니다.'); }
  S.demandEvents = S.demandEvents.filter((e) => --e.weeks > 0);
  for (const e of S.demandEvents) if (e.recover) e.mult = e.from + (1 - e.from) * (1 - e.weeks / e.total); // 점차 회복
  if (rand(S) < 0.07 * D.events) {
    const [m, k] = pick(S, DEMAND_EVENTS)(S, randomCountry(S));
    notify(S, m, k);
  }
  if (S.week >= S.usedRefresh) refreshUsedMarket(S);

  // 5) 평판: 서비스·광고·마일리지·노선망 규모·호텔·기체 상태·사기·정시율·사업 유형 쪽으로 천천히 움직임
  const avgLF = S.routes.length ? sum(S.routes, (r) => (r.last ? r.last.lf : 0)) / S.routes.length : 0;
  const target = 22 + S.up.service * 9 + (S.up.marketing > 0 ? 14 : 0) + (S.up.ffp ? 6 : 0) + (S.up.wifi ? 3 : 0)
    + (avgLF > 0.95 ? -4 : 0) + Math.min(8, S.routes.length * 0.5) + subLevel(S, 'hotel')
    + (avgCond(S) < 60 ? -5 : 0) + (S.staff.morale < 40 ? -4 : 0)
    + clamp(((S.ops?.otp ?? 0.85) - 0.85) * 30, -6, 3) + pm(S).rep
    + (avgSat(S) - 60) * 0.15 - clamp((sm.denied / Math.max(1, sm.pax)) * 300, 0, 5);
  S.rep = clamp(S.rep + (target - S.rep) * 0.05, 0, 100);

  // 6) 목표
  checkMissions(S, sm);
  checkScenario(S);
  checkChallenge(S, score);
  if (S.routes.length && ranking(S)[0].isPlayer) S.rank1Weeks = (S.rank1Weeks || 0) + 1;
  boardWeekly(S, profit);
  const ti = titleIndex(sm.pax);
  if (ti > S.titleIdx) { S.titleIdx = ti; notify(S, `승격! 이제 우리는 '${TITLES[ti].name}'입니다.`, 'good'); }

  // 7) 파산
  if (S.over) { /* 이사회 해임 */ } else if (S.cash < 0) {
    S.negWeeks++;
    if (S.negWeeks === 1) notify(S, `현금이 마이너스입니다. ${D.bankrupt}주 넘게 이어지면 파산합니다.`, 'bad');
    if (S.negWeeks >= D.bankrupt) { S.over = true; S.overKind = 'bankrupt'; }
  } else S.negWeeks = 0;

  S.week++;
  eraYearly(S, createRival);
  historyWeekly(S);
  maybeTriggerChoice(S);
  return true;
}
