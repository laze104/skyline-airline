// 선택형 위기·기회 이벤트. 발생하면 게임이 멈추고 플레이어가 선택지를 고른다.
import { AIRPORTS, AP } from '../data/airports.js';
import { T, TYPES } from '../data/aircraft.js';
import { isAvailable } from './fleet.js';
import { canOrderNew, resolveHistory } from './era.js';
import { resolveTender } from './equity.js';
import { corporateCandidates, corporateName } from './service.js';
import { money, notify, pick, rand } from './util.js';

const delivered = (S) => S.fleet.filter(isAvailable);

/**
 * 각 이벤트: when(S) 발생 조건, make(S) → {title, text, options:[{label,desc}], ctx}, resolve(S, i, ctx) → 결과 메시지
 */
export const CHOICE_EVENTS = [
  {
    id: 'crack',
    when: (S) => delivered(S).length > 0,
    make: (S) => {
      const a = pick(S, delivered(S));
      return {
        title: '정비 결함 발견',
        text: `${a.reg} (${T[a.type].name})의 엔진 부품에서 미세 균열이 발견됐습니다. 당장 위험하다는 판정은 아니지만, 정비팀은 즉시 점검을 권합니다.`,
        options: [
          { label: '즉시 운항 중단 후 정밀 점검', desc: `비용 ${money(1.5e6)}, 이 항공기 2주 운휴, 평판 +2` },
          { label: '다음 정기 점검까지 운항', desc: '비용 없음. 하지만 문제가 커질 위험이 있습니다' },
        ],
        ctx: { ac: a.id },
      };
    },
    resolve: (S, i, ctx) => {
      const a = S.fleet.find((x) => x.id === ctx.ac);
      if (i === 0) { S.cash -= 1.5e6; if (a) a.down = 2; S.rep += 2; return ['점검을 마칠 때까지 해당 항공기를 세웠습니다. 안전을 우선한 결정에 여론이 호의적입니다.', 'good']; }
      if (rand(S) < 0.35) { S.cash -= 6e6; S.rep -= 14; if (a) a.down = 4; return ['운항 중 엔진 이상으로 회항했습니다. 벌금 $6M, 평판 -14, 4주 운휴.', 'bad']; }
      return ['다행히 정기 점검까지 문제가 없었습니다.', 'info'];
    },
  },
  {
    id: 'union',
    when: (S) => S.fleet.length >= 3,
    make: () => ({
      title: '조종사 노조 임금 협상',
      text: '조종사 노조가 8% 임금 인상을 요구하며 파업을 예고했습니다.',
      options: [
        { label: '요구 수용', desc: '승무원 비용 영구 +8%, 평판 +3' },
        { label: '협상 결렬', desc: '비용은 그대로. 파업이 일어나면 1주간 좌석 공급이 절반이 됩니다' },
      ],
      ctx: {},
    }),
    resolve: (S, i) => {
      if (i === 0) { S.mods.crewMult *= 1.08; S.rep += 3; return ['임금 협상이 타결됐습니다.', 'info']; }
      if (rand(S) < 0.45) { S.mods.strike = 2; S.rep -= 6; return ['노조가 파업에 들어갔습니다. 이번 주와 다음 주 공급 좌석이 절반으로 줄어듭니다. 평판 -6.', 'bad']; }
      return ['노조가 요구를 철회했습니다.', 'good'];
    },
  },
  {
    id: 'slot',
    when: (S) => S.routes.length > 0,
    make: (S) => {
      const codes = [...new Set(S.routes.flatMap((r) => [r.a, r.b]))].filter((c) => !S.mods.airportBoost[c]);
      const code = codes.length ? pick(S, codes) : S.hub;
      const cost = 3e6 + AP[code].pop * 0.25e6;
      return {
        title: `${AP[code].city} 공항 황금 시간대 슬롯 경매`,
        text: `${AP[code].city}(${code}) 공항이 아침·저녁 황금 시간대 슬롯을 경매에 내놓았습니다.`,
        options: [
          { label: `슬롯 매입 (${money(cost)})`, desc: `${code}을(를) 지나는 모든 노선의 상품 매력도 영구 +10%` },
          { label: '참여하지 않음', desc: '경쟁사가 가져가 평판이 오를 수 있습니다' },
        ],
        ctx: { code, cost },
      };
    },
    resolve: (S, i, ctx) => {
      if (i === 0) {
        if (S.cash < ctx.cost) return ['자금이 부족해 입찰하지 못했습니다.', 'bad'];
        S.cash -= ctx.cost; S.mods.airportBoost[ctx.code] = 1.1;
        return [`${ctx.code} 황금 시간대 슬롯을 확보했습니다.`, 'good'];
      }
      const ai = pick(S, S.rivals); ai.rep += 5;
      return [`${ai.name}이(가) 슬롯을 가져갔습니다.`, 'info'];
    },
  },
  {
    id: 'promo',
    when: () => true,
    make: (S) => {
      const t = pick(S, TYPES.filter((x) => canOrderNew(S, x)));
      return {
        title: `${t.maker} 특별 판촉`,
        text: `${t.maker}가 ${t.name} 신조기 구매 고객에게 특별 할인을 제안했습니다.`,
        options: [
          { label: '의향서 서명', desc: `8주 동안 ${t.name} 신조 가격 15% 할인 (${money(t.price * 0.85)})` },
          { label: '관심 없음', desc: '아무 일도 일어나지 않습니다' },
        ],
        ctx: { type: t.id },
      };
    },
    resolve: (S, i, ctx) => {
      if (i === 1) return ['제안을 거절했습니다.', 'info'];
      S.mods.discount = { type: ctx.type, pct: 0.15, until: S.week + 8 };
      return [`${T[ctx.type].name} 15% 할인이 8주 동안 적용됩니다. 항공기 시장에서 확인하세요.`, 'good'];
    },
  },
  {
    id: 'snow',
    when: (S) => S.routes.length > 0,
    make: () => ({
      title: '폭설로 대규모 지연',
      text: '기록적인 폭설로 허브 공항 운항이 하루 종일 멈췄습니다. 수천 명의 승객이 발이 묶였습니다.',
      options: [
        { label: '전 승객 호텔·식사 제공', desc: `비용 ${money(2.5e6)}, 평판 +4` },
        { label: '약관대로 최소 보상', desc: '비용 없음, 평판 -8' },
      ],
      ctx: {},
    }),
    resolve: (S, i) => {
      if (i === 0) { S.cash -= 2.5e6; S.rep += 4; return ['승객 보상에 대한 칭찬이 SNS에 퍼지고 있습니다.', 'good']; }
      S.rep -= 8; return ['불만 글이 쏟아지고 있습니다. 평판 -8.', 'bad'];
    },
  },
  {
    id: 'subsidy',
    when: (S) => !S.mods.subsidy,
    make: (S) => {
      const small = AIRPORTS.filter((a) => a.pop <= 6 && a.code !== S.hub && !S.routes.some((r) => r.a === a.code || r.b === a.code));
      const a = small.length ? pick(S, small) : pick(S, AIRPORTS);
      return {
        title: `${a.city} 노선 정부 보조금`,
        text: `${a.country} 정부가 ${a.city}(${a.code}) 관광 활성화를 위해 신규 노선 보조금을 제안했습니다.`,
        options: [
          { label: '수락', desc: `12주 안에 거점–${a.code} 노선을 열면 52주 동안 주 $150K 지원` },
          { label: '거절', desc: '아무 일도 일어나지 않습니다' },
        ],
        ctx: { code: a.code },
      };
    },
    resolve: (S, i, ctx) => {
      if (i === 1) return ['보조금 제안을 거절했습니다.', 'info'];
      S.mods.subsidy = { code: ctx.code, deadline: S.week + 12, weeks: 52, amount: 150e3, active: false };
      return [`12주 안에 ${ctx.code} 노선을 열면 보조금이 지급됩니다.`, 'good'];
    },
  },
  {
    id: 'star',
    when: (S) => S.up.marketing === 0,
    make: () => ({
      title: '글로벌 스타 광고 모델 제안',
      text: '세계적인 인기 배우가 광고 모델 계약을 제안했습니다.',
      options: [
        { label: `계약 (${money(5e6)})`, desc: '평판 즉시 +6, 16주 광고 효과' },
        { label: '정중히 거절', desc: '아무 일도 일어나지 않습니다' },
      ],
      ctx: {},
    }),
    resolve: (S, i) => {
      if (i === 1) return ['광고 제안을 거절했습니다.', 'info'];
      if (S.cash < 5e6) return ['자금이 부족해 계약하지 못했습니다.', 'bad'];
      S.cash -= 5e6; S.rep += 6; S.up.marketing = 16;
      return ['새 광고가 화제입니다!', 'good'];
    },
  },
  {
    id: 'fuelDeal',
    when: (S) => S.up.hedge === 0,
    make: (S) => ({
      title: '정유사 장기 공급 계약',
      text: `정유사가 52주 동안 제트유를 $${(S.fuel * 0.95).toFixed(2)}/kg에 고정 공급하겠다고 제안했습니다. 계약금이 필요합니다.`,
      options: [
        { label: `계약 (${money(6e6)})`, desc: '52주 동안 유가 변동 영향 없음' },
        { label: '시장 가격 유지', desc: '유가가 내려가면 이득, 오르면 손해' },
      ],
      ctx: { price: S.fuel * 0.95 },
    }),
    resolve: (S, i, ctx) => {
      if (i === 1) return ['시장 가격으로 연료를 계속 삽니다.', 'info'];
      if (S.cash < 6e6) return ['자금이 부족해 계약하지 못했습니다.', 'bad'];
      S.cash -= 6e6; S.up.hedge = 52; S.up.hedgePrice = ctx.price;
      return [`제트유를 $${ctx.price.toFixed(2)}/kg에 52주 고정했습니다.`, 'good'];
    },
  },
  {
    id: 'wifi',
    when: (S) => !S.up.wifi && S.fleet.length >= 4,
    make: (S) => {
      const cost = 2e6 + S.fleet.length * 0.6e6;
      return {
        title: '기내 위성 와이파이 도입',
        text: '위성 인터넷 업체가 전 기단 와이파이 설치를 제안했습니다.',
        options: [
          { label: `도입 (${money(cost)})`, desc: '전 노선 상품 매력도 영구 +4%' },
          { label: '보류', desc: '아무 일도 일어나지 않습니다' },
        ],
        ctx: { cost },
      };
    },
    resolve: (S, i, ctx) => {
      if (i === 1) return ['와이파이 도입을 보류했습니다.', 'info'];
      if (S.cash < ctx.cost) return ['자금이 부족합니다.', 'bad'];
      S.cash -= ctx.cost; S.up.wifi = 1;
      return ['전 기단에 와이파이를 달았습니다.', 'good'];
    },
  },
];

