import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/core/state.js';
import { acquire } from '../src/core/fleet.js';
import { openRoute, routeFreq } from '../src/core/routes.js';
import { staffUpPilots } from '../src/core/crew.js';
import { tick } from '../src/core/tick.js';
import { resolveChoice } from '../src/core/choices.js';
import { applyRights, grantRights, rightsStatus, missingRights, rightsWeekly } from '../src/core/rights.js';
import { applyAlliance, isPartner, joinBlocker, signCodeshare, csBlocker, allianceWeekly } from '../src/core/alliance.js';
import { planDisruptions, settleDisruptions, endDisruptions, setSpare } from '../src/core/ops.js';
import { buyStand, parkingOverflow, remoteParkingCost, setAcBase, START_STANDS } from '../src/core/bases.js';
import { openBase, changeModel } from '../src/core/business.js';
import { fx, utilH } from '../src/core/effects.js';
import { AP, AIRPORTS } from '../src/data/airports.js';
import { RIVAL_POOL, MODEL } from '../src/data/rivals.js';

const game = (o = {}) => createGame({ name: '테스트 항공', code: 'TS', hub: 'ICN', color: '#ffb547', scenario: 'free', seed: 11, ...o });
/** 인도를 앞당기고 그 기종 조종사를 채운다 */
const deliver = (S) => { S.fleet.forEach((a) => { a.deliver = 0; a.due = 0; }); staffUpPilots(S, 1); };
const allRights = (S) => { for (const a of AIRPORTS) grantRights(S, a.country); };

test('공항 수요는 실제 이용객과 환승 비율에서 나온다', () => {
  assert.ok(AIRPORTS.every((a) => a.pax > 0 && a.xfer >= 0 && a.pop > 0));
  // 환승 비율이 높은 도하는 이용객이 비슷한 공항보다 출발·도착 수요가 작다
  assert.ok(AP.DOH.pop < AP.SIN.pop);
  assert.ok(AP.HND.pop > AP.NRT.pop);
});

test('경쟁사는 실제 항공사 이름과 LCC·하이브리드·FSC 유형을 갖는다', () => {
  const S = game();
  assert.ok(S.rivals.every((ai) => MODEL[ai.model] && RIVAL_POOL.some((p) => p.key === ai.id)));
  const home = S.rivals.filter((ai) => ai.hub === 'ICN').map((ai) => ai.model);
  assert.ok(home.includes('fsc') && home.includes('lcc'), '인천에는 FSC와 LCC가 같이 있어야 함');
  assert.ok(S.rivals.find((ai) => ai.name === '대한항공'));
});

test('외국 공항은 그 나라 운수권이 있어야 취항할 수 있다', () => {
  const S = game();
  const a = acquire(S, 'a321neo', false);
  deliver(S);
  assert.equal(rightsStatus(S, '대한민국'), 'home');
  assert.deepEqual(missingRights(S, 'ICN', 'NRT'), ['일본']);
  assert.equal(openRoute(S, { a: 'ICN', b: 'NRT', assign: [{ ac: a.id, freq: 7 }] }), null);
  assert.ok(openRoute(S, { a: 'ICN', b: 'CJU', assign: [{ ac: a.id, freq: 7 }] }), '국내선은 허가 없이 가능');
  assert.ok(applyRights(S, '일본'));
  assert.equal(rightsStatus(S, '일본'), 'pending');
  S.rep = 100;
  S.rights['일본'].until = S.week;
  rightsWeekly(S);
  assert.ok(['granted', 'denied'].includes(rightsStatus(S, '일본')));
  // 괌은 미국 당국이 심사한다
  grantRights(S, '미국');
  assert.deepEqual(missingRights(S, 'ICN', 'GUM'), []);
});

test('EU 회원국 허브는 역내 운수권이 필요 없다', () => {
  const S = game({ hub: 'FRA' });
  assert.equal(rightsStatus(S, '프랑스'), 'home');
  assert.equal(rightsStatus(S, '영국'), 'none');
});

