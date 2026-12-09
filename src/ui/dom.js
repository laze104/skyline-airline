// UI 공용 헬퍼
import CREDITS from '../data/photo-credits.json';
import { T } from '../data/aircraft.js';
import { MODEL, ALLIANCES } from '../data/rivals.js';

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SILHOUETTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>';

export const hasPhoto = (typeId) => !!CREDITS[typeId];

export function photo(typeId, tags = '') {
  const img = CREDITS[typeId]
    ? `<img class="ac-photo" src="${import.meta.env.BASE_URL}aircraft/${typeId}.jpg" alt="${esc(T[typeId].name)} 실제 사진" loading="lazy">`
    : `<div class="ph-empty" role="img" aria-label="${esc(T[typeId].name)} 사진 준비 중">${SILHOUETTE}</div>`;
  return `<div class="media">${img}${tags ? `<div class="tagline">${tags}</div>` : ''}</div>`;
}

/** 켜고 끄는 스위치 */
export const toggle = (attrs, on) => `<span class="switch"><input type="checkbox" ${attrs} ${on ? 'checked' : ''}><i></i></span>`;

/** 0~1 막대 */
export const bar = (v, cls = '') => `<div class="bar ${cls}"><i style="width:${Math.round(Math.max(0, Math.min(1, v)) * 1000) / 10}%"></i></div>`;

/** 단계 표시 */
export const levels = (n, max) => `<span class="levels">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;

export function credit(typeId) {
  const c = CREDITS[typeId];
  if (!c) return '<div class="credit">실제 사진 준비 중</div>';
  return `<div class="credit">사진: ${esc(c.author || '작가 미상')} · ${esc(c.license || '')} · <a href="${esc(c.source)}" target="_blank" rel="noopener">Wikimedia Commons</a> (크기 조정)</div>`;
}

export const allCredits = () => Object.entries(CREDITS);

/** 슬라이더를 움직이는 동안 라벨 숫자만 바꿔준다 */
export function setLabel(input, text) {
  const v = input.closest('label')?.querySelector('.v');
  if (v) v.textContent = text;
}

/** 사업 유형 배지 (LCC / 하이브리드 / FSC) */
export const modelBadge = (m) => `<span class="mbadge m-${m}">${MODEL[m].label}</span>`;
/** 얼라이언스 배지 */
export const allianceBadge = (id) => (id ? `<span class="abadge" style="--ac:${ALLIANCES[id].color}">${esc(ALLIANCES[id].short)}</span>` : '');

/** 브랜드 배지 (저가 자회사가 있을 때만) */
export const brandBadge = (S, brand) => (S.lcc ? (brand === 'lcc'
  ? `<span class="bbadge" style="--bc:${S.lcc.color}">${esc(S.lcc.code)}</span>`
  : `<span class="bbadge" style="--bc:${S.color}">${esc(S.code)}</span>`) : '');
