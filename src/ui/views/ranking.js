// 순위·목표 탭: 이사회 분기 목표, 도전 규칙, 공항 점령, 시나리오, 라이벌, 업계 순위표, 칭호, 미션, CEO 경력, 업계 소식, 은퇴
import { SCENARIO, TITLES } from '../../data/scenarios.js';
import { MISSIONS, ranking, scenarioProgress, score } from '../../core/goals.js';
import { money, int } from '../../core/util.js';
import { persona, RIVALRY_HOT } from '../../core/ai.js';
import { yearOf, weekOfYear } from '../../core/era.js';
import { AP } from '../../data/airports.js';
import { MOD } from '../../data/challenges.js';
import { RATING } from '../../data/aircraft.js';
import { QUARTER, GRACE_QUARTERS, NO_FIRE_MULT, goalLabel, goalValue, goalMet, goalProgress, weeksLeft } from '../../core/board.js';
import { PLAYER, playerAirports, contested, threatened, domBoard, DOM_QUALITY } from '../../core/dominance.js';
import { challengeMult } from '../../core/challenge.js';
import { PERK } from '../../core/career.js';
import { WEEKLY_WEEKS } from '../../data/challenges.js';
import { $, $$, esc, modelBadge, allianceBadge, toggle } from '../dom.js';
import { careerCard, achList, hallTable } from '../career.js';
import { icon } from '../icons.js';

const ownerName = (S, id) => (id === PLAYER ? S.name : S.rivals.find((ai) => ai.id === id)?.name || '경쟁사');
const ownerColor = (S, id) => (id === PLAYER ? S.color : S.rivals.find((ai) => ai.id === id)?.color || '#8899aa');
const apBtn = (code, extra = '') => `<button class="chip" data-focus="${code}">${esc(AP[code].city)} ${code}${extra}</button>`;

function boardCard(S) {
  const B = S.board;
  if (!B) return '';
  const left = weeksLeft(S);
  const fire = S.settings.boardFire !== false;
  const tc = B.trust < 25 ? 'bad' : B.trust < 50 ? 'warn' : 'good';
  return `<h2>이사회 · ${B.q}분기</h2><div class="card">
    <div class="row sb"><span class="small">이사회 신임 <b class="num ${tc === 'warn' ? 'warnc' : tc}">${Math.round(B.trust)}</b></span><span class="pill ${left <= 3 ? 'warn' : ''}">분기 마감까지 ${left}주</span></div>
    <div class="bar ${tc}"><i style="width:${B.trust}%"></i></div>
    ${B.goals.map((g) => { const ok = goalMet(S, g), p = goalProgress(S, g); return `<div class="goal ${ok ? 'ok' : ''}"><div class="row sb small"><span>${ok ? '<span class="check">✓</span>' : '○'} ${esc(goalLabel(g))}</span><span class="num muted">${esc(goalValue(S, g))}</span></div>
      <div class="bar thin ${ok ? 'good' : p >= 0.8 ? 'warn' : ''}"><i style="width:${(p * 100).toFixed(1)}%"></i></div></div>`; }).join('')}
    <div class="row sb small"><span class="muted">지금까지 ${B.met}/${B.total} 달성 · 연속 완벽 분기 ${B.streak}</span><label class="inline">${toggle('id="boardFire"', fire)} 해임 규칙</label></div>
    <div class="tiny muted">${QUARTER}주마다 평가합니다. 목표 하나를 채우면 신임 +8과 성과 보너스, 셋 다 채우면 추가 +6. 놓치면 벌점(80% 이상 채웠으면 절반). ${fire ? `첫 ${GRACE_QUARTERS}분기가 지난 뒤 신임이 0이 되면 해임됩니다.` : `해임 규칙을 끄면 점수 배율 ×${NO_FIRE_MULT}.`}</div>
  </div>`;
}

function challengeCard(S) {
  const c = S.challenge;
  if (!c || (c.kind === 'normal' && !c.mods.length && !S.perks?.length)) return '';
  const kind = { normal: '변형 규칙', random: '무작위 시작', weekly: `주간 도전 ${c.key}` }[c.kind];
  return `<h2>${esc(kind)}</h2><div class="card">
    ${c.mods.length ? `<div class="row tight">${c.mods.map((id) => `<span class="pill warn" title="${esc(MOD[id].desc)}">${esc(MOD[id].name)}</span>`).join('')}</div>` : ''}
    ${S.perks?.length ? `<div class="row tight">${S.perks.map((id) => `<span class="pill cyan" title="${esc(PERK[id].desc)}">${esc(PERK[id].name)}</span>`).join('')}</div>` : ''}
    <div class="row sb small"><span class="muted">${c.family ? `운용 기종: ${esc(RATING[c.family].name)} 계열` : c.mods.includes('oneFamily') ? '처음 들이는 기종 계열로 고정됩니다' : ''}</span><span class="pill amber">점수 ×${challengeMult(S).toFixed(2)}</span></div>
    ${c.kind === 'weekly' ? (c.done ? `<div class="pill good" style="align-self:flex-start">완주 · ${c.final.toLocaleString()}점</div>` : `<div class="bar amber"><i style="width:${Math.min(100, ((S.week - 1) / WEEKLY_WEEKS) * 100).toFixed(1)}%"></i></div><div class="small muted">${Math.max(0, WEEKLY_WEEKS - S.week + 1)}주 남음. 끝나면 점수가 확정됩니다.</div>`) : ''}
  </div>`;
}

