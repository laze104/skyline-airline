// 경영 탭: 사업 유형, 저가 자회사, 서비스 투자, 수익 관리·오버부킹, 인력(급여·사기), 거점 시설(게이트·주기장·라운지·격납고·웨이브), 슬롯, 자금 조달, 진행 중인 이슈, 설정
import { AP } from '../../data/airports.js';
import { T } from '../../data/aircraft.js';
import { UPGRADES, buyUpgrade, serviceDown, creditLimit, borrow, repay, baseCost, changeModel, modelChangeBlocker, modelChangeCost } from '../../core/business.js';
import { MODEL, MODEL_KEYS } from '../../data/rivals.js';
import { ROLES, PAY_MIN, PAY_MAX, setPay, moraleTarget } from '../../core/staff.js';
import { baseDepartures, baseSlots, buyGate, gateCost, upgradeLounge, loungeCost, LOUNGE_MAX, buildHangar, hangarCost, GATE_SLOTS, buyStand, standCost, basedAt, REMOTE_PARKING } from '../../core/bases.js';
import { baseInfo } from '../../core/effects.js';
import { BANKS, CURFEW } from '../../data/schedule.js';
import { bankLoads, bankCap, isSlotAirport, slotsHeld, slotCost, buySlots, sellSlots, SLOT_USE_MIN } from '../../core/schedule.js';
import { buyRm, rmCost, RM_MAX, setOverbook, OVERBOOK_MAX, avgSat } from '../../core/service.js';
import { NO_SHOW, DENIED_COST, RM_YIELD } from '../../core/network.js';
import { lccBlocker, foundLcc, absorbLcc, LCC_SETUP, LCC_WEEKLY } from '../../core/brand.js';
import { weeklyInterest, yearOf } from '../../core/era.js';
import { LIVERIES } from '../../data/scenarios.js';
import { money, pct, int } from '../../core/util.js';
import { $, $$, esc, setLabel, bar, levels, toggle, modelBadge } from '../dom.js';
import { icon } from '../icons.js';

