// 모달: 시작 화면(경력·게임 방식·시나리오·난이도·특성), 선택 이벤트, 이사회 분기 평가, 시나리오 결과, 회사 종료, 확인 창
import { AP, AIRPORTS, START_HUBS } from '../data/airports.js';
import { SCENARIOS } from '../data/scenarios.js';
import { MODIFIERS, MOD, MOD_CONFLICT, CHALLENGE_KINDS, WEEKLY_WEEKS } from '../data/challenges.js';
import { weekKey, weeklySetup, randomSetup, modBonus } from '../core/challenge.js';
import { levelInfo, liveries, perkSlots, ANY_HUB_LEVEL, ACHIEVEMENTS, PERK_SCORE_COST } from '../core/career.js';
import { careerCard, hallTable, achList, perkChips } from './career.js';
import { DIFFICULTIES, DIFFICULTY_KEYS, makeDifficulty } from '../data/difficulty.js';
import { MODEL, MODEL_KEYS } from '../data/rivals.js';
import { START_ERAS, DEFAULT_START_YEAR } from '../data/era.js';
import { dateLabel, money } from '../core/util.js';
import { score } from '../core/goals.js';
import { $, $$, esc } from './dom.js';
import { icon } from './icons.js';

const root = () => document.getElementById('modal');
let closeTimer = 0, closing = false;

function open(html, cls = '') {
  const m = root();
  clearTimeout(closeTimer);
  closing = false;
  m.classList.remove('out');
  m.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  m.hidden = false;
  return m;
}
export const closeModal = () => {
  const m = root();
  closing = true;
  m.classList.add('out');
  closeTimer = setTimeout(() => { m.hidden = true; m.innerHTML = ''; m.classList.remove('out'); closing = false; }, 220);
};
export const modalOpen = () => !root().hidden && !closing;

export function confirmBox(msg, yes) {
  const m = open(`<div style="line-height:1.6">${esc(msg)}</div><div class="row end"><button class="btn" id="cNo">취소</button><button class="btn primary" id="cYes">확인</button></div>`);
  $('#cNo', m).onclick = closeModal;
  $('#cYes', m).onclick = () => { closeModal(); yes(); };
}

const STARS = { easy: 1, normal: 2, hard: 3, expert: 4 };
const sortedHubs = () => [...AIRPORTS].sort((a, b) => a.city.localeCompare(b.city, 'ko')).map((a) => a.code);

/**
 * 시작 화면. onStart({name, code, hub, color, scenario, model, startYear, diff, challenge, perks, seed})
 * career: CEO 경력 (레벨에 따라 특성·도장 색·허브 선택지가 열린다)
 */
