// 앱 진입점: 상태 보관, 시간 진행, 메뉴·화면 전환(휴대폰은 하단 시트·더보기 메뉴), 저장, CEO 경력(판을 넘어 남는 기록)
import './styles.css';
import { createGame, serialize, deserialize } from './core/state.js';
import { tick } from './core/tick.js';
import { resolveChoice } from './core/choices.js';
import { openBase } from './core/business.js';
import { createGlobe } from './ui/globe.js';
import { renderHud, renderAirportCard } from './ui/hud.js';
import { toast } from './ui/toast.js';
import { showStart, showChoice, showResult, showGameOver, showBoardReport, confirmBox, modalOpen } from './ui/modals.js';
import { newCareer, normalizeCareer, newAchievements, grantAchievements, recordRun, levelOf, LEVELS } from './core/career.js';
import { boardAlerts } from './core/board.js';
import { domBoard, playerAirports, PLAYER } from './core/dominance.js';
import { score } from './core/goals.js';
import { $, $$, esc } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { morph } from './ui/morph.js';
import { swapView } from './ui/anim.js';
import * as routesView from './ui/views/routes.js';
import * as newRouteView from './ui/views/newRoute.js';
import * as fleetView from './ui/views/fleet.js';
import * as marketView from './ui/views/market.js';
import * as fuelView from './ui/views/fuel.js';
import * as businessView from './ui/views/business.js';
import * as investView from './ui/views/invest.js';
import * as rankingView from './ui/views/ranking.js';
import * as financeView from './ui/views/finance.js';
import * as worldView from './ui/views/world.js';

// primary: 휴대폰 하단 탭 바에 바로 보이는 탭 (나머지는 더보기 메뉴)
const TABS = [
  { id: 'routes', label: '노선', title: '운항 노선', icon: 'routes', view: routesView, primary: true },
  { id: 'new', label: '개설', title: '노선 개설', icon: 'plus', view: newRouteView, primary: true },
  { id: 'world', label: '대외', title: '운수권·얼라이언스', icon: 'handshake', view: worldView },
  { id: 'fleet', label: '기단', title: '기단·조종사', icon: 'plane', view: fleetView, primary: true },
  { id: 'market', label: '시장', title: '항공기 시장', icon: 'cart', view: marketView, primary: true },
  { id: 'fuel', label: '연료', title: '연료 시장', icon: 'fuel', view: fuelView },
  { id: 'biz', label: '경영', title: '경영·인력·시설', icon: 'briefcase', view: businessView },
  { id: 'invest', label: '투자', title: '투자·주식·M&A', icon: 'invest', view: investView },
  { id: 'rank', label: '순위', title: '순위·목표', icon: 'trophy', view: rankingView },
  { id: 'fin', label: '재무', title: '재무', icon: 'wallet', view: financeView },
];
const VIEW = Object.fromEntries(TABS.map((t) => [t.id, t]));
const SAVE_KEY = 'skyline-airline-save-v6';
const CAREER_KEY = 'skyline-airline-career-v1';
const WEEK_MS = [0, 2200, 900, 350];

let S = null;
let career = loadCareer();
const ui = { tab: 'routes', selected: null, draft: { a: null, b: null, picks: {}, auto: { on: true, target: 0.85 }, fares: null }, openRoute: null, sheet: 'half', mapMode: 'normal' };
const isMobile = () => matchMedia('(max-width: 760px)').matches;
let globe = null;
let timer = null, speed = 0, dragging = false;

const ctx = {
  get S() { return S; },
  get career() { return career; },
  ui,
  setMapMode,
  retire,
  /** 상태를 바꾸는 모든 동작은 act 를 거친다: 실행 → 알림 → 저장 → 다시 그리기 */
  act(fn) { const r = fn(S); afterChange(); return r; },
  rerender: (globeToo = false) => { render(); if (globeToo) refreshGlobe(); },
  switchTab, focus: (code, alt) => globe && globe.focus(code, alt),
  confirm: confirmBox,
  newGame: () => { try { localStorage.removeItem(SAVE_KEY); } catch {} S = null; setSpeed(0); startScreen(); },
};

