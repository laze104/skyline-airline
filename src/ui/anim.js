// 숫자 카운트 애니메이션, 탭 전환 효과
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

/** el 의 숫자를 이전 값에서 v 까지 굴려서 보여준다 */
export function tweenNumber(el, v, fmt, ms = 650) {
  const from = el._v ?? v;
  el._v = v;
  cancelAnimationFrame(el._raf);
  if (reduce() || from === v || !Number.isFinite(from)) { el.textContent = fmt(v); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    el.textContent = fmt(from + (v - from) * easeOut(k));
    if (k < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
  if (v !== from) {
    el.classList.remove('flash-up', 'flash-down');
    void el.offsetWidth;
    el.classList.add(v > from ? 'flash-up' : 'flash-down');
  }
}

/** 탭 전환: 이전 화면을 짧게 밀어내고 새 화면을 미끄러지듯 들여온다 */
let swapTimer = 0;
export function swapView(el, dir, update) {
  clearTimeout(swapTimer);
  el.dataset.dir = dir >= 0 ? 'next' : 'prev';
  if (reduce()) { update(); return; }
  el.classList.remove('enter');
  el.classList.add('leave');
  swapTimer = setTimeout(() => {
    update();
    el.classList.remove('leave');
    void el.offsetWidth;
    el.classList.add('enter');
    swapTimer = setTimeout(() => el.classList.remove('enter'), 420);
  }, 110);
}