export function showStart({ saved, career, onStart, onLoad }) {
  const L = levelInfo(career);
  const colors = liveries(L.level);
  const hubs = L.level >= ANY_HUB_LEVEL ? sortedHubs() : START_HUBS;
  const slots = perkSlots(L.level);
  const wk = weekKey();
  const weekly = weeklySetup(wk);
  let scenario = 'free', color = colors[0], preset = 'normal', model = 'fsc', startYear = DEFAULT_START_YEAR;
  let mode = 'normal', mods = [], perks = [], seed = null, randomHub = null;
  let diff = makeDifficulty('normal');
  const sliders = () => DIFFICULTY_KEYS.map((k) => `<label class="f"><span class="lt"><span>${esc(k.label)}</span><span class="v" data-dv="${k.key}">${k.fmt(diff[k.key])}</span></span>
      <input type="range" data-dk="${k.key}" min="${k.min}" max="${k.max}" step="${k.step}" value="${diff[k.key]}"></label>`).join('');
  const hubOpts = (list) => list.map((c) => `<option value="${c}">${esc(AP[c].city)} (${c})</option>`).join('');
  const weeklyBest = career.weekly[wk];
  const m = open(`
    <div class="board">GATE 01 · NEW CARRIER</div>
    <h1 class="title-hero">하늘길을<br>설계하세요</h1>
    <div class="muted" style="line-height:1.65">실제 이용객·환승객 통계를 반영한 공항 87곳과 기종 32종(화물기 포함)으로 노선망을 키우고, 전 세계 실제 항공사들과 승객·화물을 두고 다투세요. 이사회의 분기 목표를 채우고, 공항을 하나씩 점령하고, 판이 끝나도 남는 CEO 경력을 쌓으세요.</div>
    <h2>CEO 경력</h2>
    ${careerCard(career)}
    <details class="adv"><summary>명예의 전당 ${icon('chevron')}</summary><div class="pad">${hallTable(career)}</div></details>
    <details class="adv"><summary>업적 ${Object.keys(career.ach).length}/${ACHIEVEMENTS.length} ${icon('chevron')}</summary><div class="pad">${achList(career)}</div></details>
    <h2>게임 방식</h2>
    <div class="diffs modes" role="group" aria-label="게임 방식">${CHALLENGE_KINDS.map((k) => `<button data-mode="${k.id}" aria-pressed="${k.id === mode}"><span class="stars">${k.id === 'weekly' ? esc(wk) : k.id === 'random' ? '🎲' : '✈'}</span><b>${esc(k.name)}</b><small>${esc(k.desc)}</small></button>`).join('')}</div>
    <div class="card" id="weeklyBox" hidden>
      <div class="row sb"><b>이번 주 도전 · ${esc(wk)}</b>${weeklyBest ? `<span class="pill amber">내 최고 ${weeklyBest.toLocaleString()}점</span>` : '<span class="pill">첫 도전</span>'}</div>
      <div class="small">${esc(AP[weekly.hub].city)}(${weekly.hub}) 허브 · ${weekly.startYear}년 · ${esc(MODEL[weekly.model].name)} · 보통 난이도 · ${WEEKLY_WEEKS}주</div>
      <div class="row tight">${weekly.mods.map((id) => `<span class="pill warn">${esc(MOD[id].name)}</span>`).join('')}</div>
      <div class="tiny muted">이번 주에는 누가 몇 번 도전해도 같은 허브·연도·경쟁사·사건으로 시작합니다. 3년이 지나면 점수가 확정돼 명예의 전당에 남습니다.</div>
    </div>
    <div data-sec="mods"><h2>변형 규칙 <span class="tiny muted" id="multTxt"></span></h2>
      <div class="modgrid" role="group" aria-label="변형 규칙">${MODIFIERS.map((x) => `<button class="chip mod" data-mod="${x.id}" aria-pressed="false" title="${esc(x.desc)}"><b>${esc(x.name)}</b><small>${esc(x.desc)}</small><span class="tiny num">+${Math.round(x.bonus * 100)}%</span></button>`).join('')}</div>
      <div class="row" id="rerollRow" hidden><button class="btn sm" id="reroll">🎲 다시 뽑기</button><span class="small muted" id="randTxt"></span></div></div>
    <div data-sec="setup">
    <h2>시작 연도</h2>
    <div class="scen" role="group" aria-label="시작 연도">${START_ERAS.map((e) => `<button data-era="${e.year}" aria-pressed="${e.year === startYear}"><span class="tag">${e.year}</span><b>${esc(e.name.split(' · ')[1] || e.name)}</b><small>${esc(e.desc)}</small></button>`).join('')}</div>
    <div data-sec="scen"><h2>시나리오</h2>
    <div class="scen" role="group" aria-label="시나리오">${SCENARIOS.map((s) => `<button data-scen="${s.id}" aria-pressed="${s.id === scenario}"><span class="tag">${esc(s.tag)}</span><b>${esc(s.name)}</b><small>${esc(s.desc)}</small></button>`).join('')}</div></div>
    <div data-sec="diff"><h2>난이도</h2>
    <div class="diffs" role="group" aria-label="난이도">${Object.entries(DIFFICULTIES).map(([k, d]) => `<button data-diff="${k}" aria-pressed="${k === preset}"><span class="stars">${'★'.repeat(STARS[k])}${'☆'.repeat(4 - STARS[k])}</span><b>${esc(d.name)}</b><small>${esc(d.desc)}</small></button>`).join('')}
      <button data-diff="custom" aria-pressed="false"><span class="stars">✎</span><b>사용자 지정</b><small>아래 세부 조정 값 그대로</small></button></div>
    <details class="adv" id="adv"><summary>세부 조정 ${icon('chevron')}</summary><div class="grid" id="dGrid">${sliders()}</div></details></div>
    <h2>사업 유형</h2>
    <div class="models" role="group" aria-label="사업 유형">${MODEL_KEYS.map((k) => `<button data-model="${k}" aria-pressed="${k === model}"><span class="mbadge m-${k}">${MODEL[k].label}</span><b>${esc(MODEL[k].name)}</b><small>${esc(MODEL[k].desc)}</small></button>`).join('')}</div>
    </div>
    <h2>시작 특성 <span class="tiny muted">${slots ? `${slots}개까지 · 하나당 점수 -${Math.round(PERK_SCORE_COST * 100)}%` : 'CEO 경력 Lv 2부터 열립니다'}</span></h2>
    <div class="perkgrid" role="group" aria-label="시작 특성">${perkChips(L.level, perks)}</div>
    <h2>항공사</h2>
    <div class="row">
      <label class="f grow">항공사 이름<input type="text" id="stName" value="스카이라인 항공" maxlength="20"></label>
      <label class="f" style="width:110px">영문 약칭<input type="text" id="stCode" value="SK" maxlength="2"></label>
    </div>
    <label class="f" data-sec="hub">본사 허브 공항${L.level >= ANY_HUB_LEVEL ? ' <span class="tiny muted">(경력 보상: 모든 공항)</span>' : ''}<select id="stHub">${hubOpts(hubs)}</select></label>
    <div class="f small muted">도장 색상<div class="swatches" role="group" aria-label="도장 색상">${colors.map((c) => `<button style="background:${c}" data-color="${c}" aria-pressed="${c === color}" aria-label="색상 ${c}"></button>`).join('')}</div></div>
    <div class="tiny muted">경쟁사 이름은 실제 항공사에서 빌렸고(로고·상표 미사용), 게임 속 노선망과 실적은 모두 시뮬레이션입니다.</div>
    <div class="row end">${saved ? `<button class="btn" id="stLoad">이어하기 · ${esc(saved.name)} ${dateLabel(saved.week, saved.startYear)}</button>` : ''}<button class="btn primary" id="stGo">${icon('plane')}운항 시작</button></div>`, 'wide');

  const press = (sel, b) => $$(sel, m).forEach((x) => x.setAttribute('aria-pressed', x === b));
  const pressVal = (attr, v) => $$(`[${attr}]`, m).forEach((x) => x.setAttribute('aria-pressed', x.getAttribute(attr) === String(v)));
  const sec = (k, show) => $$(`[data-sec="${k}"]`, m).forEach((el) => { el.hidden = !show; });
  const hubSel = $('#stHub', m);
  if ([...hubSel.options].some((o) => o.value === 'ICN')) hubSel.value = 'ICN';
  const setHub = (code) => {
    if (![...hubSel.options].some((o) => o.value === code)) hubSel.insertAdjacentHTML('afterbegin', hubOpts([code]));
    hubSel.value = code;
  };
  const conflict = (id) => MOD_CONFLICT.some((p) => p.includes(id) && p.some((x) => x !== id && mods.includes(x)));
  const syncMods = () => {
    $$('[data-mod]', m).forEach((b) => { b.setAttribute('aria-pressed', mods.includes(b.dataset.mod)); b.disabled = mode === 'random' ? false : !mods.includes(b.dataset.mod) && conflict(b.dataset.mod); });
    const mult = (1 + modBonus(mods)) * (1 - PERK_SCORE_COST * perks.length);
    $('#multTxt', m).textContent = `점수 배율 ×${mult.toFixed(2)}`;
  };
  const syncPerks = () => $$('[data-perk]', m).forEach((b) => b.setAttribute('aria-pressed', perks.includes(b.dataset.perk)));
  const applySetup = (st) => {
    startYear = st.startYear; model = st.model; mods = [...st.mods]; seed = st.seed; randomHub = st.hub;
    pressVal('data-era', startYear); pressVal('data-model', model); setHub(st.hub);
    $('#randTxt', m).textContent = `${AP[st.hub].city}(${st.hub}) · ${st.startYear}년 · ${MODEL[st.model].name}`;
    syncMods();
  };
  const setMode = (k) => {
    mode = k;
    pressVal('data-mode', k);
    $('#weeklyBox', m).hidden = k !== 'weekly';
    sec('mods', k !== 'weekly'); sec('setup', k !== 'weekly'); sec('hub', k !== 'weekly');
    sec('scen', k === 'normal'); sec('diff', k !== 'weekly');
    $('#rerollRow', m).hidden = k !== 'random';
    if (k === 'random') applySetup(randomSetup());
    if (k === 'normal') { seed = null; randomHub = null; }
    if (k !== 'normal') { scenario = 'free'; pressVal('data-scen', 'free'); }
    syncMods();
  };
  $$('[data-mode]', m).forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  $('#reroll', m).onclick = () => applySetup(randomSetup());
  $$('[data-mod]', m).forEach((b) => (b.onclick = () => {
    const id = b.dataset.mod;
    mods = mods.includes(id) ? mods.filter((x) => x !== id) : [...mods, id];
    if (mode === 'random') mods = mods.filter((x) => x === id || !MOD_CONFLICT.some((p) => p.includes(x) && p.includes(id) && x !== id));
    syncMods();
  }));
  $$('[data-perk]', m).forEach((b) => (b.onclick = () => {
    const id = b.dataset.perk;
    if (perks.includes(id)) perks = perks.filter((x) => x !== id);
    else if (slots) perks = [...perks, id].slice(-slots);
    syncPerks(); syncMods();
  }));
  $$('[data-scen]', m).forEach((b) => (b.onclick = () => { scenario = b.dataset.scen; press('[data-scen]', b); }));
  $$('[data-color]', m).forEach((b) => (b.onclick = () => { color = b.dataset.color; press('[data-color]', b); }));
  $$('[data-model]', m).forEach((b) => (b.onclick = () => { model = b.dataset.model; press('[data-model]', b); }));
  $$('[data-era]', m).forEach((b) => (b.onclick = () => { startYear = +b.dataset.era; press('[data-era]', b); }));
  const syncSliders = () => {
    for (const k of DIFFICULTY_KEYS) {
      const el = $(`[data-dk="${k.key}"]`, m);
      el.value = diff[k.key];
      $(`[data-dv="${k.key}"]`, m).textContent = k.fmt(diff[k.key]);
    }
  };
  $$('[data-diff]', m).forEach((b) => (b.onclick = () => {
    press('[data-diff]', b);
    preset = b.dataset.diff;
    if (preset === 'custom') { $('#adv', m).open = true; return; }
    diff = makeDifficulty(preset);
    syncSliders();
  }));
  $$('[data-dk]', m).forEach((el) => (el.oninput = () => {
    const k = DIFFICULTY_KEYS.find((x) => x.key === el.dataset.dk);
    diff[k.key] = +el.value;
    $(`[data-dv="${k.key}"]`, m).textContent = k.fmt(+el.value);
    preset = 'custom';
    press('[data-diff]', $('[data-diff="custom"]', m));
  }));
  syncMods();
  $('#stGo', m).onclick = () => {
    const name = $('#stName', m).value.trim() || '스카이라인 항공';
    const code = ($('#stCode', m).value.replace(/[^A-Za-z]/g, '').toUpperCase() || 'SK').padEnd(2, 'X');
    closeModal();
    if (mode === 'weekly') {
      onStart({ name, code, color, hub: weekly.hub, scenario: 'free', model: weekly.model, startYear: weekly.startYear, seed: weekly.seed,
        diff: makeDifficulty('normal'), challenge: { kind: 'weekly', mods: weekly.mods, key: wk }, perks });
      return;
    }
    const hub = hubSel.value;
    onStart({ name, code, hub, color, scenario, model, startYear, diff: { ...diff, preset }, perks,
      ...(mode === 'random' && seed != null && hub === randomHub ? { seed } : {}), challenge: { kind: mode, mods } });
  };
  const l = $('#stLoad', m);
  if (l) l.onclick = () => { closeModal(); onLoad(); };
}

