// 연료 탭: 유가 추이, 탱크 비축, 구매·자동 구매
import { buyFuel, buyPrice, tankCap, fuelPrice } from '../../core/fuel.js';
import { money, int } from '../../core/util.js';
import { $, $$, bar } from '../dom.js';

export function render({ S }) {
  const T = S.fuelTank;
  const cap = tankCap(S);
  const p = buyPrice(S);
  const H = S.fuelHist;
  const lo = H.length ? Math.min(...H) : S.fuel, hi = H.length ? Math.max(...H) : S.fuel;
  const weeks = T.lastKg > 0 ? T.stock / (T.lastKg / 1000) : 0;
  const pos = hi > lo ? (S.fuel - lo) / (hi - lo) : 0.5;
  const verdict = pos < 0.25 ? ['good', '싼 편 · 사두기 좋은 때'] : pos > 0.75 ? ['bad', '비싼 편 · 구매를 미루세요'] : ['', '보통'];
  const amounts = [500, 1000, 2500];
  return `<div class="card hero"><div class="row sb nowrap"><div><small class="muted">제트유 시장가</small><div class="big num">$${S.fuel.toFixed(3)}<span class="small muted">/kg</span></div></div>
      <div style="text-align:right"><span class="pill ${verdict[0]}">${verdict[1]}</span><div class="small muted" style="margin-top:6px">52주 범위 $${lo.toFixed(2)}–$${hi.toFixed(2)}</div></div></div>
      <canvas class="chart" id="fuelChart" aria-label="최근 52주 유가 추이"></canvas>
      <div class="legend"><span><i style="background:var(--amber)"></i>시장가</span>${T.stock > 0 ? '<span><i style="background:var(--cyan)"></i>비축 평균 단가</span>' : ''}</div></div>
    ${S.up.hedge > 0 ? `<div class="card sub"><div class="row sb"><b class="small">장기 공급 계약 중</b><span class="pill cyan">$${S.up.hedgePrice.toFixed(2)}/kg · ${S.up.hedge}주 남음</span></div><div class="small muted">계약 기간에는 탱크 재고를 쓰지 않고 계약 단가로 급유합니다.</div></div>` : ''}
    <h2>연료 탱크</h2>
    <div class="card"><div class="row sb"><b>${int(T.stock)} / ${int(cap)}t</b><span class="small muted">${T.stock > 0 ? `평균 단가 $${T.avg.toFixed(3)}` : '비어 있음'}</span></div>
      ${bar(T.stock / cap, 'amber')}
      <div class="kv"><div><small>지난주 소모</small><b>${int(T.lastKg / 1000)}t</b></div><div><small>버틸 수 있는 기간</small><b>${weeks ? `${weeks.toFixed(1)}주` : '-'}</b></div><div><small>이번 주 실효 단가</small><b>$${fuelPrice(S).toFixed(3)}</b></div></div>
      <div class="row">${amounts.map((t) => `<button class="btn sm" data-buy="${t}" ${S.cash < t * 1000 * p || T.stock + 1 > cap ? 'disabled' : ''}>${int(t)}t · ${money(t * 1000 * p)}</button>`).join('')}
        <button class="btn sm primary" data-buy="${Math.floor(cap - T.stock)}" ${cap - T.stock < 1 || S.cash < (cap - T.stock) * 1000 * p ? 'disabled' : ''}>가득 채우기</button></div>
      <div class="small muted">탱크에 있는 연료를 먼저 쓰고, 모자라면 그 주 시장가로 삽니다. 연료 저장 시설 자회사를 세우면 탱크가 커지고 구매가가 내려갑니다.</div></div>
    <h2>자동 구매</h2>
    <div class="card"><label class="f"><span class="lt"><span>시장가가 이 값 이하로 내려가면 탱크 채우기</span><span class="v" id="abV">${T.autoBelow ? `$${T.autoBelow.toFixed(2)}` : '꺼짐'}</span></span>
      <input type="range" id="autoBelow" min="0" max="150" step="1" value="${Math.round(T.autoBelow * 100)}"></label>
      <div class="small muted">0으로 두면 꺼집니다. 현금의 절반까지만 씁니다.</div></div>`;
}

export function bind(root, ctx) {
  const { S, act } = ctx;
  $$('[data-buy]', root).forEach((b) => (b.onclick = () => act((st) => buyFuel(st, +b.dataset.buy))));
  const ab = $('#autoBelow', root);
  ab.oninput = () => { $('#abV', root).textContent = +ab.value ? `$${(+ab.value / 100).toFixed(2)}` : '꺼짐'; };
  ab.onchange = () => act((st) => { st.fuelTank.autoBelow = +ab.value / 100; });
  draw($('#fuelChart', root), S);
}

function draw(c, S) {
  if (!c) return;
  const dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight || 150;
  c.width = w * dpr; c.height = h * dpr;
  const x = c.getContext('2d');
  x.scale(dpr, dpr);
  const H = S.fuelHist.length ? S.fuelHist : [S.fuel];
  const css = getComputedStyle(document.documentElement);
  const col = (n) => css.getPropertyValue(n).trim();
  const vals = [...H, S.fuelTank.stock > 0 ? S.fuelTank.avg : H[0]];
  const mn = Math.min(...vals) * 0.97, mx = Math.max(...vals) * 1.03, rg = mx - mn || 1;
  const X = (i) => (H.length < 2 ? w / 2 : (i / (H.length - 1)) * (w - 8) + 4);
  const Y = (v) => h - 10 - ((v - mn) / rg) * (h - 24);
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,181,71,.35)'); g.addColorStop(1, 'rgba(255,181,71,0)');
  x.beginPath(); H.forEach((v, i) => (i ? x.lineTo(X(i), Y(v)) : x.moveTo(X(i), Y(v))));
  x.lineTo(X(H.length - 1), h); x.lineTo(X(0), h); x.closePath(); x.fillStyle = g; x.fill();
  x.beginPath(); H.forEach((v, i) => (i ? x.lineTo(X(i), Y(v)) : x.moveTo(X(i), Y(v))));
  x.strokeStyle = col('--amber'); x.lineWidth = 2; x.stroke();
  if (S.fuelTank.stock > 0) {
    x.setLineDash([5, 4]); x.strokeStyle = col('--cyan'); x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(0, Y(S.fuelTank.avg)); x.lineTo(w, Y(S.fuelTank.avg)); x.stroke(); x.setLineDash([]);
  }
  x.fillStyle = col('--muted'); x.font = '11px JetBrains Mono, monospace';
  x.fillText(`$${mx.toFixed(2)}`, 4, 12); x.fillText(`$${mn.toFixed(2)}`, 4, h - 2);
}
