// 투자 탭: 자회사, 우리 회사 주주 구성(우호·적대 지분)·증자·자사주, 경쟁사 지분·인수합병
import { floatPct, ownerType, distressed, tenderPreview, tenderOffer, tenderBlocker, TENDER_PREMIUMS, TENDER_COOLDOWN } from '../../core/takeover.js';
import { AP } from '../../data/airports.js';
import { SUBSIDIARIES, SUB_MAX_LEVEL, subCost } from '../../data/subsidiaries.js';
import {
  buySub, sellSub, subIncome, companyValue, sharePrice, ownPct, issueShares, buyback, ISSUE_COOLDOWN, MIN_CONTROL, issueBlocker, SAFE_CONTROL,
  stakeCost, stakeSaleValue, mergeCost, buyStake, sellStake, merge, dividendIncome, BOARD_STAKE, MERGE_STAKE, STAKE_STEP,
} from '../../core/invest.js';
import { rivalValue, rivalSharePrice, rivalFleetSize, persona, RIVALRY_HOT } from '../../core/ai.js';
import { isPartner } from '../../core/alliance.js';
import { friendlyPct, hostilePct, floatShares, controlPct, heldPct, holder, friendlyBlocker, partnerPlacement, stakeSwap, buyBackFrom, FRIENDLY_MAX } from '../../core/equity.js';
import { money, pct } from '../../core/util.js';
import { $$, esc, bar, levels, modelBadge, allianceBadge } from '../dom.js';
import { icon } from '../icons.js';

const SUB_ICON = { catering: 'star', ground: 'building', mro: 'wrench', travel: 'globe', cargoTerminal: 'box', hotel: 'building', academy: 'users', fuelFarm: 'fuel' };

export function render({ S, ui }) {
  const mode = ui.investMode || 'subs';
  const tabs = `<div class="chips" role="group" aria-label="투자 종류">${[['subs', '자회사'], ['stock', '우리 주식'], ['rivals', '경쟁사 지분·M&A']].map(([k, l]) => `<button class="chip" data-imode="${k}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div>`;
  if (mode === 'stock') return tabs + stock(S);
  if (mode === 'rivals') return tabs + rivals(S, ui);
  return tabs + subs(S);
}

function subs(S) {
  const inc = subIncome(S, S.summary);
  return `<div class="card hero"><div class="kv"><div><small>운영 자회사</small><b>${Object.keys(S.subs).length} / ${SUBSIDIARIES.length}</b></div><div><small>자회사 수익/주</small><b class="good">${money(inc, true)}</b></div><div><small>배당 수익/주</small><b class="good">${money(dividendIncome(S), true)}</b></div></div></div>
    ${SUBSIDIARIES.map((s) => {
      const l = S.subs[s.id] || 0;
      const next = l < SUB_MAX_LEVEL ? subCost(s.id, l + 1) : 0;
      return `<div class="card lift" data-key="sub${s.id}"><div class="row nowrap"><span class="icobox ${l ? 'good' : ''}">${icon(SUB_ICON[s.id] || 'building')}</span>
        <div class="grow"><div class="row sb"><h3>${esc(s.name)}</h3>${levels(l, SUB_MAX_LEVEL)}</div><div class="small muted">${esc(s.desc(Math.max(1, l)))}${l ? '' : ' (1단계 기준)'}</div></div></div>
        ${l ? `<div class="small">수익 <b class="good num">${money(s.income(S, l, S.summary), true)}/주</b></div>` : ''}
        <div class="row">${l < SUB_MAX_LEVEL ? `<button class="btn sm primary" data-sub="${s.id}" ${S.cash < next ? 'disabled' : ''}>${l ? `${l + 1}단계 확장` : '설립'} · ${money(next)}</button>` : '<span class="pill good">최대 단계</span>'}
          ${l ? `<button class="btn sm ghost" data-sellsub="${s.id}">매각</button>` : ''}</div></div>`;
    }).join('')}`;
}

