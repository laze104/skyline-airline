// 시대 진행: 연도, 기종 출시·단종, 수요 성장, 실제 역사 사건, 운항 정지, 신생 항공사 등장
import { HISTORY, DEMAND_GROWTH, DEFAULT_START_YEAR } from '../data/era.js';
import { typeExists, inProduction } from '../data/aircraft.js';
import { ALLIANCES, RIVAL_POOL } from '../data/rivals.js';
import { money, notify, rand, sum } from './util.js';

export const startYear = (S) => S.startYear ?? DEFAULT_START_YEAR;
export const yearOf = (S, week = S.week) => startYear(S) + Math.floor((week - 1) / 52);
export const weekOfYear = (week) => ((week - 1) % 52) + 1;

/** 게임을 시작한 뒤 해마다 늘어나는 항공 수요 */
export const growth = (S) => Math.min(1.6, Math.pow(1 + DEMAND_GROWTH, (S.week - 1) / 52));

/** 이 해에 리스·중고로 쓸 수 있는 기종 */
export const typeAvailable = (S, t) => typeExists(t, yearOf(S));
/** 이 해에 신조 주문을 넣을 수 있는 기종 */
export const canOrderNew = (S, t) => inProduction(t, yearOf(S));
export const allianceOpen = (S, id) => yearOf(S) >= ALLIANCES[id].since;

/** 정해진 연도·주차가 된 역사 사건을 적용한다. 선택지가 있거나 큰 사건이면 속보 창을 띄운다 */
export function historyWeekly(S) {
  const y = yearOf(S), w = weekOfYear(S.week);
  HISTORY.forEach((h, i) => {
    if (h.y !== y || h.w !== w || S.historyDone.includes(i)) return;
    S.historyDone.push(i);
    applyHistory(S, h);
    if (!S.choice) {
      S.choice = {
        id: 'history', title: `속보 · ${h.title}`, text: h.text,
        options: h.choice || [{ label: '확인', desc: effectSummary(h) }],
        ctx: { i },
      };
    }
  });
}

function effectSummary(h) {
  const out = [];
  if (h.demand) out.push(h.demand[0].from < 1 ? '여객 수요 급감 후 점차 회복' : '여객 수요 증가');
  if (h.fuel) out.push(`유가 ${h.fuel > 1 ? '+' : ''}${Math.round((h.fuel - 1) * 100)}%`);
  if (h.ground) out.push(`해당 기종 운항 정지 약 ${h.ground.weeks}주`);
  if (h.groundShare) out.push(`해당 기종 ${Math.round(h.groundShare.share * 100)}% 장기 점검`);
  if (h.interest) out.push(`대출 금리 +${(h.interest.add * 100).toFixed(1)}%p`);
  if (h.cost) out.push(`항공기당 ${money(h.cost.perAc)} 일회성 비용`);
  return out.join(' · ') || '시장에 영향이 있습니다';
}

export function applyHistory(S, h) {
  for (const d of h.demand || []) {
    S.demandEvents.push({ ...d, pax: true, mult: d.from, total: d.weeks, label: h.title });
  }
  if (h.cargo) S.demandEvents.push({ all: true, cargoOnly: true, mult: h.cargo.mult, weeks: h.cargo.weeks, label: `${h.title} 화물 특수` });
  if (h.fuel) S.fuel *= h.fuel;
  if (h.cost) S.cash -= h.cost.perAc * S.fleet.length;
  if (h.interest) S.mods.rateAdd = { add: h.interest.add, until: S.week + h.interest.weeks };
  if (h.ground) {
    S.groundings.push({ types: h.ground.types, until: S.week + h.ground.weeks, label: h.title });
    // 운항 정지 중에는 제조사 인도도 멈춘다
    for (const a of S.fleet) if (a.deliver > 0 && h.ground.types.includes(a.type)) a.deliver = Math.max(a.deliver, h.ground.weeks);
  }
  if (h.groundShare) {
    const list = S.fleet.filter((a) => a.deliver === 0 && h.groundShare.types.includes(a.type));
    const ids = list.filter(() => rand(S) < h.groundShare.share).map((a) => a.id);
    if (!ids.length && list.length) ids.push(list[0].id);
    if (ids.length) S.groundings.push({ ids, until: S.week + h.groundShare.weeks, label: h.title });
  }
}

