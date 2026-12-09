import RAW from './airports-raw.js';
import { TRAFFIC, demandIndex } from './airport-traffic.js';

const CONTINENT = {
  아시아: ['대한민국', '일본', '중국', '홍콩', '대만', '필리핀', '태국', '베트남', '싱가포르', '말레이시아', '인도네시아', '인도', '스리랑카', '몰디브', '네팔', '몽골', '카자흐스탄', '우즈베키스탄', '아랍에미리트', '카타르'],
  오세아니아: ['호주', '뉴질랜드', '미국(괌)'],
  유럽: ['영국', '프랑스', '독일', '네덜란드', '스페인', '이탈리아', '스위스', '오스트리아', '체코', '덴마크', '핀란드', '그리스', '포르투갈', '튀르키예', '러시아'],
  아프리카: ['이집트', '남아프리카공화국', '케냐', '에티오피아', '나이지리아', '모로코'],
  북미: ['미국', '캐나다', '멕시코'],
  남미: ['브라질', '아르헨티나', '칠레', '페루', '콜롬비아'],
};
const COUNTRY_TO_CONTINENT = Object.fromEntries(
  Object.entries(CONTINENT).flatMap(([cont, list]) => list.map((c) => [c, cont])),
);

// pax: 연간 이용객(백만 명), xfer: 환승객 비율, pop: 게임 수요지수 (출발·도착 승객 기준)
export const AIRPORTS = RAW.map(([code, city, country, lat, lng]) => {
  const [pax, xfer] = TRAFFIC[code];
  return { code, city, country, pax, xfer, pop: demandIndex(pax, xfer), lat, lng, continent: COUNTRY_TO_CONTINENT[country] || '기타' };
});

/** IATA 코드 → 공항 */
export const AP = Object.fromEntries(AIRPORTS.map((a) => [a.code, a]));

/** 시작 시 고를 수 있는 본사 허브 */
export const START_HUBS = ['ICN', 'HND', 'PUS', 'SIN', 'HKG', 'DXB', 'LHR', 'FRA', 'JFK', 'LAX', 'SYD', 'GRU'];

export const REG_PREFIX = {
  대한민국: 'HL', 일본: 'JA', 미국: 'N', 영국: 'G-', 독일: 'D-', 싱가포르: '9V-', 홍콩: 'B-',
  아랍에미리트: 'A6-', 호주: 'VH-', 브라질: 'PR-',
};

/** 운수권을 심사하는 나라 (해외 영토는 본국 당국이 맡는다) */
export const authority = (country) => (country === '미국(괌)' ? '미국' : country);
