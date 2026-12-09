// 난이도 프리셋. 시작 화면의 세부 조정에서 각 값을 바꿀 수 있다.
export const DIFFICULTY_KEYS = [
  { key: 'cash', label: '시작 자본 배율', min: 0.3, max: 2, step: 0.1, fmt: (v) => `×${v.toFixed(1)}` },
  { key: 'rivals', label: '경쟁 항공사 수', min: 3, max: 30, step: 1, fmt: (v) => `${v}곳` },
  { key: 'aggression', label: '경쟁사 공격성', min: 0.4, max: 2, step: 0.1, fmt: (v) => `×${v.toFixed(1)}` },
  { key: 'aiCash', label: '경쟁사 자금 배율', min: 0.5, max: 3, step: 0.1, fmt: (v) => `×${v.toFixed(1)}` },
  { key: 'demand', label: '여객·화물 수요', min: 0.6, max: 1.4, step: 0.05, fmt: (v) => `×${v.toFixed(2)}` },
  { key: 'cost', label: '운영 비용', min: 0.7, max: 1.5, step: 0.05, fmt: (v) => `×${v.toFixed(2)}` },
  { key: 'events', label: '이벤트 빈도', min: 0, max: 2, step: 0.1, fmt: (v) => `×${v.toFixed(1)}` },
  { key: 'fuelVol', label: '유가 변동성', min: 0.3, max: 2.5, step: 0.1, fmt: (v) => `×${v.toFixed(1)}` },
  { key: 'interest', label: '대출 연 이자율', min: 0.02, max: 0.15, step: 0.005, fmt: (v) => `${(v * 100).toFixed(1)}%` },
  { key: 'bankrupt', label: '파산 유예 (주)', min: 2, max: 16, step: 1, fmt: (v) => `${v}주` },
];

export const DIFFICULTIES = {
  easy: { name: '쉬움', desc: '자금 여유, 경쟁사 8곳, 순한 경쟁', cash: 1.5, rivals: 8, aggression: 0.6, aiCash: 0.8, demand: 1.15, cost: 0.9, events: 0.7, fuelVol: 0.7, interest: 0.05, bankrupt: 12 },
  normal: { name: '보통', desc: '경쟁사 12곳, 표준 경제', cash: 1, rivals: 12, aggression: 1, aiCash: 1, demand: 1, cost: 1, events: 1, fuelVol: 1, interest: 0.065, bankrupt: 8 },
  hard: { name: '어려움', desc: '경쟁사 16곳, 공격적인 가격 전쟁, 비싼 운영', cash: 0.7, rivals: 16, aggression: 1.4, aiCash: 1.6, demand: 0.9, cost: 1.12, events: 1.3, fuelVol: 1.4, interest: 0.08, bankrupt: 6 },
  expert: { name: '전문가', desc: '경쟁사 20곳, 적은 자본, 혹독한 시장', cash: 0.5, rivals: 20, aggression: 1.8, aiCash: 2.2, demand: 0.82, cost: 1.22, events: 1.6, fuelVol: 1.8, interest: 0.1, bankrupt: 4 },
};

export function makeDifficulty(preset = 'normal', overrides = {}) {
  const base = DIFFICULTIES[preset] || DIFFICULTIES.normal;
  const d = { preset };
  for (const { key } of DIFFICULTY_KEYS) d[key] = overrides[key] ?? base[key];
  return d;
}
