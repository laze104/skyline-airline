// AI 경쟁 항공사. 실제 항공사의 이름·허브·사업 유형·얼라이언스만 빌려 왔고,
// 게임 속 노선망·실적·경영 판단은 모두 시뮬레이션이며 실제 회사와 관계없다. 로고나 상표 이미지는 쓰지 않는다.
// model: lcc(저비용) / hybrid(하이브리드) / fsc(대형 풀서비스)
// size: 초기 노선망 규모 배율, q: 서비스 품질 보정(프리미엄 항공사)
// alliance: star / oneworld / skyteam / value / null
/**
 * 경쟁사 주주 구성 유형 (게임용 근사치, 실제 지분 구조와 다를 수 있다)
 *   insider: 대표 지분, friendly: 우호 지분(기관·제휴사), sell: 공개매수 웃돈이 이 이상이면 대표 지분도 판다 (null 이면 팔지 않음)
 *   sellDistressed: 회사가 자금난일 때의 기준
 */
export const OWNER_TYPES = {
  state: { label: '정부·국부펀드', insider: 0.55, friendly: 0.12, sell: null, sellDistressed: 0.3, desc: '국가가 지배하는 항공사입니다. 회사가 어려워져 민영화할 때가 아니면 대표 지분을 팔지 않습니다.' },
  parent: { label: '모회사', insider: 0.58, friendly: 0.05, sell: 0.6, sellDistressed: 0.25, desc: '항공 그룹의 자회사입니다. 모회사가 큰 웃돈이나 자금난이 있어야 넘깁니다.' },
  family: { label: '창업주·지주사', insider: 0.32, friendly: 0.15, sell: null, sellDistressed: 0.4, desc: '창업주 일가나 지주사가 지배합니다. 회사가 흔들릴 때만 지분을 내놓습니다.' },
  public: { label: '경영진·대주주', insider: 0.08, friendly: 0.22, sell: 0.5, sellDistressed: 0.2, desc: '지분이 넓게 흩어진 상장 항공사입니다. 기관·연기금이 우호 지분을 쥐고 있습니다.' },
};
/** 항공사별 주주 구성 유형. 없으면 사업 유형으로 정한다 (LCC는 창업주형, 나머지는 분산형) */
export const OWNERSHIP = {
  CA: 'state', MU: 'state', CZ: 'state', SQ: 'state', VN: 'state', GA: 'state', TG: 'state', EK: 'state', FZ: 'state', QR: 'state', TK: 'state',
  NZ: 'state', AY: 'state', TP: 'state', ET: 'state', MS: 'state', KQ: 'state', AT: 'state', SA: 'state', AR: 'state', MH: 'state',
  TR: 'parent', MM: 'parent', UO: 'parent', JQ: 'parent', VY: 'parent', LX: 'parent', KL: 'parent', IB: 'parent',
  KE: 'family', OZ: 'family', BR: 'family', AI: 'family', PR: 'family', AV: 'family', '7C': 'family', TW: 'family',
};

