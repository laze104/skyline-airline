// AI 경쟁 항공사: 실제 항공사 이름을 빌린 시뮬레이션. 전 세계 배치, 초기 노선망, 성격별 주간 경영 판단(가격 전쟁·증편·확장·2차 허브·단항), 라이벌 관계
import { makeOwnership } from './takeover.js';
import { AIRPORTS, AP } from '../data/airports.js';
import { T, defaultConfig, makeConfig, typeExists } from '../data/aircraft.js';
import { RIVAL_POOL, MODEL, PERSONA } from '../data/rivals.js';
import { allianceOpen, startYear, yearOf } from './era.js';
import { UTIL_H } from './constants.js';
import { marketDemand, refFare } from './demand.js';
import { roundTripHours } from './fleet.js';
import { isPartner } from './alliance.js';
import { clamp, dist, notify, pairKey, rand, pick } from './util.js';
import { bm } from './effects.js';

// 선호 기종 순서. 아직 나오지 않은 기종은 건너뛰므로 뒤쪽은 옛 시대용 대체 기종이다
const TYPE_PREF = {
  lcc: () => ['a320neo', 'b38m', 'a321neo', 'a21x', 'a320', 'b738'],
  hybrid: (d) => (d < 3000 ? ['a220', 'a320neo', 'b38m', 'a321neo', 'a320', 'b738'] : d < 7000 ? ['a21x', 'a339', 'b789', 'b763', 'a333'] : ['b789', 'a359', 'b772', 'a333']),
  fsc: (d, q) => (d < 2500 ? ['a320neo', 'b38m', 'a321neo', 'a320', 'b738'] : d < 6500 ? (q ? ['a359', 'b789', 'a333'] : ['a321neo', 'a333', 'b789', 'b763'])
    : (q ? ['a359', 'b77w', 'a35k', 'a388', 'b772', 'b744', 'a346'] : ['b789', 'b77w', 'a359', 'a35k', 'b772', 'b744', 'a346'])),
};
const BASE_REP = { lcc: 45, hybrid: 52, fsc: 57 };
const SVC_PER_PAX = { lcc: 6, hybrid: 10, fsc: 15 };
export const RIVAL_SHARES = 100e6;

const agg = (S) => S.diff?.aggression ?? 1;
/** 경쟁사 성격 */
export const persona = (ai) => PERSONA[ai.persona] || PERSONA.steady;
/** 우리와 싸우지 않는 관계: 이사회 지분 20% 이상, 제휴사, 우리 회사의 우호 주주 */
export const peaceful = (S, ai) => ai.playerStake >= 0.2 || isPartner(S, ai) || !!S.equity?.holders?.[ai.id]?.friendly;
export const RIVALRY_HOT = 60;
/** 서비스 품질 보정 (싱가포르항공 같은 프리미엄 항공사는 1보다 큼) */
export const rivalQ = (ai) => ai.q || 1;
export const baseRep = (ai) => BASE_REP[ai.model] + (rivalQ(ai) - 1) * 100;

function pickType(S, ai, d) {
  const y = yearOf(S);
  return TYPE_PREF[ai.model](d, rivalQ(ai) > 1.04).find((id) => T[id].range >= d * 1.03 && typeExists(T[id], y)) || null;
}

function rivalConfig(ai, t) {
  const m = MODEL[ai.model].cfg;
  if (m === 'all-y') return { y: t.seats, j: 0, f: 0 };
  const def = defaultConfig(t);
  if (m === 'hybrid') return makeConfig(t, Math.round(def.j * 0.6), 0);
  if (rivalQ(ai) > 1.04) return makeConfig(t, def.j * 1.3, def.f + (t.seats >= 300 ? 4 : 0));
  return def;
}