/** 역사 사건 선택지 처리 */
export function resolveHistory(S, i, ctx) {
  const h = HISTORY[ctx.i];
  const o = h.choice?.[i];
  if (!o) return [`${h.title}: 상황을 지켜봅니다.`, 'info'];
  if (o.loan) {
    S.debt += o.loan; S.cash += o.loan;
    S.mods.govLoan = (S.mods.govLoan || 0) + o.loan;
    return [`정부 긴급 대출 ${money(o.loan)}을 받았습니다. 연 1% 금리이며, 갚기 전까지 유상증자를 할 수 없습니다.`, 'good'];
  }
  if (o.cut) {
    S.mods.costCut = { mult: o.cut.mult, until: S.week + o.cut.weeks };
    S.staff.morale = Math.max(0, S.staff.morale + (o.morale || 0));
    return ['구조조정에 들어갔습니다. 운영비가 줄지만 직원 사기가 크게 떨어졌습니다.', 'bad'];
  }
  return [`${h.title}: 현금으로 버티기로 했습니다.`, 'info'];
}

/** 운항 정지 명령: 대상 항공기를 이번 주 운휴시킨다. 기한이 지나면 해제 */
export function applyGroundings(S) {
  const live = [];
  for (const g of S.groundings) {
    if (S.week >= g.until) { notify(S, `${g.label} 운항 정지가 풀렸습니다.`, 'good'); continue; }
    live.push(g);
    for (const a of S.fleet) {
      if (a.deliver > 0) continue;
      if ((g.types && g.types.includes(a.type)) || (g.ids && g.ids.includes(a.id))) { a.down = Math.max(a.down, 1); a.grounded = true; }
    }
  }
  S.groundings = live;
  for (const a of S.fleet) if (a.grounded && !live.some((g) => g.types?.includes(a.type) || g.ids?.includes(a.id))) a.grounded = false;
}

/** 대출 이자 (정부 저금리 대출과 사건 가산 금리 반영) */
export function weeklyInterest(S) {
  const gov = Math.min(S.debt, S.mods.govLoan || 0);
  const add = S.mods.rateAdd && S.week < S.mods.rateAdd.until ? S.mods.rateAdd.add : 0;
  return ((S.debt - gov) * (S.diff.interest + add) + gov * 0.01) / 52;
}

/** 운영비 절감(구조조정) 배율 */
export const costCut = (S) => (S.mods.costCut && S.week < S.mods.costCut.until ? S.mods.costCut.mult : 1);

/** 해가 바뀔 때: 새 얼라이언스 출범, 신생 항공사 등장 */
export function eraYearly(S, createRival) {
  if (weekOfYear(S.week) !== 1 || S.week === 1) return;
  const y = yearOf(S);
  for (const [id, al] of Object.entries(ALLIANCES)) {
    if (al.since !== y) continue;
    const joined = S.rivals.filter((ai) => RIVAL_POOL.find((p) => p.key === ai.id)?.alliance === id);
    for (const ai of joined) ai.alliance = id;
    notify(S, `${al.name}가 출범했습니다.${joined.length ? ` ${joined.map((x) => x.name).join(', ')} 가입.` : ''} 이제 가입을 신청할 수 있습니다.`, 'info');
  }
  const cap = (S.diff.rivals ?? 12) + 4;
  const present = new Set([...S.rivals.map((x) => x.id), ...(S.goneRivals || [])]);
  const born = RIVAL_POOL.filter((p) => p.since === y && !present.has(p.key));
  for (const p of born) {
    if (S.rivals.length >= cap || rand(S) > 0.7) continue;
    const ai = createRival(S, p, 0.6);
    S.rivals.push(ai);
    notify(S, `신생 항공사 등장: ${ai.name}(${ai.code})이 ${ai.hub}에서 첫 운항을 시작했습니다.`, 'bad');
  }
}

/** 기단 평균 기령 같은 시대 통계 */
export const fleetAgeYears = (S) => (S.fleet.length ? sum(S.fleet, (a) => a.age) / S.fleet.length / 52 : 0);