/* ---------- 저장 ---------- */
function save() { try { localStorage.setItem(SAVE_KEY, serialize(S)); } catch {} }
function load() { try { const t = localStorage.getItem(SAVE_KEY); return t ? deserialize(t) : null; } catch { return null; } }
function loadCareer() { try { return normalizeCareer(JSON.parse(localStorage.getItem(CAREER_KEY))); } catch { return newCareer(); } }
function saveCareer() { try { localStorage.setItem(CAREER_KEY, JSON.stringify(career)); } catch {} }

/* ---------- CEO 경력: 경험치·업적 반영 ---------- */
function gainXp(xp, why) {
  if (!xp) return;
  const before = levelOf(career.xp);
  career.xp += xp;
  const after = levelOf(career.xp);
  if (why) toast(`${why} · 경력 +${xp.toLocaleString()} XP`, 'good');
  if (after > before) toast(`CEO 경력 레벨 업! Lv ${after} '${LEVELS[after - 1].name}'. 새 게임에서 보상을 쓸 수 있습니다.`, 'good');
}
function careerTick() {
  if (!S) return;
  const pending = S.xpGain || 0;
  S.xpGain = 0;
  const before = levelOf(career.xp);
  const got = newAchievements(career, S);
  const achXp = grantAchievements(career, got);
  for (const a of got.slice(0, 3)) toast(`업적 달성: ${a.name} · +${a.xp} XP`, 'good');
  if (got.length > 3) toast(`업적 ${got.length - 3}개를 더 달성했습니다.`, 'good');
  career.xp -= achXp; // 레벨 업 알림을 한 번에 내기 위해 되돌렸다가 합산
  gainXp(achXp + pending, null);
  if (levelOf(career.xp) === before && pending >= 50) toast(`경력 +${pending.toLocaleString()} XP`, 'good');
  if (got.length || pending) saveCareer();
}
/** 회사가 끝날 때 명예의 전당에 기록 */
function finishRun(kind) {
  const sc = score(S);
  const rec = recordRun(career, S, kind, sc);
  if (rec) { saveCareer(); save(); }
  return rec;
}
function retire() {
  if (!S || S.over) return;
  confirmBox(`${S.name}의 CEO에서 은퇴할까요? 현재 점수 ${score(S).toLocaleString()}점으로 명예의 전당에 기록되고, 이 회사로는 더 플레이할 수 없습니다.`, () => {
    setSpeed(0);
    S.over = true; S.overKind = 'retired';
    const rec = finishRun('retired');
    save();
    showGameOver(S, ctx.newGame, rec, 'retired');
  });
}

/* ---------- 점령 지도 ---------- */
function setMapMode(m) {
  ui.mapMode = m;
  $('#mapBtn').setAttribute('aria-pressed', m === 'dom');
  renderLegend(); refreshGlobe(); render();
}
function renderLegend() {
  const el = $('#mapLegend');
  if (!S || ui.mapMode !== 'dom') { el.hidden = true; return; }
  const name = (id) => (id === PLAYER ? S.name : S.rivals.find((ai) => ai.id === id)?.name || '경쟁사');
  const color = (id) => (id === PLAYER ? S.color : S.rivals.find((ai) => ai.id === id)?.color || '#889');
  el.innerHTML = `<b class="small">공항 점령</b>${domBoard(S).slice(0, 5).map(([id, n]) => `<div class="row sb tiny"><span><span class="dot" style="background:${color(id)};color:${color(id)}"></span> ${id === PLAYER ? `<b>${esc(name(id))}</b>` : esc(name(id))}</span><span class="num">${n}</span></div>`).join('')}
    ${playerAirports(S).length ? '' : '<div class="tiny muted">아직 장악한 공항이 없습니다</div>'}`;
  el.hidden = false;
}

/* ---------- 렌더링 ---------- */
function drainInbox() { while (S.inbox.length) { const n = S.inbox.shift(); toast(n.msg, n.kind); } }
function refreshGlobe() { if (globe && S) globe.refresh(S, ui); }
function render() {
  if (!S) return;
  const v = VIEW[ui.tab].view;
  const body = $('#body');
  morph(body, v.render(ctx));
  v.bind(body, ctx);
  renderBadges();
}
function afterChange() {
  careerTick(); drainInbox(); save(); renderHud(S); render(); refreshGlobe(); renderLegend();
  if (ui.selected) selectAirport(ui.selected, false);
}

