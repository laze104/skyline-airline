// 기종 데이터. 가격·연료·좌석 수는 게임 밸런스용 근사치이며 실제 값과 다를 수 있다.
// seats: 전 좌석 이코노미 기준 최대 좌석 수 (좌석 공간 단위)
// burn: 시간당 연료 소모(kg), price: 신조 가격(USD), lease: 월 리스료(USD)
// eis: 실제 첫 취항 연도(이 해부터 시장에 나옴), end: 생산 종료 연도(이후로는 리스·중고만 가능)
export const TYPES = [
  { id: 'atr72', name: 'ATR 72-600', maker: 'ATR', cls: '터보프롭', seats: 72, range: 1500, speed: 510, burn: 620, price: 27e6, lease: 200e3, comfort: 0.92 , eis: 1997 },
  { id: 'q400', name: 'Dash 8-400', maker: 'De Havilland Canada', cls: '터보프롭', seats: 78, range: 2000, speed: 560, burn: 880, price: 32e6, lease: 225e3, comfort: 0.93 , eis: 2000 },
  { id: 'crj9', name: 'CRJ900', maker: 'Bombardier', cls: '리저널 제트', seats: 90, range: 2900, speed: 830, burn: 1550, price: 47e6, lease: 220e3, comfort: 0.94 , eis: 2003 },
  { id: 'e175', name: 'E175', maker: 'Embraer', cls: '리저널 제트', seats: 88, range: 3700, speed: 830, burn: 1500, price: 50e6, lease: 230e3, comfort: 0.97 , eis: 2005 },
  { id: 'e195e2', name: 'E195-E2', maker: 'Embraer', cls: '리저널 제트', seats: 146, range: 4800, speed: 830, burn: 1750, price: 67e6, lease: 300e3, comfort: 1.04 , eis: 2019 },
  { id: 'a220', name: 'A220-300', maker: 'Airbus', cls: '협동체', seats: 150, range: 6300, speed: 830, burn: 2000, price: 91e6, lease: 330e3, comfort: 1.05 , eis: 2016 },
  { id: 'a320', name: 'A320-200', maker: 'Airbus', cls: '협동체', seats: 180, range: 5700, speed: 830, burn: 2550, price: 98e6, lease: 320e3, comfort: 0.97 , eis: 1988, end: 2021 },
  { id: 'b738', name: '737-800', maker: 'Boeing', cls: '협동체', seats: 189, range: 5400, speed: 840, burn: 2550, price: 72e6, lease: 270e3, comfort: 0.97 , eis: 1998, end: 2020 },
  { id: 'a320neo', name: 'A320neo', maker: 'Airbus', cls: '협동체', seats: 186, range: 6300, speed: 830, burn: 2300, price: 110e6, lease: 380e3, comfort: 1.0 , eis: 2016 },
  { id: 'b38m', name: '737 MAX 8', maker: 'Boeing', cls: '협동체', seats: 189, range: 6500, speed: 840, burn: 2350, price: 121e6, lease: 385e3, comfort: 1.0 , eis: 2017 },
  { id: 'b39m', name: '737 MAX 9', maker: 'Boeing', cls: '협동체', seats: 200, range: 6100, speed: 840, burn: 2450, price: 128e6, lease: 405e3, comfort: 1.0 , eis: 2018 },
  { id: 'a321neo', name: 'A321neo', maker: 'Airbus', cls: '협동체', seats: 220, range: 7400, speed: 830, burn: 2600, price: 129e6, lease: 430e3, comfort: 1.0 , eis: 2017 },
  { id: 'a21x', name: 'A321XLR', maker: 'Airbus', cls: '협동체', seats: 210, range: 8700, speed: 830, burn: 2650, price: 142e6, lease: 470e3, comfort: 1.02 , eis: 2024 },
  { id: 'b763', name: '767-300ER', maker: 'Boeing', cls: '광동체', seats: 269, range: 11000, speed: 850, burn: 5400, price: 120e6, lease: 520e3, comfort: 0.98 , eis: 1988, end: 2014 },
  { id: 'a333', name: 'A330-300', maker: 'Airbus', cls: '광동체', seats: 335, range: 11700, speed: 870, burn: 5900, price: 180e6, lease: 700e3, comfort: 1.02 , eis: 1994 },
  { id: 'a339', name: 'A330-900', maker: 'Airbus', cls: '광동체', seats: 300, range: 13300, speed: 870, burn: 5300, price: 296e6, lease: 900e3, comfort: 1.08 , eis: 2018 },
  { id: 'b772', name: '777-200ER', maker: 'Boeing', cls: '광동체', seats: 340, range: 13000, speed: 900, burn: 7100, price: 300e6, lease: 950e3, comfort: 1.0 , eis: 1997, end: 2013 },
  { id: 'b789', name: '787-9', maker: 'Boeing', cls: '광동체', seats: 296, range: 14000, speed: 900, burn: 5400, price: 292e6, lease: 1.0e6, comfort: 1.12 , eis: 2014 },
  { id: 'b78x', name: '787-10', maker: 'Boeing', cls: '광동체', seats: 336, range: 11900, speed: 900, burn: 5800, price: 338e6, lease: 1.12e6, comfort: 1.12 , eis: 2018 },
  { id: 'a359', name: 'A350-900', maker: 'Airbus', cls: '광동체', seats: 325, range: 15000, speed: 900, burn: 5800, price: 317e6, lease: 1.05e6, comfort: 1.12 , eis: 2015 },
  { id: 'a35k', name: 'A350-1000', maker: 'Airbus', cls: '광동체', seats: 369, range: 16100, speed: 900, burn: 6700, price: 366e6, lease: 1.2e6, comfort: 1.14 , eis: 2018 },
  { id: 'b77w', name: '777-300ER', maker: 'Boeing', cls: '광동체', seats: 396, range: 13600, speed: 900, burn: 7500, price: 375e6, lease: 1.2e6, comfort: 1.06 , eis: 2004 },
  { id: 'b779', name: '777-9', maker: 'Boeing', cls: '광동체', seats: 426, range: 13500, speed: 905, burn: 7300, price: 442e6, lease: 1.45e6, comfort: 1.14 , eis: 2026 },
  { id: 'a346', name: 'A340-600', maker: 'Airbus', cls: '초대형', seats: 380, range: 14400, speed: 880, burn: 9500, price: 95e6, lease: 480e3, comfort: 0.98 , eis: 2002, end: 2011 },
  { id: 'b744', name: '747-400', maker: 'Boeing', cls: '초대형', seats: 416, range: 13400, speed: 900, burn: 11000, price: 90e6, lease: 450e3, comfort: 0.95 , eis: 1989, end: 2009 },
  { id: 'b748', name: '747-8', maker: 'Boeing', cls: '초대형', seats: 410, range: 14300, speed: 910, burn: 9500, price: 418e6, lease: 1.35e6, comfort: 1.1 , eis: 2012, end: 2023 },
  { id: 'a388', name: 'A380-800', maker: 'Airbus', cls: '초대형', seats: 525, range: 15000, speed: 900, burn: 11000, price: 445e6, lease: 1.5e6, comfort: 1.18 , eis: 2007, end: 2021 },
  // 화물기: seats 0, cargo = 1회 운항당 최대 화물(톤)
  { id: 'atr72f', name: 'ATR 72-600F', maker: 'ATR', cls: '화물기', seats: 0, cargo: 8, range: 1500, speed: 510, burn: 640, price: 30e6, lease: 210e3, comfort: 1 , eis: 2000 },
  { id: 'b38f', name: '737-800BCF', maker: 'Boeing', cls: '화물기', seats: 0, cargo: 23, range: 3700, speed: 840, burn: 2600, price: 42e6, lease: 240e3, comfort: 1 , eis: 2005 },
  { id: 'a332f', name: 'A330-200F', maker: 'Airbus', cls: '화물기', seats: 0, cargo: 65, range: 7400, speed: 870, burn: 5700, price: 220e6, lease: 800e3, comfort: 1 , eis: 2010 },
  { id: 'b77f', name: '777F', maker: 'Boeing', cls: '화물기', seats: 0, cargo: 102, range: 9000, speed: 900, burn: 7700, price: 352e6, lease: 1.25e6, comfort: 1 , eis: 2009 },
  { id: 'b748f', name: '747-8F', maker: 'Boeing', cls: '화물기', seats: 0, cargo: 137, range: 8100, speed: 910, burn: 9900, price: 420e6, lease: 1.4e6, comfort: 1 , eis: 2011, end: 2023 },
];

