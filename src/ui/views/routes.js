// 노선 탭: 운항 노선 목록과 노선별 종합 관리(기종 배정·출발 시간대·운임·자동 탑승률·화물·광고·브랜드·고객 만족도)
import { AP } from '../../data/airports.js';
import { T, CLASSES, CLASS_NAME, isFreighter } from '../../data/aircraft.js';
import { refFare, refCargoRate } from '../../core/demand.js';
import { findAc, maxFreqOn } from '../../core/fleet.js';
import { routeAssign, routeDist, setAssign, closeRoute, assignableAircraft, findRoute, startPromo, promoCost, setCargoRate } from '../../core/routes.js';
import { freeSlots } from '../../core/bases.js';
import { BANKS, NIGHT_BANK } from '../../data/schedule.js';
import { bankOf, bankAllowed, setBank, isSlotAirport, slotsHeld, freeAirportSlots, slotCost } from '../../core/schedule.js';
import { setRouteBrand, REBRAND_ROUTE } from '../../core/brand.js';
import { baseDepartures } from '../../core/bases.js';
import { cond } from '../../core/maintenance.js';
import { money, pct, int, sum } from '../../core/util.js';
import { $$, esc, setLabel, toggle, bar, modelBadge, brandBadge } from '../dom.js';

/** 고객 만족도 배지 */
const satPill = (r) => { const s = r.sat ?? 60; return `<span class="pill ${s >= 70 ? 'good' : s < 45 ? 'bad' : s < 55 ? 'warn' : ''}" title="고객 만족도">만족 ${Math.round(s)}</span>`; };
import { icon } from '../icons.js';

const SORTS = { profit: (a, b) => (b.last?.profit ?? 0) - (a.last?.profit ?? 0), lf: (a, b) => (b.last?.lf ?? 0) - (a.last?.lf ?? 0), new: (a, b) => b.id - a.id };

export function render({ S, ui }) {
  if (!S.routes.length) {
    return `<div class="card hero"><div class="row nowrap"><span class="icobox">${icon('plane')}</span><div><h3>첫 취항을 준비하세요</h3><div class="small muted">세 단계면 하늘길이 열립니다.</div></div></div>
      <div class="small" style="line-height:1.8">1. <b>시장</b>에서 항공기를 들여오세요. 리스는 몇 주, 신조 주문은 제조사 대기열에 따라 몇 달, 중고는 1주 뒤 인도됩니다. 조종사는 자동으로 채용됩니다.<br>
      2. 지구본에서 공항을 누르거나 <b>개설</b> 탭에서 노선을 만드세요.<br>
      3. 상단 재생 버튼으로 시간을 흐르게 하면 매주 실적이 정산됩니다.</div>
      <div class="row"><button class="btn primary sm" data-go="market">${icon('cart')}항공기 시장</button><button class="btn sm" data-go="new">${icon('plus')}노선 개설</button></div></div>`;
  }
  const tot = sum(S.routes, (r) => r.last?.profit ?? 0);
  const routes = [...S.routes].sort(SORTS[ui.routeSort] || SORTS.profit);
  const pos = S.routes.filter((r) => (r.last?.profit ?? 0) >= 0).length;
  return `<div class="card hero"><div class="kv"><div><small>노선 합계 손익/주</small><b class="${tot >= 0 ? 'good' : 'bad'}">${money(tot, true)}</b></div><div><small>흑자 노선</small><b>${pos} / ${S.routes.length}</b></div><div><small>주간 화물</small><b>${int(S.summary?.cargoT ?? 0)}t</b></div></div></div>
    <div class="chips" role="group" aria-label="정렬">${[['profit', '손익순'], ['lf', '탑승률순'], ['new', '최신순']].map(([k, l]) => `<button class="chip" data-sort="${k}" aria-pressed="${(ui.routeSort || 'profit') === k}">${l}</button>`).join('')}</div>
    ${routes.map((r) => card(S, ui, r)).join('')}`;
}

