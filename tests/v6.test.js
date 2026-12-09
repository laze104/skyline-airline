import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, deserialize } from '../src/core/state.js';
import { acquire, buyUsed, orderLead } from '../src/core/fleet.js';
import { openRoute } from '../src/core/routes.js';
import { tick } from '../src/core/tick.js';
import { grantRights, approvalChance } from '../src/core/rights.js';
import { resolveChoice } from '../src/core/choices.js';
import { borrow } from '../src/core/business.js';
import { joinBlocker } from '../src/core/alliance.js';
import { staffUpPilots } from '../src/core/crew.js';
import { score } from '../src/core/goals.js';
import { QUARTER, goalMet, boardWeekly, TRUST_START } from '../src/core/board.js';
import { computeDominance, dominanceWeekly, playerAirports, PLAYER, domQuality, DOM_QUALITY } from '../src/core/dominance.js';
import { weekKey, weeklySetup, randomSetup, challengeMult, hasMod } from '../src/core/challenge.js';
import { newCareer, newAchievements, grantAchievements, recordRun, levelOf, levelInfo, perkSlots, unlockedPerks, liveries, normalizeCareer, LEVELS } from '../src/core/career.js';
import { MOD_CONFLICT } from '../src/data/challenges.js';
import { AIRPORTS } from '../src/data/airports.js';

const base = { name: '테스트 항공', code: 'TS', hub: 'ICN', color: '#ffb547', scenario: 'free', seed: 21 };
const game = (o = {}) => withRights(createGame({ ...base, ...o }));
const withRights = (S) => { for (const a of AIRPORTS) grantRights(S, a.country); return S; };
const deliver = (S) => { S.fleet.forEach((a) => { a.deliver = 0; a.due = 0; }); staffUpPilots(S, 1); };
const run = (S, n) => { for (let i = 0; i < n; i++) { if (S.choice) resolveChoice(S, S.choice.options.length - 1); tick(S); } };
const quiet = (S) => { S.diff.events = 0; return S; };

test('이사회: 첫 분기 목표를 채우면 신임과 보너스, 경험치를 얻는다', () => {
  const S = quiet(game());
  assert.equal(S.board.goals.length, 3);
  assert.equal(S.board.trust, TRUST_START);
  for (let i = 0; i < 4; i++) acquire(S, 'a320neo', false);
  deliver(S);
  for (const [b, k] of [['NRT', 0], ['KIX', 1], ['PVG', 2], ['TPE', 3]]) openRoute(S, { a: 'ICN', b, assign: [{ ac: S.fleet[k].id, freq: 14 }] });
  run(S, 1);
  S.summary.pax = 5000; // 승객 목표를 확실히 넘긴 상태로 평가
  const cash = S.cash;
  S.week = S.board.start + QUARTER - 1;
  assert.ok(S.board.goals.every((g) => goalMet(S, g)));
  boardWeekly(S, 0);
  assert.equal(S.board.report.met, 3);
  assert.ok(S.board.report.perfect);
  assert.ok(S.board.trust > TRUST_START);
  assert.ok(S.cash > cash);
  assert.ok(S.xpGain >= 75);
  assert.equal(S.board.q, 2);
  assert.equal(S.board.goals.length, 3);
});

test('이사회: 목표를 거듭 놓치면 해임된다 (규칙을 끄면 해임 없음)', () => {
  const S = quiet(game());
  S.board.trust = 10;
  S.board.q = 6; // 첫 1년 유예가 지난 뒤
  S.week = S.board.start + QUARTER - 1;
  boardWeekly(S, 0);
  assert.equal(S.over, true);
  assert.equal(S.overKind, 'fired');

  const T = quiet(game());
  T.settings.boardFire = false;
  T.board.trust = 10;
  T.week = T.board.start + QUARTER - 1;
  const before = score(T);
  boardWeekly(T, 0);
  assert.equal(T.over, false);
  T.settings.boardFire = true;
  assert.ok(score(T) >= before); // 해임 규칙을 끄면 점수 배율이 낮다
});

test('공항 점령: 우리가 승객이 가장 많은 공항을 장악하고 상품 매력이 오른다', () => {
  const S = quiet(game({ hub: 'PUS' }));
  for (let i = 0; i < 2; i++) acquire(S, 'a321neo', false);
  deliver(S);
  const r = openRoute(S, { a: 'PUS', b: 'CJU', assign: [{ ac: S.fleet[0].id, freq: 28 }, { ac: S.fleet[1].id, freq: 28 }] });
  run(S, 3);
  const D = computeDominance(S);
  assert.ok(D.PUS && D.PUS.p > 0);
  dominanceWeekly(S);
  const mine = playerAirports(S);
  if (mine.includes('PUS')) assert.ok(domQuality(S, r) >= DOM_QUALITY);
  for (const d of Object.values(S.dom)) { assert.ok(d.s >= 0 && d.s <= 1); assert.ok(d.l === null || typeof d.l === 'string'); }
  assert.ok(Object.values(S.dom).some((d) => d.l && d.l !== PLAYER)); // 경쟁사가 장악한 공항도 있다
});

