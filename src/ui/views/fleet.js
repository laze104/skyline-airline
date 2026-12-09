// 기단 탭: 정시율·운항 차질, 조종사(기종 자격), 항공기별 운용률·기체 상태·정비, 소속 거점·예비기·브랜드, 배정 노선, 좌석 개조, 주문 취소·처분
import { T, CLASS_NAME, configLimits, makeConfig, SPACE, isFreighter, RATING, ratingOf } from '../../data/aircraft.js';
import { utilH } from '../../core/effects.js';
import { acValue, usedHours, dispose, setConfig, RECONFIG_COST, findAc, cancelOrder } from '../../core/fleet.js';
import { activeRatings, pilots, pilotNeed, pilotsPending, hirePilots, trainPilots, releasePilots, hireCost, HIRE_WEEKS, TRAIN_WEEKS, TRAIN_COST, STANDBY_COST } from '../../core/crew.js';
import { setAcBrand } from '../../core/brand.js';
import { findRoute } from '../../core/routes.js';
import { cond, checkCost, startCheck, avgCond, COND_WARN } from '../../core/maintenance.js';
import { acBase, parkingOverflow, setAcBase } from '../../core/bases.js';
import { setSpare } from '../../core/ops.js';
import { money, pct, sum, int } from '../../core/util.js';
import { $, $$, esc, setLabel, toggle, bar, brandBadge } from '../dom.js';
import { icon } from '../icons.js';

const FILTERS = [['all', '전체'], ['idle', '대기'], ['order', '주문'], ['spare', '예비기'], ['care', '정비 필요'], ['crew', '조종사 부족'], ['cargo', '화물기']];
const REASON = { cx: '결항 위기', aog: '고장', check: '정비', crew: '조종사 부족', ground: '운항 정지' };

