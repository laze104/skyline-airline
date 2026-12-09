// 시대 진행: 시작 연도와 실제 항공 역사 사건. 효과는 게임 밸런스에 맞춘 근사치다.
// 사건 효과 키
//   demand: [{ all | country | countries | continent, from, weeks, recover }]  수요 배율 (recover 면 기간 동안 1로 회복)
//   cargo: { mult, weeks }            전 세계 화물 수요 배율
//   fuel: 배율                         유가에 곱한다
//   ground: { types, weeks }          해당 기종 전체 운항 정지
//   groundShare: { types, share, weeks } 해당 기종 중 일부 운항 정지 (엔진 점검 등)
//   cost: { perAc }                    항공기당 일회성 비용 (보험료 등)
//   interest: { add, weeks }           대출 금리 가산
//   choice: [{ label, desc, loan?, rate?, weeks?, morale?, cut? }] 선택지 (없으면 확인만)

export const START_ERAS = [
  { year: 2000, name: '2000 · 새천년', desc: '737-800·A320·747-400의 시대. 9·11, 사스, 금융위기, 팬데믹을 모두 겪습니다.' },
  { year: 2008, name: '2008 · 폭풍 전야', desc: '유가 최고치와 금융위기 직전. A380과 787이 막 등장합니다.' },
  { year: 2015, name: '2015 · 신기종 경쟁', desc: 'A350·737 MAX 시대. MAX 운항 정지와 팬데믹이 기다립니다.' },
  { year: 2027, name: '2027 · 현재', desc: '최신 기종으로 시작. 정해진 역사 사건 없이 무작위 사건만 일어납니다.' },
];
export const DEFAULT_START_YEAR = 2027;

/** 항공 수요 연 성장률 (게임 시작 시점 대비) */
export const DEMAND_GROWTH = 0.02;

export const HISTORY = [
  {
    y: 2001, w: 37, title: '9·11 테러', text: '미국 동부에서 여객기 테러가 일어났습니다. 전 세계 항공 수요가 얼어붙고 보험료가 치솟습니다.',
    demand: [{ all: true, from: 0.72, weeks: 30, recover: true }, { country: '미국', from: 0.55, weeks: 45, recover: true }], cost: { perAc: 150e3 },
  },
  { y: 2003, w: 11, title: '이라크 전쟁', text: '전쟁 위기로 유가가 뛰었습니다.', fuel: 1.18 },
  {
    y: 2003, w: 13, title: '사스(SARS) 확산', text: '중국·홍콩·대만·싱가포르·베트남을 중심으로 호흡기 감염병이 퍼져 여행 수요가 급감합니다.',
    demand: [{ countries: ['중국', '홍콩', '대만', '싱가포르', '베트남'], from: 0.45, weeks: 18, recover: true }],
  },
  { y: 2005, w: 35, title: '허리케인 카트리나', text: '미국 멕시코만 정유 시설이 멈춰 항공유 값이 크게 올랐습니다.', fuel: 1.2 },
  { y: 2008, w: 24, title: '유가 사상 최고치', text: '국제 유가가 배럴당 140달러를 넘었습니다.', fuel: 1.45 },
  {
    y: 2008, w: 38, title: '글로벌 금융위기', text: '대형 투자은행 파산으로 금융시장이 마비됐습니다. 출장·여행 수요가 줄고 대출 금리가 오릅니다.',
    demand: [{ all: true, from: 0.84, weeks: 60, recover: true }], interest: { add: 0.025, weeks: 52 },
  },
  { y: 2008, w: 47, title: '유가 폭락', text: '경기 침체로 유가가 반토막 났습니다. 연료를 싸게 사둘 기회입니다.', fuel: 0.6 },
  {
    y: 2010, w: 16, title: '아이슬란드 화산 폭발', text: '화산재가 유럽 하늘을 덮어 유럽 공항 대부분이 문을 닫았습니다.',
    demand: [{ continent: '유럽', from: 0.15, weeks: 2, recover: true }],
  },
  {
    y: 2011, w: 11, title: '동일본 대지진', text: '일본 동북부에 대지진과 쓰나미가 덮쳤습니다. 일본 여행 수요가 급감합니다.',
    demand: [{ country: '일본', from: 0.55, weeks: 20, recover: true }],
  },
  { y: 2014, w: 46, title: '셰일 혁명과 유가 하락', text: '미국 셰일 증산으로 유가가 크게 떨어졌습니다.', fuel: 0.65 },
  {
    y: 2019, w: 11, title: '737 MAX 전 세계 운항 정지', text: '연이은 사고로 각국 당국이 737 MAX의 운항을 멈췄습니다. 언제 풀릴지 모릅니다.',
    ground: { types: ['b38m', 'b39m'], weeks: 88 },
  },
  {
    y: 2020, w: 11, title: '코로나19 팬데믹', text: '각국이 국경을 닫았습니다. 여객 수요가 80% 가까이 사라지고, 화물 운임은 폭등합니다. 회복에는 2년 넘게 걸립니다.',
    demand: [{ all: true, from: 0.22, weeks: 130, recover: true }], cargo: { mult: 1.45, weeks: 90 },
    choice: [
      { label: '정부 긴급 대출 받기', desc: '$80M을 연 1%로 빌립니다. 갚기 전까지 유상증자를 할 수 없습니다.', loan: 80e6 },
      { label: '구조조정', desc: '운영비 15% 절감 52주, 직원 사기 -25', cut: { mult: 0.85, weeks: 52 }, morale: -25 },
      { label: '그대로 버티기', desc: '아무 조치 없이 현금으로 견딥니다' },
    ],
  },
  {
    y: 2022, w: 9, title: '러시아-우크라이나 전쟁', text: '유가가 치솟고 러시아 노선 수요가 사라졌습니다.',
    fuel: 1.35, demand: [{ country: '러시아', from: 0.2, weeks: 300 }],
  },
  { y: 2023, w: 22, title: '보복 여행 수요', text: '팬데믹 이후 억눌렸던 여행 수요가 폭발합니다.', demand: [{ all: true, from: 1.12, weeks: 26 }] },
  {
    y: 2023, w: 30, title: '기어드 터보팬 엔진 결함', text: '엔진 부품 결함으로 A320neo 패밀리와 A220 일부가 장기 점검에 들어갑니다.',
    groundShare: { types: ['a320neo', 'a321neo', 'a21x', 'a220'], share: 0.15, weeks: 40 },
  },
  {
    y: 2024, w: 2, title: '737 MAX 9 비상구 덮개 이탈', text: '비행 중 동체 패널이 떨어져 나가는 사고로 737 MAX 9이 3주간 점검에 들어갑니다.',
    ground: { types: ['b39m'], weeks: 3 },
  },
];
