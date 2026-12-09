// 우리 회사 주주 구성: 대표 지분, 우호 지분(제휴 항공사), 적대 지분(라이벌), 유통 주식.
// - 제휴 항공사에 신주를 배정하거나 지분을 맞교환해 우호 주주를 만들 수 있다 (예: 대한항공 지분을 가진 델타항공)
// - 라이벌 관계가 뜨거운 경쟁사는 유통 주식을 사 모으고, 25%를 넘기면 공개매수에 나선다.
//   적대 지분이 대표+우호 지분보다 많아지면 경영권을 잃는다
import { persona, peaceful, rivalValue } from './ai.js';
import { isPartner } from './alliance.js';
import { sharePrice, ownPct } from './invest.js';
import { money, notify, rand, sum } from './util.js';

export const FRIENDLY_STEP = 0.05;
export const FRIENDLY_MAX = 0.15;
export const TENDER_AT = 0.25;
export const UNFRIENDLY_WEEKS = 26;

const E = (S) => S.equity;
const findAi = (S, id) => S.rivals.find((x) => x.id === id);
export const holder = (S, id) => E(S).holders[id];
export const heldPct = (S, id) => (holder(S, id)?.shares || 0) / E(S).shares;
export const friendlyPct = (S) => sum(Object.values(E(S).holders).filter((h) => h.friendly), (h) => h.shares) / E(S).shares;
export const hostilePct = (S) => sum(Object.values(E(S).holders).filter((h) => !h.friendly), (h) => h.shares) / E(S).shares;
/** 시장에서 거래되는 주식 수 */
export const floatShares = (S) => Math.max(0, E(S).shares - E(S).own - sum(Object.values(E(S).holders), (h) => h.shares));
/** 경영권을 지지하는 지분 (대표 + 우호) */
export const controlPct = (S) => ownPct(S) + friendlyPct(S);
/** 가장 큰 적대 주주 */
export function topHostile(S) {
  let best = null;
  for (const [id, h] of Object.entries(E(S).holders)) {
    if (h.friendly || !h.shares) continue;
    if (!best || h.shares > best.h.shares) best = { id, h, ai: findAi(S, id) };
  }
  return best;
}

function addHolder(S, id, n, friendly) {
  const h = (E(S).holders[id] ||= { shares: 0, friendly, since: S.week });
  h.shares += n;
  h.friendly = friendly;
  h.unfriendly = 0;
  return h;
}

export function friendlyBlocker(S, ai) {
  if (!ai) return '항공사를 찾을 수 없습니다.';
  if (!isPartner(S, ai)) return '같은 얼라이언스이거나 코드셰어 중인 제휴사만 우호 주주가 될 수 있습니다.';
  const h = holder(S, ai.id);
  if (h && !h.friendly) return '이미 우리 지분을 적대적으로 사 모으고 있습니다.';
  if (heldPct(S, ai.id) + FRIENDLY_STEP > FRIENDLY_MAX + 1e-9) return `한 제휴사가 가질 수 있는 우호 지분은 ${Math.round(FRIENDLY_MAX * 100)}%까지입니다.`;
  return null;
}

/** 제3자 배정 증자: 제휴사가 신주 약 5%를 시장가에 사서 우호 주주가 된다 */
export function partnerPlacement(S, aiId, quiet = false) {
  const ai = findAi(S, aiId);
  const why = friendlyBlocker(S, ai);
  if (why) { if (!quiet) notify(S, why, 'bad'); return false; }
  const n = E(S).shares * FRIENDLY_STEP;
  const raised = n * sharePrice(S);
  if (ai.cash < raised * 1.5) { if (!quiet) notify(S, `${ai.name}이(가) 지금은 투자할 여력이 없다고 답했습니다.`, 'bad'); return false; }
  ai.cash -= raised;
  E(S).shares += n;
  addHolder(S, ai.id, n, true);
  S.cash += raised;
  notify(S, `${ai.name}에 신주를 배정해 ${money(raised)}를 조달했습니다. ${ai.name}은(는) 우리 지분 ${Math.round(heldPct(S, ai.id) * 100)}%를 가진 우호 주주입니다.`, 'good');
  return true;
}