/** 메뉴 배지: 신경 써야 할 일이 있는 탭 */
function renderBadges() {
  const n = {
    fleet: S.fleet.filter((a) => a.deliver === 0 && (a.cond ?? 100) < 60).length + S.fleet.filter((a) => a.deliver === 0 && !S.assign.some((x) => x.ac === a.id)).length,
    routes: S.routes.filter((r) => r.last && r.last.profit < 0).length,
    world: Object.values(S.rights).filter((r) => r.status === 'pending').length,
    rank: boardAlerts(S),
  };
  for (const t of TABS) {
    const k = n[t.id] || 0;
    for (const b of $$(`[data-tab="${t.id}"] .badge`)) { b.textContent = k; b.hidden = !k; }
  }
  const hiddenN = TABS.filter((t) => !t.primary).reduce((s, t) => s + (n[t.id] || 0), 0);
  const mb = $('#moreBtn .badge');
  if (mb) { mb.textContent = hiddenN; mb.hidden = !hiddenN; }
}

/* ---------- 휴대폰 하단 시트: 접힘(peek) · 절반(half) · 전체(full) ---------- */
function setSheet(s) {
  ui.sheet = s;
  $('#panel').dataset.sheet = s;
  document.documentElement.dataset.sheet = s;
}
const fullSheetPx = () => $('#rail').getBoundingClientRect().top - $('.hud').getBoundingClientRect().bottom - 6;
function bindSheetDrag() {
  const panel = $('#panel'), head = $('#panelHead');
  let y0 = null, h0 = 0, t0 = 0, moved = false;
  head.addEventListener('pointerdown', (e) => {
    if (!isMobile() || e.target.closest('button')) return;
    y0 = e.clientY; h0 = panel.getBoundingClientRect().height; t0 = performance.now(); moved = false;
    head.setPointerCapture?.(e.pointerId);
  });
  head.addEventListener('pointermove', (e) => {
    if (y0 == null) return;
    const dy = e.clientY - y0;
    if (!moved && Math.abs(dy) < 6) return;
    moved = true;
    panel.classList.add('dragging');
    panel.style.height = `${Math.max(58, Math.min(fullSheetPx(), h0 - dy))}px`;
  });
  const end = (e) => {
    if (y0 == null) return;
    const dy = e.clientY - y0, v = dy / Math.max(1, performance.now() - t0);
    y0 = null;
    const h = panel.getBoundingClientRect().height;
    panel.classList.remove('dragging');
    panel.style.height = '';
    if (!moved) { setSheet(ui.sheet === 'half' ? 'peek' : 'half'); return; }
    const order = ['peek', 'half', 'full'];
    let i = order.indexOf(ui.sheet);
    if (Math.abs(v) > 0.45) i += v < 0 ? 1 : -1; // 빠르게 튕기면 한 단계 이동
    else {
      const snaps = [58, innerHeight * 0.5, fullSheetPx()];
      i = snaps.reduce((best, s, k) => (Math.abs(s - h) < Math.abs(snaps[best] - h) ? k : best), 0);
    }
    setSheet(order[Math.max(0, Math.min(2, i))]);
  };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
}

/* ---------- 휴대폰 더보기 메뉴 ---------- */
function setMore(open) {
  const m = $('#moreSheet');
  m.hidden = !open;
  $('#moreBtn').setAttribute('aria-expanded', open);
}

