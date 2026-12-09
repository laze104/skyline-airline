// 대외 탭: 얼라이언스 가입, 양자 코드셰어, 나라별 운수권
import { AIRPORTS, AP, authority } from '../../data/airports.js';
import { ALLIANCES, MODEL } from '../../data/rivals.js';
import { joinBlocker, applyAlliance, leaveAlliance, csBlocker, csCost, csWeekly, signCodeshare, endCodeshare, isPartner, JOIN_WEEKS } from '../../core/alliance.js';
import { rightsStatus, rightsFee, approvalChance, canApply, applyRights, homeCountry, COMMON_MARKET } from '../../core/rights.js';
import { money, int, pct } from '../../core/util.js';
import { allianceOpen } from '../../core/era.js';
import { persona } from '../../core/ai.js';
import { heldPct } from '../../core/equity.js';
import { $$, esc, modelBadge, allianceBadge } from '../dom.js';
import { icon } from '../icons.js';

const STATUS = { home: '허가 불필요', granted: '운수권 보유', pending: '심사 중', denied: '거절됨', none: '미신청' };
const CONTINENTS = ['아시아', '오세아니아', '유럽', '북미', '남미', '아프리카'];

/** 플레이어 노선망과 겹치는 공항 수 (코드셰어 효과의 대략적인 크기) */
const overlap = (S, ai) => {
  const mine = new Set(S.routes.flatMap((r) => [r.a, r.b]));
  return new Set(ai.routes.flatMap((rr) => [rr.a, rr.b]).filter((c) => mine.has(c))).size;
};

function allianceSection(S) {
  const A = S.alliance;
  const cards = Object.entries(ALLIANCES).map(([id, al]) => {
    const members = S.rivals.filter((ai) => ai.alliance === id);
    const why = joinBlocker(S, id);
    const here = A?.id === id;
    const state = here ? (A.status === 'member' ? '<span class="pill good">정회원</span>' : `<span class="pill amber">심사 중 · ${Math.max(0, A.until - S.week)}주</span>`)
      : allianceOpen(S, id) ? '' : `<span class="pill">${al.since}년 출범</span>`;
    return `<div class="card" data-key="al-${id}"><div class="row sb"><h3>${allianceBadge(id)} ${esc(al.name)}</h3>${state}</div>
      <div class="small muted">가입비 ${money(al.fee)} · 회비 주 ${money(al.dues)} · 평판 ${al.minRep}+ · ${al.models.map((m) => MODEL[m].label).join('·')} 대상</div>
      <div class="row tight small">${members.length ? members.map((ai) => `<span class="pill"><span class="dot" style="background:${ai.color};color:${ai.color}"></span>${esc(ai.name)}</span>`).join('') : '<span class="muted">이번 게임에 등장한 회원사 없음</span>'}</div>
      <div class="row">${here ? `<button class="btn sm danger ghost" data-leave>${A.status === 'member' ? '탈퇴 (평판 -3)' : '신청 취소'}</button>`
        : `<button class="btn sm primary" data-join="${id}" ${why ? 'disabled' : ''}>가입 신청</button>${why ? `<span class="tiny muted">${esc(why)}</span>` : ''}`}</div></div>`;
  }).join('');
  return `<h2>얼라이언스</h2>
    <div class="small muted">회원이 되면 같은 얼라이언스 항공사와 공동 취항 공항에서 승객을 이어 태우고(제휴 연결), 서로 가격 전쟁을 하지 않습니다. 상품 매력도 +5%, 회원사 본국의 운수권 심사가 쉬워집니다. 심사 ${JOIN_WEEKS}주.</div>
    ${cards}`;
}

function codeshareSection(S) {
  const list = S.rivals.filter((ai) => ai.model !== 'lcc')
    .map((ai) => ({ ai, ov: overlap(S, ai), on: S.codeshares.includes(ai.id), partner: isPartner(S, ai) }))
    .sort((x, y) => y.on - x.on || y.ov - x.ov || y.ai.routes.length - x.ai.routes.length);
  const rows = list.map(({ ai, ov, on, partner }) => {
    const why = on || partner ? null : csBlocker(S, ai);
    const act = on ? `<button class="btn sm ghost" data-csend="${ai.id}">해지</button>`
      : partner ? '<span class="pill good">얼라이언스 제휴</span>'
        : `<button class="btn sm" data-cs="${ai.id}" ${why ? 'disabled' : ''}>계약 ${money(csCost(ai))}</button>`;
    return `<div class="row sb nowrap" data-key="cs-${ai.id}"><div class="grow"><div class="row tight"><span class="dot" style="background:${ai.color};color:${ai.color}"></span><b>${esc(ai.name)}</b> ${modelBadge(ai.model)} ${allianceBadge(ai.alliance)}</div>
      <div class="tiny muted">${esc(persona(ai).name)} · 허브 ${ai.hubs.join('·')} · 노선 ${ai.routes.length}개 · 우리와 겹치는 공항 ${ov}곳${on ? ` · 주 ${money(csWeekly(ai))}` : ''}${heldPct(S, ai.id) ? ` · 우리 지분 ${pct(heldPct(S, ai.id))} 보유` : ''}${why && !on ? ` · ${esc(why)}` : ''}</div></div>${act}</div>`;
  }).join('');
  const cs = S.summary?.csPax || 0;
  return `<h2>코드셰어</h2><div class="card">
    <div class="small muted">얼라이언스 밖의 항공사와 1:1로 맺는 제휴입니다. LCC는 응하지 않고, 우리가 얼라이언스 회원이면 다른 얼라이언스 회원사는 거절합니다. 겹치는 공항이 많을수록 연결 승객이 늘어납니다.</div>
    <div class="kv"><div><small>지난주 제휴 연결 승객</small><b>${int(cs)}명</b></div><div><small>제휴 항공사</small><b>${S.rivals.filter((ai) => isPartner(S, ai)).length}곳</b></div></div>
    ${rows || '<div class="small muted">협상할 수 있는 항공사가 없습니다.</div>'}
    <div class="small muted">제휴사는 투자 탭에서 우리 회사의 우호 주주로 만들 수 있습니다 (신주 배정·지분 맞교환).</div></div>`;
}