function card(S, ui, r) {
  const L = r.last;
  const open = ui.openRoute === r.id;
  const paxWeek = L ? sum(CLASSES, (c) => (L.pax[c] + L.xfer[c]) * 2) : 0;
  const xfer = L ? sum(CLASSES, (c) => L.xfer[c] * 2) : 0;
  const lfCls = !L ? '' : L.lf > 0.95 ? 'warn' : L.lf < 0.55 ? 'bad' : 'good';
  const head = `<div class="row sb nowrap"><div class="grow"><h3 class="num">${r.a} <span class="muted">⇄</span> ${r.b} ${brandBadge(S, r.brand || 'main')}</h3>
      <div class="small muted">${esc(AP[r.a].city)} – ${esc(AP[r.b].city)} · ${int(routeDist(r))}km · 주 ${L ? L.freq : '-'}회</div></div>
      <span class="pill ${!L || L.profit >= 0 ? 'good' : 'bad'}">${L ? money(L.profit, true) : '첫 주 대기'}</span></div>
    <div class="row small">${satPill(r)}<span class="pill">${BANKS[bankOf(r)].short} 출발</span>${L && L.denied ? `<span class="pill bad">탑승 거절 ${int(L.denied)}</span>` : ''}${r.auto.on ? `<span class="pill cyan">자동 ${pct(r.auto.target)}</span>` : ''}${r.promo > 0 ? `<span class="pill amber">광고 ${r.promo}주</span>` : ''}${L && L.cargo.cap > 0 ? `<span class="pill">${icon('box')}화물 ${int(L.cargo.tons * 2)}t</span>` : ''}</div>
    ${bar(L ? L.lf : 0, lfCls)}
    <div class="kv four"><div><small>탑승률</small><b>${L && L.cap.y + L.cap.j + L.cap.f ? pct(L.lf) : '-'}</b></div><div><small>승객/주</small><b>${int(paxWeek)}</b></div><div><small>환승객</small><b>${int(xfer)}</b></div><div><small>놓친 수요</small><b>${L ? int(L.spill * 2) : '-'}</b></div></div>
    ${L && L.rivals.length ? `<div class="row small">${L.rivals.map((x) => `<span class="pill ${x.partner ? 'good' : ''}"><span class="dot" style="background:${x.color};color:${x.color}"></span>${x.code} ${x.model ? modelBadge(x.model) : ''} 주${x.freq}회 ${money(x.fareY)}${x.partner ? ' · 제휴' : ''}</span>`).join('')}</div>` : ''}
    <div class="row"><button class="btn sm ${open ? 'primary' : ''}" data-toggle="${r.id}" aria-expanded="${open}">${open ? '접기' : '관리'}</button><button class="btn sm ghost" data-focus="${r.a}" data-focus2="${r.b}">${icon('globe')}지구본</button></div>`;
  return `<div class="card lift ${open ? 'open' : ''}" id="route-${r.id}">${head}${open ? `<div class="${ui.justOpened === r.id ? 'unfold' : ''}" style="display:flex;flex-direction:column;gap:10px">${detail(S, r)}</div>` : ''}</div>`;
}