function newRivalRoute(S, ai, from, b) {
  const A = AP[from], B = AP[b];
  const d = dist(A, B);
  const typeId = pickType(S, ai, d);
  if (!typeId) return null;
  const t = T[typeId];
  const cfg = rivalConfig(ai, t);
  const seats = cfg.y + cfg.j + cfg.f;
  const freq = clamp(Math.round((marketDemand(S, A, B) * 0.16) / seats), 3, 21);
  const m = MODEL[ai.model].fare * (1 + (rivalQ(ai) - 1) * 0.8);
  return { id: S.nextId++, a: from, b, type: typeId, cfg, freq, fareMult: { y: m, j: m, f: m }, lossWeeks: 0, last: null, opened: S.week };
}

/**
 * 경쟁사를 고른다: 플레이어 허브를 쓰는 항공사(최대 3곳, 유형을 섞어서)를 먼저 넣고,
 * 나머지는 플레이어와 가까운 대륙부터 돌아가며 규모가 큰 항공사 순으로 채운다
 */
function chooseRivals(S, count) {
  const home = AP[S.hub];
  const pool = RIVAL_POOL.filter((p) => p.since <= startYear(S)); // 시작 연도에 이미 운항하던 항공사만
  const same = pool.filter((p) => p.hub === S.hub);
  const out = [];
  for (const m of ['fsc', 'lcc', 'hybrid']) {
    const p = same.filter((x) => x.model === m).sort((a, b) => b.size - a.size)[0];
    if (p && out.length < Math.min(3, count)) out.push(p);
  }
  const byCont = new Map();
  for (const p of pool) {
    if (out.includes(p)) continue;
    const c = AP[p.hub].continent;
    if (!byCont.has(c)) byCont.set(c, []);
    byCont.get(c).push(p);
  }
  const conts = [...byCont.entries()]
    .map(([c, list]) => [c, list.sort((x, y) => y.size - x.size || dist(home, AP[x.hub]) - dist(home, AP[y.hub]))])
    .sort((x, y) => Math.min(...x[1].map((p) => dist(home, AP[p.hub]))) - Math.min(...y[1].map((p) => dist(home, AP[p.hub]))));
  while (out.length < count && conts.some(([, l]) => l.length)) {
    for (const [, list] of conts) if (list.length && out.length < count) out.push(list.shift());
  }
  return out;
}

/** 사업 유형에 어울리는 성격을 무작위로 고른다 */
function pickPersona(S, p) {
  if (p.persona) return p.persona;
  if (p.model === 'fsc' && (p.q || 1) > 1.04) return 'premium';
  const w = { lcc: [['aggressive', 0.5], ['builder', 0.3], ['steady', 0.2]], hybrid: [['builder', 0.4], ['aggressive', 0.3], ['steady', 0.3]],
    fsc: [['steady', 0.4], ['builder', 0.3], ['aggressive', 0.15], ['premium', 0.15]] }[p.model];
  let x = rand(S);
  for (const [k, v] of w) if ((x -= v) < 0) return k;
  return 'steady';
}

/** 경쟁사 1곳을 만든다. scale 은 신생 항공사처럼 작게 시작할 때 쓴다 */
export function createRival(S, p, scale = 1) {
  const own = makeOwnership(S, p);
  const hub = p.hub;
  const ai = {
    id: p.key, name: p.name, code: p.code, model: p.model, q: p.q || 1, size: p.size,
    alliance: p.alliance && allianceOpen(S, p.alliance) ? p.alliance : null,
    persona: pickPersona(S, p), rivalry: 0,
    color: p.color, hub, hubs: [hub],
    cash: 350e6 * p.size * scale * (S.diff?.aiCash ?? 1), rep: 0, routes: [], weekProfit: 0, playerStake: 0, own,
  };
  ai.rep = baseRep(ai);
  const n = Math.max(3, Math.round((p.model === 'lcc' ? 7 : p.model === 'hybrid' ? 6 : 10) * p.size * scale * (0.7 + 0.3 * agg(S))));
  const cands = AIRPORTS.filter((a) => a.code !== hub && dist(AP[hub], a) > 300)
    .map((a) => ({ a, s: marketDemand(S, AP[hub], a) * (0.7 + rand(S) * 0.6) * (p.model === 'lcc' && dist(AP[hub], a) > 5000 ? 0.1 : 1) }))
    .sort((x, y) => y.s - x.s);
  for (const { a } of cands) {
    if (ai.routes.length >= n) break;
    const rr = newRivalRoute(S, ai, hub, a.code);
    if (rr) ai.routes.push(rr);
  }
  return ai;
}