function domCard(S, ui) {
  const mine = playerAirports(S);
  const all = Object.values(S.dom || {}).filter((d) => d.l).length;
  const top = domBoard(S).slice(0, 5);
  const cont = contested(S).slice(0, 6), thr = threatened(S).slice(0, 4);
  return `<h2>공항 점령</h2><div class="card">
    <div class="row sb"><span><b class="num" style="font-size:20px">${mine.length}</b> <span class="small muted">/ ${all}곳 장악 · 최고 ${S.domMax || 0}곳</span></span>
      <button class="btn sm ${ui.mapMode === 'dom' ? 'primary' : ''}" data-mapmode>${icon('globe')}${ui.mapMode === 'dom' ? '점령 지도 끄기' : '점령 지도 보기'}</button></div>
    <div class="dombar">${top.map(([id, n]) => `<i style="flex:${n};background:${ownerColor(S, id)}" title="${esc(ownerName(S, id))} ${n}곳"></i>`).join('')}</div>
    ${top.map(([id, n]) => `<div class="row sb small"><span><span class="dot" style="background:${ownerColor(S, id)};color:${ownerColor(S, id)}"></span> ${id === PLAYER ? `<b>${esc(S.name)}</b>` : esc(ownerName(S, id))}</span><span class="num">${n}곳</span></div>`).join('')}
    ${cont.length ? `<div class="small"><b>탈환 목표</b> <span class="muted">우리가 근소한 2위</span></div><div class="chips wrap">${cont.map((d) => apBtn(d.code, ` <span class="tiny">-${Math.round(d.g * 100)}%p</span>`)).join('')}</div>` : ''}
    ${thr.length ? `<div class="small"><b class="warnc">방어 필요</b> <span class="muted">2위가 바짝 추격</span></div><div class="chips wrap">${thr.map((d) => apBtn(d.code)).join('')}</div>` : ''}
    <div class="tiny muted">공항마다 주간 승객이 가장 많은 항공사가 그 공항을 장악합니다 (최소 300명). 장악한 공항을 오가는 노선은 상품 매력이 ${Math.round((DOM_QUALITY - 1) * 100)}% 오릅니다.</div>
  </div>`;
}