// 여객기 하부 화물칸 적재량(톤, 1회 운항)
const BELLY = {
  atr72: 0.5, q400: 0.6, crj9: 0.8, e175: 1, e195e2: 1.6, a220: 2, b738: 2.8, a320neo: 2.6, b38m: 2.8, b39m: 3, a321neo: 3.2, a21x: 2.6,
  a320: 2.4, b772: 20, b763: 12, a333: 15, a339: 14, b789: 15, b78x: 18, a359: 16, a35k: 20, b77w: 22, b779: 24, a346: 18, b744: 18, b748: 20, a388: 12,
};
for (const t of TYPES) t.belly = t.cargo ? 0 : BELLY[t.id] || 0;

export const isFreighter = (t) => t.cls === '화물기';
/** 1회 운항당 화물 적재량 (톤) */
export const cargoPerFlight = (t) => (t.cargo || 0) + t.belly;

export const T = Object.fromEntries(TYPES.map((t) => [t.id, t]));

/** 좌석 1석이 차지하는 공간 (이코노미=1) */
export const SPACE = { y: 1, j: 3, f: 5 };
export const CLASSES = ['y', 'j', 'f'];
export const CLASS_NAME = { y: '이코노미', j: '비즈니스', f: '퍼스트' };

export const isWidebody = (t) => t.cls === '광동체' || t.cls === '초대형';