export function createRivals(S) {
  const count = clamp(Math.round(S.diff?.rivals ?? 12), 1, RIVAL_POOL.length);
  return chooseRivals(S, count).map((p) => createRival(S, p));
}

export function rivalCapacity(rr) {
  return { y: rr.cfg.y * rr.freq, j: rr.cfg.j * rr.freq, f: rr.cfg.f * rr.freq };
}

/** 경쟁사 노선 1개의 주간 비용. 비용 구조는 플레이어와 같다 */
export function rivalCost(S, rr, d, paxTotal, ai) {
  const t = T[rr.type];
  const legs = rr.freq * 2;
  const bt = d / t.speed + 0.5;
  const A = AP[rr.a], B = AP[rr.b];
  const fees = legs * (500 + t.seats * 7) * ((0.7 + A.pop / 40) + (0.7 + B.pop / 40)) / 2;
  const m = MODEL[ai?.model || 'fsc'];
  const own = ((t.lease * 12) / 52) * ((rr.freq * roundTripHours(d, t)) / (UTIL_H * m.util));
  const ops = t.burn * bt * S.fuel * legs + (600 + t.seats * 4) * bt * legs * m.crew + (280 + t.seats * 2) * bt * legs * m.maint + fees * m.fees;
  return ops * (S.diff?.cost ?? 1) + own + paxTotal * SVC_PER_PAX[ai ? ai.model : 'fsc'] * (ai ? rivalQ(ai) : 1);
}

export function rivalFleetSize(ai) {
  const h = UTIL_H * MODEL[ai.model].util;
  return ai.routes.reduce((s, rr) => s + Math.ceil((rr.freq * roundTripHours(dist(AP[rr.a], AP[rr.b]), T[rr.type])) / h), 0);
}

/** 기업 가치 (주가 산정용) */
export function rivalValue(ai) {
  return Math.max(20e6, ai.cash + rivalFleetSize(ai) * 55e6 + Math.max(0, ai.weekProfit) * 52 * 3);
}
export const rivalSharePrice = (ai) => rivalValue(ai) / RIVAL_SHARES;

const playerServes = (S, a, b) => S.routes.some((r) => pairKey(r.a, r.b) === pairKey(a, b));
const nameOf = (rr) => `${rr.a}⇄${rr.b}`;

/** 매주 실행: 경쟁사 재무 반영, 4주마다 경영 판단 */
export function aiWeekly(S) {
  S.rivals.forEach((ai, idx) => {
    ai.weekProfit = ai.routes.reduce((s, rr) => s + (rr.last ? rr.last.profit : 0), 0) - 150e3 * ai.hubs.length;
    ai.cash += ai.weekProfit;
    ai.rep += (baseRep(ai) - ai.rep) * 0.05;
    if ((S.week + idx) % 4 !== 0) return;
    const P = persona(ai);
    reviewRoutes(S, ai);
    updateRivalry(S, ai);
    if ((ai.cash > 60e6 || (ai.routes.length < 3 && ai.cash > 15e6)) && ai.routes.length < 18 * ai.hubs.length && rand(S) < clamp(0.55 * agg(S) * P.expand, 0.15, 0.95)) expand(S, ai);
    if (ai.cash > 200e6 * (S.diff?.aiCash ?? 1) && ai.routes.length >= 12 && ai.hubs.length < 3 && rand(S) < 0.2 * agg(S) * P.expand) openSecondHub(S, ai);
    if (ai.cash < -80e6) restructure(S, ai);
  });
}

