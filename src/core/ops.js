// 운항 차질: 지연과 결항. 결항 편은 그 노선 양 끝 거점에서 대기 중인 예비기나 시간이 남는 항공기로 메우고,
// 메우지 못하면 승객 보상금과 평판 손실이 생긴다
import { AP } from '../data/airports.js';
import { T, isFreighter } from '../data/aircraft.js';
import { acBase } from './bases.js';
import { findAc, isAvailable, maxFreqOn } from './fleet.js';
import { cond } from './maintenance.js';
import { clamp, dist, money, notify, rand, randRange } from './util.js';

export const COMP_PER_PAX = 90; // 결항 승객 1명당 보상·재예약·숙박 비용
export const DELAY_COST_PER_PAX = 12; // 지연 승객 1명당 식음료·연결편 비용
export const REP_PER_CANCEL = 0.5; // 대체하지 못한 왕복 1회당 평판 손실
export const REP_CANCEL_CAP = 4;
const LF_EST = 0.8;

const seatsOf = (a) => T[a.type].seats || 0;
const routeOf = (S, id) => S.routes.find((r) => r.id === id);
const weather = (S, r) => (S.demandEvents.some((e) => e.weather && (e.country === AP[r.a].country || e.country === AP[r.b].country)) ? 0.04 : 0);

/** 이번 주 결항 확률 (배정 1건 기준): 기본값·기체 상태·기상 */
export const cancelChance = (S, r, a) => 0.012 * (S.diff?.events ?? 1) + (cond(a) < 60 ? (60 - cond(a)) * 0.004 : 0) + weather(S, r);
/** 편당 지연 확률: 기체 상태·인력 사기·기상, 거점에 예비기가 있으면 줄어든다 */
export const delayChance = (S, r, a, spareNear) =>
  clamp(0.05 + (100 - cond(a)) * 0.0008 + (S.staff.morale < 40 ? 0.03 : 0) + weather(S, r) * 1.5, 0, 0.5) * (spareNear ? 0.7 : 1);

/** 결항 편을 대신 띄울 수 있는 항공기: 노선 양 끝 거점 소속, 항속거리·남은 운용 시간 충분, 같은 용도(여객/화물). 예비기 우선 */
export function coverCandidates(S, r, lostAc) {
  const d = dist(AP[r.a], AP[r.b]);
  const freighter = isFreighter(T[lostAc.type]);
  return S.fleet
    .filter((b) => b.id !== lostAc.id && isAvailable(b) && [r.a, r.b].includes(acBase(S, b)) && (b.brand || 'main') === (lostAc.brand || 'main')
      && T[b.type].range >= d && isFreighter(T[b.type]) === freighter)
    .map((b) => ({ b, f: maxFreqOn(S, b.id, d) }))
    .filter((x) => x.f > 0)
    .sort((x, y) => (y.b.spare ? 1 : 0) - (x.b.spare ? 1 : 0) || y.f - x.f)
    .map((x) => x.b);
}

/**
 * 정산 전에 호출한다. 결항할 편을 정하고(배정 편수를 잠시 줄임), 고장·정비로 묶인 항공기의 편과 함께
 * 대체기를 임시 배정한다(temp). 정산과 마모가 끝나면 endDisruptions 로 되돌린다.
 */
export function planDisruptions(S) {
  const lost = [];
  for (const as of S.assign) {
    if (as.temp) continue;
    const r = routeOf(S, as.route);
    const a = findAc(S, as.ac);
    if (!r || !a || a.deliver > 0) continue;
    if (a.down > 0 || a.nocrew) { lost.push({ as, r, a, n: as.freq, reason: a.nocrew ? 'crew' : a.check ? 'check' : a.grounded ? 'ground' : 'aog' }); continue; }
    if (rand(S) >= cancelChance(S, r, a)) continue;
    const n = Math.min(as.freq, Math.max(1, Math.round(as.freq * randRange(S, 0.1, 0.35))));
    as.freq -= n;
    lost.push({ as, r, a, n, reason: 'cx', cut: n });
  }
  for (const L of lost) {
    let left = L.n;
    L.spare = 0;
    const d = dist(AP[L.r.a], AP[L.r.b]);
    for (const b of coverCandidates(S, L.r, L.a)) {
      if (left <= 0) break;
      const f = Math.min(left, maxFreqOn(S, b.id, d));
      if (f <= 0) continue;
      S.assign.push({ route: L.r.id, ac: b.id, freq: f, temp: 1 });
      left -= f;
      if (b.spare) L.spare += f;
    }
    L.covered = L.n - left;
    L.left = left;
  }
  S.opsPlan = lost;
}