const BOARD = { history: 'BREAKING · 항공 속보', tender: 'HOSTILE BID · 경영권 위협' };

export function showChoice(choice, onPick) {
  const m = open(`<div class="board">${BOARD[choice.id] || 'OPS ALERT · 결정 필요'}</div><h1>${esc(choice.title)}</h1><div style="line-height:1.65">${esc(choice.text)}</div>
    <div style="display:flex;flex-direction:column;gap:8px">${choice.options.map((o, i) => `<button class="option" data-opt="${i}"><b>${esc(o.label)}</b><small>${esc(o.desc)}</small></button>`).join('')}</div>`);
  $$('[data-opt]', m).forEach((b) => (b.onclick = () => { closeModal(); onPick(+b.dataset.opt); }));
}

/** 이사회 분기 평가 */
export function showBoardReport(S, onClose) {
  const r = S.board.report;
  const up = r.to >= r.from;
  const m = open(`<div class="board">QUARTERLY REVIEW · 이사회 ${r.q}분기 평가</div>
    <h1>${r.perfect ? '이사회가 박수를 보냅니다' : r.met ? `목표 ${r.met}개 달성` : '이사회가 실망했습니다'}</h1>
    <div class="card">${r.results.map((x) => `<div class="row sb small"><span>${x.ok ? '<span class="check">✓</span>' : x.near ? '<span class="warnc">△</span>' : '<span class="bad">✕</span>'} ${esc(x.label)}</span><span class="num">${esc(x.value)}</span></div>`).join('')}</div>
    <div class="kv"><div><small>이사회 신임</small><b class="${up ? 'good' : 'bad'}">${Math.round(r.from)} → ${Math.round(r.to)}</b></div><div><small>성과 보너스</small><b>${money(r.bonus)}</b></div><div><small>다음 분기</small><b>목표 3개</b></div></div>
    <div class="bar ${r.to < 25 ? 'bad' : r.to < 50 ? 'warn' : 'good'}"><i style="width:${r.to}%"></i></div>
    <div class="small muted">${r.to < 25 && S.settings.boardFire !== false ? '신임이 바닥나면 해임됩니다. 목표의 80% 이상을 채우면(△) 벌점이 절반입니다.' : '새 분기 목표는 순위 탭에서 볼 수 있습니다.'}</div>
    <div class="row end"><button class="btn primary" id="brOk">다음 분기로</button></div>`);
  $('#brOk', m).onclick = () => { closeModal(); onClose(); };
}