/** 지분 맞교환: 서로 약 5%씩 신주를 주고받는다. 현금은 오가지 않는다 */
export function stakeSwap(S, aiId) {
  const ai = findAi(S, aiId);
  const why = friendlyBlocker(S, ai) || (ai.playerStake + FRIENDLY_STEP > 0.75 ? '그 항공사 지분을 더 가질 수 없습니다.' : null);
  if (why) { notify(S, why, 'bad'); return false; }
  const n = E(S).shares * FRIENDLY_STEP;
  E(S).shares += n;
  addHolder(S, ai.id, n, true);
  ai.playerStake = Math.round((ai.playerStake + FRIENDLY_STEP) * 100) / 100;
  notify(S, `${ai.name}과(와) 지분을 5%씩 맞교환했습니다. 우리는 ${ai.name} 지분 ${Math.round(ai.playerStake * 100)}%, ${ai.name}은(는) 우리 지분 ${Math.round(heldPct(S, ai.id) * 100)}%를 가집니다.`, 'good');
  return true;
}

/** 우호 주주가 가진 우리 주식을 시장가로 되사서 소각한다 */
export function buyBackFrom(S, aiId, premium = 1.05) {
  const h = holder(S, aiId);
  const ai = findAi(S, aiId);
  if (!h || !h.shares) return false;
  const cost = h.shares * sharePrice(S) * premium;
  if (S.cash < cost) { notify(S, `자금이 부족합니다 (${money(cost)}).`, 'bad'); return false; }
  S.cash -= cost;
  if (ai) ai.cash += cost;
  E(S).shares -= h.shares;
  delete E(S).holders[aiId];
  notify(S, `${ai?.name || aiId}이(가) 가진 우리 주식을 ${money(cost)}에 되사서 소각했습니다.`, 'info');
  return true;
}

/**
 * 매주: 제휴가 끝난 우호 주주는 26주 뒤 중립으로 돌아서고, 라이벌은 유통 주식을 사 모은다.
 * 공개매수 선택지를 띄우거나 경영권 상실을 판정한다
 */
export function equityWeekly(S) {
  const agg = S.diff?.aggression ?? 1;
  for (const ai of S.rivals) {
    const h = holder(S, ai.id);
    if (h?.friendly) {
      if (isPartner(S, ai)) { h.unfriendly = 0; continue; }
      h.unfriendly = (h.unfriendly || 0) + 1;
      if (h.unfriendly === 1) notify(S, `${ai.name}과(와) 제휴가 끝났습니다. ${UNFRIENDLY_WEEKS}주 안에 다시 제휴하지 않으면 더 이상 우호 주주가 아닙니다.`, 'bad');
      if (h.unfriendly >= UNFRIENDLY_WEEKS) { h.friendly = false; notify(S, `${ai.name}이(가) 가진 우리 지분 ${Math.round(heldPct(S, ai.id) * 100)}%가 중립으로 돌아섰습니다.`, 'bad'); }
      continue;
    }
    if (peaceful(S, ai)) continue;
    const P = persona(ai);
    const float = floatShares(S);
    if ((ai.rivalry || 0) < 50 || P.hostile < 0.5 || float < E(S).shares * 0.01) continue;
    if (rand(S) > 0.06 * P.hostile * agg) continue;
    const n = Math.min(float, E(S).shares * 0.02);
    const cost = n * sharePrice(S) * 1.1;
    if (ai.cash < Math.max(cost * 3, 80e6) || rivalValue(ai) < cost * 4) continue;
    const before = heldPct(S, ai.id);
    ai.cash -= cost;
    const hh = addHolder(S, ai.id, n, false);
    const now = heldPct(S, ai.id);
    for (const t of [0.05, 0.1, 0.2]) {
      if (before < t && now >= t) notify(S, `${ai.name}이(가) 시장에서 우리 주식을 사 모아 지분 ${Math.round(now * 100)}%를 확보했습니다. 적대적 인수에 대비하세요.`, 'bad');
    }
    if (now >= TENDER_AT && !hh.tender && !S.choice) { hh.tender = true; S.tenderAt = S.week; S.choice = tenderChoice(S, ai); }
  }
  const top = topHostile(S);
  if (top && top.h.shares / E(S).shares > controlPct(S)) {
    S.over = true;
    S.overReason = `${top.ai?.name || '경쟁사'}이(가) 우리 지분 ${Math.round((top.h.shares / E(S).shares) * 100)}%를 확보해 경영권을 가져갔습니다.`;
  }
}

