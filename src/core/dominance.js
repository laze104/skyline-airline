// 공항 점령: 공항마다 주간 승객이 가장 많은 항공사가 그 공항을 장악한다
import { AP } from '../data/airports.js';
import { clamp, notify } from './util.js';

export const PLAYER = 'P';
/** 장악으로 인정하는 최소 주간 승객 (양방향 합) */
export const DOM_MIN_PAX = 300;
/** 장악한 공항에서 얻는 상품 매력 보너스 (현지 인지도·카운터·환승 동선) */
export const DOM_QUALITY = 1.03;
/** 이 차이 안쪽이면 '접전' (점유율 %p) */
export const CONTEST_GAP = 0.1;

/** 이번 주 공항별 항공사 승객 합계 */
export function airportTraffic(S) {
  const T = {};
  const add = (code, who, pax) => {
    if (!pax) return;
    const t = (T[code] ||= {});
    t[who] = (t[who] || 0) + pax;
  };
  for (const r of S.routes) {
    if (!r.last) continue;
    const p = (r.last.paxDir || 0) * 2;
    add(r.a, PLAYER, p); add(r.b, PLAYER, p);
  }
  for (const ai of S.rivals) for (const rr of ai.routes) {
    const p = rr.last ? rr.last.pax : 0;
    add(rr.a, ai.id, p); add(rr.b, ai.id, p);
  }
  return T;
}

/** 공항별 { l: 장악 항공사, s: 그 점유율, p: 우리 점유율, n: 2위 항공사, g: 1·2위 격차, t: 합계 } */
export function computeDominance(S) {
  const out = {};
  for (const [code, t] of Object.entries(airportTraffic(S))) {
    const total = Object.values(t).reduce((a, b) => a + b, 0);
    const rows = Object.entries(t).sort((a, b) => b[1] - a[1]);
    const [lead, lp] = rows[0];
    const second = rows[1];
    out[code] = {
      l: lp >= DOM_MIN_PAX ? lead : null,
      s: lp / total,
      p: (t[PLAYER] || 0) / total,
      n: second ? second[0] : null,
      g: second ? (lp - second[1]) / total : 1,
      t: Math.round(total),
    };
  }
  return out;
}

export const ledByPlayer = (S, code) => S.dom?.[code]?.l === PLAYER;
export const playerAirports = (S) => Object.keys(S.dom || {}).filter((c) => S.dom[c].l === PLAYER);
export const domQuality = (S, r) => (ledByPlayer(S, r.a) ? DOM_QUALITY : 1) * (ledByPlayer(S, r.b) ? DOM_QUALITY : 1);

/** 우리가 2위이고 1위와 격차가 작은 공항 (탈환 목표) */
export function contested(S) {
  return Object.entries(S.dom || {})
    .filter(([, d]) => d.l && d.l !== PLAYER && d.n === PLAYER && d.g <= CONTEST_GAP)
    .map(([code, d]) => ({ code, ...d })).sort((a, b) => a.g - b.g);
}
/** 우리가 1위지만 2위가 바짝 쫓아오는 공항 (방어 목표) */
export function threatened(S) {
  return Object.entries(S.dom || {})
    .filter(([, d]) => d.l === PLAYER && d.g <= CONTEST_GAP / 2)
    .map(([code, d]) => ({ code, ...d })).sort((a, b) => a.g - b.g);
}

/** 항공사별 장악 공항 수 (많은 순) */
export function domBoard(S) {
  const n = {};
  for (const d of Object.values(S.dom || {})) if (d.l) n[d.l] = (n[d.l] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1]);
}

/** 매주 정산 직후: 점령 지도를 갱신하고 우리 공항이 바뀌면 알린다 */
export function dominanceWeekly(S) {
  const before = new Set(playerAirports(S));
  S.dom = computeDominance(S);
  const after = playerAirports(S);
  S.domMax = Math.max(S.domMax || 0, after.length);
  if (S.week <= 2) return; // 첫 주는 조용히 채운다
  const gained = after.filter((c) => !before.has(c));
  const lost = [...before].filter((c) => !S.dom[c] || S.dom[c].l !== PLAYER);
  const name = (id) => S.rivals.find((ai) => ai.id === id)?.name || '경쟁사';
  for (const c of gained.slice(0, 2)) notify(S, `${AP[c].city}(${c}) 점령! 이 공항 승객 점유율 ${Math.round(S.dom[c].s * 100)}%로 1위입니다.`, 'good');
  if (gained.length > 2) notify(S, `그 밖에 공항 ${gained.length - 2}곳을 더 장악했습니다.`, 'good');
  for (const c of lost.slice(0, 2)) notify(S, S.dom[c]?.l ? `${AP[c].city}(${c})를 ${name(S.dom[c].l)}에 빼앗겼습니다.` : `${AP[c].city}(${c}) 장악이 풀렸습니다.`, 'bad');
}

/** 장악 공항 비중 (0~1, 지도 범례용) */
export const domShare = (S) => clamp(playerAirports(S).length / Math.max(1, Object.keys(S.dom || {}).length), 0, 1);
