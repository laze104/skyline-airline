import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, deserialize } from '../src/core/state.js';
import { acquire, payOnDelivery, isAvailable } from '../src/core/fleet.js';
import { openRoute, setAssign, routeFreq } from '../src/core/routes.js';
import { tick } from '../src/core/tick.js';
import { grantRights } from '../src/core/rights.js';
import { resolveChoice } from '../src/core/choices.js';
import { solveWeek } from '../src/core/network.js';
import { seasonMult } from '../src/core/demand.js';
import { canOrderNew, historyWeekly, yearOf, applyGroundings } from '../src/core/era.js';
import { crewWeekly, hirePilots, trainPilots, staffUpPilots, pilots, HIRE_WEEKS } from '../src/core/crew.js';
import { slotsHeld, slotsWeekly, setBank, SLOT_GRACE } from '../src/core/schedule.js';
import { foundLcc, setAcBrand } from '../src/core/brand.js';
import { partnerPlacement, equityWeekly, friendlyPct, controlPct } from '../src/core/equity.js';
import { signCodeshare } from '../src/core/alliance.js';
import { buyRm } from '../src/core/service.js';
import { T } from '../src/data/aircraft.js';
import { AP, AIRPORTS } from '../src/data/airports.js';
import { RIVAL_POOL, PERSONA } from '../src/data/rivals.js';

const game = (o = {}) => withRights(createGame({ name: '테스트 항공', code: 'TS', hub: 'ICN', color: '#ffb547', scenario: 'free', seed: 11, ...o }));
const withRights = (S) => { for (const a of AIRPORTS) grantRights(S, a.country); return S; };
const deliver = (S) => { S.fleet.forEach((a) => { a.deliver = 0; a.due = 0; }); staffUpPilots(S, 1); };
const run = (S, n) => { for (let i = 0; i < n; i++) { if (S.choice) resolveChoice(S, S.choice.options.length - 1); tick(S); } };

test('2000년에 시작하면 그 시대 기종과 항공사만 있다', () => {
  const S = game({ startYear: 2000 });
  assert.equal(yearOf(S), 2000);
  assert.equal(canOrderNew(S, T.a320neo), false);
  assert.equal(canOrderNew(S, T.b738), true);
  assert.equal(acquire(S, 'b789', false), null, '787은 아직 없다');
  const since = Object.fromEntries(RIVAL_POOL.map((p) => [p.key, p.since]));
  assert.ok(S.rivals.every((ai) => since[ai.id] <= 2000));
  assert.ok(S.rivals.every((ai) => ai.routes.every((rr) => T[rr.type].eis <= 2000)), '경쟁사도 그 시대 기종을 쓴다');
  assert.ok(S.rivals.every((ai) => ai.alliance !== 'value'));
  assert.ok(S.used.every((o) => T[o.type].eis <= 1997));
});

test('9·11이 오면 속보가 뜨고 수요가 급감했다가 회복한다', () => {
  const S = game({ startYear: 2000 });
  S.week = 52 + 37;
  historyWeekly(S);
  assert.equal(S.choice.id, 'history');
  const ev = S.demandEvents.find((e) => e.all && e.pax);
  assert.ok(ev && ev.mult < 0.8);
  resolveChoice(S, 0);
  const m0 = ev.mult;
  S.diff.events = 0;
  run(S, 10);
  assert.ok(ev.mult > m0, '점차 회복');
});

test('737 MAX 운항 정지 명령이 내려지면 MAX는 뜨지 못한다', () => {
  const S = game({ startYear: 2018 });
  const a = acquire(S, 'b38m', false);
  deliver(S);
  S.week = 52 + 11;
  historyWeekly(S);
  applyGroundings(S);
  assert.ok(a.grounded && !isAvailable(a));
});

test('남반구는 북반구와 계절이 반대다', () => {
  const jul = 28, jan = 2;
  assert.ok(seasonMult(jul, AP.LHR) > seasonMult(jan, AP.LHR));
  assert.ok(seasonMult(jul, AP.SYD) < seasonMult(jan, AP.SYD));
});

test('조종사가 없으면 뜨지 못하고, 채용하면 몇 주 뒤 투입된다', () => {
  const S = game();
  S.settings.autoPilots = false;
  const a = acquire(S, 'a359', false);
  a.deliver = 0;
  crewWeekly(S);
  assert.ok(a.nocrew && !isAvailable(a));
  assert.ok(hirePilots(S, 'a350', 16) > 0);
  S.week += HIRE_WEEKS;
  crewWeekly(S);
  assert.ok(!a.nocrew);
  const before = pilots(S, 'a350');
  assert.ok(trainPilots(S, 'a350', 'b787', 4) === 4);
  assert.equal(pilots(S, 'a350'), before - 4);
});

test('신조 잔금은 인도 때 내고, 모자라면 담보 대출로 메운다', () => {
  const S = game();
  S.cash = 1e9;
  const a = acquire(S, 'a320neo', true);
  assert.ok(a.deliver >= 12 && a.due > 0);
  S.cash = 0;
  const d0 = S.debt;
  payOnDelivery(S, a);
  assert.equal(a.due, 0);
  assert.ok(S.debt > d0);
});

