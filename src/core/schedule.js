// 허브 스케줄 웨이브와 슬롯
// - 노선마다 출발 시간대(아침·낮·저녁·심야)를 정한다. 같은 시간대 노선끼리 환승이 잘 이어지고,
//   한 시간대에 편이 몰리면 허브가 붐벼 환승 연결이 나빠진다. 통금 공항은 심야편을 띄울 수 없다
// - 슬롯 조정 공항은 주간 출발 편수만큼 슬롯을 사야 하고, 80% 미만으로 8주 넘게 쓰면 남는 슬롯을 회수당한다
import { AP } from '../data/airports.js';
import { BANKS, CURFEW, NIGHT_BANK, SLOT_AIRPORTS } from '../data/schedule.js';
import { baseDepartures, baseSlots } from './bases.js';
import { money, notify } from './util.js';

/* ---------- 웨이브 ---------- */
export const bankOf = (r) => r.bank || 0;
export const curfewOn = (a, b) => CURFEW.has(a) || CURFEW.has(b);
export const bankAllowed = (a, b, bank) => bank !== NIGHT_BANK || !curfewOn(a, b);

/** 두 시간대 사이 환승 연결 배율: 같은 웨이브 1, 이웃 웨이브 0.55, 그 밖 0.25 */
export function connectFactor(b1, b2) {
  const d = Math.abs(b1 - b2);
  return d === 0 ? 1 : d === 1 || d === 3 ? 0.55 : 0.25;
}

/** 거점의 시간대별 주간 출발 편수 */
export function bankLoads(S, H) {
  const L = [0, 0, 0, 0];
  for (const as of S.assign) {
    const r = S.routes.find((x) => x.id === as.route);
    if (r && (r.a === H || r.b === H)) L[bankOf(r)] += as.freq;
  }
  return L;
}
/** 한 웨이브가 무리 없이 처리하는 출발 편수 (게이트 용량의 40%) */
export const bankCap = (S, H) => Math.max(10, Math.round(baseSlots(S, H) * 0.4));

/** 시간대별 허브 혼잡 배율 (1 이면 여유, 낮을수록 환승 연결이 끊긴다) */
export function hubCongestion(S, H) {
  const cap = bankCap(S, H);
  return bankLoads(S, H).map((l) => (l > cap ? cap / l : 1));
}

/** 새 노선의 기본 시간대: 아침 웨이브부터 채우고 넘치면 다음 웨이브로 */
export function autoBank(S, a, b, freq = 7) {
  const H = S.bases.includes(a) ? a : b;
  const L = bankLoads(S, H), cap = bankCap(S, H);
  for (const k of [0, 2, 1]) if (L[k] + freq <= cap) return k;
  return [0, 2, 1].sort((x, y) => L[x] - L[y])[0];
}

export function setBank(S, routeId, bank) {
  const r = S.routes.find((x) => x.id === routeId);
  if (!r || !BANKS[bank] || bankOf(r) === bank) return false;
  if (!bankAllowed(r.a, r.b, bank)) { notify(S, `${[r.a, r.b].filter((c) => CURFEW.has(c)).join('·')} 공항은 야간 통금이 있어 심야편을 띄울 수 없습니다.`, 'bad'); return false; }
  r.bank = bank;
  notify(S, `${r.a} ⇄ ${r.b} 출발 시간대를 ${BANKS[bank].name}으로 바꿨습니다.`);
  return true;
}

/* ---------- 슬롯 ---------- */
export const isSlotAirport = (code) => SLOT_AIRPORTS.has(code);
export const slotCost = (code) => Math.round(0.04e6 * AP[code].pop / 1e3) * 1e3;
export const slotsHeld = (S, code) => S.slots?.[code] || 0;

/** 남은 슬롯 (슬롯 공항이 아니면 제한 없음). 게임 준비 중에는 기득권으로 보고 제한하지 않는다 */
export function freeAirportSlots(S, code, exceptRoute = null, exceptAc = null) {
  if (!isSlotAirport(code) || S.grandfather) return Infinity;
  return Math.max(0, slotsHeld(S, code) - baseDepartures(S, code, exceptRoute, exceptAc));
}

export function buySlots(S, code, n, quiet = false) {
  n = Math.max(0, Math.round(n));
  if (!isSlotAirport(code) || !n) return false;
  const c = slotCost(code) * n;
  if (S.cash < c) { if (!quiet) notify(S, `${code} 슬롯 ${n}개를 살 자금이 부족합니다 (${money(c)}).`, 'bad'); return false; }
  S.cash -= c;
  S.slots[code] = slotsHeld(S, code) + n;
  S.slotIdle[code] = 0;
  notify(S, `${code} 주간 슬롯 ${n}개를 ${money(c)}에 샀습니다. 보유 ${S.slots[code]}개.`, 'good');
  return true;
}

export function sellSlots(S, code, n) {
  const spare = slotsHeld(S, code) - baseDepartures(S, code);
  n = Math.min(Math.round(n), spare);
  if (n <= 0) { notify(S, '쓰지 않는 슬롯이 없습니다.', 'bad'); return false; }
  const v = slotCost(code) * n * 0.7;
  S.slots[code] -= n;
  S.cash += v;
  notify(S, `${code} 슬롯 ${n}개를 ${money(v)}에 팔았습니다.`);
  return true;
}

/** 노선 개설에 필요한 추가 슬롯 */
export function slotNeeds(S, a, b, freq) {
  return [a, b].filter(isSlotAirport).map((code) => {
    const need = Math.max(0, freq - freeAirportSlots(S, code));
    return { code, need, cost: need * slotCost(code) };
  }).filter((x) => x.need > 0);
}

/** 실제 편수에 슬롯을 맞춘다 (게임 시작·인수합병 때 기득권 인정) */
export function grantUsedSlots(S) {
  for (const code of SLOT_AIRPORTS) {
    const used = baseDepartures(S, code);
    if (used > slotsHeld(S, code)) S.slots[code] = used;
  }
}

/** 쓰지 않으면 잃는다: 80% 미만으로 8주 넘게 쓴 공항은 남는 슬롯을 회수 */
export const SLOT_USE_MIN = 0.8;
export const SLOT_GRACE = 8;
export function slotsWeekly(S) {
  for (const code of Object.keys(S.slots)) {
    const held = slotsHeld(S, code);
    if (!held) continue;
    const used = baseDepartures(S, code);
    if (used >= held * SLOT_USE_MIN) { S.slotIdle[code] = 0; continue; }
    S.slotIdle[code] = (S.slotIdle[code] || 0) + 1;
    if (S.slotIdle[code] === SLOT_GRACE - 2) notify(S, `${code} 슬롯을 ${Math.round((used / held) * 100)}%만 쓰고 있습니다. 2주 안에 80% 이상 쓰지 않으면 남는 슬롯을 회수당합니다.`, 'bad');
    if (S.slotIdle[code] >= SLOT_GRACE) {
      const keep = Math.ceil(used / SLOT_USE_MIN);
      notify(S, `${code} 공항이 쓰지 않은 슬롯 ${held - keep}개를 회수했습니다.`, 'bad');
      S.slots[code] = keep;
      S.slotIdle[code] = 0;
    }
  }
}