test('얼라이언스 가입 심사와 코드셰어 제휴', () => {
  const S = game({ diff: { rivals: 20 } });
  allRights(S);
  assert.ok(joinBlocker(S, 'skyteam'), '노선이 없으면 가입 불가');
  const ke = S.rivals.find((ai) => ai.alliance === 'skyteam');
  const lcc = S.rivals.find((ai) => ai.model === 'lcc');
  assert.match(csBlocker(S, lcc), /LCC/);
  S.cash = 1e9; S.rep = 70;
  S.routes = Array.from({ length: 6 }, (_, i) => ({ id: 1000 + i, a: 'ICN', b: AIRPORTS[i + 5].code, fares: { y: 1, j: 1, f: 1 } }));
  assert.ok(applyAlliance(S, 'skyteam'));
  assert.ok(!isPartner(S, ke), '심사 중에는 아직 제휴가 아님');
  S.alliance.until = S.week;
  allianceWeekly(S);
  assert.equal(S.alliance.status, 'member');
  assert.ok(isPartner(S, ke));
  const star = S.rivals.find((ai) => ai.alliance === 'star');
  assert.match(csBlocker(S, star), /다른 얼라이언스/);
  S.routes = [];
  const free = S.rivals.find((ai) => !ai.alliance && ai.model !== 'lcc');
  if (free) assert.ok(signCodeshare(S, free.id) && isPartner(S, free));
});

test('LCC는 비용이 싸고 회항이 빨라 운용 시간이 길다', () => {
  const lcc = game({ model: 'lcc' });
  const fsc = game({ model: 'fsc' });
  assert.ok(fx.crew(lcc) < fx.crew(fsc));
  assert.ok(utilH(lcc) > utilH(fsc));
  const a = acquire(lcc, 'a320neo', false);
  assert.equal(a.cfg.j, 0, 'LCC는 단일 이코노미석');
  lcc.cash = 1e9; lcc.week = 100;
  assert.ok(changeModel(lcc, 'hybrid'));
  assert.equal(lcc.model, 'hybrid');
  assert.ok(!changeModel(lcc, 'fsc'), '바로 다시 바꿀 수 없음');
});

test('결항 편은 거점 예비기가 메우고, 대체기가 없으면 평판이 깎인다', () => {
  const S = game();
  allRights(S);
  S.diff.events = 0;
  const a = acquire(S, 'a321neo', false);
  const spare = acquire(S, 'a321neo', false);
  deliver(S);
  const r = openRoute(S, { a: 'ICN', b: 'NRT', assign: [{ ac: a.id, freq: 7 }] });
  setSpare(S, spare.id, true);
  a.down = 1; // 고장으로 묶임
  planDisruptions(S);
  assert.ok(S.assign.some((x) => x.temp && x.ac === spare.id && x.route === r.id), '예비기가 임시 투입돼야 함');
  settleDisruptions(S);
  assert.equal(S.ops.uncovered, 0);
  endDisruptions(S);
  assert.ok(!S.assign.some((x) => x.temp));
  assert.equal(routeFreq(S, r, { activeOnly: false }), 7);

  // 예비기가 다른 거점에 있으면 대체하지 못한다
  S.cash = 1e9;
  openBase(S, 'NRT');
  allRights(S);
  openBase(S, 'KIX');
  setAcBase(S, spare.id, 'KIX');
  const rep = S.rep;
  a.down = 1;
  planDisruptions(S);
  settleDisruptions(S);
  endDisruptions(S);
  assert.equal(S.ops.uncovered, 7);
  assert.ok(S.rep < rep && S.ops.comp > 0);
});

test('거점 주기장이 모자라면 원격 주기료를 낸다', () => {
  const S = game();
  assert.equal(S.baseInfo.ICN.stands, START_STANDS);
  S.cash = 1e10;
  acquire(S, 'a320neo', false, 8);
  deliver(S);
  assert.equal(parkingOverflow(S, 'ICN'), 2);
  assert.ok(remoteParkingCost(S) > 0);
  buyStand(S, 'ICN'); buyStand(S, 'ICN');
  assert.equal(remoteParkingCost(S), 0);
});

test('운항 차질이 있어도 몇 년을 돌리면 정시율 기록이 쌓인다', () => {
  const S = game();
  allRights(S);
  S.diff.events = 2;
  const list = acquire(S, 'a321neo', false, 3);
  deliver(S);
  openRoute(S, { a: 'ICN', b: 'BKK', assign: [{ ac: list[0].id, freq: 7 }] });
  openRoute(S, { a: 'ICN', b: 'HKG', assign: [{ ac: list[1].id, freq: 7 }] });
  for (let i = 0; i < 60; i++) { if (S.choice) resolveChoice(S, 1); tick(S); }
  assert.ok(S.ops.hist.length > 20);
  assert.ok(S.ops.otp > 0.5 && S.ops.otp <= 1);
  assert.ok(!S.assign.some((x) => x.temp));
});