function moveIndicator() {
  const mobile = isMobile();
  const tab = VIEW[ui.tab];
  const more = $('#moreBtn');
  // 휴대폰에서 더보기 안의 탭을 보고 있으면 더보기 버튼이 그 탭 이름을 띤다
  const inMore = mobile && !tab.primary;
  more.classList.toggle('active', inMore);
  more.querySelector('.ml').textContent = inMore ? tab.label : '더보기';
  more.querySelector('.mi').innerHTML = icon(inMore ? tab.icon : 'grid');
  $$('#moreSheet [data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === ui.tab));
  const btn = inMore ? more : $(`#rail [data-tab="${ui.tab}"]`);
  const ind = $('#railInd');
  if (!btn || !ind) return;
  ind.style.transform = mobile ? `translateX(${btn.offsetLeft - 6}px)` : `translateY(${btn.offsetTop - 6}px)`;
  ind.style.height = mobile ? '' : `${btn.offsetHeight}px`;
  if (mobile) ind.style.width = `${btn.offsetWidth}px`; else ind.style.width = '';
}

function switchTab(t) {
  const from = TABS.findIndex((x) => x.id === ui.tab);
  const to = TABS.findIndex((x) => x.id === t);
  const same = t === ui.tab;
  ui.tab = t;
  $$('#rail [data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === t));
  $('#panel').classList.remove('collapsed');
  $('#reopen')?.setAttribute('hidden', '');
  if (ui.sheet === 'peek') setSheet('half');
  setMore(false);
  moveIndicator();
  $(`#rail [data-tab="${t}"]`)?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
  const body = $('#body');
  const apply = () => {
    $('#panelTitle').textContent = VIEW[t].title;
    body.innerHTML = ''; // 탭이 바뀌면 새로 그린다
    body.scrollTop = 0;
    render(); refreshGlobe();
  };
  if (same || !S) apply(); else swapView(body, to - from, apply);
}

function setCollapsed(c) {
  $('#panel').classList.toggle('collapsed', c);
  const r = $('#reopen');
  if (r) r.hidden = !c;
}

function selectAirport(code, focusIt = false) {
  ui.selected = code;
  if (isMobile() && ui.sheet === 'full') setSheet('half'); // 공항 카드가 보이도록
  renderAirportCard(S, code, {
    onClose: () => { ui.selected = null; renderAirportCard(S, null, {}); refreshGlobe(); },
    onRoute: (from, to) => {
      newRouteView.resetDraft(ui, S, to);
      ui.draft.a = from;
      ui.selected = null; renderAirportCard(S, null, {});
      switchTab('new');
    },
    onBase: (c) => ctx.act((st) => openBase(st, c)),
  });
  if (focusIt) ctx.focus(code, 2.2);
  refreshGlobe();
}

/* ---------- 시간 ---------- */
function setSpeed(s) {
  speed = s;
  [0, 1, 2, 3].forEach((i) => $(`#sp${i}`).setAttribute('aria-pressed', i === s));
  const btn = $(`#sp${s}`);
  $('.speed-glow').style.transform = `translateX(${btn.offsetLeft - 4}px)`;
  clearInterval(timer);
  if (s > 0) timer = setInterval(step, WEEK_MS[s]);
}

function step() {
  if (!S || modalOpen()) return;
  tick(S);
  careerTick(); drainInbox(); save(); renderHud(S); refreshGlobe(); renderLegend();
  const typing = document.activeElement && document.activeElement.matches('select, input[type=number], input[type=text]');
  if (!dragging && !typing && ui.tab !== 'new') render();
  else renderBadges();
  if (S.over) { setSpeed(0); showEnd(); return; }
  if (S.board?.report && !S.board.report.shown) { S.board.report.shown = true; setSpeed(0); save(); showBoardReport(S, afterChange); return; }
  if (S.choice) { setSpeed(0); showChoice(S.choice, (i) => { resolveChoice(S, i); afterChange(); }); return; }
  if (S.scenario.result && !S.scenario.shown) {
    S.scenario.shown = true; setSpeed(0);
    if (S.challenge?.kind === 'weekly' && S.challenge.done) finishRun('weekly'); // 주간 도전은 점수 확정 때 기록
    showResult(S, afterChange); return;
  }
}

function showEnd() {
  const kind = S.overKind || (S.overReason ? 'takeover' : 'bankrupt');
  const rec = finishRun(kind);
  showGameOver(S, ctx.newGame, rec, kind);
}

/* ---------- 시작 ---------- */
function boot(state) {
  S = state;
  ui.draft.a = S.hub; ui.draft.b = null; ui.selected = null; ui.openRoute = null;
  afterChange();
  switchTab('routes');
  ctx.focus(S.hub, 2.1);
  if (S.choice) showChoice(S.choice, (i) => { resolveChoice(S, i); afterChange(); });
}

function startScreen() {
  const saved = load();
  showStart({
    career,
    saved: saved && !saved.over ? saved : null,
    onStart: (o) => boot(createGame(o)),
    onLoad: () => boot(saved),
  });
}

function buildChrome() {
  $$('[data-ico]').forEach((el) => { el.innerHTML = icon(el.dataset.ico); });
  $('#sp0').innerHTML = icon('pause');
  $('#fold').innerHTML = icon('chevron');
  const rail = $('#rail');
  rail.insertAdjacentHTML('beforeend', TABS.map((t) => `<button role="tab" data-tab="${t.id}" ${t.primary ? 'data-primary' : ''} aria-selected="${t.id === ui.tab}" title="${t.title}">${icon(t.icon)}<span>${t.label}</span><span class="badge" hidden></span></button>`).join('')
    + `<button class="more-btn" id="moreBtn" aria-haspopup="menu" aria-expanded="false" title="전체 메뉴"><span class="mi">${icon('grid')}</span><span class="ml">더보기</span><span class="badge" hidden></span></button>`);
  $('#moreSheet').innerHTML = TABS.map((t) => `<button role="menuitem" data-tab="${t.id}" aria-selected="${t.id === ui.tab}">${icon(t.icon)}<span>${t.label}</span><span class="badge" hidden></span></button>`).join('');
  document.body.insertAdjacentHTML('beforeend', `<button class="reopen" id="reopen" hidden title="패널 열기" aria-label="패널 열기">${icon('chevron')}</button>`);
}

function init() {
  buildChrome();
  globe = createGlobe($('#globe'), {
    onAirport: (code) => S && selectAirport(code),
    onRoute: (id) => { ui.openRoute = id; switchTab('routes'); setTimeout(() => $(`#route-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 560); },
  });
  if (!globe) $('#globe').innerHTML = '<div class="empty" style="margin:140px auto;max-width:420px">3D 지구본을 불러오지 못했습니다. 새로고침해 주세요.</div>';
  $$('#rail [data-tab], #moreSheet [data-tab]').forEach((b) => (b.onclick = () => switchTab(b.dataset.tab)));
  $('#moreBtn').onclick = () => setMore($('#moreSheet').hidden);
  addEventListener('pointerdown', (e) => { if (!$('#moreSheet').hidden && !e.target.closest('#moreSheet, #moreBtn')) setMore(false); });
  setSheet(ui.sheet);
  bindSheetDrag();
  $('#fold').onclick = () => {
    if (isMobile()) setSheet(ui.sheet === 'full' ? 'half' : ui.sheet === 'half' ? 'full' : 'half');
    else setCollapsed(!$('#panel').classList.contains('collapsed'));
  };
  $('#reopen').onclick = () => setCollapsed(false);
  $('#mapBtn').onclick = () => S && setMapMode(ui.mapMode === 'dom' ? 'normal' : 'dom');
  [0, 1, 2, 3].forEach((i) => ($(`#sp${i}`).onclick = () => S && !S.over && setSpeed(i)));
  addEventListener('keydown', (e) => {
    if (e.target.matches('input, select') || modalOpen()) return;
    if (e.code === 'Space') { e.preventDefault(); setSpeed(speed ? 0 : 1); }
    const k = +e.key;
    if (k >= 1 && k <= TABS.length && S) switchTab(TABS[k - 1].id);
  });
  addEventListener('pointerdown', (e) => { if (e.target.matches?.('input[type=range]')) dragging = true; });
  addEventListener('pointerup', () => { dragging = false; });
  addEventListener('resize', () => { moveIndicator(); setSpeed(speed); });
  requestAnimationFrame(() => { moveIndicator(); setSpeed(0); });

  // Claude 아티팩트 뷰어의 핫 리로드 훅 (일반 웹에서는 없음)
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ save: S ? serialize(S) : null, career }));
  const start = (data) => {
    if (data?.career) career = normalizeCareer(data.career);
    const st = data?.save ? deserialize(data.save) : null;
    if (st) boot(st); else startScreen();
  };
  if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
}

init();
