// 항공기 시장 탭: 신조 주문(생산 대기열·계약금)·리스(대량 주문), 중고. 그 해에 나온 기종만 보인다
import { TYPES, T, defaultConfig, isFreighter } from '../../data/aircraft.js';
import { acquire, buyUsed, newPrice, bulkDiscount, orderLead, leaseLead, DEPOSIT } from '../../core/fleet.js';
import { canOrderNew, typeAvailable, yearOf } from '../../core/era.js';
import { money, int, sum } from '../../core/util.js';
import { $$, esc, photo, credit } from '../dom.js';

const CLASS_FILTERS = ['전체', '터보프롭', '리저널 제트', '협동체', '광동체', '초대형', '화물기'];
const QTY = [1, 3, 5, 10];

export function render({ S, ui }) {
  const mode = ui.marketMode || 'new';
  const filter = ui.marketFilter || '전체';
  const qty = ui.marketQty || 1;
  const tabs = `<div class="chips" role="group" aria-label="시장 종류"><button class="chip" data-mode="new" aria-pressed="${mode === 'new'}">신조·리스</button><button class="chip" data-mode="used" aria-pressed="${mode === 'used'}">중고 매물 ${S.used.length}</button></div>`;
  if (mode === 'used') {
    return `${tabs}<div class="small muted">중고기는 싸고 다음 주에 바로 인도되지만, 기령이 많을수록 정비비가 늘고 기체 상태가 좋지 않을 수 있습니다. 매물은 8주마다 바뀝니다.</div>
      ${S.used.length ? S.used.map((o) => { const t = T[o.type]; return `<div class="card lift">${photo(t.id, `<span class="pill">기령 ${o.age}년</span><span class="pill ${o.cond < 70 ? 'bad' : 'good'}">상태 ${o.cond ?? 80}%</span>`)}${credit(t.id)}
        <div class="row sb"><div><h3>${esc(t.name)}</h3><div class="small muted">${esc(t.maker)} · ${t.cls}</div></div><span class="pill amber">${isFreighter(t) ? `${t.cargo}t` : `${t.seats}석`}</span></div>
        <div class="kv"><div><small>항속거리</small><b>${int(t.range)}km</b></div><div><small>신조가</small><b>${canOrderNew(S, t) ? money(t.price) : '단종'}</b></div><div><small>중고가</small><b>${money(o.price)}</b></div></div>
        <button class="btn primary sm" data-used="${o.id}" ${S.cash < o.price ? 'disabled' : ''}>구매 ${money(o.price)}</button></div>`; }).join('') : '<div class="empty">지금은 매물이 없습니다. 다음 갱신을 기다리세요.</div>'}`;
  }
  const y = yearOf(S);
  const list = TYPES.filter((t) => typeAvailable(S, t) && (filter === '전체' || t.cls === filter))
    .sort((a, b) => (canOrderNew(S, b) ? 1 : 0) - (canOrderNew(S, a) ? 1 : 0));
  const soon = TYPES.filter((t) => !typeAvailable(S, t) && t.eis - y <= 3).sort((a, b) => a.eis - b.eis);
  const disc = bulkDiscount(qty);
  const orders = S.fleet.filter((a) => a.deliver > 0 && a.due > 0);
  const brand = S.lcc ? ui.marketBrand || 'main' : 'main';
  return `${tabs}
    ${orders.length ? `<div class="card sub"><div class="row sb"><b class="small">주문 대기열 ${orders.length}대</b><span class="small muted">인도 때 낼 잔금 <b class="num">${money(sum(orders, (a) => a.due))}</b></span></div>
      <div class="row small">${Object.entries(orders.reduce((m, a) => ((m[a.type] ||= []).push(a.deliver), m), {})).map(([k, w]) => `<span class="pill">${esc(T[k].name)} ${w.length}대 · ${Math.min(...w)}~${Math.max(...w)}주</span>`).join('')}</div></div>` : ''}
    <div class="chips" role="group" aria-label="분류">${CLASS_FILTERS.map((c) => `<button class="chip" data-filter="${c}" aria-pressed="${filter === c}">${c}</button>`).join('')}</div>
    <div class="card sub"><div class="row sb"><span class="small">주문 수량 ${disc ? `<span class="pill good">구매 ${Math.round(disc * 100)}% 할인</span>` : ''}</span>
      <span class="seg" role="group" aria-label="수량">${QTY.map((q) => `<button data-qty="${q}" aria-pressed="${q === qty}">${q}대</button>`).join('')}</span></div>
      ${S.lcc ? `<div class="row sb"><span class="small">들여올 브랜드</span><span class="seg" role="group" aria-label="브랜드"><button data-mbrand="main" aria-pressed="${brand === 'main'}">${esc(S.code)} 본사</button><button data-mbrand="lcc" aria-pressed="${brand === 'lcc'}">${esc(S.lcc.code)} 자회사</button></span></div>` : ''}
      <div class="small muted">신조는 제조사 생산 대기열에 들어갑니다. 계약금 ${Math.round(DEPOSIT * 100)}%만 먼저 내고 잔금은 인도 때 냅니다. 3대 이상 5%, 5대 8%, 10대 12% 할인. 리스는 보증금 2개월분, 리스사 재고가 있으면 몇 주 안에 인도됩니다. 생산이 끝난 기종은 리스·중고로만 구할 수 있습니다.</div></div>
    ${soon.length ? `<div class="small muted">곧 나오는 기종: ${soon.map((t) => `${esc(t.name)} (${t.eis}년)`).join(', ')}</div>` : ''}
    ${list.map((t) => {
      const cfg = defaultConfig(t);
      const unit = newPrice(S, t.id) * (1 - disc);
      const promo = newPrice(S, t.id) < t.price;
      const fr = isFreighter(t);
      const buyable = canOrderNew(S, t);
      return `<div class="card lift" data-key="t${t.id}">${photo(t.id, `<span class="pill">${t.cls}</span>${buyable ? '' : '<span class="pill warn">단종</span>'}${y - t.eis <= 1 ? '<span class="pill cyan">신기종</span>' : ''}${promo ? '<span class="pill good">특가</span>' : ''}`)}${credit(t.id)}
      <div class="row sb nowrap"><div class="grow"><h3>${esc(t.name)}</h3><div class="small muted">${esc(t.maker)}</div></div><span class="pill amber">${fr ? `화물 ${t.cargo}t` : `최대 ${t.seats}석`}</span></div>
      <div class="kv four"><div><small>항속거리</small><b>${int(t.range)}km</b></div><div><small>순항속도</small><b>${t.speed}</b></div><div><small>연료/시간</small><b>${(t.burn / 1000).toFixed(1)}t</b></div><div><small>${fr ? '쾌적성' : '기본 좌석'}</small><b>${fr ? '-' : `${cfg.f ? `F${cfg.f}/` : ''}J${cfg.j}/Y${cfg.y}`}</b></div></div>
      ${fr ? '' : `<div class="small muted">하부 화물칸 ${t.belly}t · 쾌적성 ${t.comfort.toFixed(2)}</div>`}
      <div class="row">${buyable ? `<button class="btn primary sm" data-buy="${t.id}" ${S.cash < unit * qty * DEPOSIT ? 'disabled' : ''}>주문 ${qty > 1 ? `${qty}대 ` : ''}${money(unit * qty)} · ${orderLead(S, t.id)}주</button>` : '<span class="pill">신조 생산 종료</span>'}
        <button class="btn sm" data-lease="${t.id}" ${S.cash < t.lease * 2 * qty ? 'disabled' : ''}>리스 ${money(t.lease)}/월 · ${leaseLead(S, t.id)}주</button></div></div>`;
    }).join('')}`;
}

export function bind(root, ctx) {
  const { ui, act } = ctx;
  const qty = () => ui.marketQty || 1;
  $$('[data-mode]', root).forEach((b) => (b.onclick = () => { ui.marketMode = b.dataset.mode; ctx.rerender(); }));
  $$('[data-filter]', root).forEach((b) => (b.onclick = () => { ui.marketFilter = b.dataset.filter; ctx.rerender(); }));
  $$('[data-qty]', root).forEach((b) => (b.onclick = () => { ui.marketQty = +b.dataset.qty; ctx.rerender(); }));
  const brand = () => ui.marketBrand || 'main';
  $$('[data-mbrand]', root).forEach((b) => (b.onclick = () => { ui.marketBrand = b.dataset.mbrand; ctx.rerender(); }));
  $$('[data-buy]', root).forEach((b) => (b.onclick = () => act((S) => acquire(S, b.dataset.buy, true, qty(), brand()))));
  $$('[data-lease]', root).forEach((b) => (b.onclick = () => act((S) => acquire(S, b.dataset.lease, false, qty(), brand()))));
  $$('[data-used]', root).forEach((b) => (b.onclick = () => act((S) => buyUsed(S, +b.dataset.used))));
}
