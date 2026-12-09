// 허브 스케줄: 출발 시간대(웨이브), 혼잡 공항 슬롯, 야간 통금
/** 출발 시간대. q: 이 시간대 출발편의 상품 매력도 배율 */
export const BANKS = [
  { name: '아침', short: '아침', q: 1.05 },
  { name: '낮', short: '낮', q: 0.97 },
  { name: '저녁', short: '저녁', q: 1.04 },
  { name: '심야', short: '심야', q: 0.85 },
];
export const NIGHT_BANK = 3;

/** 야간 운항을 막는 공항 (통금) */
export const CURFEW = new Set(['FRA', 'SYD', 'ZRH', 'NRT', 'LHR', 'MUC', 'GMP']);

/** 슬롯 조정 공항 (IATA 레벨 3). 주간 출발 편수만큼 슬롯을 보유해야 한다 */
export const SLOT_AIRPORTS = new Set(['LHR', 'JFK', 'HND', 'NRT', 'FRA', 'CDG', 'AMS', 'HKG', 'PEK', 'PVG', 'SYD', 'MUC', 'ZRH', 'MAD', 'FCO', 'BCN', 'SIN', 'DXB', 'IST', 'ICN']);
/** 본사 허브가 슬롯 공항이면 처음부터 가진 기득권 슬롯 */
export const GRANDFATHER_SLOTS = 70;
