// 3D 지구본: 공항 점, 노선 호, 거점 링, 움직이는 비행기, 공항 점령 지도(ui.mapMode === 'dom')
import Globe from 'globe.gl';
import { AIRPORTS, AP } from '../data/airports.js';
import { T } from '../data/aircraft.js';
import { roundTripHours, findAc, isAvailable } from '../core/fleet.js';
import { clamp, dist, interpolateGreatCircle, pct } from '../core/util.js';
import { esc } from './dom.js';

const TEX = import.meta.env.BASE_URL + 'textures/';
const PLANE_SVG = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>';
const MAX_RIVAL_PLANES = 45;
const SEC_PER_HOUR = 0.8; // 화면에서 비행 1시간을 0.8초로 보여줌
const NEUTRAL = 'rgba(150,165,190,.35)';

const domMode = (ui) => ui && ui.mapMode === 'dom';
/** 점령 지도에서 공항을 칠할 색: 장악한 항공사 색 */
function ownerColor(S, d) {
  if (!d || !d.l) return NEUTRAL;
  if (d.l === 'P') return S.color;
  return S.rivals.find((ai) => ai.id === d.l)?.color || NEUTRAL;
}

/** 호의 최고 고도 (three-globe 3차 베지어의 제어점 고도 = 1.5 × altitude) */
const arcAlt = (d) => clamp((d / 6371) * 0.32, 0.03, 0.42);
const bezFrac = (u) => 0.75 * (1 - u) ** 2 * u + 2.25 * (1 - u) * u * u + u ** 3;

