// CEO 경력: 판이 끝나도 남는 경험치·레벨·업적·특성·명예의 전당.
// 경력 데이터는 게임 상태(S)와 따로 저장된다. 여기 함수들은 저장소를 모르는 순수 함수다.
import { AP } from '../data/airports.js';
import { HISTORY } from '../data/era.js';
import { LIVERIES } from '../data/scenarios.js';
import { MOD } from '../data/challenges.js';
import { companyValue } from './invest.js';
import { playerAirports } from './dominance.js';
import { avgSat } from './service.js';
import { friendlyPct } from './equity.js';
import { clamp, sum } from './util.js';

export const CAREER_VERSION = 1;
export const HALL_SIZE = 20;

export const LEVELS = [
  { xp: 0, name: '수습 CEO' },
  { xp: 300, name: '신임 CEO' },
  { xp: 800, name: '실력파 CEO' },
  { xp: 1500, name: '노련한 CEO' },
  { xp: 2500, name: '업계의 별' },
  { xp: 4000, name: '항공 전략가' },
  { xp: 6000, name: '하늘의 개척자' },
  { xp: 8500, name: '항공 거물' },
  { xp: 12000, name: '살아 있는 전설' },
  { xp: 16000, name: '항공의 아이콘' },
];
export const MAX_LEVEL = LEVELS.length;

/** 경력 레벨로 여는 시작 특성. 새 게임마다 슬롯 수만큼 고른다 */
export const PERKS = [
  { id: 'capital', level: 2, name: '투자자 인맥', desc: '시작 자본 +15%' },
  { id: 'veteran', level: 3, name: '베테랑 조종사', desc: '구직 조종사 +80명으로 시작' },
  { id: 'brand', level: 4, name: '스타 CEO', desc: '시작 평판 +10' },
  { id: 'maker', level: 5, name: '제조사 인맥', desc: '신조 생산 대기 -25%' },
  { id: 'diplomat', level: 6, name: '항공 외교관', desc: '운수권 승인 확률 +12%p' },
  { id: 'fuel', level: 7, name: '연료 비축', desc: '연료 탱크 3,000톤을 채우고 시작' },
  { id: 'board', level: 8, name: '이사회 장악', desc: '이사회 신임 80에서 시작' },
];
export const PERK = Object.fromEntries(PERKS.map((p) => [p.id, p]));
/** 특성 하나당 점수 배율 감소 */
export const PERK_SCORE_COST = 0.05;

export const EXTRA_LIVERIES = [
  { level: 2, colors: ['#14b8a6', '#f97316', '#a3e635', '#94a3b8'] },
  { level: 7, colors: ['#facc15', '#be123c', '#4f46e5', '#0e7490'] },
];
/** 이 레벨부터 아무 공항이나 본사 허브로 고를 수 있다 */
export const ANY_HUB_LEVEL = 4;

export function newCareer() {
  return { v: CAREER_VERSION, xp: 0, ach: {}, hall: [], weekly: {}, games: 0, best: 0 };
}
export function normalizeCareer(c) {
  if (!c || c.v !== CAREER_VERSION) return newCareer();
  return { ...newCareer(), ...c };
}

export function levelOf(xp) {
  let i = 0;
  LEVELS.forEach((l, k) => { if (xp >= l.xp) i = k; });
  return i + 1;
}
export function levelInfo(C) {
  const lv = levelOf(C.xp);
  const cur = LEVELS[lv - 1], next = LEVELS[lv];
  return { level: lv, name: cur.name, xp: C.xp, from: cur.xp, to: next?.xp ?? null, frac: next ? (C.xp - cur.xp) / (next.xp - cur.xp) : 1 };
}
export const perkSlots = (lv) => (lv >= 9 ? 3 : lv >= 6 ? 2 : lv >= 2 ? 1 : 0);
export const unlockedPerks = (lv) => PERKS.filter((p) => lv >= p.level);
export const liveries = (lv) => [...LIVERIES, ...EXTRA_LIVERIES.filter((x) => lv >= x.level).flatMap((x) => x.colors)];

