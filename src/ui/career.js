// CEO 경력 화면 조각: 레벨 카드, 명예의 전당, 업적 목록 (시작 화면과 순위 탭이 함께 쓴다)
import { ACHIEVEMENTS, ACH_GROUPS, levelInfo, resultName, modNames, perkSlots, unlockedPerks, PERKS } from '../core/career.js';
import { esc } from './dom.js';
import { icon } from './icons.js';

const MODE = { normal: '', random: '무작위', weekly: '주간' };

export function careerCard(C, { compact = false } = {}) {
  const L = levelInfo(C);
  const got = Object.keys(C.ach).length;
  const nextPerk = PERKS.find((p) => p.level > L.level);
  return `<div class="card career">
    <div class="row nowrap"><span class="lv"><small>Lv</small>${L.level}</span>
      <div class="grow"><div class="row sb"><b>${esc(L.name)}</b><span class="tiny muted num">${L.to ? `${C.xp.toLocaleString()} / ${L.to.toLocaleString()} XP` : `${C.xp.toLocaleString()} XP · 최고 레벨`}</span></div>
      <div class="bar amber"><i style="width:${(L.frac * 100).toFixed(1)}%"></i></div></div></div>
    <div class="kv four"><div><small>업적</small><b>${got}/${ACHIEVEMENTS.length}</b></div><div><small>최고 점수</small><b>${C.best.toLocaleString()}</b></div><div><small>운영한 회사</small><b>${C.games}곳</b></div><div><small>특성 슬롯</small><b>${perkSlots(L.level)}개</b></div></div>
    ${compact ? '' : `<div class="tiny muted">${nextPerk ? `Lv ${nextPerk.level}에 시작 특성 '${esc(nextPerk.name)}'이 열립니다. ` : ''}경험치는 업적, 이사회 분기 목표, 미션, 판이 끝날 때의 점수로 쌓이고 판이 끝나도 남습니다.</div>`}
  </div>`;
}

export function hallTable(C, limit = 10) {
  if (!C.hall.length) return '<div class="small muted">아직 기록이 없습니다. 회사를 운영하다 은퇴하거나 회사가 끝나면 여기에 남습니다.</div>';
  return `<div style="overflow-x:auto"><table class="tbl hall"><tr><th>#</th><th>항공사</th><th>결과</th><th class="r">기간</th><th class="r">점수</th></tr>
    ${C.hall.slice(0, limit).map((h, i) => `<tr><td>${i + 1}</td><td><span class="dot" style="background:${h.color};color:${h.color}"></span> ${esc(h.name)} <span class="tiny muted">${esc(h.hub)} · ${h.year}${MODE[h.mode] ? ` · ${MODE[h.mode]}` : ''}${h.mods.length ? ` · ${esc(modNames(h.mods))}` : ''}</span></td>
      <td class="small">${esc(resultName(h.kind))}</td><td class="r num">${Math.round(h.weeks / 52 * 10) / 10}년</td><td class="r num amberc">${h.score.toLocaleString()}</td></tr>`).join('')}</table></div>`;
}

export function achList(C, S = null) {
  return ACH_GROUPS.map((g) => {
    const list = ACHIEVEMENTS.filter((a) => a.g === g);
    const n = list.filter((a) => C.ach[a.id]).length;
    return `<div class="achg"><div class="row sb"><b class="small">${g}</b><span class="tiny muted num">${n}/${list.length}</span></div>
      <div class="achs">${list.map((a) => {
        const done = !!C.ach[a.id];
        const ready = !done && S && a.check(S);
        return `<div class="ach ${done ? 'done' : ''} ${ready ? 'ready' : ''}" title="${esc(a.desc)}"><span class="ai">${icon(done ? 'trophy' : 'star')}</span><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div><span class="tiny num">${a.xp}</span></div>`;
      }).join('')}</div></div>`;
  }).join('');
}

export function perkChips(level, picked) {
  const open = unlockedPerks(level);
  return PERKS.map((p) => {
    const ok = open.includes(p);
    return `<button class="chip perk" data-perk="${p.id}" aria-pressed="${picked.includes(p.id)}" ${ok ? '' : 'disabled'} title="${esc(p.desc)}">${ok ? '' : `Lv${p.level} `}${esc(p.name)}<small>${esc(p.desc)}</small></button>`;
  }).join('');
}

export const xpToast = (xp) => `경력 경험치 +${xp.toLocaleString()} XP`;