export function showResult(S, onClose) {
  const r = S.scenario.result;
  const m = open(`<div class="board">${r.result === 'win' ? 'MISSION COMPLETE' : 'MISSION FAILED'}</div><h1>${esc(r.msg)}</h1>
    <div class="muted">${dateLabel(r.week, S.startYear)} · 최종 점수 <b class="amberc">${r.score.toLocaleString()}점</b></div>
    <div class="small muted">계속 플레이할 수 있습니다. 이후로는 자유 경영으로 이어집니다.</div>
    <div class="row end"><button class="btn primary" id="rOk">계속 운항</button></div>`);
  $('#rOk', m).onclick = () => { closeModal(); onClose(); };
}

const END = {
  bankrupt: { board: 'AOG · GROUNDED', title: '파산했습니다', tail: '운항을 멈췄습니다' },
  takeover: { board: 'AOG · GROUNDED', title: '경영권을 잃었습니다', tail: '새 주인에게 넘어갔습니다' },
  fired: { board: 'BOARD · DISMISSED', title: 'CEO에서 해임됐습니다', tail: '새 CEO를 맞았습니다' },
  retired: { board: 'FINAL APPROACH · 은퇴', title: '박수 속에 은퇴합니다', tail: '후임에게 넘겨졌습니다' },
};