export function render({ S, ui, career }) {
  const sc = SCENARIO[S.scenario.id];
  const p = scenarioProgress(S);
  const R = ranking(S);
  const res = S.scenario.result;
  const pax = S.summary ? S.summary.pax : 0;
  const next = TITLES[S.titleIdx + 1];
  const foes = S.rivals.filter((ai) => (ai.rivalry || 0) >= 25).sort((a, b) => b.rivalry - a.rivalry).slice(0, 4);
  return `${boardCard(S)}${challengeCard(S)}${domCard(S, ui)}<h2>시나리오</h2><div class="card"><div class="row sb"><h3>${esc(sc.name)}</h3><span class="pill amber">점수 ${score(S).toLocaleString()}</span></div>
      <div class="small muted">${esc(sc.desc)}</div>
      ${res ? `<div class="pill ${res.result === 'win' ? 'good' : 'bad'}" style="align-self:flex-start">${res.result === 'win' ? '달성' : '실패'} · ${esc(res.msg)}</div>` : ''}
      ${p.items.map((i) => `<div class="row sb small"><span>${i.ok ? '<span class="check">✓</span> ' : '○ '}${esc(i.label)}</span><span class="num">${esc(i.value)}</span></div>`).join('')}
      ${p.left != null && !res ? `<div class="small muted">남은 기간 ${p.left}주</div>` : ''}</div>
    ${foes.length ? `<h2>라이벌</h2><div class="card">${foes.map((ai) => `<div class="row sb small"><span><span class="dot" style="background:${ai.color};color:${ai.color}"></span> <b>${esc(ai.name)}</b> <span class="muted">${esc(persona(ai).name)}</span></span><span class="num ${ai.rivalry >= RIVALRY_HOT ? 'bad' : 'warnc'}">${Math.round(ai.rivalry)}</span></div>
      <div class="bar thin ${ai.rivalry >= RIVALRY_HOT ? 'bad' : 'warn'}"><i style="width:${Math.min(100, ai.rivalry)}%"></i></div>`).join('')}
      <div class="small muted">노선이 겹치고 가격 전쟁이 붙을수록 라이벌 관계가 뜨거워집니다. ${RIVALRY_HOT} 이상이면 우리 알짜 노선을 노리고, 공격형·확장형은 우리 주식을 사 모으기도 합니다. 지분을 사거나 제휴하면 식습니다.</div></div>` : ''}
    <h2>업계 순위 (주간 승객)</h2><div class="card" style="overflow-x:auto"><table class="tbl"><tr><th>#</th><th>항공사</th><th class="r">승객/주</th><th class="r">노선</th><th class="r">기단</th><th class="r">가치</th></tr>
      ${R.map((r, i) => `<tr class="${r.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td><span class="dot" style="background:${r.color};color:${r.color}"></span> ${esc(r.name)}<div class="small muted row tight">${r.isPlayer ? `우리 회사 ${modelBadge(S.model)} ${allianceBadge(S.alliance?.status === 'member' ? S.alliance.id : null)}` : `${modelBadge(r.model)} ${allianceBadge(r.alliance)}${r.partner ? ' <span class="pill good">제휴</span>' : ''}`}${r.lcc ? ` · 자회사 ${esc(r.lcc)}` : ''}${r.stake ? ` · 지분 ${Math.round(r.stake * 100)}%` : ''}</div></td><td class="r">${int(r.pax)}</td><td class="r">${r.routes}</td><td class="r">${r.fleet}</td><td class="r">${money(r.value)}</td></tr>`).join('')}</table></div>
    <h2>칭호</h2><div class="card"><div class="row sb"><h3>${TITLES[S.titleIdx].name}</h3>${next ? `<span class="small muted">다음: ${next.name} (주간 승객 ${int(next.pax)}명)</span>` : '<span class="pill good">최고 등급</span>'}</div>
      ${next ? `<div class="bar amber"><i style="width:${Math.min(100, (pax / next.pax) * 100).toFixed(1)}%"></i></div>` : ''}</div>
    <h2>미션 ${Object.keys(S.missions).length}/${MISSIONS.length}</h2><div class="card">${MISSIONS.map((m) => `<div class="row sb small"><span>${S.missions[m.id] ? '<span class="check">✓</span>' : '○'} ${esc(m.name)}</span><span class="muted num">${money(m.reward)} · ${m.pts}점</span></div>`).join('')}</div>
    ${career ? `<h2>CEO 경력</h2>${careerCard(career, { compact: true })}
    <details class="adv" ${ui.achOpen ? 'open' : ''} data-ach><summary>업적 ${icon('chevron')}</summary><div class="pad">${achList(career, S)}</div></details>
    <details class="adv" ${ui.hallOpen ? 'open' : ''} data-hall><summary>명예의 전당 ${icon('chevron')}</summary><div class="pad">${hallTable(career, 10)}</div></details>` : ''}
    <h2>업계 소식</h2><div class="card">${S.news.slice(0, 18).map((n) => `<div class="small"><span class="muted num">${yearOf(S, n.w)}.${String(weekOfYear(n.w)).padStart(2, '0')}</span> <span class="${n.kind === 'bad' ? 'bad' : n.kind === 'good' ? 'good' : ''}">${esc(n.msg)}</span></div>`).join('') || '<div class="small muted">아직 소식이 없습니다.</div>'}</div>
    <div class="card"><div class="row sb"><span class="small muted">지금 은퇴하면 현재 점수 ${score(S).toLocaleString()}점으로 명예의 전당에 기록되고 경력 경험치를 받습니다.</span><button class="btn sm" id="retire">${icon('trophy')}은퇴하고 기록 남기기</button></div></div>`;
}

export function bind(root, ctx) {
  const { act, ui } = ctx;
  const bf = $('#boardFire', root);
  if (bf) bf.onchange = () => act((S) => { S.settings.boardFire = bf.checked; });
  $$('[data-mapmode]', root).forEach((b) => (b.onclick = () => ctx.setMapMode(ui.mapMode === 'dom' ? 'normal' : 'dom')));
  $$('[data-focus]', root).forEach((b) => (b.onclick = () => ctx.focus(b.dataset.focus, 1.8)));
  const ach = $('[data-ach]', root);
  if (ach) ach.ontoggle = () => { ui.achOpen = ach.open; };
  const hall = $('[data-hall]', root);
  if (hall) hall.ontoggle = () => { ui.hallOpen = hall.open; };
  const rt = $('#retire', root);
  if (rt) rt.onclick = () => ctx.retire();
}