CHOICE_EVENTS.push(
  {
    id: 'rivalSale',
    when: (S) => S.rivals.some((ai) => ai.cash < 30e6 && ai.playerStake < 0.5 && (ai.own?.friendly ?? 0.2) >= 0.1),
    make: (S) => {
      const ai = pick(S, S.rivals.filter((x) => x.cash < 30e6 && x.playerStake < 0.5 && (x.own?.friendly ?? 0.2) >= 0.1));
      const cost = Math.max(5e6, (ai.cash + ai.routes.length * 4e6) * 0.15);
      return {
        title: `${ai.name} 지분 매각 제안`,
        text: `자금난에 빠진 ${ai.name}의 우호 주주(기관)가 지분 ${Math.round(Math.min(0.15, ai.own?.friendly ?? 0.15) * 100)}%를 급히 팔겠다고 연락해 왔습니다. 시장가보다 싼 값이고, 그만큼 경쟁사의 방어 진영이 약해집니다.`,
        options: [
          { label: `지분 15% 인수 (${money(cost)})`, desc: '지분이 20%를 넘으면 가격 전쟁을 멈추고, 51%면 인수합병할 수 있습니다' },
          { label: '거절', desc: '다른 투자자가 사갈 수 있습니다' },
        ],
        ctx: { ai: ai.id, cost },
      };
    },
    resolve: (S, i, ctx) => {
      const ai = S.rivals.find((x) => x.id === ctx.ai);
      if (i === 1 || !ai) return ['지분 매각 제안을 거절했습니다.', 'info'];
      if (S.cash < ctx.cost) return ['자금이 부족해 인수하지 못했습니다.', 'bad'];
      const n = Math.min(0.15, ai.own?.friendly ?? 0.15);
      S.cash -= ctx.cost; ai.playerStake = Math.min(0.75, Math.round((ai.playerStake + n) * 100) / 100);
      if (ai.own) ai.own.friendly = Math.max(0, Math.round((ai.own.friendly - n) * 1000) / 1000);
      return [`${ai.name} 지분 ${Math.round(ai.playerStake * 100)}%를 보유하게 됐습니다.`, 'good'];
    },
  },
  {
    id: 'cargoRush',
    when: (S) => S.routes.length >= 2,
    make: (S) => {
      const codes = [...new Set(S.routes.flatMap((r) => [AP[r.a].country, AP[r.b].country]))];
      const c = pick(S, codes);
      return {
        title: `${c} 전자제품 수출 특수`,
        text: `${c}에서 신제품 출시로 항공 화물 수요가 폭증하고 있습니다. 화물 운송사가 전세기 계약을 제안했습니다.`,
        options: [
          { label: '전세 계약 수락', desc: `즉시 ${money(3e6)} 수입, 대신 2주 동안 화물기·하부 화물칸 일부를 내줍니다 (평판 영향 없음)` },
          { label: '노선 운임으로 받기', desc: `8주 동안 ${c} 노선 수요 +20% (여객·화물)` },
        ],
        ctx: { c },
      };
    },
    resolve: (S, i, ctx) => {
      if (i === 0) { S.cash += 3e6; return ['전세 화물 계약으로 $3M를 벌었습니다.', 'good']; }
      S.demandEvents.push({ country: ctx.c, mult: 1.2, weeks: 8, label: `${ctx.c} 수출 특수` });
      return [`8주 동안 ${ctx.c} 노선 수요가 늘어납니다.`, 'good'];
    },
  },
  {
    id: 'pilotPoach',
    when: (S) => S.fleet.length >= 5 && S.staff.pilot < 1.2,
    make: (S) => {
      const ai = pick(S, S.rivals);
      return {
        title: '조종사 스카우트 경쟁',
        text: `${ai.name}이(가) 우리 기장들에게 더 높은 연봉을 제시하며 스카우트에 나섰습니다.`,
        options: [
          { label: '조종사 급여 +10%', desc: '승무원 비용이 늘지만 사기 +8' },
          { label: '그대로 둔다', desc: '사기 -15, 일부 항공기가 1주 운휴할 수 있습니다' },
        ],
        ctx: {},
      };
    },
    resolve: (S, i) => {
      if (i === 0) { S.staff.pilot = Math.min(1.4, Math.round((S.staff.pilot + 0.1) * 20) / 20); S.staff.morale = Math.min(100, S.staff.morale + 8); return ['조종사 급여를 올려 이탈을 막았습니다.', 'info']; }
      S.staff.morale = Math.max(0, S.staff.morale - 15);
      const list = delivered(S);
      if (list.length && rand(S) < 0.5) { const a = pick(S, list); a.down = 1; return [`기장이 빠져나가 ${a.reg}이(가) 1주 운휴합니다. 사기 -15.`, 'bad']; }
      return ['몇 명이 떠났지만 운항은 유지했습니다. 사기 -15.', 'bad'];
    },
  },
);

