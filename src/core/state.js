import { SCENARIO } from '../data/scenarios.js';
import { AP } from '../data/airports.js';
import { createRivals } from './ai.js';
import { DEFAULT_START_YEAR } from '../data/era.js';
import { SLOT_AIRPORTS, GRANDFATHER_SLOTS } from '../data/schedule.js';
import { grantUsedSlots } from './schedule.js';
import { POOL_START, staffUpPilots } from './crew.js';
import { setupScenario } from './goals.js';
import { initBoard } from './board.js';
import { modDiff, applyStartMods } from './challenge.js';
import { notify } from './util.js';
import { refreshUsedMarket } from './fleet.js';
import { makeDifficulty } from '../data/difficulty.js';
import { START_GATES, START_STANDS } from './bases.js';

export const SAVE_VERSION = 6;

/**
 * 새 게임 상태를 만든다. 상태는 순수 JSON이라 그대로 저장·복원할 수 있다.
 * @param {{name:string, code:string, hub:string, color:string, scenario:string, model?:'lcc'|'hybrid'|'fsc', startYear?:number, seed?:number, diff?:object,
 *   challenge?:{kind:'normal'|'random'|'weekly', mods?:string[], key?:string}, perks?:string[]}} o
 */
export function createGame(o) {
  const sc = SCENARIO[o.scenario] || SCENARIO.free;
  const mods = o.challenge?.mods || [];
  const diff = modDiff({ ...makeDifficulty('normal'), ...(o.diff || {}) }, mods);
  const perks = o.perks || [];
  const S = {
    version: SAVE_VERSION,
    rng: (o.seed ?? Math.floor(Math.random() * 2 ** 31)) | 0,
    name: o.name, code: o.code, color: o.color, hub: o.hub,
    model: o.model || 'fsc', modelSince: -99,
    week: 1, startYear: o.startYear ?? DEFAULT_START_YEAR, historyDone: [], groundings: [], goneRivals: [],
    diff,
    cash: Math.round(sc.cash * diff.cash * (perks.includes('capital') ? 1.15 : 1)), debt: sc.debt, rep: Math.min(100, sc.rep + (perks.includes('brand') ? 10 : 0)),
    fuel: sc.fuel ?? 0.85, fuelBase: sc.fuelBase ?? 0.85,
    bases: [o.hub],
    baseInfo: { [o.hub]: { gates: START_GATES, stands: START_STANDS, lounge: 0, hangar: 0 } },
    staff: { pilot: 1, cabin: 1, mech: 1, morale: 70 },
    pilots: {}, pilotQueue: [], pilotPool: POOL_START + (perks.includes('veteran') ? 80 : 0),
    slots: {}, slotIdle: {},
    lcc: null,
    subs: {},
    fuelTank: { stock: 0, avg: 0, lastKg: 0, autoBelow: 0 },
    fuelHist: [],
    equity: { shares: 100e6, own: 100e6, lastIssue: -99, holders: {} },
    merged: 0,
    rights: {}, alliance: null, allianceCooldown: 0, codeshares: [],
    ops: { otp: 1, legs: 0, delayed: 0, cancelled: 0, covered: 0, bySpare: 0, uncovered: 0, comp: 0, delayCost: 0, repLoss: 0, list: [], hist: [] },
    opsPlan: null,
    fleet: [], routes: [], assign: [],
    up: { service: 2, maint: 0, ffp: 0, wifi: 0, marketing: 0, hedge: 0, hedgePrice: 0, rm: 0 },
    mods: { crewMult: 1, airportBoost: {}, discount: null, subsidy: null, strike: 0, corporate: null, rateAdd: null, costCut: null, govLoan: 0 },
    settings: { autoTarget: 0.85, showRivals: true, autoMaint: true, maintAt: 65, overbook: 0.05, autoPilots: true, boardFire: true },
    challenge: { kind: o.challenge?.kind || 'normal', mods: [...mods], key: o.challenge?.key || null, family: null, done: false },
    perks: [...perks],
    board: null, dom: {}, domMax: 0, rank1Weeks: 0, tenderAt: 0, xpGain: 0,
    rivals: [],
    scenario: { id: sc.id, done: false, result: null, cumProfit: 0 },
    missions: {},
    demandEvents: [], choice: null, lastChoiceWeek: 0,
    used: [], usedRefresh: 0,
    history: [], lastWeek: null, summary: null,
    titleIdx: 0, negWeeks: 0, over: false,
    nextId: 1, regN: 100,
    inbox: [], news: [],
  };
  S.grandfather = true; // 시작할 때 가진 노선은 슬롯 기득권을 인정한다
  applyStartMods(S);
  if (perks.includes('fuel')) S.fuelTank = { ...S.fuelTank, stock: 3000, avg: S.fuel };
  S.rivals = createRivals(S);
  refreshUsedMarket(S);
  setupScenario(S);
  if (SLOT_AIRPORTS.has(S.hub)) S.slots[S.hub] = GRANDFATHER_SLOTS;
  grantUsedSlots(S);
  delete S.grandfather;
  staffUpPilots(S);
  initBoard(S);
  if (perks.includes('board')) S.board.trust = 80;
  notify(S, `${S.name} 출범! ${AP[S.hub].city}(${S.hub}) 허브에서 시작합니다.`, 'good');
  return S;
}

export function nextId(S) {
  return S.nextId++;
}

export function serialize(S) {
  return JSON.stringify({ ...S, inbox: [], opsPlan: null });
}

export function deserialize(text) {
  const S = JSON.parse(text);
  if (!S || S.version !== SAVE_VERSION) return null; // 구버전 저장은 호환하지 않음
  S.inbox = [];
  return S;
}
