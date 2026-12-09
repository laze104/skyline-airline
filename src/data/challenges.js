// 도전 모드: 변형 규칙과 주간 도전. 규칙 효과는 core/challenge.js 에서 적용한다.
//   start: 새 게임을 만들 때 시작 조건을 바꾼다 (diff, 자본, 유가, 조종사 풀)
//   나머지는 게임 중 해당 기능에서 hasMod(S, id) 로 막는다

export const MODIFIERS = [
  { id: 'fuel', name: '유가 폭등', desc: '유가가 평소의 1.7배에서 오르내립니다.', bonus: 0.25 },
  { id: 'swarm', name: '경쟁 지옥', desc: '경쟁사 30곳, 공격성 +0.5.', bonus: 0.35 },
  { id: 'broke', name: '빈털터리', desc: '시작 자본이 절반입니다.', bonus: 0.3 },
  { id: 'slump', name: '장기 불황', desc: '여객·화물 수요 -15%.', bonus: 0.25 },
  { id: 'chaos', name: '격동의 시대', desc: '무작위 사건 2배, 유가 변동 1.5배.', bonus: 0.2 },
  { id: 'pilots', name: '조종사 대란', desc: '구직 조종사가 1/3, 새로 나오는 인원도 적습니다.', bonus: 0.2 },
  { id: 'noLease', name: '리스 금지', desc: '항공기는 신조 주문이나 중고 구매로만 들입니다.', bonus: 0.2 },
  { id: 'noLoan', name: '무차입 경영', desc: '은행 대출을 받을 수 없습니다 (인도 잔금 담보 대출은 예외).', bonus: 0.2 },
  { id: 'oneFamily', name: '단일 기종', desc: '처음 들인 항공기의 기종 자격(예: A320 패밀리)만 운용할 수 있습니다.', bonus: 0.25 },
  { id: 'solo', name: '독고다이', desc: '얼라이언스 가입과 코드셰어가 막힙니다.', bonus: 0.15 },
];
export const MOD = Object.fromEntries(MODIFIERS.map((m) => [m.id, m]));

/** 같이 걸면 의미가 없는 조합 */
export const MOD_CONFLICT = [['noLease', 'oneFamily']];

export const CHALLENGE_KINDS = [
  { id: 'normal', name: '일반', desc: '원하는 조건을 직접 고릅니다. 변형 규칙을 걸면 점수 배율이 오릅니다.' },
  { id: 'random', name: '무작위 시작', desc: '허브·시작 연도·사업 유형과 변형 규칙 2개를 무작위로 정합니다.' },
  { id: 'weekly', name: '주간 도전', desc: '매주 바뀌는 같은 조건(같은 세계)으로 3년 동안 최고 점수에 도전합니다.' },
];

export const WEEKLY_WEEKS = 156;
export const WEEKLY_MODS = 3;
/** 무작위·주간 도전 허브 후보: 연간 이용객 1,500만 명 이상 */
export const RANDOM_HUB_MIN_PAX = 15;