/* ---------- 공개매수 대응 ---------- */
const knights = (S) => S.rivals.filter((ai) => !friendlyBlocker(S, ai) && ai.cash > E(S).shares * FRIENDLY_STEP * sharePrice(S) * 1.5);
export const greenmailCost = (S, id) => (holder(S, id)?.shares || 0) * sharePrice(S) * 1.4;
export const defenseBuyCost = (S) => Math.min(floatShares(S), E(S).shares * 0.08) * sharePrice(S) * 1.25;

function tenderChoice(S, ai) {
  const opts = [];
  const k = knights(S);
  if (k.length) opts.push({ kind: 'knight', label: `백기사: ${k[0].name}에 신주 배정`, desc: `${k[0].name}이(가) 우리 신주를 사서 우호 주주가 됩니다. 현금도 들어옵니다` });
  opts.push({ kind: 'greenmail', label: `지분 되사기 (${money(greenmailCost(S, ai.id))})`, desc: `${ai.name}의 지분을 웃돈 40%를 얹어 사들여 소각합니다` });
  if (floatShares(S) > 0) opts.push({ kind: 'buyback', label: `자사주 매입 방어 (${money(defenseBuyCost(S))})`, desc: '유통 주식 최대 8%를 웃돈 25%에 사서 소각해 대표 지분율을 높입니다' });
  opts.push({ kind: 'hold', label: '대응하지 않음', desc: '적대 지분이 대표+우호 지분보다 많아지면 경영권을 잃습니다' });
  return {
    id: 'tender', title: `${ai.name} 공개매수 선언`,
    text: `${ai.name}이(가) 우리 회사 지분 ${Math.round(heldPct(S, ai.id) * 100)}%를 확보하고 공개매수를 선언했습니다. 지금 대표 지분 ${Math.round(ownPct(S) * 100)}%, 우호 지분 ${Math.round(friendlyPct(S) * 100)}%입니다.`,
    options: opts.map(({ label, desc }) => ({ label, desc })),
    ctx: { ai: ai.id, kinds: opts.map((o) => o.kind), knight: k[0]?.id },
  };
}

export function resolveTender(S, i, ctx) {
  const kind = ctx.kinds[i];
  const ai = findAi(S, ctx.ai);
  if (kind === 'knight') {
    const ok = partnerPlacement(S, ctx.knight, true);
    if (ok) partnerPlacement(S, ctx.knight, true); // 여력이 있으면 한 번 더 (최대 약 10%)
    return ok ? ['백기사가 나섰습니다. 우호 지분이 늘어 경영권 방어선이 두꺼워졌습니다.', 'good'] : ['백기사 협상이 결렬됐습니다.', 'bad'];
  }
  if (kind === 'greenmail') {
    const c = greenmailCost(S, ctx.ai);
    if (S.cash < c) return ['자금이 부족해 지분을 되사지 못했습니다.', 'bad'];
    S.cash -= c;
    if (ai) { ai.cash += c; ai.rivalry = 30; }
    E(S).shares -= holder(S, ctx.ai).shares;
    delete E(S).holders[ctx.ai];
    return [`${ai?.name || '경쟁사'}의 지분을 ${money(c)}에 되사서 소각했습니다. 공개매수가 철회됐습니다.`, 'good'];
  }
  if (kind === 'buyback') {
    const n = Math.min(floatShares(S), E(S).shares * 0.08);
    const c = n * sharePrice(S) * 1.25;
    if (S.cash < c || n <= 0) return ['자금이 부족해 자사주를 사지 못했습니다.', 'bad'];
    S.cash -= c;
    E(S).shares -= n;
    return [`자사주 ${money(c)}어치를 사서 소각했습니다. 대표 지분율 ${Math.round(ownPct(S) * 100)}%.`, 'good'];
  }
  return ['공개매수에 대응하지 않기로 했습니다.', 'bad'];
}