function rightsSection(S) {
  const home = homeCountry(S);
  const served = new Set(S.routes.flatMap((r) => [authority(AP[r.a].country), authority(AP[r.b].country)]));
  const byCont = new Map(CONTINENTS.map((c) => [c, []]));
  const seen = new Set();
  for (const a of AIRPORTS) {
    const c = authority(a.country);
    if (seen.has(c)) continue;
    seen.add(c);
    byCont.get(a.continent)?.push(c);
  }
  const groups = CONTINENTS.map((cont) => {
    const items = byCont.get(cont).map((c) => {
      const st = rightsStatus(S, c);
      const r = S.rights[c];
      const why = canApply(S, c);
      const extra = st === 'pending' ? `결과 ${Math.max(0, r.until - S.week)}주 뒤` : st === 'denied' && S.week < r.retry ? `재신청 ${r.retry - S.week}주 뒤` : '';
      const btn = st === 'none' || (st === 'denied' && !extra)
        ? `<button class="btn sm" data-rights="${esc(c)}" ${why ? 'disabled' : ''}>신청 ${money(rightsFee(c))}</button><span class="tiny muted">승인 가능성 ${pct(approvalChance(S, c))}</span>` : '';
      return `<div class="rt ${st}" data-key="rt-${esc(c)}"><div class="row sb nowrap"><b>${esc(c)}</b>${served.has(c) ? '<span class="tiny amberc">취항</span>' : ''}</div>
        <span class="tiny ${st === 'granted' || st === 'home' ? 'good' : st === 'denied' ? 'bad' : st === 'pending' ? 'amberc' : 'muted'}">${STATUS[st]}${extra ? ` · ${extra}` : ''}</span>${btn}</div>`;
    }).join('');
    return `<h3 class="sub">${cont}</h3><div class="rights">${items}</div>`;
  }).join('');
  const owned = Object.values(S.rights).filter((r) => r.status === 'granted').length;
  return `<h2>운수권</h2><div class="card">
    <div class="small muted">외국 공항에 취항하거나 거점을 열려면 그 나라 항공 당국의 허가가 필요합니다. 신청 후 4~10주 심사하며, 평판이 높을수록·얼라이언스 회원사의 본국일수록 잘 승인됩니다. 중국·미국·러시아·인도는 까다롭습니다. 거절되면 8주 뒤 다시 신청할 수 있습니다.
    ${COMMON_MARKET.includes(home) ? ' 우리는 유럽 공동 항공 시장 소속이라 EU·스위스 안에서는 허가가 필요 없습니다.' : ` 국내(${esc(home)}) 노선은 허가가 필요 없습니다.`}</div>
    <div class="kv"><div><small>보유 운수권</small><b>${owned}개국</b></div><div><small>심사 중</small><b>${Object.values(S.rights).filter((r) => r.status === 'pending').length}건</b></div><div><small>평판</small><b>${S.rep.toFixed(0)}</b></div></div>
    ${groups}</div>`;
}

export function render({ S }) {
  return `${rightsSection(S)}${allianceSection(S)}${codeshareSection(S)}
    <div class="tiny muted">${icon('globe')} 경쟁사 이름은 실제 항공사에서 빌렸지만 노선망·실적·경영 판단은 모두 게임 속 시뮬레이션입니다.</div>`;
}

export function bind(root, { act }) {
  $$('[data-rights]', root).forEach((b) => (b.onclick = () => act((S) => applyRights(S, b.dataset.rights))));
  $$('[data-join]', root).forEach((b) => (b.onclick = () => act((S) => applyAlliance(S, b.dataset.join))));
  $$('[data-leave]', root).forEach((b) => (b.onclick = () => act(leaveAlliance)));
  $$('[data-cs]', root).forEach((b) => (b.onclick = () => act((S) => signCodeshare(S, b.dataset.cs))));
  $$('[data-csend]', root).forEach((b) => (b.onclick = () => act((S) => endCodeshare(S, b.dataset.csend))));
}