/* ---------- 업적 ---------- */
const hist = (needle) => HISTORY.findIndex((h) => h.title.includes(needle));
const survived = (S, needle, weeks) => { const i = hist(needle); return i >= 0 && S.historyDone?.includes(i) && S.week - histWeek(S, i) >= weeks; };
const histWeek = (S, i) => (HISTORY[i].y - S.startYear) * 52 + HISTORY[i].w;
const pax = (S) => S.summary?.pax || 0;
const live = (S) => S.routes.filter((r) => r.last && r.last.freq > 0);
const continents = (S) => new Set(S.routes.flatMap((r) => [AP[r.a].continent, AP[r.b].continent])).size;
const countries = (S) => new Set(S.routes.flatMap((r) => [AP[r.a].country, AP[r.b].country])).size;
const delivered = (S) => S.fleet.filter((a) => a.deliver === 0).length;
const longest = (S) => Math.max(0, ...live(S).map((r) => r.last.d));

export const ACH_GROUPS = ['노선망', '규모', '운영', '점령', '경영', '경쟁', '역사', '도전'];
export const ACHIEVEMENTS = [
  { id: 'route1', g: '노선망', name: '첫 취항', desc: '노선 1개 운항', xp: 20, check: (S) => live(S).length >= 1 },
  { id: 'route10', g: '노선망', name: '노선망 구축', desc: '노선 10개 운항', xp: 50, check: (S) => live(S).length >= 10 },
  { id: 'route30', g: '노선망', name: '거미줄', desc: '노선 30개 운항', xp: 120, check: (S) => live(S).length >= 30 },
  { id: 'route60', g: '노선망', name: '하늘의 지도', desc: '노선 60개 운항', xp: 250, check: (S) => live(S).length >= 60 },
  { id: 'cont6', g: '노선망', name: '6대륙', desc: '6대륙 모두 취항', xp: 120, check: (S) => continents(S) >= 6 },
  { id: 'country20', g: '노선망', name: '세계 시민', desc: '20개 나라 취항', xp: 100, check: (S) => countries(S) >= 20 },
  { id: 'ultra', g: '노선망', name: '초장거리', desc: '12,000km 넘는 노선 운항', xp: 80, check: (S) => longest(S) >= 12000 },
  { id: 'bases5', g: '노선망', name: '멀티 허브', desc: '거점 5곳 운영', xp: 80, check: (S) => S.bases.length >= 5 },

  { id: 'pax10k', g: '규모', name: '국적 항공사', desc: '주간 승객 10,000명', xp: 60, check: (S) => pax(S) >= 10000 },
  { id: 'pax50k', g: '규모', name: '메이저', desc: '주간 승객 50,000명', xp: 150, check: (S) => pax(S) >= 50000 },
  { id: 'pax100k', g: '규모', name: '글로벌 캐리어', desc: '주간 승객 100,000명', xp: 300, check: (S) => pax(S) >= 100000 },
  { id: 'fleet25', g: '규모', name: '대형 기단', desc: '항공기 25대 운용', xp: 80, check: (S) => delivered(S) >= 25 },
  { id: 'fleet100', g: '규모', name: '백 대의 날개', desc: '항공기 100대 운용', xp: 250, check: (S) => delivered(S) >= 100 },
  { id: 'value1b', g: '규모', name: '유니콘', desc: '기업 가치 $1B', xp: 100, check: (S) => companyValue(S) >= 1e9 },
  { id: 'value10b', g: '규모', name: '항공 제국', desc: '기업 가치 $10B', xp: 300, check: (S) => companyValue(S) >= 10e9 },

  { id: 'otp95', g: '운영', name: '시계 같은 운항', desc: '노선 5개 이상에서 정시율 95%', xp: 60, check: (S) => live(S).length >= 5 && (S.ops?.otp ?? 0) >= 0.95 },
  { id: 'sat85', g: '운영', name: '승객이 먼저', desc: '노선 5개 이상에서 평균 만족도 85', xp: 80, check: (S) => live(S).length >= 5 && avgSat(S) >= 85 },
  { id: 'lf90', g: '운영', name: '만석 행진', desc: '노선 10개 이상에서 평균 탑승률 90%', xp: 80, check: (S) => live(S).length >= 10 && sum(live(S), (r) => r.last.lf) / live(S).length >= 0.9 },
  { id: 'cargo1k', g: '운영', name: '하늘의 물류', desc: '주간 화물 1,000톤', xp: 80, check: (S) => (S.summary?.cargoT || 0) >= 1000 },
  { id: 'rep90', g: '운영', name: '최고의 항공사', desc: '평판 90', xp: 100, check: (S) => S.rep >= 90 },

  { id: 'dom1', g: '점령', name: '깃발 꽂기', desc: '공항 1곳 장악', xp: 30, check: (S) => playerAirports(S).length >= 1 },
  { id: 'dom10', g: '점령', name: '지역 패자', desc: '공항 10곳 장악', xp: 100, check: (S) => playerAirports(S).length >= 10 },
  { id: 'dom25', g: '점령', name: '대륙의 지배자', desc: '공항 25곳 장악', xp: 200, check: (S) => playerAirports(S).length >= 25 },
  { id: 'dom50', g: '점령', name: '하늘의 제왕', desc: '공항 50곳 장악', xp: 400, check: (S) => playerAirports(S).length >= 50 },

  { id: 'q1', g: '경영', name: '이사회의 박수', desc: '분기 목표 3개 모두 달성', xp: 40, check: (S) => (S.board?.perfect || 0) >= 1 },
  { id: 'q4', g: '경영', name: '완벽한 한 해', desc: '4분기 연속 목표 모두 달성', xp: 200, check: (S) => (S.board?.streak || 0) >= 4 },
  { id: 'trust95', g: '경영', name: '절대 신임', desc: '이사회 신임 95', xp: 100, check: (S) => (S.board?.trust || 0) >= 95 },
  { id: 'lcc', g: '경영', name: '투 브랜드', desc: '저가 자회사 설립', xp: 50, check: (S) => !!S.lcc },
  { id: 'alliance', g: '경영', name: '동맹', desc: '얼라이언스 정회원', xp: 50, check: (S) => S.alliance?.status === 'member' },
  { id: 'friendly15', g: '경영', name: '든든한 우군', desc: '우호 지분 15%', xp: 80, check: (S) => friendlyPct(S) >= 0.149 },
  { id: 'rm3', g: '경영', name: '수익 관리의 달인', desc: '수익 관리 시스템 3단계', xp: 60, check: (S) => (S.up?.rm || 0) >= 3 },
  { id: 'debtfree', g: '경영', name: '무차입', desc: '현금 $200M 이상, 부채 0', xp: 60, check: (S) => S.debt <= 0 && S.cash >= 200e6 && S.week > 52 },

  { id: 'rank1', g: '경쟁', name: '업계 1위', desc: '주간 승객 순위 1위', xp: 150, check: (S) => S.rank1Weeks >= 1 },
  { id: 'rank1y', g: '경쟁', name: '왕좌를 지키다', desc: '1위를 52주 동안 유지', xp: 300, check: (S) => S.rank1Weeks >= 52 },
  { id: 'merge1', g: '경쟁', name: '인수합병', desc: '경쟁사 1곳 인수', xp: 100, check: (S) => (S.merged || 0) >= 1 },
  { id: 'merge3', g: '경쟁', name: '포식자', desc: '경쟁사 3곳 인수', xp: 250, check: (S) => (S.merged || 0) >= 3 },
  { id: 'tender', g: '경쟁', name: '경영권 수호', desc: '적대적 공개매수를 받고 26주를 버팀', xp: 120, check: (S) => S.tenderAt > 0 && S.week - S.tenderAt >= 26 },

  { id: 'y911', g: '역사', name: '9·11을 넘어', desc: '9·11 테러 뒤 1년 생존', xp: 120, check: (S) => survived(S, '9·11', 52) },
  { id: 'gfc', g: '역사', name: '금융위기 생존', desc: '글로벌 금융위기 뒤 1년 생존', xp: 120, check: (S) => survived(S, '금융위기', 52) },
  { id: 'covid', g: '역사', name: '팬데믹 생존', desc: '코로나19 팬데믹 뒤 2년 생존', xp: 200, check: (S) => survived(S, '코로나19', 104) },
  { id: 'decade', g: '역사', name: '10년 경영', desc: '한 회사를 10년 운영', xp: 200, check: (S) => S.week > 520 },

  { id: 'weekly', g: '도전', name: '주간 도전 완주', desc: '주간 도전 3년 완주', xp: 150, check: (S) => S.challenge?.kind === 'weekly' && S.challenge.done },
  { id: 'mods3', g: '도전', name: '고난의 길', desc: '변형 규칙 3개 이상으로 3년 생존', xp: 200, check: (S) => (S.challenge?.mods?.length || 0) >= 3 && S.week > 156 },
  { id: 'family20', g: '도전', name: '한 우물', desc: '단일 기종 규칙으로 항공기 20대', xp: 150, check: (S) => S.challenge?.mods?.includes('oneFamily') && delivered(S) >= 20 },
  { id: 'broke', g: '도전', name: '맨손의 기적', desc: '빈털터리 규칙으로 기업 가치 $500M', xp: 150, check: (S) => S.challenge?.mods?.includes('broke') && companyValue(S) >= 500e6 },
];
export const ACH = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

