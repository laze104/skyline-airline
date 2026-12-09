import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/core/state.js';
import { buyStake, merge } from '../src/core/invest.js';
import { floatPct, defenderPct, tenderPreview, tenderOffer, takeoverDefenseWeekly, acceptRates, TENDER_COOLDOWN } from '../src/core/takeover.js';
import { OWNERSHIP } from '../src/data/rivals.js';

const game = () => createGame({ name: '테스트 항공', code: 'TS', hub: 'ICN', color: '#ffb547', scenario: 'free', seed: 5, diff: { rivals: 30 } });

test('경쟁사마다 대표·우호 지분이 있어 장내 매수는 유통 주식까지만 된다', () => {
  const S = game();
  S.cash = 1e12;
  for (const ai of S.rivals) {
    assert.ok(ai.own && ai.own.insider > 0 && ai.own.friendly >= 0);
    assert.ok(Math.abs(floatPct(ai) + defenderPct(ai) - 1) < 1e-6);
    if (OWNERSHIP[ai.id]) assert.equal(ai.own.type, OWNERSHIP[ai.id]);
  }
  const st = S.rivals.find((ai) => ai.own.type === 'state');
  assert.ok(st, '국영 항공사가 하나는 있어야 한다');
  for (let i = 0; i < 20; i++) buyStake(S, st.id);
  assert.ok(st.playerStake < 0.51, `국영사 지분 ${st.playerStake}`);
  assert.ok(st.playerStake <= 1 - defenderPct(st) + 1e-6);
  assert.equal(merge(S, st.id), false);
});

test('공개매수: 웃돈이 클수록, 회사가 어려울수록 더 많은 주주가 응한다', () => {
  const S = game();
  const ai = S.rivals.find((x) => x.own.type === 'family');
  ai.cash = 200e6; ai.weekProfit = 1e6;
  const low = tenderPreview(S, ai, 0.2), high = tenderPreview(S, ai, 0.7);
  assert.ok(high.total > low.total);
  assert.equal(high.fromInsider, 0); // 창업주는 회사가 멀쩡하면 팔지 않는다
  ai.cash = -10e6;
  const hard = tenderPreview(S, ai, 0.5);
  assert.ok(hard.fromInsider > 0);
  assert.ok(hard.total > high.total * 0.9);
  assert.ok(acceptRates(ai, 0.5).friendlyRate > 0);
});

test('공개매수 실행: 확보한 만큼 방어 진영이 줄고 재시도는 쿨다운이 있다', () => {
  const S = game();
  S.cash = 1e12;
  const ai = S.rivals.find((x) => x.own.type === 'public');
  const p = tenderPreview(S, ai, 0.7);
  const fr = ai.own.friendly, ins = ai.own.insider;
  assert.ok(tenderOffer(S, ai.id, 0.7));
  assert.ok(Math.abs(ai.playerStake - p.after) < 1e-6);
  assert.ok(ai.own.friendly <= fr - p.fromFriendly + 1e-6);
  assert.ok(ai.own.insider <= ins);
  assert.ok(ai.playerStake >= 0.51, `분산형 회사는 큰 웃돈이면 경영권까지 온다 (${ai.playerStake})`);
  assert.equal(ai.tenderCd, S.week + TENDER_COOLDOWN);
  assert.equal(tenderOffer(S, ai.id, 0.7), false);
  assert.ok(merge(S, ai.id));
});

test('우리 지분이 커지면 경쟁사가 자사주 매입·백기사로 유통 주식을 줄인다', () => {
  const S = game();
  S.cash = 1e12;
  const ai = S.rivals.find((x) => x.own.type === 'public');
  ai.cash = 5e9; ai.weekProfit = 1e6;
  for (let i = 0; i < 6; i++) buyStake(S, ai.id);
  const before = defenderPct(ai);
  for (let w = 0; w < 60; w++) { S.week++; takeoverDefenseWeekly(S); }
  assert.ok(defenderPct(ai) > before);
});
