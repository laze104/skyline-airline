// 공통 유틸리티: 수학, 거리, 난수, 알림
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + f(x), 0);

const R_EARTH = 6371;
const RAD = Math.PI / 180;

/** 두 공항 사이 대권 거리(km) */
export function dist(a, b) {
  const dLa = (b.lat - a.lat) * RAD;
  const dLo = (b.lng - a.lng) * RAD;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLo / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.sqrt(h));
}

/** 대권 위 f(0~1) 지점의 위경도와 진행 방위각 */
export function interpolateGreatCircle(a, b, f) {
  const φ1 = a.lat * RAD, λ1 = a.lng * RAD, φ2 = b.lat * RAD, λ2 = b.lng * RAD;
  const δ = dist(a, b) / R_EARTH;
  if (δ < 1e-9) return { lat: a.lat, lng: a.lng, bearing: 0 };
  const A = Math.sin((1 - f) * δ) / Math.sin(δ);
  const B = Math.sin(f * δ) / Math.sin(δ);
  const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
  const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
  const z = A * Math.sin(φ1) + B * Math.sin(φ2);
  const lat = Math.atan2(z, Math.sqrt(x * x + y * y));
  const lng = Math.atan2(y, x);
  const toLng = λ2 - lng;
  const bearing = Math.atan2(Math.sin(toLng) * Math.cos(φ2),
    Math.cos(lat) * Math.sin(φ2) - Math.sin(lat) * Math.cos(φ2) * Math.cos(toLng));
  return { lat: lat / RAD, lng: lng / RAD, bearing: bearing / RAD };
}

export const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** 저장 가능한 결정적 난수 (mulberry32). 상태는 S.rng 에 보관 */
export function rand(S) {
  let t = (S.rng = (S.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randRange = (S, a, b) => a + rand(S) * (b - a);
export const pick = (S, arr) => arr[Math.floor(rand(S) * arr.length)];

/** 게임 알림. UI가 S.inbox 를 비우면서 토스트로 보여준다 */
export function notify(S, msg, kind = 'info') {
  S.inbox.push({ msg, kind });
  S.news.unshift({ w: S.week, msg, kind });
  if (S.news.length > 80) S.news.length = 80;
}

export function dateLabel(week, startYear = 2027) {
  const y = startYear + Math.floor((week - 1) / 52);
  const wk = ((week - 1) % 52) + 1;
  return `${y}년 ${wk}주`;
}

export function money(v, sign = false) {
  const s = v < 0 ? '-' : sign && v > 0 ? '+' : '';
  v = Math.abs(v);
  if (v >= 1e9) return `${s}$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${s}$${(v / 1e6).toFixed(v >= 1e8 ? 0 : 1)}M`;
  if (v >= 1e4) return `${s}$${(v / 1e3).toFixed(0)}K`;
  if (v >= 1e3) return `${s}$${Math.round(v).toLocaleString('en-US')}`;
  return `${s}$${v.toFixed(0)}`;
}
export const pct = (v) => `${Math.round(v * 100)}%`;
export const int = (v) => Math.round(v).toLocaleString('ko-KR');