export function createGlobe(el, { onAirport, onRoute }) {
  if (typeof Globe !== 'function') return null;
  let S = null, ui = null;
  const planes = new Map();
  const G = Globe()(el)
    .globeImageUrl(TEX + 'earth.jpg').bumpImageUrl(TEX + 'topo.png').backgroundImageUrl(TEX + 'sky.png')
    .atmosphereColor('#5fd4ff').atmosphereAltitude(0.18)
    .pointsData(AIRPORTS).pointLat('lat').pointLng('lng').pointsMerge(false)
    .pointAltitude((a) => {
      if (domMode(ui)) { const d = S.dom?.[a.code]; return d?.l === 'P' ? 0.06 : d?.l ? 0.025 : 0.006; }
      return S && S.bases.includes(a.code) ? 0.03 : 0.01;
    })
    .pointRadius((a) => 0.16 + a.pop / 95 + (domMode(ui) && S.dom?.[a.code]?.l ? 0.14 : 0))
    .pointColor((a) => {
      if (ui && a.code === ui.selected) return '#5fd4ff';
      if (domMode(ui)) return ownerColor(S, S.dom?.[a.code]);
      return S && S.bases.includes(a.code) ? S.color : 'rgba(230,237,247,.8)';
    })
    .pointLabel((a) => {
      const d = domMode(ui) ? S.dom?.[a.code] : null;
      const who = d?.l ? (d.l === 'P' ? S.name : S.rivals.find((ai) => ai.id === d.l)?.name || '') : '';
      return `<div class="card" style="padding:6px 9px;gap:2px"><b>${a.code}</b> ${esc(a.city)}<span class="small muted">${esc(a.country)} · 연 ${a.pax.toFixed(1)}M명 · 환승 ${Math.round(a.xfer * 100)}%</span>${d ? `<span class="small">${who ? `장악: <b>${esc(who)}</b> ${Math.round(d.s * 100)}%` : '장악한 항공사 없음'} · 우리 ${Math.round(d.p * 100)}%</span>` : ''}</div>`;
    })
    .onPointClick((a) => onAirport(a.code))
    .arcStartLat((r) => AP[r.a].lat).arcStartLng((r) => AP[r.a].lng).arcEndLat((r) => AP[r.b].lat).arcEndLng((r) => AP[r.b].lng)
    .arcAltitude((r) => arcAlt(dist(AP[r.a], AP[r.b])))
    .arcColor((r) => {
      if (r.kind === 'preview') return ['rgba(95,212,255,.95)', 'rgba(95,212,255,.95)'];
      if (r.kind === 'rival') return [r.color + '55', r.color + '55'];
      return r.last && r.last.profit < 0 ? ['#ff6b6b', '#ffb547'] : [S.color, '#5fd4ff'];
    })
    .arcStroke((r) => (r.kind === 'rival' ? 0.18 : r.kind === 'preview' ? 0.6 : 0.35 + Math.min(1, (r.last ? r.last.freq : 7) / 16)))
    .arcDashLength((r) => (r.kind === 'player' ? 1 : 0.2)).arcDashGap((r) => (r.kind === 'player' ? 0 : 0.08))
    .arcDashAnimateTime((r) => (r.kind === 'preview' ? 1400 : 0))
    .arcsTransitionDuration(0)
    .arcLabel((r) => (r.kind === 'player' ? `${r.a} ⇄ ${r.b} · 주 ${r.last ? r.last.freq : '-'}회 · 탑승률 ${r.last ? pct(r.last.lf) : '-'}` : r.kind === 'rival' ? `${esc(r.name)} ${r.a} ⇄ ${r.b}` : '개설 예정 노선'))
    .onArcClick((r) => r.kind === 'player' && onRoute(r.id))
    .ringsData([]).ringLat('lat').ringLng('lng').ringColor(() => (t) => `rgba(255,181,71,${1 - t})`).ringMaxRadius(3).ringPropagationSpeed(1.2).ringRepeatPeriod(1700)
    .labelsData([]).labelLat('lat').labelLng('lng').labelText('code').labelSize(0.85).labelDotRadius(0)
    .labelColor(() => 'rgba(255,255,255,.92)').labelAltitude(0.035).labelResolution(2)
    .htmlElementsData([]).htmlLat('lat').htmlLng('lng').htmlAltitude('alt').htmlElement((d) => d.el).htmlTransitionDuration(0);
  G.controls().autoRotate = true;
  G.controls().autoRotateSpeed = 0.22;
  el.addEventListener('pointerdown', () => { G.controls().autoRotate = false; }, { once: true });

  const resize = () => G.width(el.clientWidth).height(el.clientHeight);
  addEventListener('resize', resize);
  resize();

  function plane(key, a, b, period, phase, color, rival) {
    let p = planes.get(key);
    if (!p) {
      const div = document.createElement('div');
      div.className = 'plane' + (rival ? ' rival' : '');
      div.innerHTML = PLANE_SVG;
      p = { el: div, lat: 0, lng: 0, alt: 0 };
      planes.set(key, p);
    }
    Object.assign(p, { a: AP[a], b: AP[b], period, phase, h: arcAlt(dist(AP[a], AP[b])) });
    p.el.style.color = color;
    p.live = true;
    return p;
  }

  function buildPlanes() {
    for (const p of planes.values()) p.live = false;
    const list = [];
    for (const as of S.assign) {
      const r = S.routes.find((x) => x.id === as.route);
      const a = findAc(S, as.ac);
      if (!r || !a || !isAvailable(a)) continue;
      const period = roundTripHours(dist(AP[r.a], AP[r.b]), T[a.type]) * SEC_PER_HOUR;
      list.push(plane(`p${as.route}:${as.ac}`, r.a, r.b, period, (a.id * 7.31) % period, S.color, false));
    }
    if (S.settings.showRivals) {
      let n = 0;
      for (const ai of S.rivals) for (const rr of ai.routes) {
        if (n++ >= MAX_RIVAL_PLANES) break;
        const period = roundTripHours(dist(AP[rr.a], AP[rr.b]), T[rr.type]) * SEC_PER_HOUR;
        list.push(plane(`r${rr.id}`, rr.a, rr.b, period, (rr.id * 3.7) % period, ai.color, true));
      }
    }
    for (const [k, p] of planes) if (!p.live) planes.delete(k);
    return list;
  }

  let planeList = [];
  let last = 0;
  function animate(now) {
    requestAnimationFrame(animate);
    if (now - last < 80 || !planeList.length) return;
    last = now;
    const t = now / 1000;
    for (const p of planeList) {
      const x = ((t + p.phase) % p.period) / p.period;
      const fwd = x < 0.5;
      const u = fwd ? x * 2 : (x - 0.5) * 2;
      const [A, B] = fwd ? [p.a, p.b] : [p.b, p.a];
      const g = interpolateGreatCircle(A, B, bezFrac(u));
      p.lat = g.lat; p.lng = g.lng; p.alt = 4.5 * u * (1 - u) * p.h;
      p.el.firstChild.style.transform = `rotate(${g.bearing}deg)`;
    }
    G.htmlElementsData(planeList);
  }
  requestAnimationFrame(animate);

  return {
    refresh(state, uiState) {
      S = state; ui = uiState;
      const arcs = S.routes.map((r) => ({ kind: 'player', ...r }));
      if (S.settings.showRivals && !domMode(ui)) for (const ai of S.rivals) for (const rr of ai.routes) arcs.push({ kind: 'rival', a: rr.a, b: rr.b, color: ai.color, name: ai.name });
      const d = ui.draft;
      if (ui.tab === 'new' && d.a && d.b) arcs.push({ kind: 'preview', a: d.a, b: d.b });
      G.arcsData(arcs);
      G.ringsData((domMode(ui) ? Object.keys(S.dom || {}).filter((c) => S.dom[c].l === 'P') : S.bases).map((c) => AP[c]));
      const lab = new Set([...S.bases, ...S.routes.flatMap((r) => [r.a, r.b])]);
      for (const c of [ui.selected, d.a, d.b]) if (c) lab.add(c);
      G.labelsData([...lab].map((c) => AP[c]));
      G.pointsData(AIRPORTS);
      planeList = buildPlanes();
      G.htmlElementsData(planeList);
    },
    focus(code, altitude = 1.9) {
      const a = AP[code];
      G.pointOfView({ lat: a.lat, lng: a.lng, altitude }, 900);
    },
  };
}