/** 라이벌 관계: 겹치는 노선·가격 전쟁·같은 허브가 쌓이면 올라가고, 시간이 지나면 식는다 */
function updateRivalry(S, ai) {
  const before = ai.rivalry || 0;
  if (peaceful(S, ai)) { ai.rivalry = Math.max(0, before - 10); return; }
  const mine = new Set(S.routes.map((r) => pairKey(r.a, r.b)));
  const overlap = ai.routes.filter((rr) => mine.has(pairKey(rr.a, rr.b)));
  const wars = overlap.filter((rr) => rr.war).length;
  const sameHub = ai.hubs.some((h) => S.bases.includes(h)) ? 2 : 0;
  ai.rivalry = clamp(before * 0.85 + (overlap.length * 0.8 + wars * 2 + sameHub) * persona(ai).agg, 0, 100);
  if (before < RIVALRY_HOT && ai.rivalry >= RIVALRY_HOT) notify(S, `${ai.name}이(가) 우리를 최대 라이벌로 지목했습니다. 가격 경쟁과 견제가 거세집니다.`, 'bad');
  if (before >= RIVALRY_HOT && ai.rivalry < RIVALRY_HOT - 15) notify(S, `${ai.name}와의 경쟁이 한풀 꺾였습니다.`, 'info');
}

function reviewRoutes(S, ai) {
  const st = MODEL[ai.model];
  const P = persona(ai);
  const aggP = agg(S) * P.agg;
  // 공격적이고 라이벌 관계가 뜨거울수록 작은 가격 차이에도 맞대응
  const warGap = (0.1 / agg(S)) * P.war * (1 - (ai.rivalry || 0) / 200);
  for (const rr of [...ai.routes]) {
    const L = rr.last;
    if (!L) continue;
    rr.lossWeeks = L.profit < 0 ? rr.lossWeeks + 4 : 0;
    // 기단 교체: 생산이 끝난 낡은 기종은 가끔 새 기종으로 바꾼다
    if (rand(S) < 0.03) {
      const nt = pickType(S, ai, dist(AP[rr.a], AP[rr.b]));
      if (nt && nt !== rr.type && T[rr.type].end && yearOf(S) >= T[rr.type].end) { rr.type = nt; rr.cfg = rivalConfig(ai, T[nt]); }
    }
    if (L.playerFareN && !peaceful(S, ai)) { // 지분 20% 이상·제휴사·우호 주주면 가격 전쟁을 하지 않는다
      // 사업 유형이 다르면 운임 수준도 다르다: 각자 유형의 기본 운임 대비로 비교해 '덤핑'일 때만 맞대응
      const ours = (refFare(dist(AP[rr.a], AP[rr.b])) * rr.fareMult.y) / st.fare;
      const theirs = L.playerFareN;
      if (theirs < ours * (1 - warGap) && rr.fareMult.y > st.minFare) {
        for (const c of ['y', 'j', 'f']) rr.fareMult[c] = Math.max(st.minFare, rr.fareMult[c] - 0.05 * aggP);
        if (aggP > 1.2 && rr.freq < 28) rr.freq += 1; // 증편으로 맞불
        if (!rr.war) notify(S, `${ai.name}이(가) ${nameOf(rr)} 운임을 인하했습니다. 가격 경쟁이 붙었습니다.`, 'bad');
        rr.war = true;
      } else rr.war = false;
    }
    if (L.lf > 0.9 && L.profit > 0) {
      for (const c of ['y', 'j', 'f']) rr.fareMult[c] = Math.min(st.fare * rivalQ(ai) * 1.15, rr.fareMult[c] + 0.03);
      if (rr.freq < 28) rr.freq += 1;
    }
    if (rr.lossWeeks >= Math.round((8 + 4 * (agg(S) - 1)) * P.cut)) {
      if (rr.freq > 3) {
        rr.freq = Math.max(3, Math.round(rr.freq * 0.7));
        rr.lossWeeks = 4;
      } else {
        ai.routes = ai.routes.filter((x) => x !== rr);
        if (playerServes(S, rr.a, rr.b)) notify(S, `${ai.name}이(가) 적자를 견디지 못하고 ${nameOf(rr)} 노선에서 철수했습니다!`, 'good');
      }
    }
  }
}