function stock(S) {
  const E = S.equity;
  const own = ownPct(S);
  const cool = Math.max(0, ISSUE_COOLDOWN - (S.week - E.lastIssue));
  const price = sharePrice(S);
  const why = issueBlocker(S);
  const fr = friendlyPct(S), ho = hostilePct(S), fl = floatShares(S) / E.shares;
  const ctl = controlPct(S);
  const holders = Object.entries(E.holders).filter(([, h]) => h.shares > 0).map(([id, h]) => ({ id, h, ai: S.rivals.find((x) => x.id === id) }));
  const partners = S.rivals.filter((ai) => isPartner(S, ai));
  return `<div class="card hero"><div class="row sb nowrap"><div><small class="muted">기업 가치</small><div class="big num">${money(companyValue(S))}</div></div>
      <div class="ring" style="--p:${Math.round(ctl * 100)};--c:var(--${ctl < SAFE_CONTROL ? 'bad' : 'good'})"><b>${pct(ctl)}</b></div></div>
    <div class="kv four"><div><small>주가</small><b>$${price.toFixed(2)}</b></div><div><small>발행 주식</small><b>${(E.shares / 1e6).toFixed(1)}M주</b></div><div><small>대표 지분</small><b>${pct(own)}</b></div><div><small>우호 지분</small><b class="good">${pct(fr)}</b></div></div>
    <div class="shares" aria-label="주주 구성"><i class="own" style="width:${own * 100}%"></i><i class="fr" style="width:${fr * 100}%"></i><i class="ho" style="width:${ho * 100}%"></i><i class="fl" style="width:${fl * 100}%"></i></div>
    <div class="legend"><span><i style="background:var(--amber)"></i>대표 ${pct(own)}</span><span><i style="background:var(--good)"></i>우호 ${pct(fr)}</span><span><i style="background:var(--bad)"></i>적대 ${pct(ho)}</span><span><i style="background:var(--dim)"></i>유통 ${pct(fl)}</span></div>
    <div class="small muted">기업 가치 = 현금 − 부채 + 소유 항공기 + 자회사 + 보유 지분 + 최근 8주 평균 이익 × 3년. 점수는 대표 지분만큼만 인정됩니다. 대표+우호 지분(원 안 숫자)보다 한 경쟁사의 적대 지분이 많아지면 경영권을 잃습니다.</div></div>
    ${holders.length ? `<div class="card"><h3>주요 주주</h3>${holders.map(({ id, h, ai }) => `<div class="acrow"><div class="grow"><span class="dot" style="background:${ai?.color || '#888'};color:${ai?.color || '#888'}"></span> <b>${esc(ai?.name || id)}</b> <span class="small ${h.friendly ? 'good' : 'bad'}">${h.friendly ? '우호' : '적대'} ${pct(h.shares / E.shares)}</span>${h.unfriendly ? ` <span class="small warnc">제휴 종료 ${h.unfriendly}주</span>` : ''}</div>
      <button class="btn sm ghost" data-rebuy="${id}" ${S.cash < h.shares * price * (h.friendly ? 1.05 : 1.3) ? 'disabled' : ''}>되사기 ${money(h.shares * price * (h.friendly ? 1.05 : 1.3))}</button></div>`).join('')}</div>` : ''}
    <div class="card"><h3>${icon('handshake')} 우호 지분 만들기</h3><div class="small muted">같은 얼라이언스이거나 코드셰어 중인 제휴사가 우리 주식을 가지면 경영권 방어에 힘이 되고, 그 회사는 우리와 가격 전쟁을 하지 않습니다 (예: 대한항공 지분을 가진 델타항공). 제휴사당 ${Math.round(FRIENDLY_MAX * 100)}%까지.</div>
      ${partners.length ? partners.map((ai) => { const w = friendlyBlocker(S, ai); return `<div class="acrow"><div class="grow"><span class="dot" style="background:${ai.color};color:${ai.color}"></span> <b>${esc(ai.name)}</b> <span class="small muted">보유 ${pct(heldPct(S, ai.id))}</span></div>
        <div class="row tight"><button class="btn sm primary" data-place="${ai.id}" ${w ? `disabled title="${esc(w)}"` : ''}>신주 배정 · ${money(E.shares * 0.05 * price)} 조달</button><button class="btn sm" data-swap="${ai.id}" ${w || ai.playerStake + 0.05 > 0.75 ? 'disabled' : ''}>지분 5% 맞교환</button></div></div>`; }).join('')
        : '<div class="small muted">아직 제휴사가 없습니다. 대외 탭에서 얼라이언스에 가입하거나 코드셰어를 맺으세요.</div>'}</div>
    <div class="card"><h3>유상증자</h3><div class="small muted">발행 주식의 10%를 시장에 시장가의 95%로 팔아 자금을 모읍니다. 대표 지분율이 내려가 점수가 줄고, 늘어난 유통 주식은 라이벌이 사 모을 수 있습니다. 대표 지분 ${Math.round(MIN_CONTROL * 100)}% 아래로는 못 내려가고, ${ISSUE_COOLDOWN}주에 한 번만 할 수 있습니다.</div>
      <div class="row"><button class="btn sm primary" id="issue" ${why ? `disabled title="${esc(why)}"` : ''}>${cool ? `${cool}주 뒤 가능` : `증자 · 약 ${money(E.shares * 0.1 * price * 0.95)} 조달`}</button>${why && !cool ? `<span class="small muted">${esc(why)}</span>` : ''}</div></div>
    <div class="card"><h3>자사주 매입·소각</h3><div class="small muted">유통 주식 최대 5%를 시장가의 105%에 사들여 소각합니다. 대표 지분율이 다시 오릅니다.</div>
      <div class="row"><button class="btn sm" id="buyback" ${floatShares(S) > 1 ? '' : 'disabled'}>매입 · ${money(Math.min(floatShares(S), E.shares * 0.05) * price * 1.05)}</button></div></div>`;
}