export function render({ S, ui }) {
  const u = S.up;
  const items = [
    { k: 'serviceUp', ico: 'star', title: '기내 서비스 등급', lv: [u.service, 5], desc: '등급이 오르면 상품 매력도와 평판이 오르지만 승객 1인당 비용이 늘어납니다.', btn: u.service < 5 ? `올리기 ${money(UPGRADES.serviceUp.cost(S))}` : '최고 등급', down: u.service > 1 },
    { k: 'maint', ico: 'wrench', title: '자체 정비 센터', lv: [u.maint, 3], desc: '단계마다 정비비 12% 절감.', btn: u.maint < 3 ? `증설 ${money(UPGRADES.maint.cost(S))}` : '최대' },
    { k: 'ffp', ico: 'users', title: '마일리지 프로그램', lv: [u.ffp, 1], desc: '전 노선 매력도 +8%, 평판 상승. 운영비 주 $120K.', btn: u.ffp ? '운영 중' : `출시 ${money(35e6)}` },
    { k: 'marketing', ico: 'trend', title: '브랜드 광고', lv: null, desc: u.marketing > 0 ? `진행 중 · ${u.marketing}주 남음` : '12주 동안 평판이 빠르게 오릅니다. 노선별 광고는 노선 관리에서.', btn: `집행 ${money(4e6)}` },
  ];
  const lim = creditLimit(S);
  const m = S.mods;
  const st = S.staff;
  const mt = moraleTarget(S);
  const issues = [
    ...S.demandEvents.map((e) => ({ label: e.label, good: e.mult >= 1, left: `${e.weeks}주` })),
    m.strike > 0 && { label: '파업 (좌석 공급 50%)', good: false, left: `${m.strike}주` },
    m.discount && { label: `${T[m.discount.type].name} 신조 15% 할인`, good: true, left: `${m.discount.until - S.week}주` },
    m.subsidy && { label: `${m.subsidy.code} 노선 보조금 ${m.subsidy.active ? '지급 중' : '대기 (노선 개설 필요)'}`, good: true, left: m.subsidy.active ? `${m.subsidy.weeks}주` : `기한 ${m.subsidy.deadline - S.week}주` },
    m.crewMult > 1 && { label: `승무원 비용 +${Math.round((m.crewMult - 1) * 100)}% (노조 협상)`, good: false, left: '영구' },
    ...Object.keys(m.airportBoost).map((c) => ({ label: `${c} 황금 시간대 슬롯`, good: true, left: '영구' })),
    u.wifi && { label: '기내 와이파이', good: true, left: '영구' },
    ...S.groundings.map((g) => ({ label: `${g.label} 운항 정지`, good: false, left: `${g.until - S.week}주` })),
    m.rateAdd && S.week < m.rateAdd.until && { label: `대출 금리 +${(m.rateAdd.add * 100).toFixed(1)}%p`, good: false, left: `${m.rateAdd.until - S.week}주` },
    m.costCut && S.week < m.costCut.until && { label: `구조조정 운영비 ${Math.round((1 - m.costCut.mult) * 100)}% 절감`, good: true, left: `${m.costCut.until - S.week}주` },
    m.corporate && { label: `법인 출장 계약 (비즈니스 수요 +${Math.round((m.corporate.mult - 1) * 100)}%)`, good: true, left: `${m.corporate.until - S.week}주` },
    m.govLoan > 0 && { label: `정부 긴급 대출 ${money(m.govLoan)} (연 1%, 증자 불가)`, good: false, left: '상환 시까지' },
  ].filter(Boolean);
  const moraleCls = st.morale < 35 ? 'bad' : st.morale < 55 ? 'warn' : 'good';
  const pmod = MODEL[S.model];
  const strat = `<h2>사업 유형</h2><div class="card"><div class="row sb"><h3>${modelBadge(S.model)} ${esc(pmod.name)}</h3><span class="small muted">부가 수입 $${pmod.ancillary}/명 · 운용 ${Math.round(pmod.util * 98)}시간/주</span></div>
      <div class="small muted">${esc(pmod.desc)}</div>
      <div class="row">${MODEL_KEYS.filter((k) => k !== S.model).map((k) => { const why = modelChangeBlocker(S, k); return `<button class="btn sm" data-model="${k}" ${why ? `disabled title="${esc(why)}"` : ''}>${MODEL[k].label}로 전환</button>`; }).join('')}
        <span class="tiny muted">전환 비용 ${money(modelChangeCost(S))} · 평판 -5 · 26주에 한 번</span></div></div>`;
  return `${strat}${lccCard(S, ui)}<h2>경영 투자</h2>
    ${items.map((i) => `<div class="card"><div class="row nowrap"><span class="icobox">${icon(i.ico)}</span><div class="grow"><div class="row sb"><h3>${i.title}</h3>${i.lv ? levels(i.lv[0], i.lv[1]) : ''}</div><div class="small muted">${i.desc}</div></div></div>
      <div class="row"><button class="btn sm primary" data-up="${i.k}" ${UPGRADES[i.k].can(S) && S.cash >= UPGRADES[i.k].cost(S) ? '' : 'disabled'}>${i.btn}</button>${i.down ? '<button class="btn sm ghost" data-svcdown>등급 내리기</button>' : ''}</div></div>`).join('')}
    ${rmCard(S)}
    <h2>인력</h2>
    <div class="card"><div class="row nowrap"><div class="ring" style="--p:${Math.round(st.morale)};--c:var(--${moraleCls === 'warn' ? 'warn' : moraleCls})"><b>${Math.round(st.morale)}</b></div>
      <div class="grow"><h3>직원 사기</h3><div class="small muted">목표 ${Math.round(mt)} 쪽으로 움직입니다. 급여·훈련원·실적이 영향을 줍니다. 35 아래면 파업 위험, 낮을수록 서비스 품질이 떨어집니다.</div></div></div>
      ${Object.entries(ROLES).map(([k, name]) => `<label class="f"><span class="lt"><span>${name} 급여</span><span class="v">${Math.round(st[k] * 100)}%</span></span><input type="range" data-pay="${k}" min="${PAY_MIN * 100}" max="${PAY_MAX * 100}" step="5" value="${Math.round(st[k] * 100)}"></label>`).join('')}
      <div class="small muted">조종사·객실 급여는 승무원 비용에, 객실 급여는 서비스 품질에, 정비사 급여는 정비비와 기체 마모 속도에 영향을 줍니다.</div></div>
    <h2>거점 시설</h2>
    ${S.bases.map((c) => baseCard(S, c)).join('')}
    <div class="small muted">지구본에서 공항을 누르면 새 거점을 열 수 있습니다 (예: 인천 ${money(baseCost('ICN'))}). 거점마다 운영비 주 $70K. 거점을 거치는 노선끼리 환승객이 생깁니다.</div>
    ${slotCard(S)}
    <h2>자금 조달</h2><div class="card"><div class="kv"><div><small>대출 잔액</small><b>${money(S.debt)}</b></div><div><small>한도</small><b>${money(lim)}</b></div><div><small>이자/주</small><b>${money(weeklyInterest(S))}</b></div></div>
      ${bar(lim ? S.debt / lim : 0, S.debt > lim * 0.8 ? 'bad' : 'amber')}
      <div class="row"><button class="btn sm" data-borrow="10" ${S.debt + 10e6 > lim ? 'disabled' : ''}>$10M 대출</button><button class="btn sm" data-borrow="50" ${S.debt + 50e6 > lim ? 'disabled' : ''}>$50M 대출</button>
      <button class="btn sm" data-repay="10" ${S.debt <= 0 || S.cash <= 0 ? 'disabled' : ''}>$10M 상환</button><button class="btn sm" data-repay="1000" ${S.debt <= 0 || S.cash <= 0 ? 'disabled' : ''}>최대 상환</button></div>
      <div class="small muted">한도는 기본 $60M에 소유 항공기 가치의 60%가 더해집니다. 주식 발행은 투자 탭에서.</div></div>
    <h2>자동 운임 기본값</h2><div class="card"><label class="f"><span class="lt"><span>새 노선의 목표 탑승률</span><span class="v">${pct(S.settings.autoTarget)}</span></span><input type="range" id="autoT" min="50" max="100" value="${Math.round(S.settings.autoTarget * 100)}"></label>
      <div class="row"><button class="btn sm" id="autoAll">모든 노선에 적용하고 자동 켜기</button></div>
      <div class="small muted">목표를 높이면 좌석을 꽉 채우는 대신 운임이 내려가고, 낮추면 빈 좌석이 늘어도 운임이 오릅니다.</div></div>
    ${issues.length ? `<h2>진행 중인 이슈</h2><div class="card">${issues.map((e) => `<div class="row sb small"><span>${esc(e.label)}</span><span class="pill ${e.good ? 'good' : 'bad'}">${e.left}</span></div>`).join('')}</div>` : ''}
    <h2>설정</h2><div class="card"><div class="row sb"><label class="inline">${toggle('id="toggleRivals"', S.settings.showRivals)} 지구본에 경쟁사 노선 보기</label></div>
      <div class="small muted">난이도: ${esc(diffName(S.diff))} · 경쟁사 ${S.rivals.length}곳 · 파산 유예 ${S.diff.bankrupt}주</div>
      <div class="row"><button class="btn sm danger ghost" id="newGame">새 게임</button></div></div>`;
}

