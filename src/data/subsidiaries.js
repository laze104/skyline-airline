// 자회사·부대사업. 단계(1~3)마다 비용이 늘고 효과가 커진다. 효과 적용은 core 각 모듈에서 subLevel() 로 조회한다.
export const SUBSIDIARIES = [
  { id: 'catering', name: '기내식 케이터링', baseCost: 18e6, desc: (l) => `기내 서비스 비용 -${8 * l}%, 외부 납품 수익`, income: (S, l, sm) => 20e3 * l + (sm?.pax || 0) * 0.3 * l },
  { id: 'ground', name: '지상조업 회사', baseCost: 28e6, desc: (l) => `공항 이용료 -${6 * l}%, 거점마다 외부 조업 수익`, income: (S, l) => 25e3 * l * S.bases.length },
  { id: 'mro', name: 'MRO 정비 회사', baseCost: 55e6, desc: (l) => `정비비 -${8 * l}%, 항공기 마모 -${10 * l}%, 외부 정비 수익`, income: (S, l) => 60e3 * l },
  { id: 'travel', name: '온라인 여행사', baseCost: 15e6, desc: (l) => `판매 수수료 6% → ${(6 - 1.2 * l).toFixed(1)}%`, income: (S, l) => 10e3 * l },
  { id: 'cargoTerminal', name: '화물 터미널', baseCost: 35e6, desc: (l) => `화물 처리비 -${15 * l}%, 화물 수요 +${6 * l}%`, income: (S, l) => 30e3 * l },
  { id: 'hotel', name: '공항 호텔 체인', baseCost: 45e6, desc: (l) => `평판에 비례한 숙박 수익, 평판 목표 +${l}`, income: (S, l) => 40e3 * l * (S.rep / 50) },
  { id: 'academy', name: '승무원 훈련원', baseCost: 22e6, desc: (l) => `승무원 비용 -${4 * l}%, 직원 사기 +${5 * l}`, income: () => 0 },
  { id: 'fuelFarm', name: '연료 저장 시설', baseCost: 30e6, desc: (l) => `연료 탱크 +${(4000 * l).toLocaleString()}t, 연료 구매가 -${2 * l}%`, income: () => 0 },
];
export const SUB = Object.fromEntries(SUBSIDIARIES.map((s) => [s.id, s]));
export const SUB_MAX_LEVEL = 3;
export const subCost = (id, nextLevel) => SUB[id].baseCost * nextLevel;