function rivals(S, ui) {
  const prem = ui.tenderPrem || (ui.tenderPrem = {});
  if (!S.rivals.length) return '<div class="empty"><b>남은 경쟁사가 없습니다.</b><br>모든 경쟁 항공사를 인수했습니다. 하늘의 주인이 되셨네요.</div>';
  return `<div class="small muted">지분 ${Math.round(BOARD_STAKE * 100)}% 이상이면 이사회 의석을 얻어 그 회사가 우리와 가격 전쟁을 하지 않고, 이익의 일부를 배당으로 받습니다. ${Math.round(MERGE_STAKE * 100)}% 이상이면 인수합병으로 노선·항공기·허브를 넘겨받습니다.
      경쟁사마다 대표 지분(정부·모회사·창업주·경영진)과 우호 지분이 있어 시장에서는 유통 주식만 살 수 있습니다. 그 이상은 공개매수로 웃돈을 얹어 설득해야 하고, 회사가 어려울수록 잘 넘어옵니다. 지분을 사 모으면 경쟁사도 자사주 매입과 백기사로 방어합니다.</div>
    ${S.rivals.map((ai) => {
      const st = ai.playerStake;
      const v = rivalValue(ai);
      return `<div class="card lift" data-key="ai${ai.id}"><div class="row sb nowrap"><div class="row nowrap grow"><span class="dot" style="background:${ai.color};color:${ai.color};width:12px;height:12px"></span>
          <div class="grow"><h3>${esc(ai.name)} <span class="muted num small">${esc(ai.code)}</span></h3><div class="small muted">${modelBadge(ai.model)} ${allianceBadge(ai.alliance)} <span class="pill">${esc(persona(ai).name)}</span> 허브 ${ai.hubs.map((h) => `${h} ${esc(AP[h].city)}`).join(', ')}</div></div></div>
          <span class="pill ${ai.weekProfit >= 0 ? 'good' : 'bad'}">${money(ai.weekProfit, true)}/주</span></div>
        <div class="kv four"><div><small>기업 가치</small><b>${money(v)}</b></div><div><small>주가</small><b>$${rivalSharePrice(ai).toFixed(2)}</b></div><div><small>노선·기단</small><b>${ai.routes.length} · ${rivalFleetSize(ai)}대</b></div><div><small>현금</small><b class="${ai.cash < 0 ? 'bad' : ''}">${money(ai.cash)}</b></div></div>
        <div class="row sb small"><span>라이벌 지수 <b class="num ${(ai.rivalry || 0) >= RIVALRY_HOT ? 'bad' : ''}">${Math.round(ai.rivalry || 0)}</b></span><span class="muted">${esc(persona(ai).desc)}</span></div>
        ${holder(S, ai.id)?.shares ? `<div class="small ${holder(S, ai.id).friendly ? 'good' : 'bad'}">이 회사가 우리 지분 ${pct(heldPct(S, ai.id))}를 ${holder(S, ai.id).friendly ? '우호 지분으로' : '적대적으로'} 가지고 있습니다.</div>` : ''}
        ${ownership(S, ai)}
        <div class="row"><button class="btn sm primary" data-stake="${ai.id}" ${st >= 0.75 || floatPct(ai) < STAKE_STEP - 1e-6 || S.cash < stakeCost(ai) ? 'disabled' : ''}>${floatPct(ai) < STAKE_STEP - 1e-6 ? '유통 주식 없음' : `장내 5% 매입 · ${money(stakeCost(ai))}`}</button>
          ${st > 0 ? `<button class="btn sm ghost" data-unstake="${ai.id}">5% 매각 · ${money(stakeSaleValue(ai))}</button>` : ''}
          ${st >= MERGE_STAKE ? `<button class="btn sm cyan" data-merge="${ai.id}" ${S.cash < mergeCost(ai) ? 'disabled' : ''}>${icon('merge')}인수합병 · ${money(mergeCost(ai))}</button>` : ''}</div>
        ${st < MERGE_STAKE ? tenderBox(S, ai, prem[ai.id] ?? 0.35) : ''}</div>`;
    }).join('')}`;
}

