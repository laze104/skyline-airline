// 주간 네트워크 정산: 노선별 경쟁 수요 배분(여객·화물, 오버부킹) → 허브 환승(웨이브) → 제휴사 연결 → 비용·수익 관리
import { AP } from '../data/airports.js';
import { T, CLASSES, cargoPerFlight, isFreighter } from '../data/aircraft.js';
import { MODEL } from '../data/rivals.js';
import {
  refFare, classFrac, marketDemand, freqFactor, attractiveness, shareOf, ELASTICITY, SHARE_K, SHARE_W0, TRANSFER_K,
  cargoDemand, refCargoRate, CARGO_ELASTICITY, CARGO_HANDLING,
} from './demand.js';
import { blockHours, findAc, isAvailable, weeklyOwnCost, roundTripHours } from './fleet.js';
import { routeAssign, routeCapacity } from './routes.js';
import { rivalCapacity, rivalCost, rivalQ } from './ai.js';
import { isPartner, memberOf } from './alliance.js';
import { fx, baseInfo, bm, brandRep, utilH } from './effects.js';
import { BANKS } from '../data/schedule.js';
import { bankOf, connectFactor, hubCongestion } from './schedule.js';
import { fuelPrice } from './fuel.js';
import { domQuality } from './dominance.js';
import { cond } from './maintenance.js';
import { clamp, dist, pairKey, sum } from './util.js';

export { fuelPrice };

const zero = () => ({ y: 0, j: 0, f: 0 });
const brandOf = (r) => r.brand || 'main';
/** 예약하고 나타나지 않는 승객 비율과 그 운임 중 항공사가 갖는 몫 */
export const NO_SHOW = 0.05;
export const NO_SHOW_KEEP = 0.5;
/** 오버부킹으로 탑승을 거절당한 승객 1명당 보상 */
export const DENIED_COST = 300;
/** 수익 관리 단계별 수입 증가 (탑승률이 높을 때) */
export const RM_YIELD = 0.03;
/** 제휴사 연결 수요는 자사 환승보다 적다 (일정·수하물 연결이 덜 매끄러움) */
export const CODESHARE_K = 0.5;
/** 환승 공항의 실제 환승객 비율이 높을수록 환승 수요가 크다 (예: DOH·DXB·FRA) */
export const hubX = (code) => 0.6 + 1.6 * (AP[code].xfer || 0);
const feeMult = (A) => 0.7 + A.pop / 40;
/** 화물기는 좌석이 없으므로 적재량을 좌석 환산해 승무원·정비·공항 비용을 매긴다 */
export const effSeats = (t) => t.seats || (t.cargo || 0) * 3.5;

/** 노선 양 끝 중 더 좋은 라운지 단계 */
export const routeLounge = (S, r) => Math.max(baseInfo(S, r.a).lounge, baseInfo(S, r.b).lounge);

/** 플레이어 상품 품질 (서비스·평판·투자·기체 쾌적성·운항 횟수·인력·기체 상태) */
export function playerQuality(S, r, freq, comfort, acCond = 100) {
  const u = S.up;
  const lcc = brandOf(r) === 'lcc' && !!S.lcc; // 저가 자회사: 기본 서비스, 라운지·마일리지·얼라이언스 혜택 없음
  let q = bm(S, r.brand).quality * (0.8 + 0.1 * (lcc ? 2 : u.service)) * (0.6 + brandRep(S, r.brand) / 125) * comfort * freqFactor(freq);
  if (u.ffp && !lcc) q *= 1.08;
  if (u.wifi) q *= 1.04;
  if (!lcc) q *= 1 + 0.05 * routeLounge(S, r);
  if (r.promo > 0) q *= 1.12;
  if (memberOf(S) && !lcc) q *= 1.05; // 얼라이언스 네트워크·마일리지 공유
  q *= fx.cabinQuality(S) * fx.moraleQuality(S) * (0.9 + 0.1 * (acCond / 100));
  q *= 0.88 + 0.002 * (r.sat ?? 60); // 고객 만족도 (입소문)
  q *= (S.mods.airportBoost[r.a] || 1) * (S.mods.airportBoost[r.b] || 1);
  q *= domQuality(S, r); // 장악한 공항의 인지도
  return q;
}

