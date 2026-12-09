// 연료 시장: 쌀 때 사서 탱크에 저장해두면 그 값으로 먼저 쓴다. 장기 고정 계약(이벤트)이 있으면 그 값이 우선
import { subLevel } from './effects.js';
import { money, notify } from './util.js';

export const TANK_BASE = 3000; // 톤
export const tankCap = (S) => TANK_BASE + 4000 * subLevel(S, 'fuelFarm');
/** 지금 시장에서 사는 값 ($/kg). 연료 저장 시설이 있으면 대량 구매 할인 */
export const buyPrice = (S) => S.fuel * (1 - 0.02 * subLevel(S, 'fuelFarm'));

/** 이번 주 노선 비용 계산에 쓸 실효 연료 단가 */
export function fuelPrice(S) {
  if (S.up.hedge > 0) return S.up.hedgePrice;
  return S.fuelEff ?? buyPrice(S);
}

export function buyFuel(S, tons) {
  const T = S.fuelTank;
  tons = Math.floor(Math.min(tons, tankCap(S) - T.stock));
  if (tons <= 0) { notify(S, '연료 탱크가 가득 찼습니다.'); return false; }
  const p = buyPrice(S);
  const cost = tons * 1000 * p;
  if (S.cash < cost) { notify(S, `자금이 부족합니다 (${money(cost)}).`, 'bad'); return false; }
  S.cash -= cost;
  T.avg = (T.stock * T.avg + tons * p) / (T.stock + tons);
  T.stock += tons;
  notify(S, `제트유 ${tons.toLocaleString()}t를 $${p.toFixed(3)}/kg에 샀습니다 (${money(cost)}).`, 'good');
  return true;
}

/** 정산 전: 지난주 소모량을 기준으로 탱크 재고와 시장가를 섞은 단가를 정한다 */
export function preSolveFuel(S) {
  const T = S.fuelTank;
  const market = buyPrice(S);
  const est = T.lastKg;
  const fromTank = Math.min(T.stock * 1000, est);
  S.fuelEff = est > 0 ? (fromTank * T.avg + (est - fromTank) * market) / est : market;
}

/** 정산 후: 실제 소모량만큼 탱크에서 뺀다 */
export function postSolveFuel(S, kg) {
  const T = S.fuelTank;
  T.lastKg = kg;
  if (S.up.hedge > 0) return;
  T.stock = Math.max(0, T.stock - kg / 1000);
  if (T.stock <= 0) T.avg = 0;
}

/** 자동 구매: 시장가가 설정값 이하로 내려가면 탱크를 채운다 */
export function autoBuyFuel(S) {
  const T = S.fuelTank;
  if (!T.autoBelow || S.fuel > T.autoBelow) return;
  const room = tankCap(S) - T.stock;
  if (room < 100) return;
  const afford = Math.floor((S.cash * 0.5) / (buyPrice(S) * 1000));
  if (afford >= 100) buyFuel(S, Math.min(room, afford));
}