/** 경쟁사 주주 구성 막대: 대표 · 우호 · 우리 · 유통 */
function ownership(S, ai) {
  const o = ai.own, T = ownerType(ai), st = ai.playerStake, fl = floatPct(ai);
  return `<div class="col tight"><div class="row sb small"><span>주주 구성 <span class="pill">${esc(T.label)}</span>${distressed(ai) ? ' <span class="pill bad">자금난</span>' : ''}</span><span class="muted">우리 <b class="num">${pct(st)}</b>${st >= MERGE_STAKE ? ' · 경영권' : st >= BOARD_STAKE ? ' · 이사회 의석' : ''}</span></div>
    <div class="shares rshares" aria-label="주주 구성"><i class="ins" style="width:${o.insider * 100}%"></i><i class="fr" style="width:${o.friendly * 100}%"></i><i class="own" style="width:${st * 100}%"></i><i class="fl" style="width:${fl * 100}%"></i><span class="mark" style="left:${MERGE_STAKE * 100}%"></span></div>
    <div class="legend"><span><i style="background:var(--violet)"></i>${esc(T.label)} ${pct(o.insider)}</span><span><i style="background:var(--good)"></i>우호 ${pct(o.friendly)}</span><span><i style="background:var(--amber)"></i>우리 ${pct(st)}</span><span><i style="background:var(--dim)"></i>유통 ${pct(fl)}</span></div>
    <div class="tiny muted">${esc(T.desc)}${st + fl < MERGE_STAKE ? ` 장내 매수로는 최대 ${pct(st + fl)}까지라 경영권(51%)을 가져오려면 공개매수가 필요합니다.` : ''}</div></div>`;
}