test('도전 모드: 변형 규칙이 시작 조건과 행동을 바꾸고 점수 배율을 올린다', () => {
  const plain = game();
  const S = game({ challenge: { kind: 'normal', mods: ['broke', 'swarm', 'noLease', 'noLoan', 'solo', 'fuel', 'pilots'] } });
  assert.ok(S.cash < plain.cash * 0.6);
  assert.ok(S.rivals.length > plain.rivals.length);
  assert.ok(S.fuel > plain.fuel * 1.5);
  assert.ok(S.pilotPool < plain.pilotPool);
  assert.equal(acquire(S, 'a320neo', false), null);
  assert.equal(borrow(S, 10e6), false);
  assert.ok(joinBlocker(S, 'star'));
  assert.ok(challengeMult(S) > 2);
  assert.ok(hasMod(S, 'noLease') && !hasMod(plain, 'noLease'));
});

test('도전 모드: 단일 기종 규칙은 처음 들인 기종 자격만 허용한다', () => {
  const S = game({ challenge: { kind: 'normal', mods: ['oneFamily'] } });
  assert.ok(acquire(S, 'a320neo', false));
  assert.equal(S.challenge.family, 'a320');
  assert.ok(acquire(S, 'a321neo', false));
  assert.equal(acquire(S, 'b738', false), null);
  const offer = S.used.find((o) => !['a320', 'a320neo', 'a321neo', 'a21x'].includes(o.type));
  if (offer) { S.cash = 1e9; assert.equal(buyUsed(S, offer.id), null); }
});

test('주간 도전: 같은 주에는 같은 조건, 156주 뒤 점수 확정', () => {
  assert.match(weekKey(new Date(2026, 10, 30)), /^2026-W49$/);
  assert.deepEqual(weeklySetup('2026-W49'), weeklySetup('2026-W49'));
  assert.notDeepEqual(weeklySetup('2026-W49'), weeklySetup('2026-W50'));
  for (let i = 1; i < 30; i++) {
    const w = randomSetup(i * 7919);
    for (const pair of MOD_CONFLICT) assert.ok(!pair.every((m) => w.mods.includes(m)));
    assert.equal(new Set(w.mods).size, w.mods.length);
  }
  const W = weeklySetup('2026-W49');
  const S = quiet(createGame({ ...base, hub: W.hub, startYear: W.startYear, model: W.model, seed: W.seed, challenge: { kind: 'weekly', mods: W.mods, key: W.key } }));
  S.settings.boardFire = false;
  S.week = 157;
  S.cash = 1e9;
  tick(S);
  assert.ok(S.challenge.done);
  assert.equal(S.scenario.result.msg.includes('2026-W49'), true);
});

test('시작 특성: 자본·평판·조종사·생산 대기·운수권·연료·이사회', () => {
  const plain = game();
  const S = game({ perks: ['capital', 'brand', 'veteran', 'maker', 'diplomat', 'fuel', 'board'] });
  assert.ok(S.cash > plain.cash * 1.1);
  assert.ok(S.rep > plain.rep);
  assert.ok(S.pilotPool > plain.pilotPool);
  assert.ok(orderLead(S, 'a359') < orderLead(plain, 'a359'));
  const S2 = createGame({ ...base, perks: ['diplomat'] }), P2 = createGame(base);
  assert.ok(approvalChance(S2, '일본') > approvalChance(P2, '일본'));
  assert.equal(S.fuelTank.stock, 3000);
  assert.equal(S.board.trust, 80);
  const withPerks = score(S);
  S.perks = [];
  assert.ok(score(S) > withPerks); // 특성을 쓰면 점수 배율이 줄어든다
});

test('CEO 경력: 업적·레벨·명예의 전당은 판을 넘어 쌓인다', () => {
  const C = newCareer();
  const S = quiet(game());
  acquire(S, 'a320neo', false);
  deliver(S);
  openRoute(S, { a: 'ICN', b: 'NRT', assign: [{ ac: S.fleet[0].id, freq: 14 }] });
  run(S, 2);
  const got = newAchievements(C, S);
  assert.ok(got.some((a) => a.id === 'route1'));
  const xp = grantAchievements(C, got);
  assert.ok(xp > 0 && C.xp === xp);
  assert.equal(newAchievements(C, S).some((a) => a.id === 'route1'), false);
  const rec = recordRun(C, S, 'retired', 1234);
  assert.equal(rec.rank, 1);
  assert.equal(recordRun(C, S, 'retired', 1234), null); // 같은 판은 한 번만
  assert.equal(C.games, 1);
  assert.equal(C.hall[0].score, 1234);
  assert.equal(levelOf(0), 1);
  assert.equal(levelOf(LEVELS[3].xp), 4);
  assert.ok(levelInfo({ xp: 400 }).frac > 0);
  assert.equal(perkSlots(1), 0);
  assert.equal(perkSlots(9), 3);
  assert.ok(unlockedPerks(5).length > unlockedPerks(2).length);
  assert.ok(liveries(7).length > liveries(1).length);
  assert.deepEqual(normalizeCareer(null), newCareer());
  assert.equal(normalizeCareer(JSON.parse(JSON.stringify(C))).xp, C.xp);
});

test('v6 저장·복원: 이사회·점령·도전 상태가 유지된다', () => {
  const S = quiet(game({ challenge: { kind: 'random', mods: ['chaos'] }, perks: ['brand'] }));
  run(S, 3);
  const R = deserialize(serialize(S));
  assert.deepEqual(R.board, S.board);
  assert.deepEqual(R.challenge, S.challenge);
  assert.deepEqual(R.perks, ['brand']);
  assert.deepEqual(R.dom, S.dom);
});
