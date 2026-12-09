const wrap = () => document.getElementById('toasts');

function dismiss(el) {
  if (el._gone) return;
  el._gone = true;
  el.classList.add('out');
  setTimeout(() => el.remove(), 320);
}

export function toast(msg, kind = 'info') {
  const w = wrap();
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  const span = document.createElement('span');
  span.textContent = msg;
  el.appendChild(span);
  el.onclick = () => dismiss(el);
  w.appendChild(el);
  const live = [...w.children].filter((x) => !x._gone);
  for (const old of live.slice(0, Math.max(0, live.length - 4))) dismiss(old);
  setTimeout(() => dismiss(el), 6500);
}