function tenderBox(S, ai, premium) {
  const why = tenderBlocker(S, ai);
  const p = tenderPreview(S, ai, premium);
  return `<div class="tender"><div class="row sb small"><b>공개매수</b><span class="seg" role="group" aria-label="웃돈">${TENDER_PREMIUMS.map((x) => `<button data-tprem="${ai.id}:${x}" aria-pressed="${x === premium}">+${Math.round(x * 100)}%</button>`).join('')}</span></div>
    <div class="kv four"><div><small>유통 주주</small><b>${pct(p.fromFloat)}</b></div><div><small>우호 주주</small><b class="${p.fromFriendly ? 'good' : 'muted'}">${pct(p.fromFriendly)}</b></div><div><small>${esc(ownerType(ai).label)}</small><b class="${p.fromInsider ? 'good' : 'muted'}">${p.fromInsider ? pct(p.fromInsider) : '안 팖'}</b></div><div><small>매수 후 지분</small><b class="${p.after >= MERGE_STAKE ? 'good' : ''}">${pct(p.after)}</b></div></div>
    <div class="row"><button class="btn sm ${p.after >= MERGE_STAKE ? 'primary' : ''}" data-tender="${ai.id}:${premium}" ${why || p.total <= 0 || S.cash < p.cost ? 'disabled' : ''} ${why ? `title="${esc(why)}"` : ''}>공개매수 · ${money(p.cost)}</button>
      <span class="tiny muted">${why ? esc(why) : p.after >= MERGE_STAKE ? '성공하면 경영권을 가져옵니다.' : '이 웃돈으로는 경영권까지 못 갑니다.'} 실행하면 라이벌 지수가 크게 오르고 ${TENDER_COOLDOWN}주 동안 다시 할 수 없습니다.</span></div></div>`;
}

export function bind(root, ctx) {
  const { ui, act } = ctx;
  $$('[data-imode]', root).forEach((b) => (b.onclick = () => { ui.investMode = b.dataset.imode; ctx.rerender(); }));
  $$('[data-sub]', root).forEach((b) => (b.onclick = () => act((S) => buySub(S, b.dataset.sub))));
  $$('[data-sellsub]', root).forEach((b) => (b.onclick = () => ctx.confirm('이 자회사를 투자금의 70%에 매각할까요?', () => act((S) => sellSub(S, b.dataset.sellsub)))));
  const is = root.querySelector('#issue');
  if (is) is.onclick = () => ctx.confirm('신주를 발행할까요? 대표 지분율이 내려갑니다.', () => act(issueShares));
  const bb = root.querySelector('#buyback');
  if (bb) bb.onclick = () => act(buyback);
  $$('[data-place]', root).forEach((b) => (b.onclick = () => act((S) => partnerPlacement(S, b.dataset.place))));
  $$('[data-swap]', root).forEach((b) => (b.onclick = () => act((S) => stakeSwap(S, b.dataset.swap))));
  $$('[data-rebuy]', root).forEach((b) => (b.onclick = () => {
    const h = holder(ctx.S, b.dataset.rebuy);
    ctx.confirm(`이 주주가 가진 우리 주식을 ${h.friendly ? '시장가에' : '웃돈 30%를 얹어'} 되사서 소각할까요?`, () => act((S) => buyBackFrom(S, b.dataset.rebuy, h.friendly ? 1.05 : 1.3)));
  }));
  $$('[data-stake]', root).forEach((b) => (b.onclick = () => act((S) => buyStake(S, b.dataset.stake))));
  $$('[data-tprem]', root).forEach((b) => (b.onclick = () => { const [id, x] = b.dataset.tprem.split(':'); ui.tenderPrem[id] = +x; ctx.rerender(); }));
  $$('[data-tender]', root).forEach((b) => (b.onclick = () => {
    const [id, x] = b.dataset.tender.split(':');
    const ai = ctx.S.rivals.find((r) => r.id === id);
    const p = tenderPreview(ctx.S, ai, +x);
    ctx.confirm(`${ai.name} 주식을 시장가보다 ${Math.round(+x * 100)}% 비싸게 공개매수할까요? ${pct(p.total)}를 ${money(p.cost)}에 확보해 지분 ${pct(p.after)}가 됩니다.`, () => act((S) => tenderOffer(S, id, +x)));
  }));
  $$('[data-unstake]', root).forEach((b) => (b.onclick = () => act((S) => sellStake(S, b.dataset.unstake))));
  $$('[data-merge]', root).forEach((b) => (b.onclick = () => {
    const ai = ctx.S.rivals.find((x) => x.id === b.dataset.merge);
    ctx.confirm(`${ai.name}을(를) ${money(mergeCost(ai))}에 인수합병할까요? 노선·항공기(리스)·허브를 넘겨받고${ai.cash < 0 ? ` 부채 ${money(-ai.cash)}도 떠안습니다` : ''}. 되돌릴 수 없습니다.`, () => act((S) => merge(S, ai.id)));
  }));
}
