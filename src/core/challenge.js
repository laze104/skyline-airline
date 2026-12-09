// 도전 모드: 변형 규칙 적용, 무작위 시작, 주간 도전 (같은 주에는 누구나 같은 조건과 같은 세계)
import { MOD, MODIFIERS, MOD_CONFLICT, WEEKLY_WEEKS, WEEKLY_MODS, RANDOM_HUB_MIN_PAX } from '../data/challenges.js';
import { AIRPORTS } from '../data/airports.js';
import { START_ERAS } from '../data/era.js';
import { MODEL_KEYS } from '../data/rivals.js';
import { RATING, ratingOf } from '../data/aircraft.js';
import { notify, rand } from './util.js';

export const hasMod = (S, id) => !!S.challenge?.mods?.includes(id);
export const modBonus = (mods = []) => mods.reduce((s, id) => s + (MOD[id]?.bonus || 0), 0);
/** 변형 규칙이 많을수록 점수 배율이 오른다 */
export const challengeMult = (S) => 1 + modBonus(S.challenge?.mods);

/** 새 게임 난이도에 변형 규칙을 반영한다 (경쟁사 생성 전에 불러야 한다) */
export function modDiff(diff, mods = []) {
  const d = { ...diff };
  if (mods.includes('swarm')) { d.rivals = 30; d.aggression = Math.min(2.5, d.aggression + 0.5); }
  if (mods.includes('broke')) d.cash *= 0.5;
  if (mods.includes('slump')) d.demand *= 0.85;
  if (mods.includes('chaos')) { d.events *= 2; d.fuelVol *= 1.5; }
  return d;
}

/** 새 게임 상태가 만들어진 뒤의 변형 규칙 (유가, 조종사 풀) */
export function applyStartMods(S) {
  if (hasMod(S, 'fuel')) { S.fuel *= 1.7; S.fuelBase *= 1.7; }
  if (hasMod(S, 'pilots')) S.pilotPool = Math.round(S.pilotPool / 3);
}

/** 단일 기종 규칙: 처음 들인 항공기의 기종 자격만 허용한다. 막히면 이유를 돌려준다 */
export function familyBlocker(S, typeId) {
  if (!hasMod(S, 'oneFamily')) return null;
  const fam = S.challenge.family;
  const r = ratingOf(typeId);
  if (!fam || fam === r) return null;
  return `단일 기종 규칙: ${RATING[fam].name} 계열만 운용할 수 있습니다.`;
}
export function claimFamily(S, typeId) {
  if (!hasMod(S, 'oneFamily') || S.challenge.family) return;
  S.challenge.family = ratingOf(typeId);
  notify(S, `단일 기종 규칙: 이제부터 ${RATING[S.challenge.family].name} 계열만 들일 수 있습니다.`);
}

/* ---------- 무작위·주간 도전 설정 ---------- */
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h | 0;
}

/** ISO 주차 키 (예: 2026-W49) */
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear();
  const wk = Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return `${y}-W${String(wk).padStart(2, '0')}`;
}

export const randomHubs = () => AIRPORTS.filter((a) => a.pax >= RANDOM_HUB_MIN_PAX).map((a) => a.code).sort();

function pickMods(R, n) {
  const out = [];
  let guard = 0;
  while (out.length < n && guard++ < 100) {
    const m = MODIFIERS[Math.floor(rand(R) * MODIFIERS.length)].id;
    if (out.includes(m)) continue;
    if (MOD_CONFLICT.some((pair) => pair.includes(m) && pair.some((x) => x !== m && out.includes(x)))) continue;
    out.push(m);
  }
  return out;
}

/** 시드로 정해지는 시작 조건 */
export function seededSetup(seed, nMods) {
  const R = { rng: seed | 0 };
  const hubs = randomHubs();
  return {
    hub: hubs[Math.floor(rand(R) * hubs.length)],
    startYear: START_ERAS[Math.floor(rand(R) * START_ERAS.length)].year,
    model: MODEL_KEYS[Math.floor(rand(R) * MODEL_KEYS.length)],
    mods: pickMods(R, nMods),
    seed: Math.floor(rand(R) * 2 ** 31),
  };
}

export const weeklySetup = (key) => ({ ...seededSetup(hashStr(`skyline-weekly-${key}`), WEEKLY_MODS), key });
export const randomSetup = (seed = Math.floor(Math.random() * 2 ** 31)) => seededSetup(seed, 2);

/** 주간 도전 종료 판정: 156주가 지나면 점수를 확정한다 */
export function checkChallenge(S, scoreFn) {
  const c = S.challenge;
  if (!c || c.kind !== 'weekly' || c.done || S.week <= WEEKLY_WEEKS) return;
  c.done = true;
  c.final = scoreFn(S);
  S.scenario.done = true;
  S.scenario.result = { result: 'win', msg: `주간 도전 ${c.key} 완료`, week: S.week, score: c.final };
}
