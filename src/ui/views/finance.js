// 재무 탭: 지난주 손익, 52주 추이 차트, 사진 출처
import { T } from '../../data/aircraft.js';
import { money, int } from '../../core/util.js';
import { esc, allCredits } from '../dom.js';

export function render({ S }) {
  const L = S.lastWeek;
  if (!L) return '<h2>재무</h2><div class="empty">아직 정산된 주가 없습니다. 상단의 ▶ 버튼으로 시간을 진행하세요.</div>' + credits();
  const income = L.rev + L.subsidy + (L.subInc || 0) + (L.divs || 0);
  const rows = [['여객 수익', L.rev - (L.cargoRev || 0) - (L.anc || 0)], ['부가 수입', L.anc || 0], ['화물 수익', L.cargoRev || 0], ['자회사 수익', L.subInc || 0], ['지분 배당', L.divs || 0], ['노선 보조금', L.subsidy], ['연료', -L.fuel], ['승무원', -L.crew], ['정비', -L.maint], ['공항 이용료', -L.fees], ['기내 서비스·판매 수수료', -L.svc], ['화물 처리비', -(L.handling || 0)],
    ['리스·감가상각 (운항분)', -L.own], ['리스·감가상각 (유휴분)', -L.idle], ['본사·거점·시설·제휴 운영비', -L.oh], ['지연·결항 보상', -(L.disrupt || 0)], ['대출 이자', -L.interest]].filter(([, v]) => Math.abs(v) > 0.5);
  return `<h2>지난주 손익</h2><div class="card hero"><div class="kv"><div><small>수익</small><b>${money(income)}</b></div><div><small>비용</small><b>${money(L.cost)}</b></div><div><small>손익</small><b class="${L.profit >= 0 ? 'good' : 'bad'}">${money(L.profit, true)}</b></div></div>
    <table class="tbl">${rows.map(([k, v]) => `<tr><td>${k}</td><td class="r ${v > 0 ? 'good' : ''}">${money(v, true)}</td></tr>`).join('')}</table>
    <div class="small muted">수송 승객 ${int(L.pax)}명 (환승 ${int(L.xferPax)}명${L.csPax ? `, 제휴 연결 ${int(L.csPax)}명` : ''}) · 정시율 ${Math.round((S.ops?.otp ?? 1) * 100)}% · 화물 ${int(L.cargoT || 0)}t · 연료 ${int((L.kg || 0) / 1000)}t</div></div>
    <h2>최근 52주</h2><div class="card"><canvas class="chart" id="chart" aria-label="주간 손익과 현금 추이"></canvas>
    <div class="legend"><span><i style="background:var(--good)"></i>흑자 주</span><span><i style="background:var(--bad)"></i>적자 주</span><span><i style="background:var(--cyan)"></i>현금</span></div></div>
    ${credits()}`;
}

function credits() {
  return `<h2>사진·데이터 출처</h2><div class="card credit">항공기 사진은 Wikimedia Commons의 자유 라이선스 사진을 크기만 줄여 사용했습니다.<br>
    ${allCredits().map(([k, c]) => `${esc(T[k].name)}: ${esc(c.author || '')} · ${esc(c.license || '')} · <a href="${esc(c.source)}" target="_blank" rel="noopener">원본</a>`).join('<br>')}<br>
    지구본 이미지: NASA Blue Marble (퍼블릭 도메인), three-globe 예제 텍스처. 공항 좌표: OpenFlights (ODbL). 공항 이용객·환승 비율: 각 공항·ACI 공개 통계(2023~2024년) 근사치.</div>`;
}

export function bind(root, { S }) {
  const c = root.querySelector('#chart');
  if (!c) return;
  const dpr = devicePixelRatio || 1, w = c.clientWidth, h = 160;
  c.width = w * dpr; c.height = h * dpr;
  const x = c.getContext('2d');
  x.scale(dpr, dpr);
  const H = S.history.slice(-52);
  if (!H.length) return;
  const css = getComputedStyle(document.documentElement);
  const col = (n) => css.getPropertyValue(n).trim();
  const maxP = Math.max(1, ...H.map((d) => Math.abs(d.profit)));
  const mid = h / 2, bw = w / 52;
  x.strokeStyle = col('--line'); x.beginPath(); x.moveTo(0, mid); x.lineTo(w, mid); x.stroke();
  H.forEach((d, i) => {
    const bh = (d.profit / maxP) * (h / 2 - 14);
    x.fillStyle = d.profit >= 0 ? col('--good') : col('--bad');
    x.fillRect(i * bw + 1, mid - Math.max(0, bh), Math.max(1, bw - 2), Math.abs(bh));
  });
  const cs = H.map((d) => d.cash), mn = Math.min(...cs), mx = Math.max(...cs), rg = mx - mn || 1;
  x.strokeStyle = col('--cyan'); x.lineWidth = 2; x.beginPath();
  H.forEach((d, i) => { const y = h - 8 - ((d.cash - mn) / rg) * (h - 16); if (i) x.lineTo(i * bw + bw / 2, y); else x.moveTo(i * bw + bw / 2, y); });
  x.stroke();
  x.fillStyle = col('--muted'); x.font = '11px JetBrains Mono, monospace';
  x.fillText(`±${money(maxP)}`, 4, 12); x.textAlign = 'right'; x.fillText(`현금 ${money(cs[cs.length - 1])}`, w - 4, 12);
}
