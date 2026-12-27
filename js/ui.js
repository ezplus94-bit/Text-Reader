export const $ = s => document.querySelector(s);
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.filter(c => c != null));
  return el;
}
export function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg><use href="#i-${name}"/></svg>`;
  return t.content.firstChild;
}
let timer;
export function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(timer);
  timer = setTimeout(() => t.classList.remove('on'), 2600);
}
/** Paint the filled part of a range slider. */
export const fill = r => r.style.setProperty('--fill', `${((r.value - r.min) / (r.max - r.min || 1)) * 100}%`);

/** Show a form dialog; resolves to {action, ...fields}. */
export function ask(id, values = {}) {
  const d = $(id), form = d.querySelector('form');
  form.reset();
  for (const [k, v] of Object.entries(values)) form.elements[k].value = v;
  d.returnValue = 'cancel';
  d.showModal();
  return new Promise(ok => d.addEventListener('close', () => {
    const result = { ...Object.fromEntries(new FormData(form)), action: d.returnValue || 'cancel' };
    form.reset(); // don't leave a password or pasted text behind
    ok(result);
  }, { once: true }));
}
for (const d of document.querySelectorAll('dialog')) {
  // Close on a real press outside: not on the padding, nor a text selection that ends out there.
  const outside = e => {
    const r = d.getBoundingClientRect();
    return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  let began = false;
  d.addEventListener('pointerdown', e => { began = outside(e); });
  d.addEventListener('click', e => { if ((began && outside(e)) || e.target.closest('[data-close]')) d.close('cancel'); });
}