const diffName = (d) => ({ easy: '쉬움', normal: '보통', hard: '어려움', expert: '전문가' }[d.preset] || '사용자 지정');

/** 저가 자회사 브랜드 */
function lccCard(S, ui) {
  if (!S.lcc) {
    const why = lccBlocker(S);
    if ((S.model || 'fsc') === 'lcc') return '';
    const f = ui.lccForm || { name: `${S.name.replace(/항공$/, '').trim()} 에어`, code: `${S.code[0]}J`, color: LIVERIES.find((c) => c !== S.color) || '#22c55e' };
    ui.lccForm = f;
    return `<h2>저가 자회사</h2><div class="card"><div class="row nowrap"><span class="icobox good">${icon('plane')}</span><div class="grow"><h3>저가 항공 자회사 세우기</h3>
      <div class="small muted">본사와 따로 LCC로 운영하는 브랜드입니다 (예: 대한항공의 진에어). 단거리 관광 노선을 싸게 팔아 경쟁 LCC를 막고, 본사는 프리미엄을 지킵니다. 설립 ${money(LCC_SETUP)}, 운영비 주 ${money(LCC_WEEKLY)}.</div></div></div>
      <div class="row"><label class="f grow">이름<input type="text" id="lccName" value="${esc(f.name)}" maxlength="24"></label><label class="f" style="width:90px">약칭<input type="text" id="lccCode" value="${esc(f.code)}" maxlength="3"></label></div>
      <div class="swatches" role="group" aria-label="자회사 색상">${LIVERIES.map((c) => `<button style="background:${c}" data-lcolor="${c}" aria-pressed="${c === f.color}" aria-label="색상 ${c}"></button>`).join('')}</div>
      <div class="row"><button class="btn sm primary" id="lccGo" ${why ? `disabled title="${esc(why)}"` : ''}>설립 · ${money(LCC_SETUP)}</button>${why ? `<span class="small muted">${esc(why)}</span>` : ''}</div></div>`;
  }
  const L = S.lcc;
  const rs = S.routes.filter((r) => r.brand === 'lcc');
  const ac = S.fleet.filter((a) => a.brand === 'lcc');
  const prof = rs.reduce((s, r) => s + (r.last?.profit ?? 0), 0);
  return `<h2>저가 자회사</h2><div class="card"><div class="row sb nowrap"><div class="row nowrap"><span class="tail-mini" style="background:${L.color}">${esc(L.code)}</span><div><h3>${esc(L.name)}</h3><div class="small muted">${modelBadge('lcc')} ${yearOf(S)}년 · 운영비 주 ${money(LCC_WEEKLY)}</div></div></div><span class="pill ${prof >= 0 ? 'good' : 'bad'}">${money(prof, true)}/주</span></div>
    <div class="kv four"><div><small>노선</small><b>${rs.length}개</b></div><div><small>항공기</small><b>${ac.length}대</b></div><div><small>평판</small><b>${Math.round(L.rep)}/100</b></div><div><small>만족도</small><b>${Math.round(avgSat(S, 'lcc'))}</b></div></div>
    <div class="small muted">함대 탭에서 항공기 브랜드를 바꾸고, 노선 관리에서 노선을 자회사로 옮기거나, 개설 탭에서 자회사 이름으로 취항하세요. 자회사는 이코노미 단일석·빠른 회항·부가 수입으로 운영하고 환승·코드셰어는 하지 않습니다.</div>
    <div class="row"><button class="btn sm ghost danger" id="lccAbsorb">본사로 흡수</button></div></div>`;
}

