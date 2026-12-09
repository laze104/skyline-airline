// 시나리오 정의. 판정 로직은 core/goals.js 에 있다.
export const SCENARIOS = [
  {
    id: 'free',
    name: '자유 경영',
    tag: 'SANDBOX',
    desc: '자본금 $180M으로 시작합니다. 기한 없이 마음껏 노선망을 키우세요.',
    cash: 180e6, debt: 0, rep: 50,
  },
  {
    id: 'asia',
    name: '아시아의 별',
    tag: '5년 · 1위',
    desc: '5년(260주) 안에 주간 승객 25,000명을 넘기고 업계 승객 순위 1위에 오르세요.',
    cash: 180e6, debt: 0, rep: 50, deadline: 260,
  },
  {
    id: 'rescue',
    name: '회생 작전',
    tag: '3년 · 부채 청산',
    desc: '현금 $20M, 부채 $140M, 낡은 기단과 적자 노선을 물려받았습니다. 3년(156주) 안에 부채를 모두 갚고 현금 $50M을 만드세요.',
    cash: 20e6, debt: 140e6, rep: 30, deadline: 156,
  },
  {
    id: 'oil',
    name: '오일 쇼크',
    tag: '2년 · 생존',
    desc: '유가가 평소의 두 배에 가깝게 치솟은 시대입니다. 2년(104주) 동안 누적 흑자를 내고 노선 12개 이상을 운항하세요.',
    cash: 180e6, debt: 0, rep: 50, deadline: 104, fuel: 1.55, fuelBase: 1.4,
  },
];
export const SCENARIO = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));

// 업계 칭호: 주간 승객 수 기준
export const TITLES = [
  { pax: 0, name: '신생 항공사' },
  { pax: 2000, name: '지역 항공사' },
  { pax: 10000, name: '국적 항공사' },
  { pax: 30000, name: '메이저 항공사' },
  { pax: 70000, name: '글로벌 캐리어' },
];

export const LIVERIES = ['#ffb547', '#ef4444', '#3b82f6', '#22c55e', '#e879f9', '#f8fafc'];
