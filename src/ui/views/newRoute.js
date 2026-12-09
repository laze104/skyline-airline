// 노선 개설 탭: 도착지, 운수권, 브랜드, 투입 항공기, 출발 시간대, 슬롯, 운임, 예상 실적
import { AIRPORTS, AP } from '../../data/airports.js';
import { T, CLASSES, CLASS_NAME, isFreighter } from '../../data/aircraft.js';
import { refFare, marketDemand, cargoDemand } from '../../core/demand.js';
import { freeSlots } from '../../core/bases.js';
import { maxFreqOn } from '../../core/fleet.js';
import { BANKS } from '../../data/schedule.js';
import { autoBank, bankAllowed, slotNeeds } from '../../core/schedule.js';
import { openRoute, hasRoute, routeOpenFee, defaultFares, MIN_ROUTE_KM } from '../../core/routes.js';
import { previewRoute } from '../../core/network.js';
import { missingRights, rightsStatus, rightsFee, approvalChance, canApply, applyRights } from '../../core/rights.js';
import { dist, money, pct, int, pairKey } from '../../core/util.js';
import { $, $$, esc, setLabel, toggle, modelBadge, brandBadge } from '../dom.js';
import { icon } from '../icons.js';

export function resetDraft(ui, S, b = null) {
  const a = ui.draft.a && S.bases.includes(ui.draft.a) ? ui.draft.a : S.hub;
  ui.draft = { a, b, picks: {}, auto: { on: true, target: S.settings.autoTarget }, fares: null, brand: ui.draft?.brand || 'main', bank: null };
}

/** 투입 후보: 인도·정비가 끝났고, 브랜드가 같고, 항속거리와 운용 시간이 남은 항공기 (조종사 대기 중이어도 배정은 가능) */
function candidates(S, d, brand) {
  return S.fleet.filter((a) => a.deliver === 0 && !(a.down > 0) && (a.brand || 'main') === brand && T[a.type].range >= d && maxFreqOn(S, a.id, d) > 0);
}