/** 기종 1대가 노선에서 쓰는 비용 (편도 legs 회 기준) */
export function legCosts(S, t, d, legs, ageYears, { crewMult = fx.crew(S), maintMult = fx.maint(S) } = {}) {
  const bt = blockHours(d, t);
  const A = 1 + ageYears * 0.025;
  const es = effSeats(t);
  const kg = t.burn * bt * legs;
  return {
    kg,
    fuel: kg * fuelPrice(S),
    crew: (600 + es * 4) * bt * legs * crewMult,
    maint: (280 + es * 2) * bt * legs * maintMult * A,
  };
}

function playerOffer(S, r) {
  const d = dist(AP[r.a], AP[r.b]);
  const cap = routeCapacity(S, r);
  const strike = S.mods.strike > 0 ? 0.5 : 1;
  const live = routeAssign(S, r).map((x) => ({ x, a: findAc(S, x.ac) })).filter(({ a }) => a && isAvailable(a));
  const pax = live.filter(({ a }) => !isFreighter(T[a.type]));
  const freq = sum(pax, ({ x }) => x.freq);
  const comfort = freq ? sum(pax, ({ x, a }) => T[a.type].comfort * x.freq) / freq : 1;
  const allFreq = sum(live, ({ x }) => x.freq);
  const acCond = allFreq ? sum(live, ({ x, a }) => cond(a) * x.freq) / allFreq : 100;
  const cargoCap = sum(live, ({ x, a }) => cargoPerFlight(T[a.type]) * x.freq) * strike;
  const frCap = sum(live.filter(({ a }) => isFreighter(T[a.type])), ({ x, a }) => cargoPerFlight(T[a.type]) * x.freq) * strike;
  const corp = S.mods.corporate && S.mods.corporate.route === r.id && S.week < S.mods.corporate.until ? S.mods.corporate : null;
  return {
    kind: 'player', r, key: pairKey(r.a, r.b), d, cap, fares: r.fares, freq, comfort, acCond, m: bm(S, r.brand),
    Q: playerQuality(S, r, freq, comfort, acCond) * BANKS[bankOf(r)].q,
    ob: S.settings.overbook ?? 0, corpJ: corp ? corp.mult : 1, corpDisc: corp ? 1 - corp.disc : 1,
    cargoCap, cargoFreq: allFreq, fq: cargoCap ? frCap / cargoCap : 0, cargoRate: refCargoRate(d) * (r.cargoRate ?? 1),
  };
}

function rivalOffer(S, ai, rr) {
  const d = dist(AP[rr.a], AP[rr.b]);
  const t = T[rr.type];
  const Q = MODEL[ai.model].quality * rivalQ(ai) * (0.6 + ai.rep / 125) * t.comfort * freqFactor(rr.freq);
  const fares = {};
  for (const c of CLASSES) fares[c] = refFare(d, c) * rr.fareMult[c];
  return {
    kind: 'rival', ai, rr, key: pairKey(rr.a, rr.b), d, cap: rivalCapacity(rr), fares, freq: rr.freq, Q,
    cargoCap: t.belly * rr.freq, cargoFreq: rr.freq, fq: 0, cargoRate: refCargoRate(d),
  };
}

/** 한 시장(공항 쌍)의 여객 수요를 경쟁 상품들에 나눈다. offers[i].res 에 결과 기록 */
export function solveMarket(S, A, B, offers) {
  const d = dist(A, B);
  const D = marketDemand(S, A, B);
  const frac = classFrac(d);
  for (const o of offers) o.res = { dem: zero(), pax: zero(), A: zero(), denied: zero(), noshow: zero() };
  for (const c of CLASSES) {
    const ref = refFare(d, c);
    let sumA = 0;
    for (const o of offers) {
      o.res.A[c] = o.cap[c] > 0 ? attractiveness(o.Q, o.fares[c], ref, c) * (c === 'j' ? o.corpJ || 1 : 1) : 0;
      sumA += o.res.A[c];
    }
    for (const o of offers) {
      const dem = D * frac[c] * shareOf(o.res.A[c], sumA);
      o.res.dem[c] = dem;
      if (o.ob == null) { o.res.pax[c] = Math.min(o.cap[c], dem); continue; }
      // 플레이어: 좌석보다 ob 만큼 더 팔고, 노쇼를 뺀 승객을 태운다. 넘치면 탑승 거절
      const sold = Math.min(o.cap[c] * (1 + o.ob), dem);
      const show = sold * (1 - NO_SHOW);
      o.res.pax[c] = Math.min(o.cap[c], show);
      o.res.denied[c] = show - o.res.pax[c];
      o.res.noshow[c] = sold - show;
    }
  }
  return D;
}