/** 그 해에 리스·중고로라도 쓸 수 있는 기종인가 */
export const typeExists = (t, year) => year >= t.eis;
/** 그 해에 제조사에 신조 주문을 넣을 수 있는가 */
export const inProduction = (t, year) => year >= t.eis && (!t.end || year < t.end);

/**
 * 조종사 기종 자격(타입 레이팅) 묶음. 같은 묶음 안에서는 추가 훈련 없이 옮겨 탈 수 있다
 * (A320 패밀리, 737 계열, A330·A340 공통 자격 등)
 */
export const RATING = {
  atr: { name: 'ATR', types: ['atr72', 'atr72f'] },
  dash8: { name: 'Dash 8', types: ['q400'] },
  crj: { name: 'CRJ', types: ['crj9'] },
  ejet: { name: 'E-Jet', types: ['e175', 'e195e2'] },
  a220: { name: 'A220', types: ['a220'] },
  a320: { name: 'A320 패밀리', types: ['a320', 'a320neo', 'a321neo', 'a21x'] },
  b737: { name: '737', types: ['b738', 'b38m', 'b39m', 'b38f'] },
  b767: { name: '767', types: ['b763'] },
  a330: { name: 'A330·A340', types: ['a333', 'a339', 'a346', 'a332f'] },
  b787: { name: '787', types: ['b789', 'b78x'] },
  a350: { name: 'A350', types: ['a359', 'a35k'] },
  b777: { name: '777', types: ['b772', 'b77w', 'b779', 'b77f'] },
  b747: { name: '747', types: ['b744', 'b748', 'b748f'] },
  a380: { name: 'A380', types: ['a388'] },
};
export const ratingOf = (typeId) => Object.keys(RATING).find((k) => RATING[k].types.includes(typeId));
/** 항공기 1대를 운항하는 데 필요한 조종사 수 (교대 인원 포함) */
export const pilotsPerAc = (t) => (t.id === 'a388' ? 20 : isWidebody(t) || (t.cargo || 0) >= 60 ? 16 : t.seats && t.seats <= 100 ? 8 : 10);

/** 기종별 기본 좌석 구성 */
export function defaultConfig(t) {
  if (t.seats <= 100) return { y: t.seats, j: 0, f: 0 };
  if (!isWidebody(t)) {
    const j = 12;
    return { y: t.seats - j * SPACE.j, j, f: 0 };
  }
  const j = Math.round(t.seats * 0.1);
  const f = t.seats >= 400 ? 8 : 0;
  return { y: t.seats - j * SPACE.j - f * SPACE.f, j, f };
}

/** 좌석 구성 상한 (비즈니스는 공간의 45%, 퍼스트는 광동체만 공간의 12%) */
export function configLimits(t) {
  return {
    j: Math.floor((t.seats * 0.45) / SPACE.j),
    f: isWidebody(t) ? Math.floor((t.seats * 0.12) / SPACE.f) : 0,
  };
}

export function makeConfig(t, j, f) {
  const lim = configLimits(t);
  j = Math.max(0, Math.min(lim.j, Math.round(j)));
  f = Math.max(0, Math.min(lim.f, Math.round(f)));
  return { y: t.seats - j * SPACE.j - f * SPACE.f, j, f };
}
