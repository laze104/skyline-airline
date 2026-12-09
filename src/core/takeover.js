// 경쟁사 주주 구성과 인수: 대표 지분(정부·모회사·창업주·경영진)과 우호 지분이 있어 장내 매수만으로는 경영권을 가져오기 어렵다.
// 공개매수로 웃돈을 얹어 유통 주식과 우호·대표 지분을 설득하고, 경쟁사는 자사주 매입·백기사로 방어한다.
// 주주 구성은 게임용 근사치이며 실제 회사의 지분 구조를 그대로 옮긴 것이 아니다.
import { OWNERSHIP, OWNER_TYPES } from '../data/rivals.js';
import { rivalValue, peaceful } from './ai.js';
import { clamp, money, notify, rand } from './util.js';

export const TENDER_PREMIUMS = [0.2, 0.35, 0.5, 0.7];
export const TENDER_COOLDOWN = 26;
/** 우리 지분이 이 이상이면 경쟁사가 방어에 나선다 */
export const DEFENSE_AT = 0.15;
const DEFENSE_COOLDOWN = 13;
const r2 = (x) => Math.round(x * 1000) / 1000;

export const ownerType = (ai) => OWNER_TYPES[ai.own?.type] || OWNER_TYPES.public;

/** 새 경쟁사의 주주 구성 */
export function makeOwnership(S, p) {
  const type = OWNERSHIP[p.key] || (p.model === 'lcc' ? 'family' : 'public');
  const T = OWNER_TYPES[type];
  const j = () => (rand(S) - 0.5) * 0.08;
  return { type, insider: r2(clamp(T.insider + j(), 0.03, 0.7)), friendly: r2(clamp(T.friendly + j(), 0, 0.3)) };
}

const own = (ai) => ai.own || (ai.own = { type: 'public', insider: 0.08, friendly: 0.2 });
/** 시장에서 살 수 있는 유통 주식 비율 */
export const floatPct = (ai) => Math.max(0, r2(1 - own(ai).insider - own(ai).friendly - ai.playerStake));
/** 경쟁사 쪽 방어 진영 (대표 + 우호) */
export const defenderPct = (ai) => own(ai).insider + own(ai).friendly;
/** 자금난: 대표·우호 주주가 지분을 내놓을 마음이 생긴다 */
export const distressed = (ai) => ai.cash < 0 || (ai.weekProfit < 0 && ai.cash < 40e6);

/** 블록별 공개매수 응찰 비율 (0~1). 웃돈이 클수록, 회사가 어려울수록 높다 */
export function acceptRates(ai, premium) {
  const T = ownerType(ai);
  const hard = distressed(ai);
  const floatRate = clamp(0.2 + premium, 0, 0.9); // 소액 주주는 웃돈이 클수록 많이 응하지만 끝까지 버티는 주주도 있다
  const friendlyNeed = hard ? 0.3 : 0.6;
  const friendlyRate = premium >= friendlyNeed ? clamp(0.5 + (premium - friendlyNeed) * 2, 0, 1) : 0;
  const insiderNeed = hard ? T.sellDistressed : T.sell;
  const insiderRate = insiderNeed != null && premium >= insiderNeed ? 1 : 0;
  return { floatRate, friendlyRate, insiderRate };
}

/** 공개매수 미리보기 (결과는 결정적이라 미리보기와 실제가 같다) */
export function tenderPreview(S, ai, premium) {
  const o = own(ai);
  const R = acceptRates(ai, premium);
  const fromFloat = r2(floatPct(ai) * R.floatRate);
  const fromFriendly = r2(o.friendly * R.friendlyRate);
  const fromInsider = r2(o.insider * R.insiderRate);
  const total = r2(fromFloat + fromFriendly + fromInsider);
  const price = rivalValue(ai) * (1 + premium);
  return { premium, fromFloat, fromFriendly, fromInsider, total, cost: total * price, after: r2(ai.playerStake + total), ...R };
}

export function tenderBlocker(S, ai) {
  if (ai.tenderCd > S.week) return `${ai.tenderCd - S.week}주 뒤에 다시 공개매수할 수 있습니다.`;
  if (ai.playerStake >= 0.75) return '이미 충분한 지분을 가지고 있습니다.';
  return null;
}

/** 공개매수: 웃돈을 얹어 주식을 사들인다. 경쟁사와의 관계는 크게 나빠진다 */
export function tenderOffer(S, aiId, premium) {
  const ai = S.rivals.find((x) => x.id === aiId);
  if (!ai) return false;
  const why = tenderBlocker(S, ai);
  if (why) { notify(S, why, 'bad'); return false; }
  const p = tenderPreview(S, ai, premium);
  if (p.total <= 0) { notify(S, `${ai.name} 주주들이 아무도 응하지 않았습니다. 웃돈을 더 얹거나 회사가 어려워질 때를 노리세요.`, 'bad'); ai.tenderCd = S.week + 4; return false; }
  if (S.cash < p.cost) { notify(S, `공개매수 자금이 부족합니다 (${money(p.cost)}).`, 'bad'); return false; }
  S.cash -= p.cost;
  const o = own(ai);
  o.friendly = r2(o.friendly - p.fromFriendly);
  o.insider = r2(o.insider - p.fromInsider);
  ai.playerStake = r2(Math.min(0.95, ai.playerStake + p.total));
  ai.tenderCd = S.week + TENDER_COOLDOWN;
  ai.rivalry = Math.min(100, (ai.rivalry || 0) + 30);
  const parts = [p.fromFloat && `유통 ${Math.round(p.fromFloat * 100)}%`, p.fromFriendly && `우호 주주 ${Math.round(p.fromFriendly * 100)}%`, p.fromInsider && `${ownerType(ai).label} ${Math.round(p.fromInsider * 100)}%`].filter(Boolean).join(', ');
  notify(S, `${ai.name} 공개매수 결과: ${parts}를 ${money(p.cost)}에 확보해 지분 ${Math.round(ai.playerStake * 100)}%가 됐습니다.${ai.playerStake >= 0.51 ? ' 경영권을 확보했습니다. 인수합병을 진행할 수 있습니다.' : ''}`, 'good');
  return true;
}

/** 경쟁사 경영권 방어: 우리 지분이 커지면 자사주 매입이나 백기사로 유통 주식을 줄인다 */
export function takeoverDefenseWeekly(S) {
  for (const ai of S.rivals) {
    if (ai.playerStake < DEFENSE_AT || ai.playerStake >= 0.51 || peaceful(S, ai) && ai.playerStake < 0.3) continue;
    if ((ai.defenseCd || 0) > S.week || rand(S) > 0.35) continue;
    const fl = floatPct(ai);
    if (fl <= 0.01) continue;
    const n = r2(Math.min(fl, 0.03 + rand(S) * 0.03));
    const cost = rivalValue(ai) * n * 1.1;
    const o = own(ai);
    if (ai.cash > cost * 2 && !distressed(ai)) {
      ai.cash -= cost;
      o.insider = r2(o.insider + n); // 자사주는 의결권이 없지만 시장에서 사라진다는 점에서 방어 진영에 넣는다
      notify(S, `${ai.name}이(가) 경영권 방어를 위해 자사주 ${Math.round(n * 100)}%를 사들였습니다.`, 'bad');
    } else if (!distressed(ai) || rand(S) < 0.4) {
      o.friendly = r2(o.friendly + n);
      notify(S, `${ai.name}에 백기사가 나타나 지분 ${Math.round(n * 100)}%를 우호 지분으로 확보했습니다.`, 'bad');
    } else continue;
    ai.defenseCd = S.week + DEFENSE_COOLDOWN;
  }
}