/** 새로 달성한 업적 목록 (C 는 바꾸지 않는다) */
export const newAchievements = (C, S) => ACHIEVEMENTS.filter((a) => !C.ach[a.id] && a.check(S));

/** 업적 달성 반영. 돌려주는 값은 얻은 경험치 */
export function grantAchievements(C, list, date = Date.now()) {
  let xp = 0;
  for (const a of list) { if (C.ach[a.id]) continue; C.ach[a.id] = date; xp += a.xp; }
  C.xp += xp;
  return xp;
}

/** 한 판의 경력 경험치: 점수에 비례 (상한 있음) */
export const runXp = (score) => clamp(Math.round(score / 10), 0, 800);

const RESULT_NAME = { bankrupt: '파산', fired: '해임', takeover: '경영권 상실', retired: '은퇴', win: '목표 달성', lose: '목표 실패', weekly: '주간 도전' };
export const resultName = (k) => RESULT_NAME[k] || k;

/** 판 종료 기록. 명예의 전당에 넣고 경험치를 준다. 이미 기록한 판이면 아무것도 하지 않는다 */
export function recordRun(C, S, kind, score, date = Date.now()) {
  if (S.recorded) return null;
  S.recorded = true;
  const row = {
    name: S.name, code: S.code, color: S.color, hub: S.hub, model: S.model, year: S.startYear, weeks: S.week - 1,
    score, kind, pax: Math.round(S.summary?.pax || 0), routes: S.routes.length, fleet: S.fleet.length,
    value: Math.round(companyValue(S)), mods: S.challenge?.mods || [], mode: S.challenge?.kind || 'normal', key: S.challenge?.key || null,
    diff: S.diff?.preset || 'normal', date,
  };
  C.hall = [...C.hall, row].sort((a, b) => b.score - a.score).slice(0, HALL_SIZE);
  C.games++;
  C.best = Math.max(C.best, score);
  if (row.key) C.weekly[row.key] = Math.max(C.weekly[row.key] || 0, score);
  const xp = runXp(score);
  C.xp += xp;
  return { row, xp, rank: C.hall.indexOf(row) + 1 };
}

export const modNames = (mods) => mods.map((m) => MOD[m]?.name || m).join(' · ');
