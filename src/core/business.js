// 경영 투자, 대출, 거점
import { AP } from '../data/airports.js';
import { fleetValue } from './goals.js';
import { ensureBase, facilitiesUpkeep, remoteParkingCost } from './bases.js';
import { allianceCosts } from './alliance.js';
import { hasRights } from './rights.js';
import { MODEL, ALLIANCES } from '../data/rivals.js';
import { LCC_WEEKLY } from './brand.js';
import { hasMod } from './challenge.js';
import { money, notify } from './util.js';

export const UPGRADES = {
  serviceUp: { cost: (S) => 3e6 * S.up.service, can: (S) => S.up.service < 5 },
  maint: { cost: (S) => 25e6 * (S.up.maint + 1), can: (S) => S.up.maint < 3 },
  ffp: { cost: () => 35e6, can: (S) => !S.up.ffp },
  marketing: { cost: () => 4e6, can: (S) => S.up.marketing === 0 },
};

export function buyUpgrade(S, key) {
  const u = UPGRADES[key];
  if (!u || !u.can(S)) return false;
  const c = u.cost(S);
  if (S.cash < c) { notify(S, `자금이 부족합니다 (${money(c)}).`, 'bad'); return false; }
  S.cash -= c;
  const up = S.up;
  if (key === 'serviceUp') { up.service++; notify(S, `기내 서비스를 ${up.service}단계로 올렸습니다.`, 'good'); }
  if (key === 'maint') { up.maint++; notify(S, `정비 센터 ${up.maint}단계 가동.`, 'good'); }
  if (key === 'ffp') { up.ffp = 1; notify(S, '마일리지 프로그램을 출시했습니다.', 'good'); }
  if (key === 'marketing') { up.marketing = 12; notify(S, '광고 캠페인을 시작했습니다.', 'good'); }
  return true;
}

export function serviceDown(S) {
  if (S.up.service <= 1) return;
  S.up.service--;
  notify(S, `기내 서비스를 ${S.up.service}단계로 낮췄습니다.`);
}

export const creditLimit = (S) => Math.max(0, 60e6 + fleetValue(S) * 0.6);

export function borrow(S, amount) {
  if (hasMod(S, 'noLoan')) { notify(S, '무차입 경영 규칙: 은행 대출을 받을 수 없습니다.', 'bad'); return false; }
  if (S.debt + amount > creditLimit(S)) { notify(S, '대출 한도를 넘습니다.', 'bad'); return false; }
  S.debt += amount; S.cash += amount;
  notify(S, `${money(amount)} 대출을 받았습니다.`);
  return true;
}

export function repay(S, amount) {
  const v = Math.min(amount, S.debt, Math.max(0, S.cash));
  if (v <= 0) return false;
  S.debt -= v; S.cash -= v;
  if (S.mods.govLoan) S.mods.govLoan = Math.min(S.mods.govLoan, S.debt); // 정부 대출을 먼저 갚은 것으로 본다
  notify(S, `${money(v)}를 상환했습니다.`, 'good');
  return true;
}

export const baseCost = (code) => 8e6 + AP[code].pop * 0.9e6;

export function openBase(S, code) {
  if (S.bases.includes(code)) return false;
  if (!hasRights(S, AP[code].country)) { notify(S, `${AP[code].country} 운수권이 있어야 거점을 열 수 있습니다. 대외 탭에서 신청하세요.`, 'bad'); return false; }
  const c = baseCost(code);
  if (S.cash < c) { notify(S, '거점 개설 자금이 부족합니다.', 'bad'); return false; }
  S.cash -= c;
  S.bases.push(code);
  ensureBase(S, code, 1);
  notify(S, `${AP[code].city}(${code})에 새 거점을 열었습니다. 이곳에서 출발하는 노선과 환승을 운영할 수 있습니다.`, 'good');
  return true;
}

/** 본사·거점·투자·제휴 운영비 (주간) */
export function overhead(S) {
  return 60e3 + 12e3 * S.fleet.length + 70e3 * (S.bases.length - 1) + (S.up.ffp ? 120e3 : 0)
    + facilitiesUpkeep(S) + remoteParkingCost(S) + allianceCosts(S) + (S.lcc ? LCC_WEEKLY : 0);
}

/** 사업 유형 전환: 비용과 평판 손실이 있고, 26주에 한 번만 바꿀 수 있다 */
export const MODEL_CHANGE_WEEKS = 26;
export const modelChangeCost = (S) => 10e6 + S.fleet.length * 0.5e6;
export function modelChangeBlocker(S, m) {
  if (!MODEL[m] || m === S.model) return '이미 이 유형입니다.';
  const left = (S.modelSince ?? -99) + MODEL_CHANGE_WEEKS - S.week;
  if (left > 0) return `${left}주 뒤에 다시 바꿀 수 있습니다.`;
  if (S.cash < modelChangeCost(S)) return `전환 비용이 부족합니다 (${money(modelChangeCost(S))}).`;
  return null;
}
export function changeModel(S, m) {
  const why = modelChangeBlocker(S, m);
  if (why) { notify(S, why, 'bad'); return false; }
  S.cash -= modelChangeCost(S);
  S.model = m;
  S.modelSince = S.week;
  S.rep = Math.max(0, S.rep - 5);
  const al = S.alliance && !ALLIANCES[S.alliance.id].models.includes(m) ? ' 지금 얼라이언스는 이 유형을 받지 않아 다음 주에 탈퇴 처리됩니다.' : '';
  notify(S, `${MODEL[m].name}로 전환했습니다. 브랜드 재정비로 평판 -5. 기존 항공기 좌석은 함대 탭에서 개조할 수 있습니다.${al}`, 'good');
  return true;
}