export const RIVAL_POOL = [
  // 대한민국
  { key: 'KE', name: '대한항공', code: 'KE', model: 'fsc', hub: 'ICN', alliance: 'skyteam', size: 1.3, color: '#5aa9e6' },
  { key: 'OZ', name: '아시아나항공', code: 'OZ', model: 'fsc', hub: 'ICN', alliance: 'star', size: 1.0, color: '#c9a66b' },
  { key: '7C', name: '제주항공', code: '7C', model: 'lcc', hub: 'ICN', alliance: 'value', size: 0.9, color: '#ff8a3d' },
  { key: 'YP', name: '에어프레미아', code: 'YP', model: 'hybrid', hub: 'ICN', alliance: null, size: 0.5, color: '#7dd3fc' },
  { key: 'TW', name: '티웨이항공', code: 'TW', model: 'lcc', hub: 'ICN', alliance: null, size: 0.8, color: '#ef4444' },
  // 일본·중화권
  { key: 'JL', name: '일본항공', code: 'JL', model: 'fsc', hub: 'HND', alliance: 'oneworld', size: 1.2, color: '#f87171', q: 1.05 },
  { key: 'NH', name: '전일본공수', code: 'NH', model: 'fsc', hub: 'HND', alliance: 'star', size: 1.3, color: '#60a5fa', q: 1.05 },
  { key: 'MM', name: '피치항공', code: 'MM', model: 'lcc', hub: 'KIX', alliance: null, size: 0.7, color: '#f472b6' },
  { key: 'CA', name: '중국국제항공', code: 'CA', model: 'fsc', hub: 'PEK', alliance: 'star', size: 1.3, color: '#dc2626' },
  { key: 'MU', name: '중국동방항공', code: 'MU', model: 'fsc', hub: 'PVG', alliance: 'skyteam', size: 1.3, color: '#3b82f6' },
  { key: 'CZ', name: '중국남방항공', code: 'CZ', model: 'fsc', hub: 'CAN', alliance: null, size: 1.4, color: '#38bdf8' },
  { key: '9C', name: '춘추항공', code: '9C', model: 'lcc', hub: 'PVG', alliance: null, size: 0.7, color: '#4ade80' },
  { key: 'CX', name: '캐세이퍼시픽', code: 'CX', model: 'fsc', hub: 'HKG', alliance: 'oneworld', size: 1.1, color: '#14b8a6', q: 1.08 },
  { key: 'UO', name: '홍콩익스프레스', code: 'UO', model: 'lcc', hub: 'HKG', alliance: null, size: 0.6, color: '#a855f7' },
  { key: 'BR', name: '에바항공', code: 'BR', model: 'fsc', hub: 'TPE', alliance: 'star', size: 0.9, color: '#22c55e', q: 1.05 },
  { key: 'CI', name: '중화항공', code: 'CI', model: 'fsc', hub: 'TPE', alliance: 'skyteam', size: 0.9, color: '#f9a8d4' },
  // 동남아·남아시아
  { key: 'SQ', name: '싱가포르항공', code: 'SQ', model: 'fsc', hub: 'SIN', alliance: 'star', size: 1.2, color: '#fbbf24', q: 1.12 },
  { key: 'TR', name: '스쿠트', code: 'TR', model: 'lcc', hub: 'SIN', alliance: 'value', size: 0.8, color: '#fde047' },
  { key: 'AK', name: '에어아시아', code: 'AK', model: 'lcc', hub: 'KUL', alliance: null, size: 1.0, color: '#f43f5e' },
  { key: 'MH', name: '말레이시아항공', code: 'MH', model: 'fsc', hub: 'KUL', alliance: 'oneworld', size: 0.8, color: '#0ea5e9' },
  { key: 'TG', name: '타이항공', code: 'TG', model: 'fsc', hub: 'BKK', alliance: 'star', size: 0.9, color: '#a78bfa' },
  { key: 'VN', name: '베트남항공', code: 'VN', model: 'fsc', hub: 'HAN', alliance: 'skyteam', size: 0.8, color: '#2dd4bf' },
  { key: 'VJ', name: '비엣젯항공', code: 'VJ', model: 'lcc', hub: 'SGN', alliance: null, size: 0.9, color: '#fb7185' },
  { key: 'PR', name: '필리핀항공', code: 'PR', model: 'fsc', hub: 'MNL', alliance: null, size: 0.7, color: '#93c5fd' },
  { key: '5J', name: '세부퍼시픽', code: '5J', model: 'lcc', hub: 'MNL', alliance: 'value', size: 0.8, color: '#facc15' },
  { key: 'GA', name: '가루다인도네시아', code: 'GA', model: 'fsc', hub: 'CGK', alliance: 'skyteam', size: 0.7, color: '#5eead4' },
  { key: 'AI', name: '에어인디아', code: 'AI', model: 'fsc', hub: 'DEL', alliance: 'star', size: 1.0, color: '#ef4444' },
  { key: '6E', name: '인디고', code: '6E', model: 'lcc', hub: 'DEL', alliance: null, size: 1.2, color: '#6366f1' },
  // 중동
  { key: 'EK', name: '에미레이트항공', code: 'EK', model: 'fsc', hub: 'DXB', alliance: null, size: 1.6, color: '#d4a017', q: 1.1 },
  { key: 'FZ', name: '플라이두바이', code: 'FZ', model: 'hybrid', hub: 'DXB', alliance: null, size: 0.8, color: '#fb923c' },
  { key: 'QR', name: '카타르항공', code: 'QR', model: 'fsc', hub: 'DOH', alliance: 'oneworld', size: 1.4, color: '#a21caf', q: 1.12 },
  { key: 'TK', name: '터키항공', code: 'TK', model: 'fsc', hub: 'IST', alliance: 'star', size: 1.5, color: '#e11d48' },
  // 오세아니아
  { key: 'QF', name: '콴타스항공', code: 'QF', model: 'fsc', hub: 'SYD', alliance: 'oneworld', size: 1.1, color: '#f87171' },
  { key: 'JQ', name: '젯스타', code: 'JQ', model: 'lcc', hub: 'MEL', alliance: null, size: 0.8, color: '#fb923c' },
  { key: 'VA', name: '버진오스트레일리아', code: 'VA', model: 'hybrid', hub: 'BNE', alliance: null, size: 0.6, color: '#dc2626' },
  { key: 'NZ', name: '에어뉴질랜드', code: 'NZ', model: 'fsc', hub: 'AKL', alliance: 'star', size: 0.7, color: '#94a3b8' },
  // 유럽
  { key: 'BA', name: '영국항공', code: 'BA', model: 'fsc', hub: 'LHR', alliance: 'oneworld', size: 1.4, color: '#60a5fa' },
  { key: 'AF', name: '에어프랑스', code: 'AF', model: 'fsc', hub: 'CDG', alliance: 'skyteam', size: 1.3, color: '#3b82f6' },
  { key: 'LH', name: '루프트한자', code: 'LH', model: 'fsc', hub: 'FRA', alliance: 'star', size: 1.4, color: '#facc15' },
  { key: 'KL', name: 'KLM 네덜란드항공', code: 'KL', model: 'fsc', hub: 'AMS', alliance: 'skyteam', size: 1.1, color: '#38bdf8' },
  { key: 'IB', name: '이베리아항공', code: 'IB', model: 'fsc', hub: 'MAD', alliance: 'oneworld', size: 0.9, color: '#ef4444' },
  { key: 'VY', name: '부엘링', code: 'VY', model: 'lcc', hub: 'BCN', alliance: null, size: 0.8, color: '#fde047' },
  { key: 'LX', name: '스위스국제항공', code: 'LX', model: 'fsc', hub: 'ZRH', alliance: 'star', size: 0.8, color: '#f43f5e', q: 1.05 },
  { key: 'AY', name: '핀에어', code: 'AY', model: 'fsc', hub: 'HEL', alliance: 'oneworld', size: 0.7, color: '#c7d2fe' },
  { key: 'TP', name: 'TAP 포르투갈항공', code: 'TP', model: 'fsc', hub: 'LIS', alliance: 'star', size: 0.7, color: '#4ade80' },
  // 아프리카
  { key: 'ET', name: '에티오피아항공', code: 'ET', model: 'fsc', hub: 'ADD', alliance: 'star', size: 1.0, color: '#84cc16' },
  { key: 'MS', name: '이집트항공', code: 'MS', model: 'fsc', hub: 'CAI', alliance: 'star', size: 0.8, color: '#0284c7' },
  { key: 'SA', name: '남아프리카항공', code: 'SA', model: 'fsc', hub: 'JNB', alliance: 'star', size: 0.6, color: '#f59e0b' },
  { key: 'KQ', name: '케냐항공', code: 'KQ', model: 'fsc', hub: 'NBO', alliance: 'skyteam', size: 0.6, color: '#dc2626' },
  { key: 'AT', name: '로열에어모로코', code: 'AT', model: 'fsc', hub: 'CMN', alliance: 'oneworld', size: 0.6, color: '#b91c1c' },
  // 북미
  { key: 'DL', name: '델타항공', code: 'DL', model: 'fsc', hub: 'ATL', alliance: 'skyteam', size: 1.6, color: '#e11d48' },
  { key: 'AA', name: '아메리칸항공', code: 'AA', model: 'fsc', hub: 'DFW', alliance: 'oneworld', size: 1.6, color: '#94a3b8' },
  { key: 'UA', name: '유나이티드항공', code: 'UA', model: 'fsc', hub: 'ORD', alliance: 'star', size: 1.6, color: '#2563eb' },
  { key: 'WN', name: '사우스웨스트항공', code: 'WN', model: 'lcc', hub: 'LAS', alliance: null, size: 1.2, color: '#fbbf24' },
  { key: 'B6', name: '제트블루', code: 'B6', model: 'hybrid', hub: 'JFK', alliance: null, size: 0.9, color: '#1d4ed8' },
  { key: 'AS', name: '알래스카항공', code: 'AS', model: 'hybrid', hub: 'SEA', alliance: 'oneworld', size: 0.9, color: '#0f766e' },
  { key: 'AC', name: '에어캐나다', code: 'AC', model: 'fsc', hub: 'YYZ', alliance: 'star', size: 1.1, color: '#ef4444' },
  { key: 'AM', name: '아에로멕시코', code: 'AM', model: 'fsc', hub: 'MEX', alliance: 'skyteam', size: 0.8, color: '#1e3a8a' },
  { key: 'Y4', name: '볼라리스', code: 'Y4', model: 'lcc', hub: 'MEX', alliance: null, size: 0.7, color: '#c026d3' },
  // 남미
  { key: 'LA', name: '라탐항공', code: 'LA', model: 'fsc', hub: 'SCL', alliance: null, size: 1.1, color: '#be123c' },
  { key: 'G3', name: '골 항공', code: 'G3', model: 'lcc', hub: 'GRU', alliance: null, size: 0.8, color: '#f97316' },
  { key: 'AV', name: '아비앙카', code: 'AV', model: 'fsc', hub: 'BOG', alliance: 'star', size: 0.8, color: '#dc2626' },
  { key: 'AR', name: '아르헨티나항공', code: 'AR', model: 'fsc', hub: 'EZE', alliance: 'skyteam', size: 0.6, color: '#7dd3fc' },
];

