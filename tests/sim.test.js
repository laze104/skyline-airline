import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, deserialize } from '../src/core/state.js';
import { acquire, maxFreqOn, buyUsed, refreshUsedMarket } from '../src/core/fleet.js';
import { openRoute, setAssign, routeFreq } from '../src/core/routes.js';
import { staffUpPilots } from '../src/core/crew.js';
import { tick } from '../src/core/tick.js';
import { grantRights } from '../src/core/rights.js';
import { nextFare } from '../src/core/autopilot.js';
import { refFare } from '../src/core/demand.js';
import { resolveChoice } from '../src/core/choices.js';
import { ranking } from '../src/core/goals.js';
import { dist } from '../src/core/util.js';
import { AP, AIRPORTS } from '../src/data/airports.js';

const game = (scenario = 'free') => withRights(createGame({ name: '테스트 항공', code: 'TS', hub: 'ICN', color: '#ffb547', scenario, seed: 42 }));
/** 운수권 심사는 따로 시험하므로 기본 게임에는 모든 나라 운수권을 준다 */
const withRights = (S) => { for (const a of AIRPORTS) grantRights(S, a.country); return S; };
/** 인도를 앞당기고 그 기종 조종사를 채운다 */
const deliver = (S) => { S.fleet.forEach((a) => { a.deliver = 0; a.due = 0; }); staffUpPilots(S, 1); };
const run = (S, n) => { for (let i = 0; i < n; i++) { if (S.choice) resolveChoice(S, 1); tick(S); } };

test('보통 난이도 새 게임에는 전 세계에 경쟁사 12곳과 초기 노선이 있다', () => {
  const S = game();
  assert.equal(S.rivals.length, 12);
  assert.ok(new Set(S.rivals.map((ai) => AP[ai.hub].continent)).size >= 5, '여러 대륙에 퍼져 있어야 함');
  assert.ok(S.rivals.every((ai) => ai.routes.length > 0));
  assert.equal(S.rivals[0].hub, 'ICN'); // 같은 허브의 저가 항공사
});

test('한 노선에 여러 기종을 넣고, 한 항공기를 여러 노선에 나눠 쓸 수 있다', () => {
  const S = game();
  const a1 = acquire(S, 'a320neo', false);
  const a2 = acquire(S, 'b789', false);
  deliver(S);
  const r1 = openRoute(S, { a: 'ICN', b: 'NRT', assign: [{ ac: a1.id, freq: 7 }, { ac: a2.id, freq: 3 }] });
  assert.equal(routeFreq(S, r1), 10);
  const left = maxFreqOn(S, a1.id, dist(AP.ICN, AP.PVG));
  assert.ok(left > 0, 'A320neo 에 운용 시간이 남아 있어야 함');
  const r2 = openRoute(S, { a: 'ICN', b: 'PVG', assign: [{ ac: a1.id, freq: 99 }] });
  assert.equal(routeFreq(S, r2), left, '운용 시간 한도로 잘려야 함');
  assert.equal(maxFreqOn(S, a1.id, 1000), 0);
  setAssign(S, r2.id, a1.id, 0);
  assert.equal(routeFreq(S, r2), 0);
});

test('항속거리가 모자란 기종은 배정할 수 없다', () => {
  const S = game();
  const a = acquire(S, 'atr72', false);
  deliver(S);
  assert.equal(maxFreqOn(S, a.id, dist(AP.ICN, AP.JFK)), 0);
});

test('자동 운임은 탑승률이 목표보다 높으면 올리고 낮으면 내린다', () => {
  const ref = refFare(1200);
  assert.ok(nextFare(200, 1.0, 0.85, ref) > 200);
  assert.ok(nextFare(200, 0.5, 0.85, ref) < 200);
  assert.equal(nextFare(200, 0.86, 0.85, ref), 200);
  assert.ok(nextFare(10, 0.1, 0.85, ref) >= Math.round(ref * 0.35));
});

test('자동 운임을 켜두면 탑승률이 목표 근처로 수렴한다', () => {
  const S = game();
  const a = acquire(S, 'a321neo', false);
  deliver(S);
  S.diff.events = 0;
  S.rivals = []; // 가격 전쟁 없이 자동 운임만 본다 (경쟁사가 운임을 바닥까지 끌어내리면 목표를 맞출 수 없다)
  const r = openRoute(S, { a: 'ICN', b: 'BKK', assign: [{ ac: a.id, freq: 7 }], auto: { on: true, target: 0.8 } });
  run(S, 30);
  // 수요 이벤트·계절 변동이 있으므로 마지막 10주 평균 오차로 판단
  let err = 0;
  // 정비·고장으로 운휴한 주(좌석 0)는 빼고 본다
  let n = 0;
  for (let i = 0; i < 12; i++) { run(S, 1); if (r.last.lfc.y != null) { err += Math.abs(r.last.lfc.y - 0.8); n++; } }
  assert.ok(err / n < 0.1, `평균 오차 ${(err / n).toFixed(3)}`);
});

test('허브를 거치는 두 노선이 있으면 환승객이 생긴다', () => {
  const S = game();
  const a = acquire(S, 'a321neo', false);
  const b = acquire(S, 'b789', false);
  deliver(S);
  openRoute(S, { a: 'ICN', b: 'PVG', assign: [{ ac: a.id, freq: 14 }] });
  openRoute(S, { a: 'ICN', b: 'LAX', assign: [{ ac: b.id, freq: 4 }] });
  run(S, 1);
  assert.ok(S.summary.xferPax > 0, `환승객 ${S.summary.xferPax}`);
});

test('100주를 돌려도 상태가 깨지지 않고 저장·복원된다', () => {
  const S = game();
  const a = acquire(S, 'b789', false);
  deliver(S);
  openRoute(S, { a: 'ICN', b: 'JFK', assign: [{ ac: a.id, freq: 3 }] });
  run(S, 100);
  assert.ok(Number.isFinite(S.cash));
  assert.ok(S.history.length > 0);
  const R = ranking(S);
  assert.equal(R.length, S.rivals.length + 1);
  const back = deserialize(serialize(S));
  assert.equal(back.week, S.week);
  assert.equal(back.routes.length, S.routes.length);
});

test('중고기는 다음 주에 인도되고 기령이 있다', () => {
  const S = game();
  refreshUsedMarket(S);
  S.cash = 1e9;
  const a = buyUsed(S, S.used[0].id);
  assert.equal(a.deliver, 1);
  assert.ok(a.age > 0);
});

test('회생 시나리오는 부채와 낡은 기단, 적자 노선으로 시작한다', () => {
  const S = game('rescue');
  assert.equal(S.debt, 140e6);
  assert.equal(S.fleet.length, 4);
  assert.equal(S.routes.length, 3);
});