export function render({ S, ui }) {
  if (!S.fleet.length) {
    return `<div class="empty"><b>보유 항공기가 없습니다.</b><br>항공기 시장에서 첫 항공기를 들여오세요. 처음에는 리스가 자금 부담이 적습니다.</div><button class="btn primary" data-go="market">${icon('cart')}항공기 시장 열기</button>`;
  }
  const active = S.fleet.filter((a) => a.deliver === 0);
  const avgUtil = active.length ? sum(active, (a) => usedHours(S, a.id) / utilH(S, a)) / active.length : 0;
  const ac = avgCond(S);
  const f = ui.fleetFilter || 'all';
  const list = S.fleet.filter((a) => f === 'all'
    || (f === 'idle' && a.deliver === 0 && !S.assign.some((x) => x.ac === a.id))
    || (f === 'spare' && a.spare)
    || (f === 'order' && a.deliver > 0)
    || (f === 'crew' && a.nocrew)
    || (f === 'care' && a.deliver === 0 && cond(a) < S.settings.maintAt + 5)
    || (f === 'cargo' && isFreighter(T[a.type])));
  return `<div class="card hero"><div class="row nowrap">
      <div class="ring" style="--p:${Math.round(avgUtil * 100)}"><b>${pct(avgUtil)}</b></div>
      <div class="grow kv two"><div><small>기단</small><b>${S.fleet.length}대 (소유 ${S.fleet.filter((a) => a.own).length})</b></div><div><small>평균 기체 상태</small><b class="${ac < COND_WARN ? 'bad' : ac < 75 ? 'warnc' : 'good'}">${Math.round(ac)}%</b></div>
      <div><small>평균 운용률</small><b>${pct(avgUtil)}</b></div><div><small>운휴·정비</small><b>${S.fleet.filter((a) => a.down > 0).length}대</b></div></div></div></div>
    ${opsCard(S)}
    ${pilotCard(S, ui)}
    <div class="card sub"><div class="row sb"><label class="inline">${toggle('id="autoMaint"', S.settings.autoMaint)} 자동 정비</label><span class="small muted">상태 <b class="num" id="maintAtV">${S.settings.maintAt}%</b> 아래면 점검</span></div>
      ${S.settings.autoMaint ? `<input type="range" id="maintAt" min="40" max="90" step="5" value="${S.settings.maintAt}" aria-label="자동 정비 기준">` : ''}
      <div class="small muted">비행할수록 기체 상태가 떨어집니다. ${COND_WARN}% 아래로 내려가면 고장이 나고, 품질과 평판이 떨어집니다. 점검은 1주 운휴합니다.</div></div>
    <div class="chips" role="group" aria-label="필터">${FILTERS.map(([k, l]) => `<button class="chip" data-ff="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}</div>
    ${list.length ? list.map((a) => card(S, ui, a)).join('') : '<div class="empty">조건에 맞는 항공기가 없습니다.</div>'}`;
}

/** 정시율과 지난주 운항 차질 */
function opsCard(S) {
  const o = S.ops;
  const spares = S.fleet.filter((a) => a.spare && a.deliver === 0);
  const over = S.bases.filter((c) => parkingOverflow(S, c) > 0);
  const cls = o.otp < 0.8 ? 'bad' : o.otp < 0.88 ? 'warnc' : 'good';
  return `<div class="card"><div class="row sb"><h3>${icon('clock')} 정시 운항</h3><b class="num ${cls}">${pct(o.otp)}</b></div>
    ${o.hist.length > 1 ? `<div class="spark" aria-label="최근 정시율">${o.hist.map((v) => `<i style="height:${Math.max(4, (v - 0.6) / 0.4 * 100)}%"></i>`).join('')}</div>` : ''}
    <div class="kv"><div><small>지난주 지연</small><b>${int(o.delayed)}편</b></div><div><small>결항 위기 → 대체</small><b>${o.cancelled}회 → ${o.covered}회</b></div><div><small>보상·지연 비용</small><b class="${o.comp ? 'bad' : ''}">${money(o.comp + o.delayCost)}</b></div></div>
    ${o.list.length ? `<div class="row small">${o.list.map((x) => `<span class="pill ${x.covered >= x.n ? 'good' : 'bad'}">${x.route} ${REASON[x.reason]} ${x.n}회${x.covered ? ` · 대체 ${x.covered}${x.spare ? ' (예비기)' : ''}` : ''}</span>`).join('')}</div>` : ''}
    <div class="small muted">고장·정비로 묶인 항공기와 가끔 생기는 결항 편은 그 노선 양 끝 거점에 소속된 <b>예비기</b>부터, 없으면 시간이 남는 항공기로 자동 대체합니다. 대체기가 없으면 승객 보상금과 평판 하락이 생깁니다. 예비기가 있는 거점은 지연도 줄어듭니다.
    현재 예비기 ${spares.length}대${spares.length ? ` (${[...new Set(spares.map((a) => acBase(S, a)))].join('·')})` : ''}.${over.length ? ` <span class="bad">주기장 부족: ${over.map((c) => `${c} ${parkingOverflow(S, c)}대`).join(', ')} 원격 주기 중</span>` : ''}</div></div>`;
}

/** 조종사: 기종 자격별 보유·필요 인원, 채용·전환 훈련 */
function pilotCard(S, ui) {
  const rs = activeRatings(S);
  const short = rs.filter((r) => pilots(S, r) + pilotsPending(S, r) < pilotNeed(S, r, HIRE_WEEKS + 1));
  const surplus = rs.filter((r) => pilots(S, r) > pilotNeed(S, r, 999));
  const tr = ui.train || {};
  return `<div class="card"><div class="row sb"><h3>${icon('users')} 조종사 ${short.length ? `<span class="pill bad">부족 ${short.length}</span>` : ''}</h3><label class="inline">${toggle('id="autoPilots"', S.settings.autoPilots)} 자동 채용</label></div>
    <div class="small muted">조종사는 기종 자격(타입 레이팅)이 있어야 그 기종을 몰 수 있습니다. 채용 시장 구직자 <b class="num">${Math.floor(S.pilotPool)}명</b> · 채용 1명 ${money(hireCost(S))} (${HIRE_WEEKS}주) · 전환 훈련 1명 ${money(TRAIN_COST)} (${TRAIN_WEEKS}주) · 남는 조종사는 주 ${money(STANDBY_COST)}씩 대기 급여. 급여를 올리면 지원자가 늘고 이직이 줄어듭니다.</div>
    ${rs.length ? `<table class="tbl"><tr><th>자격</th><th class="r">보유</th><th class="r">필요</th><th class="r">훈련·채용 중</th><th></th></tr>
      ${rs.map((r) => {
        const have = pilots(S, r), need = pilotNeed(S, r, 999), now = pilotNeed(S, r), pend = pilotsPending(S, r);
        const gap = Math.max(0, need - have - pend);
        return `<tr><td>${esc(RATING[r].name)}</td><td class="r ${have < now ? 'bad' : ''}">${have}</td><td class="r">${now}${need > now ? `<span class="muted"> (+${need - now})</span>` : ''}</td><td class="r">${pend || '-'}</td>
          <td class="r">${gap ? `<button class="btn sm" data-hire="${r}" data-n="${gap}">채용 ${gap}</button>` : have > need ? `<button class="btn sm ghost" data-release="${r}" data-n="${have - need}">${have - need}명 내보내기</button>` : '<span class="check">✓</span>'}</td></tr>`;
      }).join('')}</table>` : '<div class="small muted">항공기를 들이면 필요한 조종사가 여기 표시됩니다.</div>'}
    ${surplus.length ? `<div class="row small">전환 훈련 <select id="trFrom">${surplus.map((r) => `<option value="${r}" ${tr.from === r ? 'selected' : ''}>${esc(RATING[r].name)} (남는 ${pilots(S, r) - pilotNeed(S, r, 999)})</option>`).join('')}</select> →
      <select id="trTo">${Object.keys(RATING).map((r) => `<option value="${r}" ${tr.to === r ? 'selected' : ''}>${esc(RATING[r].name)}</option>`).join('')}</select>
      <input type="number" id="trN" min="1" value="${tr.n || 8}" aria-label="인원"><button class="btn sm" id="trGo">훈련</button></div>` : ''}</div>`;
}

function card(S, ui, a) {
  const t = T[a.type];
  const h = usedHours(S, a.id);
  const c = cond(a);
  const routes = S.assign.filter((x) => x.ac === a.id).map((x) => ({ r: findRoute(S, x.route), f: x.freq })).filter((x) => x.r);
  const state = a.deliver > 0 ? `<span class="pill warn">${a.due ? '주문 · ' : ''}인도 ${a.deliver}주</span>`
    : a.grounded ? '<span class="pill bad">운항 정지</span>'
      : a.nocrew ? '<span class="pill bad">조종사 부족</span>'
        : a.down > 0 ? `<span class="pill bad">${a.check ? '정비' : '운휴'} ${a.down}주</span>` : routes.length ? `<span class="pill good">운항 중</span>` : '<span class="pill">대기</span>';
  const uH = utilH(S, a);
  const editing = ui.editCfg === a.id;
  const fr = isFreighter(t);
  return `<div class="card lift" data-key="ac${a.id}"><div class="row sb nowrap"><div class="row nowrap grow"><span class="icobox ${fr ? 'violet' : ''}">${icon(fr ? 'box' : 'plane')}</span><div class="grow"><h3 class="num">${esc(a.reg)} ${brandBadge(S, a.brand || 'main')}</h3><div class="small muted">${esc(t.name)} · ${a.own ? '소유' : '리스'} · 기령 ${(a.age / 52).toFixed(1)}년 · 소속 ${acBase(S, a)} · ${esc(RATING[ratingOf(a.type)]?.name || '')} 자격</div></div></div><div class="row tight">${a.spare ? '<span class="pill cyan">예비기</span>' : ''}${state}</div></div>
    <div class="kv two"><div><small>운용 ${h.toFixed(0)} / ${Math.round(uH)}시간</small>${bar(h / uH, 'amber')}</div><div><small>기체 상태 ${Math.round(c)}%</small>${bar(c / 100, c < COND_WARN ? 'bad' : c < 75 ? 'warn' : 'good')}</div></div>
    <div class="row sb small"><span class="num muted">${fr ? `화물 ${t.cargo}t` : `F${a.cfg.f} · J${a.cfg.j} · Y${a.cfg.y} · 하부 ${t.belly}t`}</span><span class="muted">${a.own ? '가치 ' + money(acValue(a)) : '리스 ' + money(t.lease) + '/월'}</span></div>
    ${routes.length ? `<div class="row small">${routes.map((x) => `<span class="pill amber">${x.r.a}⇄${x.r.b} 주${x.f}회</span>`).join('')}</div>` : ''}
    ${editing ? cfgEditor(a) : ''}
    ${a.due ? `<div class="small muted">인도 때 잔금 ${money(a.due)}를 냅니다.</div>` : ''}
    <div class="row sb small"><label class="inline">${toggle(`data-spare="${a.id}"`, a.spare)} 예비기로 대기</label>
      ${S.bases.length > 1 ? `<label class="inline">소속 거점 <select data-base="${a.id}">${S.bases.map((c) => `<option value="${c}" ${c === acBase(S, a) ? 'selected' : ''}>${c}</option>`).join('')}</select></label>` : ''}
      ${S.lcc ? `<label class="inline">브랜드 <select data-abrand="${a.id}" ${routes.length ? 'disabled title="노선에서 먼저 빼주세요"' : ''}><option value="main" ${(a.brand || 'main') === 'main' ? 'selected' : ''}>${esc(S.code)} 본사</option><option value="lcc" ${a.brand === 'lcc' ? 'selected' : ''}>${esc(S.lcc.code)} 자회사</option></select></label>` : ''}</div>
    <div class="row"><button class="btn sm" data-check="${a.id}" ${a.deliver > 0 || a.down > 0 || c >= 99.5 ? 'disabled' : ''}>${icon('wrench')}정비 ${money(checkCost(a))}</button>
      ${fr ? '' : `<button class="btn sm" data-cfg="${a.id}">${editing ? '닫기' : '좌석 개조'}</button>`}
      ${a.due && a.deliver > 0 ? `<button class="btn sm ghost danger" data-cancel="${a.id}">주문 취소</button>`
    : `<button class="btn sm ghost ${a.own ? '' : 'danger'}" data-dispose="${a.id}" ${routes.length ? 'disabled title="노선에서 먼저 빼주세요"' : ''}>${a.own ? '매각' : '반납'}</button>`}</div></div>`;
}

function cfgEditor(a) {
  const t = T[a.type];
  const lim = configLimits(t);
  return `<div class="card sub unfold"><div class="small muted">좌석 공간 ${t.seats} 단위 · 비즈니스 1석 = ${SPACE.j}, 퍼스트 1석 = ${SPACE.f} 단위. 개조비 ${money(RECONFIG_COST)}</div>
    <label class="f"><span class="lt"><span>${CLASS_NAME.j}</span><span class="v">${a.cfg.j}석</span></span><input type="range" id="cfgJ" min="0" max="${lim.j}" value="${a.cfg.j}"></label>
    ${lim.f ? `<label class="f"><span class="lt"><span>${CLASS_NAME.f}</span><span class="v">${a.cfg.f}석</span></span><input type="range" id="cfgF" min="0" max="${lim.f}" value="${a.cfg.f}"></label>` : '<div class="small muted">퍼스트 클래스는 광동체에만 설치할 수 있습니다.</div>'}
    <div class="row sb"><span class="small" id="cfgSum">이코노미 ${a.cfg.y}석</span><button class="btn sm primary" data-savecfg="${a.id}">개조하기</button></div></div>`;
}

export function bind(root, ctx) {
  const { ui, act } = ctx;
  $$('[data-go]', root).forEach((b) => (b.onclick = () => ctx.switchTab(b.dataset.go)));
  $$('[data-ff]', root).forEach((b) => (b.onclick = () => { ui.fleetFilter = b.dataset.ff; ctx.rerender(); }));
  const am = $('#autoMaint', root);
  if (am) am.onchange = () => act((S) => { S.settings.autoMaint = am.checked; });
  const at = $('#maintAt', root);
  if (at) {
    at.oninput = () => { $('#maintAtV', root).textContent = `${at.value}%`; };
    at.onchange = () => act((S) => { S.settings.maintAt = +at.value; });
  }
  $$('[data-check]', root).forEach((b) => (b.onclick = () => act((S) => startCheck(S, +b.dataset.check))));
  const ap = $('#autoPilots', root);
  if (ap) ap.onchange = () => act((S) => { S.settings.autoPilots = ap.checked; });
  $$('[data-hire]', root).forEach((b) => (b.onclick = () => act((S) => hirePilots(S, b.dataset.hire, +b.dataset.n))));
  $$('[data-release]', root).forEach((b) => (b.onclick = () => ctx.confirm(`${RATING[b.dataset.release].name} 조종사 ${b.dataset.n}명을 내보낼까요? 위로금을 주고 사기가 떨어집니다.`, () => act((S) => releasePilots(S, b.dataset.release, +b.dataset.n)))));
  const trGo = $('#trGo', root);
  if (trGo) {
    const keep = () => { ui.train = { from: $('#trFrom', root).value, to: $('#trTo', root).value, n: +$('#trN', root).value }; };
    ['#trFrom', '#trTo', '#trN'].forEach((s) => ($(s, root).onchange = keep));
    trGo.onclick = () => { keep(); act((S) => trainPilots(S, ui.train.from, ui.train.to, ui.train.n)); };
  }
  $$('[data-abrand]', root).forEach((el) => (el.onchange = () => act((S) => setAcBrand(S, +el.dataset.abrand, el.value))));
  $$('[data-cancel]', root).forEach((b) => (b.onclick = () => ctx.confirm('이 주문을 취소할까요? 계약금은 돌려받지 못합니다.', () => act((S) => cancelOrder(S, +b.dataset.cancel)))));
  $$('[data-spare]', root).forEach((el) => (el.onchange = () => act((S) => setSpare(S, +el.dataset.spare, el.checked))));
  $$('[data-base]', root).forEach((el) => (el.onchange = () => act((S) => setAcBase(S, +el.dataset.base, el.value))));
  $$('[data-cfg]', root).forEach((b) => (b.onclick = () => { ui.editCfg = ui.editCfg === +b.dataset.cfg ? null : +b.dataset.cfg; ctx.rerender(); }));
  $$('[data-dispose]', root).forEach((b) => (b.onclick = () => {
    const a = findAc(ctx.S, +b.dataset.dispose);
    ctx.confirm(`${a.reg}을(를) ${a.own ? '매각' : '반납'}할까요?`, () => act((S) => dispose(S, a.id)));
  }));
  const J = root.querySelector('#cfgJ'), F = root.querySelector('#cfgF');
  const upd = () => {
    const a = findAc(ctx.S, ui.editCfg);
    const c = makeConfig(T[a.type], +J.value, F ? +F.value : 0);
    setLabel(J, `${c.j}석`); if (F) setLabel(F, `${c.f}석`);
    root.querySelector('#cfgSum').textContent = `이코노미 ${c.y}석 · 총 ${c.y + c.j + c.f}석`;
  };
  if (J) { J.oninput = upd; if (F) F.oninput = upd; }
  $$('[data-savecfg]', root).forEach((b) => (b.onclick = () => {
    act((S) => setConfig(S, +b.dataset.savecfg, +J.value, F ? +F.value : 0));
    ui.editCfg = null; ctx.rerender();
  }));
}