/** 2000년 이후 세워진(또는 저비용 항공사로 재출범한) 항공사의 첫 운항 연도. 그 전에 시작하면 나중에 신생 항공사로 등장한다 */
const SINCE = {
  '7C': 2006, TW: 2010, YP: 2017, MM: 2012, '9C': 2005, UO: 2006, TR: 2012, AK: 2001, VJ: 2011, '6E': 2006,
  FZ: 2009, JQ: 2004, VA: 2000, VY: 2004, B6: 2000, Y4: 2006, G3: 2001,
};
for (const p of RIVAL_POOL) p.since = SINCE[p.key] || 1990;

/**
 * 사업 유형. 경쟁사와 플레이어가 같은 표를 쓴다.
 * quality: 상품 매력도, fare: 기본 운임 배율, minFare: 가격 전쟁 하한, cfg: 기본 좌석 구성
 * crew·maint·svc·fees·commission: 비용 배율, ancillary: 승객 1명당 부가 수입($), xfer: 환승 수요 배율,
 * util: 항공기 주간 운용 시간 배율(빠른 회항), rep: 평판 목표 보정
 */
export const MODEL = {
  lcc: {
    label: 'LCC', name: '저비용 항공사', desc: '단일 이코노미석, 빠른 회항, 낮은 운임과 부가 수입. 환승·프리미엄 승객은 약합니다.',
    quality: 0.88, fare: 0.76, minFare: 0.55, cfg: 'all-y',
    crew: 0.72, maint: 0.85, svc: 0.35, fees: 0.8, commission: 0.4, ancillary: 22, xfer: 0.4, util: 1.12, rep: -3,
  },
  hybrid: {
    label: '하이브리드', name: '하이브리드 항공사', desc: '작은 비즈니스석과 유료 부가 서비스. 비용과 품질 사이의 균형형입니다.',
    quality: 0.94, fare: 0.9, minFare: 0.65, cfg: 'hybrid',
    crew: 0.88, maint: 0.92, svc: 0.7, fees: 0.92, commission: 0.7, ancillary: 10, xfer: 0.8, util: 1.06, rep: 0,
  },
  fsc: {
    label: 'FSC', name: '대형 풀서비스 항공사', desc: '퍼스트·비즈니스석, 허브 환승, 높은 운임. 비용이 가장 많이 듭니다.',
    quality: 1.0, fare: 1.0, minFare: 0.72, cfg: 'default',
    crew: 1, maint: 1, svc: 1, fees: 1, commission: 1, ancillary: 0, xfer: 1, util: 1, rep: 3,
  },
};
export const MODEL_KEYS = ['lcc', 'hybrid', 'fsc'];