function detail(S, r) {
  const L = r.last;
  const d = routeDist(r);
  const slots = Math.min(freeSlots(S, r.a), freeSlots(S, r.b));
  const slotAps = [r.a, r.b].filter(isSlotAirport);
  const rows = routeAssign(S, r).map((as) => {
    const a = findAc(S, as.ac);
    const max = Math.min(maxFreqOn(S, a.id, d, r.id), as.freq + slots);
    const st = a.deliver > 0 ? `<span class="pill warn">인도 대기</span>` : a.grounded ? '<span class="pill bad">운항 정지</span>' : a.nocrew ? '<span class="pill bad">조종사 부족</span>'
      : a.down > 0 ? `<span class="pill bad">${a.check ? '정비' : '운휴'} ${a.down}주</span>` : cond(a) < 60 ? `<span class="pill bad">상태 ${Math.round(cond(a))}</span>` : '';
    return `<div class="acrow"><div class="grow"><b class="num">${esc(a.reg)}</b> <span class="small muted">${esc(T[a.type].name)} · ${isFreighter(T[a.type]) ? `화물 ${T[a.type].cargo}t` : `F${a.cfg.f}/J${a.cfg.j}/Y${a.cfg.y}`}</span> ${st}</div>
      <div class="stepper"><button class="btn icon sm" data-dec="${a.id}" aria-label="감편">−</button><b>${as.freq}</b><button class="btn icon sm" data-inc="${a.id}" ${as.freq >= max ? 'disabled' : ''} aria-label="증편">+</button><button class="btn icon sm danger" data-unassign="${a.id}" aria-label="빼기">✕</button></div></div>`;
  }).join('');
  const cand = assignableAircraft(S, r);
  const classes = CLASSES.filter((c) => !L || L.cap[c] > 0);
  const hasPax = !L || L.cap.y + L.cap.j + L.cap.f > 0;
  const C = L?.cargo;
  const pc = promoCost(r);
  return `<div class="card sub">
      <div class="row sb"><b class="small">투입 항공기 (기종 혼합 가능)</b><span class="small muted">주 왕복 · 게이트 여유 ${slots === Infinity ? '∞' : slots}</span></div>
      ${slotAps.length ? `<div class="small muted">슬롯 공항 ${slotAps.map((c) => `${c} 보유 ${slotsHeld(S, c)} · 사용 ${baseDepartures(S, c)} (여유 ${freeAirportSlots(S, c)}, 추가 1개 ${money(slotCost(c))})`).join(' / ')}. 증편하면 모자란 슬롯을 자동으로 삽니다.</div>` : ''}
      ${rows || '<div class="small muted">배정된 항공기가 없습니다.</div>'}
      ${cand.length ? `<div class="row nowrap"><select id="addAc-${r.id}" class="grow">${cand.map((a) => `<option value="${a.id}">${esc(a.reg)} · ${esc(T[a.type].name)} · 남은 주 ${maxFreqOn(S, a.id, d)}회</option>`).join('')}</select><button class="btn sm" data-addac="${r.id}">추가</button></div>` : '<div class="small muted">추가로 투입할 수 있는 항공기가 없습니다 (항속거리·남은 운용 시간 기준).</div>'}
    </div>
    <div class="card sub"><div class="row sb"><b class="small">${icon('clock')} 출발 시간대</b><span class="small muted">같은 시간대 노선끼리 환승이 잘 이어집니다</span></div>
      <span class="seg" role="group" aria-label="출발 시간대">${BANKS.map((b, i) => `<button data-bank="${r.id}:${i}" aria-pressed="${bankOf(r) === i}" ${bankAllowed(r.a, r.b, i) ? '' : 'disabled title="야간 통금 공항"'}>${b.name}</button>`).join('')}</span>
      <div class="small muted">아침·저녁 출발은 인기가 많고(매력도 +5%, +4%), 낮은 조금 덜하고, 심야는 싸게 팔아야 합니다. 한 시간대에 편이 몰리면 허브가 붐벼 환승 연결이 끊깁니다.${!bankAllowed(r.a, r.b, NIGHT_BANK) ? ' 이 노선은 통금 공항이라 심야편을 띄울 수 없습니다.' : ''}</div></div>
    <div class="card sub"><div class="row sb"><b class="small">고객 만족도</b>${satPill(r)}</div>
      ${bar((r.sat ?? 60) / 100, (r.sat ?? 60) < 45 ? 'bad' : (r.sat ?? 60) < 60 ? 'warn' : 'good')}
      <div class="small muted">기내 서비스, 좌석 쾌적성, 라운지, 혼잡도, 정시성, 탑승 거절, 운임 가성비로 정해집니다. 만족도가 높으면 입소문으로 매력도가 오르고 회사 평판도 좋아집니다.</div></div>
    ${S.lcc ? `<div class="card sub"><div class="row sb"><b class="small">브랜드</b><span class="seg" role="group" aria-label="브랜드">${['main', 'lcc'].map((b) => `<button data-rbrand="${r.id}:${b}" aria-pressed="${(r.brand || 'main') === b}">${esc(b === 'lcc' ? S.lcc.name : S.name)}</button>`).join('')}</span></div>
      <div class="small muted">브랜드를 바꾸면 ${money(REBRAND_ROUTE)}이 들고, 다른 브랜드 항공기는 빠지며 운임이 새 브랜드 기본값이 됩니다.</div></div>` : ''}
    ${hasPax ? `<div class="card sub">
      <div class="row sb"><label class="inline">${toggle(`data-auto="${r.id}"`, r.auto.on)} 목표 탑승률 자동 유지</label>${r.auto.on ? `<span class="pill cyan num">${pct(r.auto.target)}</span>` : ''}</div>
      ${r.auto.on ? `<label class="f"><span class="lt"><span>목표 탑승률</span><span class="v">${pct(r.auto.target)}</span></span><input type="range" data-target="${r.id}" min="50" max="100" value="${Math.round(r.auto.target * 100)}"></label>` : ''}
      <table class="tbl"><tr><th>등급</th><th class="r">좌석/주</th><th class="r">탑승률</th><th class="r">운임</th></tr>
      ${classes.map((c) => `<tr><td>${CLASS_NAME[c]}</td><td class="r">${L ? int(L.cap[c] * 2) : '-'}</td><td class="r">${L && L.lfc[c] != null ? pct(L.lfc[c]) : '-'}</td><td class="r">${money(r.fares[c])}</td></tr>`).join('')}</table>
      ${r.auto.on ? '' : classes.map((c) => { const ref = refFare(d, c); return `<label class="f"><span class="lt"><span>${CLASS_NAME[c]} 운임</span><span class="v">${money(r.fares[c])} (기준 ${money(ref)})</span></span><input type="range" data-fare="${r.id}:${c}" min="${Math.round(ref * 0.35)}" max="${Math.round(ref * 3)}" value="${r.fares[c]}"></label>`; }).join('')}
    </div>` : ''}
    <div class="card sub"><div class="row sb"><b class="small">${icon('box')} 화물</b>${C ? `<span class="small muted num">${int(C.tons * 2)} / ${int(C.cap * 2)}t · ${C.lf != null ? pct(C.lf) : '-'}</span>` : ''}</div>
      ${C && C.cap > 0 ? bar(C.lf || 0, 'amber') : '<div class="small muted">여객기 하부 화물칸이나 화물기를 투입하면 화물을 싣습니다.</div>'}
      <label class="f"><span class="lt"><span>화물 운임 (톤당)</span><span class="v">${money(refCargoRate(d) * (r.cargoRate ?? 1))} · 기준 ×${(r.cargoRate ?? 1).toFixed(2)}</span></span><input type="range" data-crate="${r.id}" min="50" max="200" value="${Math.round((r.cargoRate ?? 1) * 100)}"></label>
      ${C ? `<div class="small muted">화물 수입 ${money(C.rev)} · 처리비 ${money(C.handling)} · 시장 몫 ${int(C.dem * 2)}t</div>` : ''}</div>
    <div class="card sub"><div class="row sb"><div><b class="small">노선 광고</b><div class="small muted">8주 동안 이 노선 매력도 +12%</div></div>
      <button class="btn sm" data-promo="${r.id}" ${r.promo > 0 || S.cash < pc ? 'disabled' : ''}>${r.promo > 0 ? `진행 중 ${r.promo}주` : `집행 ${money(pc)}`}</button></div></div>
    ${L ? `<table class="tbl"><tr><td>여객 수익 (직항 ${money(L.localRev)} + 환승 ${money(L.xferRev)})</td><td class="r">${money(L.paxRev)}</td></tr>
      ${L.rmGain ? `<tr><td class="muted">　그중 수익 관리 효과</td><td class="r good">${money(L.rmGain, true)}</td></tr>` : ''}${L.noshowRev ? `<tr><td class="muted">　그중 노쇼 위약금</td><td class="r">${money(L.noshowRev)}</td></tr>` : ''}${L.anc ? `<tr><td>부가 수입</td><td class="r">${money(L.anc)}</td></tr>` : ''}
      ${L.deniedCost ? `<tr><td>탑승 거절 보상 (${int(L.denied)}명)</td><td class="r bad">${money(-L.deniedCost)}</td></tr>` : ''}
      ${L.cargo.rev ? `<tr><td>화물 수익</td><td class="r">${money(L.cargo.rev)}</td></tr>` : ''}
      <tr><td>연료</td><td class="r">${money(-L.fuel)}</td></tr><tr><td>승무원</td><td class="r">${money(-L.crew)}</td></tr>
      <tr><td>정비</td><td class="r">${money(-L.maint)}</td></tr><tr><td>공항 이용료</td><td class="r">${money(-L.fees)}</td></tr>
      <tr><td>기내 서비스·판매 수수료</td><td class="r">${money(-L.svc)}</td></tr>${L.handling ? `<tr><td>화물 처리비</td><td class="r">${money(-L.handling)}</td></tr>` : ''}
      <tr><td>리스·감가상각 (운용 시간 비례)</td><td class="r">${money(-L.own)}</td></tr>
      <tr class="total"><td>손익</td><td class="r ${L.profit >= 0 ? 'good' : 'bad'}">${money(L.profit, true)}</td></tr></table>` : ''}
    <div class="row end"><button class="btn sm danger ghost" data-close="${r.id}">단항</button></div>`;
}