/** 정산 직후: 지연·결항 비용과 정시율을 계산한다 (배정은 아직 이번 주 상태 그대로) */
export function settleDisruptions(S) {
  const lost = S.opsPlan || [];
  const spareBases = new Set(S.fleet.filter((a) => a.spare && isAvailable(a)).map((a) => acBase(S, a)));
  let legs = 0, delayed = 0, delayCost = 0;
  const byRoute = {};
  const rs = (id) => (byRoute[id] ||= { legs: 0, delayed: 0, cx: 0 });
  for (const as of S.assign) {
    const r = routeOf(S, as.route);
    const a = findAc(S, as.ac);
    if (!r || !a || !isAvailable(a) || as.freq <= 0) continue;
    const n = as.freq * 2;
    legs += n;
    const k = Math.min(n, Math.round(n * delayChance(S, r, a, spareBases.has(r.a) || spareBases.has(r.b)) * randRange(S, 0.6, 1.4)));
    delayed += k;
    rs(r.id).legs += n; rs(r.id).delayed += k;
    delayCost += k * seatsOf(a) * LF_EST * DELAY_COST_PER_PAX;
  }
  let cancelled = 0, covered = 0, uncovered = 0, bySpare = 0, comp = 0, repLoss = 0;
  for (const L of lost) {
    cancelled += L.n; covered += L.covered; bySpare += L.spare;
    if (L.reason === 'check' || L.reason === 'ground') continue; // 정비 점검·운항 정지는 미리 알려져 승객을 미리 옮긴다
    uncovered += L.left;
    rs(L.r.id).cx += L.left * 2;
    comp += L.left * 2 * seatsOf(L.a) * LF_EST * COMP_PER_PAX;
    repLoss += L.left * REP_PER_CANCEL;
  }
  repLoss = Math.min(REP_CANCEL_CAP, repLoss);
  const uncLegs = uncovered * 2;
  const otp = legs + uncLegs ? 1 - (delayed + uncLegs) / (legs + uncLegs) : 1;
  const prev = S.ops?.hist || [];
  S.ops = {
    otp, legs, delayed, cancelled, covered, bySpare, uncovered, comp, delayCost, repLoss, byRoute,
    list: lost.filter((L) => L.reason !== 'check' || L.left < L.n).slice(0, 8).map((L) => ({
      route: `${L.r.a}-${L.r.b}`, reg: L.a.reg, reason: L.reason, n: L.n, covered: L.covered, spare: L.spare,
    })),
    hist: prev.concat([Math.round(otp * 1000) / 1000]).slice(-26),
  };
  S.rep = Math.max(0, S.rep - repLoss);
  const real = lost.filter((L) => L.reason !== 'check' && L.reason !== 'ground');
  if (real.length) {
    const n = real.reduce((s, L) => s + L.n, 0), c = real.reduce((s, L) => s + L.covered, 0);
    const msg = uncovered
      ? `운항 차질: 결항 위기 왕복 ${n}회 중 ${c}회만 대체기로 메웠습니다. ${uncovered}회 결항, 보상금 ${money(comp)}, 평판 -${repLoss.toFixed(1)}. 거점에 예비기를 두세요.`
      : `운항 차질: 결항 위기 왕복 ${n}회를 모두 ${bySpare ? '예비기와 ' : ''}여유 항공기로 메웠습니다.`;
    notify(S, msg, uncovered ? 'bad' : 'info');
  }
  return delayCost + comp;
}

/** 마모 계산이 끝난 뒤: 줄였던 편수를 되돌리고 임시 대체 배정을 지운다 */
export function endDisruptions(S) {
  for (const L of S.opsPlan || []) if (L.cut) L.as.freq += L.cut;
  S.assign = S.assign.filter((x) => !x.temp);
  S.opsPlan = null;
}

/** 예비기 지정/해제 */
export function setSpare(S, acId, on) {
  const a = findAc(S, acId);
  if (!a) return false;
  a.spare = !!on;
  notify(S, on ? `${a.reg}을(를) ${acBase(S, a)} 예비기로 지정했습니다. 남는 운용 시간으로 결항 편을 우선 대체합니다.` : `${a.reg} 예비기 지정을 풀었습니다.`);
  return true;
}