CHOICE_EVENTS.push({
  id: 'corporate',
  when: (S) => !S.mods.corporate && corporateCandidates(S).length > 0,
  make: (S) => {
    const r = pick(S, corporateCandidates(S));
    return {
      title: '기업 출장 계약 제안',
      text: `${corporateName(S, r)}이(가) 임직원 출장을 ${r.a}⇄${r.b} 노선에 몰아주겠다며 법인 계약을 제안했습니다. 대신 비즈니스석 할인을 요구합니다.`,
      options: [
        { label: '26주 계약', desc: '이 노선 비즈니스석 수요 +35%, 비즈니스 운임 10% 할인' },
        { label: '거절', desc: '아무 일도 일어나지 않습니다' },
      ],
      ctx: { route: r.id },
    };
  },
  resolve: (S, i, ctx) => {
    if (i === 1) return ['법인 계약 제안을 거절했습니다.', 'info'];
    S.mods.corporate = { route: ctx.route, until: S.week + 26, mult: 1.35, disc: 0.1 };
    return ['법인 출장 계약을 맺었습니다. 26주 동안 비즈니스석 수요가 늘어납니다.', 'good'];
  },
});

/** 정해진 때에만 뜨는 선택지 (무작위로 뽑히지 않는다) */
const SCHEDULED = [{ id: 'history', resolve: resolveHistory }, { id: 'tender', resolve: resolveTender }];
const BY_ID = Object.fromEntries([...CHOICE_EVENTS, ...SCHEDULED].map((e) => [e.id, e]));

/** 매주 호출: 조건이 맞으면 선택 이벤트를 띄운다 (최소 6주 간격) */
export function maybeTriggerChoice(S) {
  if (S.choice || S.week - S.lastChoiceWeek < 6 || S.week < 4) return false;
  if (rand(S) > 0.12 * (S.diff?.events ?? 1)) return false;
  const pool = CHOICE_EVENTS.filter((e) => e.when(S));
  if (!pool.length) return false;
  const e = pick(S, pool);
  S.choice = { id: e.id, ...e.make(S) };
  S.lastChoiceWeek = S.week;
  return true;
}

export function resolveChoice(S, i) {
  const c = S.choice;
  if (!c) return;
  S.choice = null;
  const [msg, kind] = BY_ID[c.id].resolve(S, i, c.ctx);
  S.rep = Math.max(0, Math.min(100, S.rep));
  notify(S, msg, kind);
}