/** 한 시장의 화물 수요를 나눈다. 운임이 싸고 자주 뜨고 화물기를 쓸수록 유리 */
export function solveCargo(S, A, B, offers) {
  const D = cargoDemand(S, A, B);
  const ref = refCargoRate(dist(A, B));
  let sumA = 0;
  for (const o of offers) {
    o.cres = { A: 0, dem: 0, t: 0 };
    if (o.cargoCap <= 0) continue;
    o.cres.A = Math.pow(ref / Math.max(o.cargoRate, 1), CARGO_ELASTICITY) * freqFactor(o.cargoFreq) * (1 + 0.3 * o.fq);
    sumA += o.cres.A;
  }
  for (const o of offers) {
    if (o.cargoCap <= 0) continue;
    o.cres.dem = D * shareOf(o.cres.A, sumA);
    o.cres.t = Math.min(o.cargoCap, o.cres.dem);
  }
  return D;
}

/** 허브 환승: 플레이어 거점을 거치는 두 노선으로 이어지는 여정 */
function solveTransfers(S, playerOffers) {
  const byKey = new Map(playerOffers.map((o) => [o.key, o]));
  const requests = [];
  for (const H of S.bases) for (const brand of ['main', 'lcc']) {
    const hx = hubX(H) * bm(S, brand).xfer;
    const cong = hubCongestion(S, H);
    // 같은 브랜드 노선끼리만 환승 연결 (자회사와 본사는 따로 판다)
    const spokes = playerOffers
      .filter((o) => (o.r.a === H || o.r.b === H) && o.freq > 0 && brandOf(o.r) === brand)
      .map((o) => ({ o, X: o.r.a === H ? o.r.b : o.r.a }));
    if (spokes.length < 2) continue;
    for (let i = 0; i < spokes.length; i++) {
      for (let k = i + 1; k < spokes.length; k++) {
        const s1 = spokes[i], s2 = spokes[k];
        if (s1.X === s2.X || byKey.has(pairKey(s1.X, s2.X))) continue;
        const X = AP[s1.X], Y = AP[s2.X];
        const dXY = dist(X, Y);
        if (dXY < 600) continue;
        const detour = (s1.o.d + s2.o.d) / dXY;
        if (detour > 1.6) continue;
        const b1 = bankOf(s1.o.r), b2 = bankOf(s2.o.r);
        // 웨이브가 맞고 허브가 덜 붐빌수록 환승이 잘 이어진다
        const pen = (1 - (detour - 1) * 1.25) * connectFactor(b1, b2) * Math.min(cong[b1], cong[b2]);
        const D = marketDemand(S, X, Y);
        const frac = classFrac(dXY);
        const Q = Math.min(s1.o.Q, s2.o.Q);
        for (const c of CLASSES) {
          if (!s1.o.cap[c] || !s2.o.cap[c]) continue;
          const ratio = (s1.o.fares[c] / refFare(s1.o.d, c) + s2.o.fares[c] / refFare(s2.o.d, c)) / 2;
          const A = Q * Math.pow(1 / ratio, ELASTICITY[c]);
          const dem = D * frac[c] * TRANSFER_K * ((SHARE_K * A) / (SHARE_W0 + A)) * pen * hx;
          if (dem < 0.5) continue;
          requests.push({ legs: [s1.o, s2.o], c, dem, fare: refFare(dXY, c) * ratio, via: H });
        }
      }
    }
  }
  // 직항 승객을 먼저 태우고 남은 좌석을 환승객에게 비례 배분
  const reqSum = new Map();
  for (const q of requests) for (const o of q.legs) {
    const k = `${o.r.id}:${q.c}`;
    reqSum.set(k, (reqSum.get(k) || 0) + q.dem);
  }
  const fill = (o, c) => {
    const free = o.cap[c] - o.res.pax[c];
    const req = reqSum.get(`${o.r.id}:${c}`) || 0;
    return req > 0 ? clamp(free / req, 0, 1) : 0;
  };
  for (const q of requests) {
    const carried = q.dem * Math.min(fill(q.legs[0], q.c), fill(q.legs[1], q.c));
    if (carried <= 0) continue;
    const total = q.legs[0].d + q.legs[1].d;
    for (const o of q.legs) {
      o.xfer[q.c] += carried;
      o.xferRev += carried * 2 * q.fare * (o.d / total);
    }
    q.carried = carried;
  }
  return sum(requests, (q) => q.carried || 0);
}