export function bind(root, ctx) {
  const { act, ui } = ctx;
  ui.justOpened = null;
  const route = (id) => findRoute(ctx.S, +id);
  $$('[data-go]', root).forEach((b) => (b.onclick = () => ctx.switchTab(b.dataset.go)));
  $$('[data-sort]', root).forEach((b) => (b.onclick = () => { ui.routeSort = b.dataset.sort; ctx.rerender(); }));
  $$('[data-toggle]', root).forEach((b) => (b.onclick = () => {
    const id = +b.dataset.toggle;
    ui.openRoute = ui.openRoute === id ? null : id;
    ui.justOpened = ui.openRoute;
    ctx.rerender(true);
  }));
  $$('[data-focus]', root).forEach((b) => (b.onclick = () => ctx.focus(b.dataset.focus, 2.2)));
  const rid = () => ui.openRoute;
  const freqOf = (acId) => ctx.S.assign.find((x) => x.route === rid() && x.ac === acId)?.freq ?? 0;
  $$('[data-inc]', root).forEach((b) => (b.onclick = () => act((S) => setAssign(S, rid(), +b.dataset.inc, freqOf(+b.dataset.inc) + 1))));
  $$('[data-dec]', root).forEach((b) => (b.onclick = () => act((S) => setAssign(S, rid(), +b.dataset.dec, Math.max(1, freqOf(+b.dataset.dec) - 1)))));
  $$('[data-unassign]', root).forEach((b) => (b.onclick = () => act((S) => setAssign(S, rid(), +b.dataset.unassign, 0))));
  $$('[data-addac]', root).forEach((b) => (b.onclick = () => {
    const sel = root.querySelector(`#addAc-${b.dataset.addac}`);
    act((S) => setAssign(S, +b.dataset.addac, +sel.value, 7));
  }));
  $$('[data-auto]', root).forEach((el) => (el.onchange = () => act(() => { route(el.dataset.auto).auto.on = el.checked; })));
  $$('[data-target]', root).forEach((el) => {
    el.oninput = () => setLabel(el, `${el.value}%`);
    el.onchange = () => act(() => { route(el.dataset.target).auto.target = +el.value / 100; });
  });
  $$('[data-fare]', root).forEach((el) => {
    const [id, c] = el.dataset.fare.split(':');
    el.oninput = () => setLabel(el, money(+el.value));
    el.onchange = () => act(() => { route(id).fares[c] = +el.value; });
  });
  $$('[data-crate]', root).forEach((el) => {
    const r = route(el.dataset.crate);
    el.oninput = () => setLabel(el, `${money(refCargoRate(routeDist(r)) * (+el.value / 100))} · 기준 ×${(+el.value / 100).toFixed(2)}`);
    el.onchange = () => act((S) => setCargoRate(S, r.id, +el.value / 100));
  });
  $$('[data-promo]', root).forEach((b) => (b.onclick = () => act((S) => startPromo(S, +b.dataset.promo))));
  $$('[data-bank]', root).forEach((b) => (b.onclick = () => { const [id, k] = b.dataset.bank.split(':'); act((S) => setBank(S, +id, +k)); }));
  $$('[data-rbrand]', root).forEach((b) => (b.onclick = () => {
    const [id, br] = b.dataset.rbrand.split(':');
    const r = route(id);
    if ((r.brand || 'main') === br) return;
    ctx.confirm(`${r.a} ⇄ ${r.b} 노선을 ${br === 'lcc' ? ctx.S.lcc.name : ctx.S.name} 브랜드로 옮길까요? ${money(REBRAND_ROUTE)}이 듭니다.`, () => act((S) => setRouteBrand(S, r.id, br)));
  }));
  $$('[data-close]', root).forEach((b) => (b.onclick = () => {
    const r = route(b.dataset.close);
    ctx.confirm(`${r.a} ⇄ ${r.b} 노선을 단항할까요? 개설비는 돌려받지 못합니다.`, () => act((S) => closeRoute(S, r.id)));
  }));
}
