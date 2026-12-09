// 아주 작은 DOM 패치: innerHTML 을 통째로 바꾸지 않고 달라진 부분만 고친다.
// 매주 다시 그려도 화면이 깜빡이지 않고, 막대·게이지가 CSS transition 으로 부드럽게 움직인다.
const tpl = document.createElement('template');

export function morph(el, html) {
  tpl.innerHTML = html;
  patchChildren(el, tpl.content);
}

function sameKind(a, b) {
  if (a.nodeType !== b.nodeType) return false;
  if (a.nodeType !== 1) return true;
  if (a.tagName !== b.tagName) return false;
  // id 나 data-key 가 다르면 다른 요소로 본다 (목록 순서가 바뀌었을 때)
  return (a.id || a.dataset.key || '') === (b.id || b.dataset.key || '');
}

function patchChildren(cur, next) {
  const a = [...cur.childNodes];
  const b = [...next.childNodes];
  for (let i = 0; i < b.length; i++) {
    const nb = b[i];
    const na = a[i];
    if (!na) { cur.appendChild(nb); continue; }
    if (!sameKind(na, nb)) { cur.replaceChild(nb, na); continue; }
    if (na.nodeType !== 1) {
      if (na.nodeValue !== nb.nodeValue) na.nodeValue = nb.nodeValue;
      continue;
    }
    patchAttrs(na, nb);
    if (na.tagName === 'CANVAS') continue; // 차트는 bind 에서 다시 그린다
    patchChildren(na, nb);
  }
  for (let i = a.length - 1; i >= b.length; i--) a[i].remove();
}

function patchAttrs(a, b) {
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.tagName === 'INPUT') {
    const busy = document.activeElement === a;
    if (a.type === 'checkbox' || a.type === 'radio') a.checked = b.hasAttribute('checked');
    else if (!busy && a.value !== (b.getAttribute('value') ?? '')) a.value = b.getAttribute('value') ?? '';
  } else if (a.tagName === 'SELECT') {
    const sel = b.querySelector('option[selected]');
    if (document.activeElement !== a && sel) queueMicrotask(() => { a.value = sel.value; });
  }
}