/**
 * 제휴사 연결: 플레이어 노선과 제휴사(같은 얼라이언스·코드셰어) 노선이 만나는 공항에서 이어지는 여정.
 * 플레이어는 자기 구간의 남은 좌석에 태우고, 운임을 거리 비율로 나눠 받는다.
 */
function solveCodeshare(S, pOffers, rOffers) {
  const partnerAt = new Map();
  for (const o of rOffers) {
    if (!isPartner(S, o.ai)) continue;
    for (const P of [o.rr.a, o.rr.b]) {
      if (!partnerAt.has(P)) partnerAt.set(P, []);
      partnerAt.get(P).push(o);
    }
  }
  if (!partnerAt.size) return 0;
  const served = new Set(pOffers.map((o) => o.key));
  const seen = new Set();
  const requests = [];
  const modelX = bm(S, 'main').xfer;
  for (const po of pOffers) {
    if (po.freq <= 0 || brandOf(po.r) === 'lcc') continue; // 저가 자회사는 코드셰어하지 않는다
    for (const P of [po.r.a, po.r.b]) {
      const A = P === po.r.a ? po.r.b : po.r.a;
      for (const qo of partnerAt.get(P) || []) {
        const B = qo.rr.a === P ? qo.rr.b : qo.rr.a;
        const k = pairKey(A, B);
        if (B === A || served.has(k) || seen.has(k)) continue;
        const dAB = dist(AP[A], AP[B]);
        if (dAB < 600) continue;
        const detour = (po.d + qo.d) / dAB;
        if (detour > 1.6) continue;
        seen.add(k);
        const pen = 1 - (detour - 1) * 1.25;
        const D = marketDemand(S, AP[A], AP[B]);
        const frac = classFrac(dAB);
        const Q = Math.min(po.Q, qo.Q);
        for (const c of CLASSES) {
          if (!po.cap[c] || !qo.cap[c]) continue;
          const ratio = (po.fares[c] / refFare(po.d, c) + qo.fares[c] / refFare(qo.d, c)) / 2;
          const att = Q * Math.pow(1 / ratio, ELASTICITY[c]);
          const dem = D * frac[c] * TRANSFER_K * CODESHARE_K * ((SHARE_K * att) / (SHARE_W0 + att)) * pen * hubX(P) * modelX;
          if (dem < 0.5) continue;
          requests.push({ o: po, c, dem, rev: 2 * refFare(dAB, c) * ratio * (po.d / (po.d + qo.d)) });
        }
      }
    }
  }
  const reqSum = new Map();
  for (const q of requests) reqSum.set(`${q.o.r.id}:${q.c}`, (reqSum.get(`${q.o.r.id}:${q.c}`) || 0) + q.dem);
  let total = 0;
  for (const q of requests) {
    const free = q.o.cap[q.c] - q.o.res.pax[q.c] - q.o.xfer[q.c];
    const carried = q.dem * clamp(free / reqSum.get(`${q.o.r.id}:${q.c}`), 0, 1);
    if (carried <= 0) continue;
    q.o.xfer[q.c] += carried;
    q.o.xferRev += carried * q.rev;
    q.o.cs += carried;
    total += carried;
  }
  return total;
}

function svcCostPerPax(S, c, r) {
  const lcc = brandOf(r) === 'lcc' && S.lcc;
  const base = (4 + 5 * (lcc ? 2 : S.up.service)) * fx.svc(S, bm(S, r.brand));
  return c === 'y' ? base : c === 'j' ? base * 3 : base * 6;
}

/** 플레이어 노선 1개의 운항 비용 */
function playerRouteCosts(S, o) {
  const out = { fuel: 0, crew: 0, maint: 0, fees: 0, own: 0, hours: 0, kg: 0 };
  const hangar = baseInfo(S, o.r.a).hangar || baseInfo(S, o.r.b).hangar ? 0.9 : 1;
  const m = bm(S, o.r.brand);
  const crewMult = fx.crew(S, m), maintBase = fx.maint(S, m) * hangar, feeX = fx.fees(S, m);
  const A = AP[o.r.a], B = AP[o.r.b];
  for (const as of routeAssign(S, o.r)) {
    const a = findAc(S, as.ac);
    if (!a || a.deliver > 0) continue;
    const t = T[a.type];
    const h = as.freq * roundTripHours(o.d, t);
    out.own += weeklyOwnCost(a) * Math.min(1, h / utilH(S, a));
    out.hours += h;
    if (!isAvailable(a)) continue;
    const legs = as.freq * 2;
    const maintMult = maintBase * (1 + (100 - cond(a)) / 250); // 상태가 나쁘면 정비비가 늘어난다
    const lc = legCosts(S, t, o.d, legs, a.age / 52, { crewMult, maintMult });
    out.fuel += lc.fuel; out.crew += lc.crew; out.maint += lc.maint; out.kg += lc.kg;
    out.fees += legs * (500 + effSeats(t) * 7) * ((feeMult(A) + feeMult(B)) / 2) * feeX;
  }
  return out;
}