export const ALLIANCES = {
  star: { since: 1997, name: '스타얼라이언스', short: 'Star', color: '#e5e7eb', fee: 25e6, dues: 180e3, minRep: 55, models: ['fsc', 'hybrid'] },
  oneworld: { since: 1999, name: '원월드', short: 'oneworld', color: '#a5b4fc', fee: 22e6, dues: 160e3, minRep: 55, models: ['fsc', 'hybrid'] },
  skyteam: { since: 2000, name: '스카이팀', short: 'SkyTeam', color: '#7dd3fc', fee: 20e6, dues: 150e3, minRep: 52, models: ['fsc', 'hybrid'] },
  value: { since: 2016, name: '밸류 얼라이언스', short: 'Value', color: '#fdba74', fee: 4e6, dues: 50e3, minRep: 35, models: ['lcc', 'hybrid'] },
};

/**
 * 경쟁사 성격. agg: 공격성 배율, war: 가격 전쟁 민감도(작을수록 쉽게 맞불), expand: 확장 확률 배율,
 * cut: 적자 노선 정리 속도, hostile: 우리 회사 지분을 노리는 성향
 */
export const PERSONA = {
  aggressive: { name: '공격형', desc: '가격 전쟁을 마다하지 않고 남의 알짜 노선을 노립니다.', agg: 1.4, war: 0.6, expand: 1.2, cut: 1.2, hostile: 1 },
  premium: { name: '프리미엄형', desc: '운임을 지키고 서비스로 승부합니다.', agg: 0.7, war: 2, expand: 0.8, cut: 1, hostile: 0.2 },
  steady: { name: '보수형', desc: '무리하게 넓히지 않고 손해 보는 노선은 빨리 접습니다.', agg: 0.8, war: 1.3, expand: 0.6, cut: 0.6, hostile: 0.3 },
  builder: { name: '확장형', desc: '허브와 노선을 공격적으로 늘리고 인수합병에도 관심이 많습니다.', agg: 1.1, war: 1, expand: 1.5, cut: 1.1, hostile: 0.7 },
};