function expand(S, ai) {
  const countOffers = (k) => S.rivals.reduce((s, x) => s + x.routes.filter((rr) => pairKey(rr.a, rr.b) === k).length, 0)
    + (playerServes(S, ...k.split('-')) ? 1 : 0);
  const have = new Set(ai.routes.map((rr) => pairKey(rr.a, rr.b)));
  let best = null;
  for (let i = 0; i < 28; i++) {
    const from = pick(S, ai.hubs);
    const X = AIRPORTS[Math.floor(rand(S) * AIRPORTS.length)];
    const k = pairKey(from, X.code);
    if (X.code === from || have.has(k) || dist(AP[from], X) < 300) continue;
    let s = marketDemand(S, AP[from], X) / (1 + countOffers(k));
    if (ai.model === 'lcc' && dist(AP[from], X) > 5000) s *= 0.1;
    if (ai.persona !== 'premium' && !peaceful(S, ai) && playerServes(S, from, X.code)) { // 프리미엄형은 남의 노선을 노리지 않는다
      const pr = S.routes.find((r) => pairKey(r.a, r.b) === k);
      s *= 1 + 0.8 * agg(S) * persona(ai).agg * (pr?.last?.profit > 0 ? 1.5 : 1) * (1 + (ai.rivalry || 0) / 100); // 플레이어의 알짜 노선을 노림
    }
    if (!best || s > best.s) best = { from, X, s };
  }
  if (!best) return;
  const rr = newRivalRoute(S, ai, best.from, best.X.code);
  if (!rr) return;
  ai.routes.push(rr);
  ai.cash -= 15e6;
  if (playerServes(S, rr.a, rr.b)) notify(S, `${ai.name}이(가) 우리 ${nameOf(rr)} 노선에 신규 취항합니다! 주 ${rr.freq}회.`, 'bad');
  else S.news.unshift({ w: S.week, msg: `${ai.name}, ${AP[rr.a].city}–${AP[rr.b].city} 신규 취항`, kind: 'info' });
}

/** 다른 대륙의 대도시에 2차 허브를 연다. 공격성이 높으면 플레이어 허브에 들어오기도 한다 */
function openSecondHub(S, ai) {
  const taken = new Set(S.rivals.flatMap((x) => x.hubs));
  const conts = new Set(ai.hubs.map((h) => AP[h].continent));
  let cands = AIRPORTS.filter((a) => a.pop >= 10 && !taken.has(a.code) && !conts.has(a.continent));
  if (agg(S) * persona(ai).agg >= 1.3 && !ai.hubs.includes(S.hub) && rand(S) < 0.4 + (ai.rivalry || 0) / 200) cands = [AP[S.hub]];
  if (!cands.length) return;
  const h = pick(S, cands);
  ai.hubs.push(h.code);
  ai.cash -= 30e6;
  notify(S, `${ai.name}이(가) ${h.city}(${h.code})에 새 허브를 열었습니다.`, h.code === S.hub || S.bases.includes(h.code) ? 'bad' : 'info');
  for (let i = 0; i < 3; i++) expand(S, ai);
}

function restructure(S, ai) {
  ai.routes.sort((x, y) => (x.last?.profit ?? 0) - (y.last?.profit ?? 0));
  const cut = ai.routes.splice(0, 2);
  ai.cash += 40e6;
  notify(S, `${ai.name}이(가) 구조조정에 들어갔습니다. ${cut.map(nameOf).join(', ')} 노선 단항.`, 'good');
}
