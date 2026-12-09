// 거점 시설: 게이트(주간 출발 편수 한도), 주기장(소속 항공기 대기 공간), 라운지(상품 매력도), 격납고(정비비·마모 감소)
import { AP } from '../data/airports.js';
import { baseInfo } from './effects.js';
import { money, notify } from './util.js';

export const GATE_SLOTS = 40; // 게이트 1개당 주간 출발 편수
export const START_GATES = 3;
export const START_STANDS = 6; // 본사 허브 주기장
export const NEW_BASE_STANDS = 2;
export const LOUNGE_MAX = 2;
export const UPKEEP = { gate: 20e3, stand: 5e3, lounge: 45e3, hangar: 80e3 };
/** 주기장이 모자라 다른 공항에 세워 두는 항공기 1대의 주간 비용 */
export const REMOTE_PARKING = 30e3;

export const gateCost = (code) => 4e6 + AP[code].pop * 0.4e6;
export const loungeCost = (code, lvl) => (6e6 + AP[code].pop * 0.3e6) * lvl;
export const hangarCost = (code) => 30e6 + AP[code].pop * 0.5e6;
export const standCost = (code) => 1.5e6 + AP[code].pop * 0.1e6;

export function ensureBase(S, code, gates = 1, stands = NEW_BASE_STANDS) {
  if (!S.baseInfo[code]) S.baseInfo[code] = { gates, stands, lounge: 0, hangar: 0 };
  return S.baseInfo[code];
}

/** 항공기의 소속 거점 (예비기는 이곳에서 대기한다) */
export const acBase = (S, a) => (S.bases.includes(a.base) ? a.base : S.hub);
/** 거점에 소속된 (인도 완료) 항공기 */
export const basedAt = (S, code) => S.fleet.filter((a) => a.deliver === 0 && acBase(S, a) === code);
/** 주기장이 모자라 원격 주기하는 항공기 수 */
export const parkingOverflow = (S, code) => Math.max(0, basedAt(S, code).length - (baseInfo(S, code).stands || 0));

export function setAcBase(S, acId, code) {
  const a = S.fleet.find((x) => x.id === acId);
  if (!a || !S.bases.includes(code) || a.base === code) return false;
  a.base = code;
  const over = parkingOverflow(S, code);
  notify(S, `${a.reg}의 소속을 ${code}로 옮겼습니다.${over ? ` ${code} 주기장이 ${over}면 모자라 원격 주기료가 듭니다.` : ''}`, over ? 'bad' : 'info');
  return true;
}

/** 거점에서 출발하는 주간 편수. except 로 특정 (노선, 항공기) 배정을 뺄 수 있다 */
export function baseDepartures(S, code, exceptRoute = null, exceptAc = null) {
  let n = 0;
  for (const as of S.assign) {
    if (as.route === exceptRoute && as.ac === exceptAc) continue;
    const r = S.routes.find((x) => x.id === as.route);
    if (r && (r.a === code || r.b === code)) n += as.freq;
  }
  return n;
}

export const baseSlots = (S, code) => baseInfo(S, code).gates * GATE_SLOTS;

/** 거점에 남은 출발 편수. 거점이 아니면 제한 없음 */
export function freeSlots(S, code, exceptRoute = null, exceptAc = null) {
  if (!S.bases.includes(code)) return Infinity;
  return Math.max(0, baseSlots(S, code) - baseDepartures(S, code, exceptRoute, exceptAc));
}

function pay(S, cost) {
  if (S.cash < cost) { notify(S, `자금이 부족합니다 (${money(cost)}).`, 'bad'); return false; }
  S.cash -= cost;
  return true;
}

export function buyGate(S, code) {
  if (!S.bases.includes(code) || !pay(S, gateCost(code))) return false;
  const b = ensureBase(S, code);
  b.gates++;
  notify(S, `${code} 게이트를 ${b.gates}개로 늘렸습니다. 주간 출발 한도 ${b.gates * GATE_SLOTS}편.`, 'good');
  return true;
}

export function buyStand(S, code) {
  if (!S.bases.includes(code) || !pay(S, standCost(code))) return false;
  const b = ensureBase(S, code);
  b.stands = (b.stands || 0) + 1;
  notify(S, `${code} 주기장을 ${b.stands}면으로 늘렸습니다.`, 'good');
  return true;
}

export function upgradeLounge(S, code) {
  const b = ensureBase(S, code);
  if (!S.bases.includes(code) || b.lounge >= LOUNGE_MAX || !pay(S, loungeCost(code, b.lounge + 1))) return false;
  b.lounge++;
  notify(S, `${code} 라운지를 ${b.lounge}단계로 열었습니다. 이 공항을 지나는 노선 매력도 +${b.lounge * 5}%.`, 'good');
  return true;
}

export function buildHangar(S, code) {
  const b = ensureBase(S, code);
  if (!S.bases.includes(code) || b.hangar || !pay(S, hangarCost(code))) return false;
  b.hangar = 1;
  notify(S, `${code} 격납고 완공. 이 공항을 지나는 노선 정비비 -10%, 기단 마모 감소.`, 'good');
  return true;
}

/** 거점 시설 주간 유지비 */
export function facilitiesUpkeep(S) {
  let c = 0;
  for (const code of S.bases) {
    const b = baseInfo(S, code);
    c += b.gates * UPKEEP.gate + (b.stands || 0) * UPKEEP.stand + b.lounge * UPKEEP.lounge + b.hangar * UPKEEP.hangar;
  }
  return c;
}

/** 주기장 부족으로 내는 원격 주기료 (주간) */
export const remoteParkingCost = (S) => S.bases.reduce((s, code) => s + parkingOverflow(S, code) * REMOTE_PARKING, 0);