test('슬롯 공항 노선은 슬롯을 사야 하고, 안 쓰면 회수당한다', () => {
  const S = game();
  S.cash = 1e9;
  const a = acquire(S, 'b789', false);
  deliver(S);
  const r = openRoute(S, { a: 'ICN', b: 'LHR', assign: [{ ac: a.id, freq: 5 }] });
  assert.ok(r && routeFreq(S, r) > 0);
  assert.equal(slotsHeld(S, 'LHR'), routeFreq(S, r));
  S.slots.LHR += 20;
  for (let i = 0; i < SLOT_GRACE; i++) slotsWeekly(S);
  assert.ok(slotsHeld(S, 'LHR') < routeFreq(S, r) + 20);
});

test('같은 웨이브 노선끼리 환승이 더 잘 이어지고, 통금 공항은 심야편이 안 된다', () => {
  const xfer = (b1, b2) => {
    const S = game();
    const a = acquire(S, 'a321neo', false), b = acquire(S, 'b789', false);
    deliver(S);
    openRoute(S, { a: 'ICN', b: 'PVG', assign: [{ ac: a.id, freq: 14 }], bank: b1 });
    openRoute(S, { a: 'ICN', b: 'LAX', assign: [{ ac: b.id, freq: 4 }], bank: b2 });
    return solveWeek(S).xferPax;
  };
  assert.ok(xfer(0, 0) > xfer(0, 2) * 1.5);
  const S = game();
  const a = acquire(S, 'b789', false);
  deliver(S);
  const r = openRoute(S, { a: 'ICN', b: 'FRA', assign: [{ ac: a.id, freq: 3 }] });
  assert.equal(setBank(S, r.id, 3), false);
});

test('오버부킹을 늘리면 탑승 거절이 생기고, 수익 관리는 수입을 올린다', () => {
  const week = (ob, rm) => {
    const S = game();
    const a = acquire(S, 'a320neo', false);
    deliver(S);
    S.settings.overbook = ob;
    S.up.rm = rm;
    const r = openRoute(S, { a: 'ICN', b: 'NRT', assign: [{ ac: a.id, freq: 2 }], fares: { y: 60, j: 300, f: 600 } });
    solveWeek(S);
    return r.last;
  };
  assert.ok(week(0.12, 0).denied > 0);
  assert.equal(week(0, 0).denied, 0);
  assert.ok(week(0.05, 3).paxRev > week(0.05, 0).paxRev);
});

test('저가 자회사는 따로 운영되고 본사 항공기는 자회사 노선에 못 띄운다', () => {
  const S = game();
  S.cash = 1e9;
  const list = acquire(S, 'a320neo', false, 6);
  deliver(S);
  for (const [i, b] of ['NRT', 'PVG', 'BKK', 'TPE'].entries()) openRoute(S, { a: 'ICN', b, assign: [{ ac: list[i].id, freq: 7 }] });
  assert.ok(foundLcc(S, { name: '테스트 에어', code: 'TJ', color: '#22c55e' }));
  assert.ok(setAcBrand(S, list[4].id, 'lcc'));
  assert.equal(list[4].cfg.j, 0, '자회사 항공기는 이코노미 단일석');
  const r = openRoute(S, { a: 'ICN', b: 'KIX', assign: [{ ac: list[4].id, freq: 10 }], brand: 'lcc' });
  assert.equal(r.brand, 'lcc');
  assert.equal(setAssign(S, r.id, list[5].id, 3, { quiet: true }), 0);
  run(S, 3);
  assert.ok(r.last.paxDir > 0);
  assert.ok(Math.abs(S.lcc.rep - S.rep) > 1, '평판이 따로 움직인다');
});

test('제휴사에 신주를 배정하면 우호 주주가 되고, 적대 지분이 경영권을 넘으면 게임이 끝난다', () => {
  const S = game();
  S.rep = 80;
  const ai = S.rivals.find((x) => x.hub !== 'ICN');
  ai.cash = 1e10;
  S.cash = 1e9;
  assert.equal(partnerPlacement(S, ai.id), false, '제휴 전에는 안 된다');
  assert.ok(signCodeshare(S, ai.id));
  const c0 = S.cash;
  assert.ok(partnerPlacement(S, ai.id));
  assert.ok(S.cash > c0 && friendlyPct(S) > 0.04);
  const foe = S.rivals.find((x) => x !== ai);
  S.equity.own = S.equity.shares * 0.3;
  S.equity.holders[foe.id] = { shares: S.equity.shares * 0.4, friendly: false };
  assert.ok(controlPct(S) < 0.4);
  equityWeekly(S);
  assert.ok(S.over && S.overReason.includes(foe.name));
});

test('경쟁사마다 성격이 있고, 노선이 겹치면 라이벌 관계가 달아오른다', () => {
  const S = game();
  assert.ok(S.rivals.every((ai) => PERSONA[ai.persona]));
  const ai = S.rivals.find((x) => x.hub === 'ICN');
  const list = acquire(S, 'a321neo', false, ai.routes.length);
  deliver(S);
  ai.routes.forEach((rr, i) => openRoute(S, { a: rr.a, b: rr.b, assign: [{ ac: list[i].id, freq: 7 }] }));
  run(S, 24);
  assert.ok(ai.rivalry > 5, `라이벌 지수 ${ai.rivalry}`);
});

test('v5 상태도 저장·복원된다', () => {
  const S = game({ startYear: 2008 });
  buyRm({ ...S, cash: 0 });
  run(S, 5);
  const back = deserialize(serialize(S));
  assert.equal(back.startYear, 2008);
  assert.deepEqual(back.pilots, S.pilots);
});