/** 수익 관리·오버부킹 */
function rmCard(S) {
  const lv = S.up.rm || 0;
  const ob = S.settings.overbook ?? 0;
  const lw = S.lastWeek;
  return `<h2>수익 관리</h2><div class="card"><div class="row nowrap"><span class="icobox cyan">${icon('trend')}</span><div class="grow"><div class="row sb"><h3>수익 관리 시스템</h3>${levels(lv, RM_MAX)}</div>
      <div class="small muted">좌석이 잘 팔리는 노선에서 싼 운임 등급을 일찍 닫고 비싼 등급을 남겨 팝니다. 단계마다 탑승률 높은 노선의 여객 수입 +${Math.round(RM_YIELD * 100)}%.</div></div></div>
    <div class="row"><button class="btn sm primary" id="rmUp" ${lv >= RM_MAX || S.cash < rmCost(lv) ? 'disabled' : ''}>${lv >= RM_MAX ? '최고 단계' : `${lv ? '고도화' : '도입'} · ${money(rmCost(lv))}`}</button>${lw?.rmGain ? `<span class="small good">지난주 효과 ${money(lw.rmGain, true)}</span>` : ''}</div>
    <label class="f"><span class="lt"><span>오버부킹 (좌석보다 더 파는 비율)</span><span class="v">${pct(ob)}</span></span><input type="range" id="overbook" min="0" max="${OVERBOOK_MAX * 100}" step="1" value="${Math.round(ob * 100)}"></label>
    <div class="small muted">예약 승객의 약 ${Math.round(NO_SHOW * 100)}%는 나타나지 않습니다 (운임 절반은 위약금으로 남음). 조금 더 팔면 빈 좌석이 줄지만, 너무 많이 팔면 탑승 거절 1명당 ${money(DENIED_COST)} 보상과 평판·만족도 하락이 생깁니다.
      ${lw ? ` 지난주 탑승 거절 <b class="${lw.denied ? 'bad' : ''}">${int(lw.denied || 0)}명</b>, 노쇼 위약금 ${money(lw.noshowRev || 0)}. 평균 고객 만족도 <b>${Math.round(avgSat(S))}</b>.` : ''}</div></div>`;
}