export function render({ S, ui }) {
  const D = ui.draft;
  if (!D.a) resetDraft(ui, S, D.b);
  const opts = AIRPORTS.filter((a) => a.code !== D.a).sort((x, y) => x.city.localeCompare(y.city, 'ko'));
  let h = `
    <div class="row" style="align-items:flex-end">
      <label class="f grow">출발 (거점)<select id="dA">${S.bases.map((c) => `<option value="${c}" ${c === D.a ? 'selected' : ''}>${c} ${esc(AP[c].city)}</option>`).join('')}</select></label>
      <label class="f" style="flex:1.4">도착<select id="dB"><option value="">지구본에서 고르거나 선택</option>${opts.map((a) => `<option value="${a.code}" ${a.code === D.b ? 'selected' : ''}>${esc(a.city)} (${a.code})</option>`).join('')}</select></label>
    </div>`;
  if (!D.b) return h + '<div class="empty">지구본에서 도착 공항을 누르거나 위 목록에서 고르세요. 점이 클수록 수요가 큰 도시입니다. 노란 점은 우리 거점입니다.</div>';
  if (hasRoute(S, D.a, D.b)) return h + '<div class="empty">이미 운항 중인 노선입니다. <b>노선</b> 탭에서 항공기와 운임을 조정하세요.</div>';
  const d = dist(AP[D.a], AP[D.b]);
  if (d < MIN_ROUTE_KM) return h + `<div class="empty">두 공항이 너무 가깝습니다 (${Math.round(d)}km). ${MIN_ROUTE_KM}km 이상 떨어진 공항을 고르세요.</div>`;
  const need = missingRights(S, D.a, D.b);
  if (need.length) {
    return h + `<div class="card"><h3>${icon('handshake')} 운수권이 필요합니다</h3>
      <div class="small muted">${need.map(esc).join('·')} 항공 당국의 허가가 있어야 이 노선을 열 수 있습니다. 심사는 4~10주 걸립니다.</div>
      ${need.map((c) => { const st = rightsStatus(S, c); const why = canApply(S, c); const r = S.rights[c];
        return `<div class="row sb"><span><b>${esc(c)}</b> <span class="small muted">${st === 'pending' ? `심사 중 · ${Math.max(0, r.until - S.week)}주 남음` : st === 'denied' ? '거절됨' : '미신청'} · 승인 가능성 ${pct(approvalChance(S, c))}</span></span>
          ${st === 'pending' ? '' : `<button class="btn sm primary" data-rights="${esc(c)}" ${why ? `disabled title="${esc(why)}"` : ''}>신청 ${money(rightsFee(c))}</button>`}</div>`; }).join('')}</div>`;
  }
  const brand = S.lcc && D.brand === 'lcc' ? 'lcc' : 'main';
  if (!D.fares) D.fares = defaultFares(d, S, brand);
  const key = pairKey(D.a, D.b);
  const rivals = S.rivals.flatMap((ai) => ai.routes.filter((rr) => pairKey(rr.a, rr.b) === key).map((rr) => ({ ai, rr })));
  h += `<div class="card"><div class="kv four"><div><small>거리</small><b>${int(d)}km</b></div><div><small>여객 수요/주</small><b>${int(marketDemand(S, AP[D.a], AP[D.b]))}</b></div><div><small>화물/주</small><b>${int(cargoDemand(S, AP[D.a], AP[D.b]))}t</b></div><div><small>Y 기준 운임</small><b>${money(refFare(d))}</b></div></div>
    ${rivals.length ? `<div class="row small"><span class="muted">경쟁:</span>${rivals.map(({ ai, rr }) => `<span class="pill"><span class="dot" style="background:${ai.color};color:${ai.color}"></span>${esc(ai.name)} ${modelBadge(ai.model)} 주${rr.freq}회 ${money(refFare(d) * rr.fareMult.y)}</span>`).join('')}</div>` : '<div class="small good">경쟁사가 없는 노선입니다.</div>'}</div>`;

  if (S.lcc) {
    h += `<div class="card sub"><div class="row sb"><b class="small">운항 브랜드</b><span class="seg" role="group" aria-label="브랜드">${['main', 'lcc'].map((b) => `<button data-dbrand="${b}" aria-pressed="${brand === b}">${esc(b === 'lcc' ? S.lcc.name : S.name)}</button>`).join('')}</span></div>
      <div class="small muted">${brand === 'lcc' ? '저가 자회사: 이코노미 단일석, 낮은 운임과 비용, 빠른 회항. 환승·코드셰어는 하지 않습니다.' : '본사 브랜드로 운항합니다.'}</div></div>`;
  }
  const cand = candidates(S, d, brand);
  const waiting = S.fleet.filter((a) => a.deliver > 0).length;
  if (!cand.length) {
    return h + `<div class="empty"><b>투입할 수 있는 항공기가 없습니다.</b><br>항속거리 ${int(d)}km 이상이고 운용 시간이 남은 항공기가 필요합니다.${waiting ? ` 인도 대기 ${waiting}대.` : ''}</div><button class="btn primary" data-go="market">항공기 시장 열기</button>`;
  }
  const slots = Math.min(freeSlots(S, D.a), freeSlots(S, D.b));
  for (const id of Object.keys(D.picks)) if (!cand.some((a) => a.id === +id)) delete D.picks[id];
  h += `<div class="card"><b class="small">투입 항공기 (여러 기종 혼합 가능)</b>
    ${slots !== Infinity ? `<div class="small muted">거점 게이트 여유: 주 ${slots}편</div>` : ''}
    ${cand.map((a) => { const max = Math.max(1, Math.min(maxFreqOn(S, a.id, d), slots)); const f = D.picks[a.id]; return `<div class="acrow"><label class="inline grow"><input type="checkbox" data-pick="${a.id}" ${f ? 'checked' : ''}> <span><b class="num">${esc(a.reg)}</b> <span class="small muted">${esc(T[a.type].name)} · ${isFreighter(T[a.type]) ? `화물 ${T[a.type].cargo}t` : `F${a.cfg.f}/J${a.cfg.j}/Y${a.cfg.y}`}</span></span></label>
      <span class="row small"><input type="number" data-pf="${a.id}" min="1" max="${max}" value="${f || Math.min(7, max)}" ${f ? '' : 'disabled'} aria-label="주간 왕복 횟수"> / ${max}회</span></div>`; }).join('')}</div>`;

  h += `<div class="card"><label class="inline">${toggle('id="dAuto"', D.auto.on)} 목표 탑승률 자동 유지</label>
    ${D.auto.on ? `<label class="f"><span class="lt"><span>목표 탑승률</span><span class="v">${pct(D.auto.target)}</span></span><input type="range" id="dTarget" min="50" max="100" value="${Math.round(D.auto.target * 100)}"></label>` : ''}
    ${CLASSES.map((c) => { const ref = refFare(d, c); return `<label class="f"><span class="lt"><span>${CLASS_NAME[c]} 시작 운임</span><span class="v">${money(D.fares[c])}</span></span><input type="range" data-df="${c}" min="${Math.round(ref * 0.35)}" max="${Math.round(ref * 3)}" value="${D.fares[c]}"></label>`; }).join('')}</div>`;

  const assign = Object.entries(D.picks).map(([ac, freq]) => ({ ac: +ac, freq }));
  if (!assign.length) return h + '<div class="empty">위에서 투입할 항공기를 하나 이상 고르세요.</div>';
  const freq = assign.reduce((s, x) => s + x.freq, 0);
  const bank = D.bank != null && bankAllowed(D.a, D.b, D.bank) ? D.bank : autoBank(S, D.a, D.b, freq);
  h += `<div class="card sub"><b class="small">${icon('clock')} 출발 시간대</b>
    <span class="seg" role="group" aria-label="출발 시간대">${BANKS.map((b, i) => `<button data-dbank="${i}" aria-pressed="${bank === i}" ${bankAllowed(D.a, D.b, i) ? '' : 'disabled title="야간 통금 공항"'}>${b.name}</button>`).join('')}</span>
    <div class="small muted">거점에서 같은 시간대 노선끼리 환승이 잘 이어집니다. 기본값은 자리가 남는 웨이브입니다.</div></div>`;
  const slotsNeed = slotNeeds(S, D.a, D.b, freq);
  const slotCost = slotsNeed.reduce((s, x) => s + x.cost, 0);
  if (slotsNeed.length) h += `<div class="card sub"><b class="small">혼잡 공항 슬롯</b><div class="small muted">${slotsNeed.map((x) => `${x.code} 주간 슬롯 ${x.need}개 ${money(x.cost)}`).join(' · ')}. 취항할 때 함께 삽니다. 80% 미만으로 8주 넘게 쓰면 남는 슬롯은 회수됩니다.</div></div>`;
  const p = previewRoute(S, { a: D.a, b: D.b, fares: D.fares, assign, brand, bank });
  const fee = routeOpenFee(D.a, D.b);
  h += `<div class="card"><div class="small muted">예상 주간 실적 (환승 수요 제외, 이번 주 유가·평판 기준)</div>
    <div class="kv four"><div><small>탑승률</small><b>${p.cap.y + p.cap.j + p.cap.f ? pct(p.lf) : '-'}</b></div><div><small>화물</small><b>${int(p.cargo.tons * 2)}t</b></div><div><small>수익</small><b>${money(p.rev)}</b></div><div><small>손익</small><b class="${p.profit >= 0 ? 'good' : 'bad'}">${money(p.profit, true)}</b></div></div>
    <table class="tbl">${CLASSES.filter((c) => p.cap[c] > 0).map((c) => `<tr><td>${CLASS_NAME[c]} 좌석/주</td><td class="r">${int(p.cap[c] * 2)} · ${pct(p.pax[c] / p.cap[c])}</td></tr>`).join('')}
    ${p.cargo.rev ? `<tr><td>화물 수익 · 처리비</td><td class="r">${money(p.cargo.rev)} · ${money(p.handling)}</td></tr>` : ''}${p.anc ? `<tr><td>부가 수입 (수하물·좌석 등)</td><td class="r">${money(p.anc)}</td></tr>` : ''}<tr><td>연료</td><td class="r">${money(p.fuel)}</td></tr><tr><td>승무원·정비</td><td class="r">${money(p.crew + p.maint)}</td></tr><tr><td>공항 이용료</td><td class="r">${money(p.fees)}</td></tr><tr><td>서비스·판매</td><td class="r">${money(p.svc)}</td></tr><tr><td>리스·감가상각</td><td class="r">${money(p.own)}</td></tr></table></div>
    <button class="btn primary block" id="dGo" ${S.cash < fee + slotCost ? 'disabled' : ''}>${icon('plane')}취항하기 · ${brandBadge(S, brand)} 개설비 ${money(fee)}${slotCost ? ` + 슬롯 ${money(slotCost)}` : ''}</button>`;
  return h;
}

