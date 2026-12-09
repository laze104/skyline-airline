// 얼라이언스 가입과 양자 코드셰어. 제휴 항공사는 가격 전쟁을 하지 않고, 공동 공항에서 승객을 이어 태운다
import { AP, authority } from '../data/airports.js';
import { ALLIANCES, MODEL } from '../data/rivals.js';
import { allianceOpen } from './era.js';
import { hasMod } from './challenge.js';
import { money, notify } from './util.js';

export const JOIN_WEEKS = 8;
export const MIN_ROUTES = 6;
export const LEAVE_COOLDOWN = 26;
export const CS_MIN_REP = 40;
export const csCost = (ai) => Math.round(3e6 * (ai.size || 1));
export const csWeekly = (ai) => Math.round(30e3 * (ai.size || 1));

export const playerModel = (S) => S.model || 'fsc';
export const memberOf = (S) => (S.alliance?.status === 'member' ? S.alliance.id : null);

/** 플레이어와 제휴 관계인 경쟁사인가 (같은 얼라이언스 회원 또는 양자 코드셰어) */
export function isPartner(S, ai) {
  const id = memberOf(S);
  return (!!id && ai.alliance === id) || (S.codeshares || []).includes(ai.id);
}

export const partners = (S) => S.rivals.filter((ai) => isPartner(S, ai));

/** 가입할 수 없는 이유 (가능하면 null) */
export function joinBlocker(S, id) {
  const al = ALLIANCES[id];
  if (!al) return '없는 얼라이언스입니다.';
  if (hasMod(S, 'solo')) return '독고다이 규칙: 얼라이언스에 가입할 수 없습니다.';
  if (!allianceOpen(S, id)) return `${al.since}년에 출범합니다.`;
  if (S.alliance) return S.alliance.status === 'pending' ? '다른 가입 심사가 진행 중입니다.' : '이미 얼라이언스 회원입니다. 먼저 탈퇴하세요.';
  if (S.week < (S.allianceCooldown || 0)) return `탈퇴 후 ${S.allianceCooldown - S.week}주 동안은 가입할 수 없습니다.`;
  if (!al.models.includes(playerModel(S))) return `${MODEL[playerModel(S)].label} 항공사는 가입 대상이 아닙니다.`;
  if (S.rep < al.minRep) return `평판 ${al.minRep} 이상이 필요합니다.`;
  if (S.routes.length < MIN_ROUTES) return `노선 ${MIN_ROUTES}개 이상이 필요합니다.`;
  if (S.cash < al.fee) return `가입비가 부족합니다 (${money(al.fee)}).`;
  return null;
}

export function applyAlliance(S, id) {
  const why = joinBlocker(S, id);
  if (why) { notify(S, why, 'bad'); return false; }
  const al = ALLIANCES[id];
  S.cash -= al.fee;
  S.alliance = { id, status: 'pending', until: S.week + JOIN_WEEKS };
  notify(S, `${al.name} 가입을 신청했습니다 (${money(al.fee)}). 회원사 심사에 ${JOIN_WEEKS}주 걸립니다.`);
  return true;
}

export function leaveAlliance(S) {
  if (!S.alliance) return false;
  const al = ALLIANCES[S.alliance.id];
  const wasMember = S.alliance.status === 'member';
  S.alliance = null;
  S.allianceCooldown = S.week + LEAVE_COOLDOWN;
  if (wasMember) S.rep = Math.max(0, S.rep - 3);
  notify(S, wasMember ? `${al.name}에서 탈퇴했습니다. 평판 -3.` : `${al.name} 가입 신청을 취소했습니다. 가입비는 돌려받지 못합니다.`, 'bad');
  return true;
}

/** 코드셰어를 거절하는 이유 (가능하면 null) */
export function csBlocker(S, ai) {
  if (hasMod(S, 'solo')) return '독고다이 규칙: 코드셰어를 맺을 수 없습니다.';
  if ((S.codeshares || []).includes(ai.id)) return '이미 코드셰어 중입니다.';
  if (ai.model === 'lcc') return 'LCC는 코드셰어를 하지 않습니다.';
  const mine = memberOf(S);
  if (mine && ai.alliance === mine) return '같은 얼라이언스라 이미 제휴 중입니다.';
  if (mine && ai.alliance && ai.alliance !== mine) return '다른 얼라이언스 회원사라 거절했습니다.';
  if (S.rep < CS_MIN_REP) return `평판 ${CS_MIN_REP} 이상이어야 협상에 응합니다.`;
  if (S.cash < csCost(ai)) return `계약금이 부족합니다 (${money(csCost(ai))}).`;
  return null;
}

export function signCodeshare(S, aiId) {
  const ai = S.rivals.find((x) => x.id === aiId);
  if (!ai) return false;
  const why = csBlocker(S, ai);
  if (why) { notify(S, `${ai.name}: ${why}`, 'bad'); return false; }
  S.cash -= csCost(ai);
  S.codeshares.push(ai.id);
  notify(S, `${ai.name}와 코드셰어 계약 (${money(csCost(ai))}, 주 ${money(csWeekly(ai))}). 공동 취항 공항에서 승객을 이어 태우고 서로 가격 경쟁을 멈춥니다.`, 'good');
  return true;
}

export function endCodeshare(S, aiId) {
  const ai = S.rivals.find((x) => x.id === aiId);
  S.codeshares = S.codeshares.filter((x) => x !== aiId);
  if (ai) notify(S, `${ai.name}와의 코드셰어를 끝냈습니다.`);
}

/** 얼라이언스 회원사가 본사를 둔 나라는 운수권 심사가 쉬워진다 */
export function allianceRightsBonus(S, country) {
  const id = memberOf(S);
  const friends = S.rivals.filter((ai) => (id && ai.alliance === id) || (S.codeshares || []).includes(ai.id));
  return friends.some((ai) => authority(AP[ai.hub].country) === country) ? 0.15 : 0;
}

/** 주간 회비·코드셰어 수수료 */
export function allianceCosts(S) {
  let c = memberOf(S) ? ALLIANCES[S.alliance.id].dues : 0;
  for (const id of S.codeshares || []) {
    const ai = S.rivals.find((x) => x.id === id);
    if (ai) c += csWeekly(ai);
  }
  return c;
}

/** 주간 처리: 가입 심사 완료, 다른 얼라이언스 회원사와의 코드셰어 정리 */
export function allianceWeekly(S) {
  if (S.alliance && !ALLIANCES[S.alliance.id].models.includes(playerModel(S))) {
    notify(S, `사업 유형이 바뀌어 ${ALLIANCES[S.alliance.id].name}에서 탈퇴했습니다.`, 'bad');
    S.alliance = null;
    S.allianceCooldown = S.week + LEAVE_COOLDOWN;
  }
  const A = S.alliance;
  if (A?.status === 'pending' && S.week >= A.until) {
    A.status = 'member';
    A.since = S.week;
    const al = ALLIANCES[A.id];
    const dropped = S.codeshares.filter((id) => { const ai = S.rivals.find((x) => x.id === id); return ai?.alliance && ai.alliance !== A.id; });
    S.codeshares = S.codeshares.filter((id) => !dropped.includes(id));
    notify(S, `${al.name} 정회원이 됐습니다! 회원사와 승객을 이어 태우고 상품 매력도 +5%.${dropped.length ? ` 다른 얼라이언스와의 코드셰어 ${dropped.length}건은 해지됐습니다.` : ''}`, 'good');
  }
  S.codeshares = S.codeshares.filter((id) => S.rivals.some((x) => x.id === id)); // 합병된 항공사 정리
}