/** 슬롯 조정 공항 보유 슬롯 */
function slotCard(S) {
  const held = Object.keys(S.slots).filter((c) => slotsHeld(S, c) > 0);
  if (!held.length) return '';
  return `<h2>혼잡 공항 슬롯</h2><div class="card"><div class="small muted">슬롯 조정 공항은 주간 출발 편수만큼 슬롯이 있어야 합니다. ${Math.round(SLOT_USE_MIN * 100)}% 미만으로 8주 넘게 쓰면 남는 슬롯을 공항이 회수합니다. 남는 슬롯은 70% 값에 팔 수 있습니다.</div>
    ${held.map((c) => { const h = slotsHeld(S, c), u = baseDepartures(S, c); return `<div class="acrow"><div class="grow"><b class="num">${c}</b> <span class="small muted">${esc(AP[c].city)} · 사용 ${u}/${h}${S.slotIdle[c] ? ` · <span class="bad">저사용 ${S.slotIdle[c]}주</span>` : ''}</span>${bar(h ? u / h : 0, u < h * SLOT_USE_MIN ? 'warn' : 'good')}</div>
      <div class="row tight"><button class="btn sm" data-slotbuy="${c}" ${S.cash < slotCost(c) * 7 ? 'disabled' : ''}>+7 · ${money(slotCost(c) * 7)}</button>${h > u ? `<button class="btn sm ghost" data-slotsell="${c}">남는 ${h - u}개 매각</button>` : ''}</div></div>`; }).join('')}</div>`;
}

function baseCard(S, c) {
  const b = baseInfo(S, c);
  const dep = baseDepartures(S, c);
  const slots = baseSlots(S, c);
  const gc = gateCost(c), lc = loungeCost(c, b.lounge + 1), hc = hangarCost(c), sc = standCost(c);
  const parked = basedAt(S, c).length, stands = b.stands || 0;
  return `<div class="card" data-key="base${c}"><div class="row sb nowrap"><div class="row nowrap"><span class="icobox cyan">${icon('building')}</span><div><h3>${c} ${esc(AP[c].city)}</h3><div class="small muted">${c === S.hub ? '본사 허브' : '거점'} · 게이트 ${b.gates}개</div></div></div>
      <div class="row tight"><span class="pill ${dep >= slots ? 'bad' : dep > slots * 0.85 ? 'warn' : ''}">출발 ${dep}/${slots}</span><span class="pill ${parked > stands ? 'bad' : ''}">주기 ${parked}/${stands}</span></div></div>
    ${bar(slots ? dep / slots : 0, dep >= slots ? 'bad' : 'amber')}
    <div class="waves" aria-label="시간대별 출발">${bankLoads(S, c).map((l, i) => { const cap = bankCap(S, c); const off = i === 3 && CURFEW.has(c); return `<div class="wave ${off ? 'off' : l > cap ? 'over' : ''}"><i style="height:${off ? 0 : Math.min(100, (l / cap) * 100)}%"></i><small>${BANKS[i].short}</small><b class="num">${off ? '통금' : `${l}/${cap}`}</b></div>`; }).join('')}</div>
    ${isSlotAirport(c) ? `<div class="tiny muted">슬롯 조정 공항 · 보유 슬롯 ${slotsHeld(S, c)}개</div>` : ''}
    <div class="kv"><div><small>게이트</small><b>${b.gates}개</b></div><div><small>주기장</small><b class="${parked > stands ? 'bad' : ''}">${stands}면${parked > stands ? ` (${parked - stands}대 원격)` : ''}</b></div><div><small>라운지</small><b>${b.lounge ? `${b.lounge}단계 (+${b.lounge * 5}%)` : '없음'}</b></div><div><small>격납고</small><b>${b.hangar ? '운영 중' : '없음'}</b></div></div>
    <div class="row"><button class="btn sm" data-gate="${c}" ${S.cash < gc ? 'disabled' : ''}>게이트 +1 · ${money(gc)}</button>
      <button class="btn sm" data-stand="${c}" ${S.cash < sc ? 'disabled' : ''}>주기장 +1 · ${money(sc)}</button>
      <button class="btn sm" data-lounge="${c}" ${b.lounge >= LOUNGE_MAX || S.cash < lc ? 'disabled' : ''}>${b.lounge >= LOUNGE_MAX ? '라운지 최대' : `라운지 ${b.lounge ? '확장' : '개설'} · ${money(lc)}`}</button>
      <button class="btn sm" data-hangar="${c}" ${b.hangar || S.cash < hc ? 'disabled' : ''}>${b.hangar ? '격납고 완공' : `격납고 · ${money(hc)}`}</button></div>
    <div class="tiny muted">게이트 1개 = 주 ${GATE_SLOTS}편 출발, 유지비 주 $20K · 주기장 1면 = 소속 항공기 1대, 주 $5K (모자라면 1대당 주 ${money(REMOTE_PARKING)} 원격 주기) · 라운지 주 $45K/단계 · 격납고 주 $80K (경유 노선 정비비 -10%, 기단 마모 감소)</div></div>`;
}