/** 회사가 끝났을 때 (파산·경영권 상실·해임·은퇴). rec: 명예의 전당 기록 결과 */
export function showGameOver(S, onNew, rec = null, kind = 'bankrupt') {
  const best = Math.max(...S.history.map((h) => h.cash), 0);
  const E = END[kind] || END.bankrupt;
  const m = open(`<div class="board">${E.board}</div><h1>${E.title}</h1>
    ${S.overReason && kind !== 'retired' ? `<div style="line-height:1.6">${esc(S.overReason)}</div>` : ''}
    <div class="muted" style="line-height:1.6">${esc(S.name)}은(는) ${dateLabel(S.week, S.startYear)}에 ${E.tail}. 최고 현금 ${money(best)}, 노선 ${S.routes.length}개, 기단 ${S.fleet.length}대.</div>
    <div class="kv"><div><small>최종 점수</small><b class="amberc">${score(S).toLocaleString()}</b></div><div><small>명예의 전당</small><b>${rec && rec.rank ? `${rec.rank}위` : '-'}</b></div><div><small>경력 경험치</small><b>${rec ? `+${rec.xp.toLocaleString()}` : '-'}</b></div></div>
    <div class="row end"><button class="btn primary" id="goNew">새 항공사 세우기</button></div>`);
  $('#goNew', m).onclick = () => { closeModal(); onNew(); };
}