export function bind(root, ctx) {
  const { ui } = ctx;
  const D = ui.draft;
  $$('[data-go]', root).forEach((b) => (b.onclick = () => ctx.switchTab(b.dataset.go)));
  $$('[data-rights]', root).forEach((b) => (b.onclick = () => ctx.act((S) => applyRights(S, b.dataset.rights))));
  const dA = $('#dA', root);
  if (!dA) return;
  dA.onchange = () => { D.a = dA.value; if (D.b === D.a) D.b = null; D.picks = {}; D.fares = null; ctx.rerender(true); ctx.focus(D.a); };
  $('#dB', root).onchange = (e) => { D.b = e.target.value || null; D.picks = {}; D.fares = null; ctx.rerender(true); if (D.b) ctx.focus(D.b, 2.2); };
  $$('[data-pick]', root).forEach((el) => (el.onchange = () => {
    const n = root.querySelector(`[data-pf="${el.dataset.pick}"]`);
    if (el.checked) D.picks[el.dataset.pick] = +n.value; else delete D.picks[el.dataset.pick];
    ctx.rerender();
  }));
  $$('[data-pf]', root).forEach((el) => (el.onchange = () => {
    const v = Math.max(1, Math.min(+el.max, +el.value || 1));
    if (D.picks[el.dataset.pf]) { D.picks[el.dataset.pf] = v; ctx.rerender(); }
  }));
  const au = $('#dAuto', root);
  if (au) au.onchange = () => { D.auto.on = au.checked; ctx.rerender(); };
  const tg = $('#dTarget', root);
  if (tg) { tg.oninput = () => setLabel(tg, `${tg.value}%`); tg.onchange = () => { D.auto.target = +tg.value / 100; ctx.rerender(); }; }
  $$('[data-df]', root).forEach((el) => {
    el.oninput = () => setLabel(el, money(+el.value));
    el.onchange = () => { D.fares[el.dataset.df] = +el.value; ctx.rerender(); };
  });
  $$('[data-dbrand]', root).forEach((b) => (b.onclick = () => { D.brand = b.dataset.dbrand; D.picks = {}; D.fares = null; ctx.rerender(); }));
  $$('[data-dbank]', root).forEach((b) => (b.onclick = () => { D.bank = +b.dataset.dbank; ctx.rerender(); }));
  const go = $('#dGo', root);
  if (go) go.onclick = () => {
    const assign = Object.entries(D.picks).map(([ac, freq]) => ({ ac: +ac, freq }));
    const r = ctx.act((S) => openRoute(S, { a: D.a, b: D.b, assign, fares: D.fares, auto: D.auto, brand: D.brand, bank: D.bank }));
    if (r) { resetDraft(ui, ctx.S); ui.openRoute = r.id; ctx.switchTab('routes'); }
  };
}