export function bind(root, ctx) {
  const { act } = ctx;
  $$('[data-up]', root).forEach((b) => (b.onclick = () => act((S) => buyUpgrade(S, b.dataset.up))));
  $$('[data-svcdown]', root).forEach((b) => (b.onclick = () => act(serviceDown)));
  $$('[data-borrow]', root).forEach((b) => (b.onclick = () => act((S) => borrow(S, +b.dataset.borrow * 1e6))));
  $$('[data-repay]', root).forEach((b) => (b.onclick = () => act((S) => repay(S, +b.dataset.repay * 1e6))));
  $$('[data-gate]', root).forEach((b) => (b.onclick = () => act((S) => buyGate(S, b.dataset.gate))));
  $$('[data-slotbuy]', root).forEach((b) => (b.onclick = () => act((S) => buySlots(S, b.dataset.slotbuy, 7))));
  $$('[data-slotsell]', root).forEach((b) => (b.onclick = () => act((S) => sellSlots(S, b.dataset.slotsell, 999))));
  const rm = $('#rmUp', root);
  if (rm) rm.onclick = () => act(buyRm);
  const ob = $('#overbook', root);
  if (ob) { ob.oninput = () => setLabel(ob, `${ob.value}%`); ob.onchange = () => act((S) => setOverbook(S, +ob.value / 100)); }
  const keepLcc = () => { const f = ctx.ui.lccForm; if (!f) return; const n = $('#lccName', root), c = $('#lccCode', root); if (n) f.name = n.value; if (c) f.code = c.value; };
  ['#lccName', '#lccCode'].forEach((s) => { const el = $(s, root); if (el) el.oninput = keepLcc; });
  $$('[data-lcolor]', root).forEach((b) => (b.onclick = () => { keepLcc(); ctx.ui.lccForm.color = b.dataset.lcolor; ctx.rerender(); }));
  const lg = $('#lccGo', root);
  if (lg) lg.onclick = () => { keepLcc(); act((S) => foundLcc(S, ctx.ui.lccForm)); };
  const la = $('#lccAbsorb', root);
  if (la) la.onclick = () => ctx.confirm('자회사를 본사로 흡수할까요? 노선과 항공기가 본사 브랜드로 돌아옵니다. 설립비는 돌려받지 못합니다.', () => act(absorbLcc));
  $$('[data-stand]', root).forEach((b) => (b.onclick = () => act((S) => buyStand(S, b.dataset.stand))));
  $$('[data-model]', root).forEach((b) => (b.onclick = () => ctx.confirm(`${MODEL[b.dataset.model].name}로 전환할까요? ${money(modelChangeCost(ctx.S))}이 들고 평판이 5 떨어집니다.`, () => act((S) => changeModel(S, b.dataset.model)))));
  $$('[data-lounge]', root).forEach((b) => (b.onclick = () => act((S) => upgradeLounge(S, b.dataset.lounge))));
  $$('[data-hangar]', root).forEach((b) => (b.onclick = () => act((S) => buildHangar(S, b.dataset.hangar))));
  $$('[data-pay]', root).forEach((el) => {
    el.oninput = () => setLabel(el, `${el.value}%`);
    el.onchange = () => act((S) => setPay(S, el.dataset.pay, +el.value / 100));
  });
  const t = $('#autoT', root);
  t.oninput = () => setLabel(t, `${t.value}%`);
  t.onchange = () => act((S) => { S.settings.autoTarget = +t.value / 100; });
  $('#autoAll', root).onclick = () => act((S) => { for (const r of S.routes) r.auto = { on: true, target: S.settings.autoTarget }; });
  $('#toggleRivals', root).onchange = () => act((S) => { S.settings.showRivals = !S.settings.showRivals; });
  $('#newGame', root).onclick = () => ctx.confirm('지금 회사를 정리하고 새 게임을 시작할까요? 진행 상황이 사라집니다.', ctx.newGame);
}
