// 상단 HUD와 공항 정보 카드
import { AP } from '../data/airports.js';
import { TITLES } from '../data/scenarios.js';
import { fuelPrice } from '../core/fuel.js';
import { marketDemand, refFare, cargoDemand } from '../core/demand.js';
import { baseCost } from '../core/business.js';
import { rightsStatus } from '../core/rights.js';
import { CURFEW } from '../data/schedule.js';
import { isSlotAirport, slotsHeld, slotCost } from '../core/schedule.js';
import { seasonMult } from '../core/demand.js';
import { dateLabel, dist, int, money } from '../core/util.js';
import { $, esc, modelBadge, allianceBadge } from './dom.js';
import { tweenNumber } from './anim.js';
import { icon } from './icons.js';

export function renderHud(S) {
  document.documentElement.style.setProperty('--livery', S.color);
  $('#tailCode').textContent = S.code;
  $('#brandName').textContent = S.name;
  $('#brandTitle').textContent = TITLES[S.titleIdx].name;
  const cash = $('#hCash');
  tweenNumber(cash, S.cash, (v) => money(v));
  cash.className = S.cash < 0 ? 'bad' : '';
  const p = S.lastWeek ? S.lastWeek.profit : 0;
  const pr = $('#hProfit');
  if (S.lastWeek) tweenNumber(pr, p, (v) => money(v, true)); else pr.textContent = '-';
  pr.className = p < 0 ? 'bad' : p > 0 ? 'good' : '';
  const pax = $('#hPax');
  if (S.summary) tweenNumber(pax, S.summary.pax, int); else pax.textContent = '-';
  tweenNumber($('#hRep'), S.rep, (v) => `${v.toFixed(0)}/100`);
  $('#hFuel').textContent = `$${fuelPrice(S).toFixed(2)}${S.up.hedge > 0 ? ' 고정' : S.fuelTank.stock > 0 ? ' 비축' : ''}`;
  $('#hDate').textContent = dateLabel(S.week, S.startYear);
  const y = (S.startYear ?? 2027) + Math.floor((S.week - 1) / 52), wk = ((S.week - 1) % 52) + 1;
  $('#hYearS').textContent = `${y}년`;
  $('#hDateS').textContent = `${wk}주`;
}

const RIGHTS_TXT = { home: '국내', granted: '보유', pending: '심사 중', denied: '거절됨', none: '없음' };
const RIGHTS_CLS = { home: 'good', granted: 'good', pending: 'amberc', denied: 'bad', none: 'muted' };

export function renderAirportCard(S, code, { onRoute, onBase, onClose }) {
  const card = $('#apcard');
  if (!code) { card.hidden = true; card.dataset.code = ''; return; }
  const a = AP[code];
  const isBase = S.bases.includes(code);
  const routes = S.routes.filter((r) => r.a === code || r.b === code).length;
  const rivals = S.rivals.filter((ai) => ai.hubs.includes(code) || ai.routes.some((rr) => rr.a === code || rr.b === code));
  const hubOf = S.rivals.filter((ai) => ai.hubs.includes(code));
  const from = S.bases.includes(S.hub) && S.hub !== code ? S.hub : S.bases.find((b) => b !== code);
  const d = from ? dist(AP[from], a) : 0;
  const rs = rightsStatus(S, a.country);
  const fresh = card.dataset.code !== code;
  card.dataset.code = code;
  card.innerHTML = `<div class="row sb"><span class="code">${a.code}</span><button class="btn sm ghost" id="apClose" aria-label="닫기">${icon('close')}</button></div>
    <div><h3>${esc(a.city)}</h3><div class="small muted">${esc(a.country)} · ${esc(a.continent)}${isBase ? ' · <span class="amberc">우리 거점</span>' : ''}</div></div>
    <div class="kv"><div><small>연간 이용객</small><b>${a.pax.toFixed(1)}M</b></div><div><small>환승 비율</small><b>${Math.round(a.xfer * 100)}%</b></div><div><small>운수권</small><b class="${RIGHTS_CLS[rs]}">${RIGHTS_TXT[rs]}</b></div></div>
    <div class="row tight small">${seasonMult(S.week, a) >= 1.05 ? '<span class="pill good">성수기</span>' : seasonMult(S.week, a) <= 0.95 ? '<span class="pill">비수기</span>' : ''}${isSlotAirport(code) ? `<span class="pill warn">슬롯 공항 · 보유 ${slotsHeld(S, code)} · 1개 ${money(slotCost(code))}</span>` : ''}${CURFEW.has(code) ? '<span class="pill">야간 통금</span>' : ''}</div>
    ${hubOf.length ? `<div class="row small">${hubOf.map((x) => `<span class="pill"><span class="dot" style="background:${x.color};color:${x.color}"></span>${esc(x.name)} ${modelBadge(x.model)} ${allianceBadge(x.alliance)}</span>`).join('')}</div>` : ''}
    ${d ? `<div class="kv"><div><small>${from}에서</small><b>${int(d)}km</b></div><div><small>여객 수요/주</small><b>${int(marketDemand(S, AP[from], a))}</b></div><div><small>화물/주</small><b>${int(cargoDemand(S, AP[from], a))}t</b></div></div>
      <div class="small muted">이코노미 기준 운임 ${money(refFare(d))}</div>` : ''}
    <div class="small muted">우리 노선 ${routes}개 · 취항 경쟁사 ${rivals.length ? rivals.map((x) => `<span class="dot" style="background:${x.color};color:${x.color}"></span> ${esc(x.code)}`).join(' ') : '없음'}</div>
    <div class="row">${from ? `<button class="btn primary sm" id="apRoute">${icon('plus')}${from} ⇄ ${code} 노선</button>` : ''}
      ${isBase ? '' : `<button class="btn sm" id="apBase" ${S.cash < baseCost(code) ? 'disabled' : ''}>${icon('building')}거점 개설 ${money(baseCost(code))}</button>`}</div>`;
  if (fresh) { card.style.animation = 'none'; void card.offsetWidth; card.style.animation = ''; }
  card.hidden = false;
  $('#apClose').onclick = onClose;
  const rb = $('#apRoute');
  if (rb) rb.onclick = () => onRoute(from, code);
  const bb = $('#apBase');
  if (bb) bb.onclick = () => onBase(code);
}
