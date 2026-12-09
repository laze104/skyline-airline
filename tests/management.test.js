import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/core/state.js';
import { acquire, bulkDiscount } from '../src/core/fleet.js';
import { openRoute, setAssign, routeFreq } from '../src/core/routes.js';
import { staffUpPilots } from '../src/core/crew.js';
import { tick } from '../src/core/tick.js';
import { grantRights } from '../src/core/rights.js';
import { AIRPORTS } from '../src/data/airports.js';
import { resolveChoice } from '../src/core/choices.js';
import { makeDifficulty } from '../src/data/difficulty.js';
import { buyGate, GATE_SLOTS, START_GATES } from '../src/core/bases.js';
import { buyFuel, preSolveFuel, fuelPrice } from '../src/core/fuel.js';
import { startCheck } from '../src/core/maintenance.js';
import { buySub, sellSub, buyStake, merge, issueShares, ownPct } from '../src/core/invest.js';
import { fx } from '../src/core/effects.js';
import { T } from '../src/data/aircraft.js';

const game = (diff) => withRights(createGame({ name: '테스트 항공', code: 'TS', hub: 'ICN', color: '#ffb547', scenario: 'free', seed: 7, diff }));
/** 운수권 심사는 따로 시험하므로 기본 게임에는 모든 나라 운수권을 준다 */
const withRights = (S) => { for (const a of AIRPORTS) grantRights(S, a.country); return S; };
/** 인도를 앞당기고 그 기종 조종사를 채운다 */
const deliver = (S) => { S.fleet.forEach((a) => { a.deliver = 0; a.due = 0; }); staffUpPilots(S, 1); };
const run = (S, n) => { for (let i = 0; i < n; i++) { if (S.choice) resolveChoice(S, 1); tick(S); } };

test('난이도가 시작 자본과 경쟁사 수를 바꾼다', () => {
  const easy = game(makeDifficulty('easy'));
  const expert = game(makeDifficulty('expert'));
  assert.ok(easy.cash > expert.cash);
  assert.equal(easy.rivals.length, 8);
  assert.equal(expert.rivals.length, 20);
  const custom = game(makeDifficulty('normal', { rivals: 3 }));
  assert.equal(custom.rivals.length, 3);
});

test('대량 주문은 할인되고 계약금만 낸 뒤 나눠서 인도된다', () => {
  const S = game();
  S.cash = 2e9;
  const before = S.cash;
  const list = acquire(S, 'a320neo', true, 5);
  assert.equal(list.length, 5);
  assert.equal(bulkDiscount(5), 0.08);
  assert.ok(Math.abs(before - S.cash - T.a320neo.price * 5 * 0.92 * 0.2) < 1, '계약금 20%만 먼저 낸다');
  assert.ok(list.every((a) => Math.abs(a.due - T.a320neo.price * 0.92 * 0.8) < 1));
  assert.ok(list[4].deliver > list[0].deliver, '한 번에 다 들어오지 않고 나눠서 인도');
});

test('거점 게이트가 주간 출발 편수를 제한한다', () => {
  const S = game();
  S.cash = 2e9;
  const list = acquire(S, 'atr72', false, 8);
  deliver(S);
  const r = openRoute(S, { a: 'ICN', b: 'PUS', assign: list.map((a) => ({ ac: a.id, freq: 30 })) });
  assert.equal(routeFreq(S, r), START_GATES * GATE_SLOTS);
  buyGate(S, 'ICN');
  setAssign(S, r.id, list[7].id, 30);
  assert.ok(routeFreq(S, r) > START_GATES * GATE_SLOTS);
});

test('싸게 사둔 연료는 시장가보다 먼저 쓰인다', () => {
  const S = game();
  S.fuel = 0.6;
  buyFuel(S, 2000);
  assert.equal(S.fuelTank.stock, 2000);
  S.fuel = 1.2;
  S.fuelTank.lastKg = 1e6;
  preSolveFuel(S);
  assert.ok(fuelPrice(S) < 0.7, `실효 단가 ${fuelPrice(S)}`);
});

test('비행하면 기체 상태가 떨어지고 정비 점검으로 회복한다', () => {
  const S = game();
  S.settings.autoMaint = false;
  const a = acquire(S, 'a321neo', false);
  deliver(S);
  openRoute(S, { a: 'ICN', b: 'BKK', assign: [{ ac: a.id, freq: 7 }] });
  run(S, 10);
  assert.ok(a.cond < 90, `상태 ${a.cond}`);
  S.cash = 1e9;
  assert.ok(startCheck(S, a.id));
  assert.equal(a.cond, 100);
  assert.equal(a.down, 1);
});

test('화물기는 화물 수입을 낸다', () => {
  const S = game();
  const f = acquire(S, 'b77f', false);
  deliver(S);
  const r = openRoute(S, { a: 'ICN', b: 'FRA', assign: [{ ac: f.id, freq: 4 }] });
  run(S, 1);
  assert.ok(r.last.cargo.tons > 0);
  assert.ok(r.last.cargo.rev > 0);
  assert.equal(r.last.paxDir, 0);
});

test('자회사는 효과를 주고 되팔 수 있다', () => {
  const S = game();
  const before = fx.commission(S);
  assert.ok(buySub(S, 'travel'));
  assert.ok(fx.commission(S) < before);
  assert.ok(sellSub(S, 'travel'));
  assert.equal(S.subs.travel, undefined);
});

test('경쟁사 지분 51%를 모으면 인수합병으로 노선과 허브를 넘겨받는다', () => {
  const S = game();
  S.cash = 1e11;
  const ai = S.rivals.find((x) => x.hub !== 'ICN');
  ai.own = { type: 'public', insider: 0.08, friendly: 0.2 }; // 지분이 넓게 흩어진 회사
  for (let i = 0; i < 11; i++) buyStake(S, ai.id);
  assert.ok(ai.playerStake >= 0.51);
  const n = ai.routes.length;
  assert.ok(merge(S, ai.id));
  assert.ok(!S.rivals.includes(ai));
  assert.ok(S.bases.includes(ai.hub));
  assert.ok(S.routes.length >= n - 1);
  run(S, 2);
  assert.ok(Number.isFinite(S.cash));
});

test('증자는 자금을 주고 지분율을 낮추되 30% 아래로는 안 된다', () => {
  const S = game();
  const c = S.cash;
  assert.ok(issueShares(S));
  assert.ok(S.cash > c);
  assert.ok(ownPct(S) < 1);
  S.equity.lastIssue = -99;
  S.equity.own = S.equity.shares * 0.32;
  assert.equal(issueShares(S), false);
});