/** 노선 1개의 손익을 정리한다 (solveWeek·previewRoute 공용) */
function settleRoute(S, o, withXfer) {
  const r = o.r;
  const xfer = withXfer ? o.xfer : zero();
  const m = o.m || bm(S, r.brand);
  let localRev = 0, svc = 0, seats = 0, paxAll = 0, dem = 0, denied = 0, noshowRev = 0;
  const lfc = {};
  for (const c of CLASSES) {
    localRev += o.res.pax[c] * 2 * r.fares[c] * (c === 'j' ? o.corpDisc || 1 : 1);
    noshowRev += (o.res.noshow?.[c] || 0) * 2 * r.fares[c] * NO_SHOW_KEEP;
    denied += o.res.denied?.[c] || 0;
    const carried = o.res.pax[c] + xfer[c];
    svc += carried * 2 * svcCostPerPax(S, c, r);
    seats += o.cap[c];
    paxAll += carried;
    dem += o.res.dem[c];
    lfc[c] = o.cap[c] ? carried / o.cap[c] : null;
  }
  const lf = seats ? paxAll / seats : 0;
  // 수익 관리: 좌석이 잘 팔릴수록 비싼 운임 등급을 더 많이 남겨 판다
  const rmBoost = 1 + RM_YIELD * (S.up.rm || 0) * clamp((lf - 0.6) / 0.3, 0, 1);
  const base = localRev + (withXfer ? o.xferRev : 0);
  const paxRev = base * rmBoost + noshowRev;
  const deniedCost = denied * 2 * DENIED_COST;
  svc += paxRev * fx.commission(S, m) + deniedCost; // 판매·예약 수수료, 탑승 거절 보상
  const anc = paxAll * 2 * m.ancillary; // 수하물·좌석 지정 등 부가 수입
  const tons = o.cres?.t || 0;
  const cargo = {
    cap: o.cargoCap, tons, dem: o.cres?.dem || 0, rate: o.cargoRate,
    rev: tons * 2 * o.cargoRate, lf: o.cargoCap ? tons / o.cargoCap : null,
    handling: tons * 2 * CARGO_HANDLING * fx.cargoHandling(S),
  };
  const cost = playerRouteCosts(S, o);
  const rev = paxRev + cargo.rev + anc;
  const total = cost.fuel + cost.crew + cost.maint + cost.fees + cost.own + svc + cargo.handling;
  return {
    d: o.d, freq: o.freq, cap: o.cap, pax: { ...o.res.pax }, xfer: { ...xfer }, dem: { ...o.res.dem }, lfc,
    lf, paxDir: paxAll, spill: Math.max(0, dem - sum(CLASSES, (c) => o.res.pax[c])),
    denied: denied * 2, deniedCost, noshowRev, rmGain: base * (rmBoost - 1), comfort: o.comfort, acCond: o.acCond,
    rev, paxRev, anc, localRev, xferRev: withXfer ? o.xferRev : 0, csPax: withXfer ? o.cs : 0, cargo, ...cost, svc, handling: cargo.handling, cost: total, profit: rev - total,
  };
}

function groupMarkets(offers) {
  const m = new Map();
  for (const o of offers) {
    if (!m.has(o.key)) m.set(o.key, []);
    m.get(o.key).push(o);
  }
  return m;
}

/**
 * 이번 주 전체 네트워크를 정산한다. 노선마다 r.last / rr.last 를 채우고 요약을 돌려준다.
 */
export function solveWeek(S) {
  const pOffers = S.routes.map((r) => playerOffer(S, r));
  const rOffers = S.rivals.flatMap((ai) => ai.routes.map((rr) => rivalOffer(S, ai, rr)));
  const markets = groupMarkets([...pOffers, ...rOffers]);
  for (const [key, offers] of markets) {
    const [a, b] = key.split('-');
    solveMarket(S, AP[a], AP[b], offers);
    if (offers.some((o) => o.cargoCap > 0)) solveCargo(S, AP[a], AP[b], offers);
  }
  for (const o of pOffers) { o.xfer = zero(); o.xferRev = 0; o.cs = 0; }
  const xferPax = solveTransfers(S, pOffers);
  const csPax = solveCodeshare(S, pOffers, rOffers);

  const tot = { rev: 0, fuel: 0, crew: 0, maint: 0, fees: 0, svc: 0, own: 0, handling: 0, kg: 0, pax: 0, xferPax: xferPax * 2, csPax: csPax * 2, cargoT: 0, cargoRev: 0, anc: 0, denied: 0, deniedCost: 0, rmGain: 0, noshowRev: 0 };
  for (const o of pOffers) {
    const r = o.r;
    r.last = settleRoute(S, o, true);
    r.last.rivals = (markets.get(o.key) || []).filter((x) => x.kind === 'rival')
      .map((x) => ({ code: x.ai.code, color: x.ai.color, model: x.ai.model, partner: isPartner(S, x.ai), fareY: x.fares.y, freq: x.freq, pax: sum(CLASSES, (c) => x.res.pax[c]) }));
    r.hist = (r.hist || []).concat([Math.round(r.last.profit)]).slice(-26);
    const L = r.last;
    tot.rev += L.rev; tot.fuel += L.fuel; tot.crew += L.crew; tot.maint += L.maint; tot.kg += L.kg;
    tot.fees += L.fees; tot.svc += L.svc; tot.own += L.own; tot.handling += L.handling;
    tot.pax += sum(CLASSES, (c) => o.res.pax[c]) * 2;
    tot.cargoT += L.cargo.tons * 2; tot.cargoRev += L.cargo.rev; tot.anc += L.anc;
    tot.denied += L.denied; tot.deniedCost += L.deniedCost; tot.rmGain += L.rmGain; tot.noshowRev += L.noshowRev;
  }
  tot.pax += tot.xferPax + tot.csPax;

  for (const o of rOffers) {
    const rr = o.rr;
    let rev = 0, pax = 0, seats = 0;
    // 허브 항공사는 자사 환승객으로 남는 좌석을 일부 채운다 (환승 비율이 높은 허브일수록)
    const hub = o.ai.hubs.find((h) => h === rr.a || h === rr.b);
    const feed = hub ? clamp((AP[hub].xfer || 0) * 0.9, 0, 0.6) * MODEL[o.ai.model].xfer : 0;
    for (const c of CLASSES) {
      const conn = (o.cap[c] - o.res.pax[c]) * feed;
      rev += o.res.pax[c] * 2 * o.fares[c] + conn * 2 * o.fares[c] * 0.6 + (o.res.pax[c] + conn) * 2 * MODEL[o.ai.model].ancillary;
      pax += o.res.pax[c] + conn;
      seats += o.cap[c];
    }
    const tons = o.cres?.t || 0;
    const cost = rivalCost(S, rr, o.d, pax * 2, o.ai) + rev * 0.06 + tons * 2 * CARGO_HANDLING;
    rev += tons * 2 * o.cargoRate;
    // 플레이어 운임은 플레이어 브랜드 유형의 기본 운임 대비로 넘긴다 (가격 전쟁 판단용)
    const po = markets.get(o.key).find((x) => x.kind === 'player');
    rr.last = { rev, pax: pax * 2, lf: seats ? pax / seats : 0, cost, profit: rev - cost, playerFareN: po ? po.fares.y / po.m.fare : null };
  }
  return tot;
}

/** 노선 개설 미리보기: 환승을 빼고 이 노선만 정산 */
export function previewRoute(S, draft) {
  const r = { id: -1, a: draft.a, b: draft.b, fares: draft.fares, cargoRate: draft.cargoRate ?? 1, brand: draft.brand || 'main', bank: draft.bank || 0, sat: 60 };
  const saveAssign = S.assign, saveRoutes = S.routes;
  S.routes = [...S.routes, r];
  S.assign = [...S.assign, ...draft.assign.map((x) => ({ route: -1, ac: x.ac, freq: x.freq }))];
  try {
    const o = playerOffer(S, r);
    const offers = [o, ...S.rivals.flatMap((ai) => ai.routes.filter((rr) => pairKey(rr.a, rr.b) === o.key).map((rr) => rivalOffer(S, ai, rr)))];
    const D = solveMarket(S, AP[r.a], AP[r.b], offers);
    solveCargo(S, AP[r.a], AP[r.b], offers);
    const L = settleRoute(S, o, false);
    return { D, ...L, rivals: offers.length - 1 };
  } finally {
    S.routes = saveRoutes; S.assign = saveAssign;
  }
}
