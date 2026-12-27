import { settings, saveSettings } from './store.js';
import { $, fill, h } from './ui.js';

const THEMES = {
  light: { bg: '#edf2f0', ink: '#14231f', mark: '#c8104f' },
  sepia: { bg: '#e6d3b1', ink: '#33230f', mark: '#a11c12' },
  dark: { bg: '#17212e', ink: '#dfe7ee', mark: '#ffb43a' },
  black: { bg: '#000000', ink: '#d2d2d2', mark: '#ff6b5e' },
};
const MARKS = { auto: 'Match background', '#e0284f': 'Red', '#f08c00': 'Orange', '#1f9d55': 'Green', '#2f7de1': 'Blue', '#b04be0': 'Purple' };

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const luminance = c => c.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** Nudge a colour toward black or white until it stands out from the background. */
function readable(color, bg, min) {
  const to = contrast([0, 0, 0], bg) > contrast([255, 255, 255], bg) ? 0 : 255;
  let c = color;
  for (let i = 0; i < 20 && contrast(c, bg) < min; i++) c = c.map(v => v + (to - v) * 0.12);
  return c;
}

/** Quieter text that still reads clearly on any background. */
function softInk(ink, bg) {
  for (let share = 0.72; share < 1; share += 0.04) {
    const c = ink.map((v, i) => Math.round(v * share + bg[i] * (1 - share)));
    if (contrast(c, bg) >= 4.6) return c;
  }
  return ink;
}

const systemDark = matchMedia('(prefers-color-scheme: dark)');
export function applyAppearance() {
  const name = settings.theme === 'auto' ? (document.documentElement.dataset.theme ?? (systemDark.matches ? 'dark' : 'light')) : settings.theme;
  let t = THEMES[name];
  if (!t) {
    const bg = settings.rgb;
    const darkInk = contrast([0, 0, 0], bg) >= contrast([255, 255, 255], bg);
    t = { bg: hex(bg), ink: !darkInk ? '#ffffff' : contrast([15, 18, 20], bg) > 7 ? '#0f1214' : '#000000', mark: darkInk ? '#c8104f' : '#ffb43a' };
  }
  const bg = rgb(t.bg);
  const mark = readable(rgb(settings.mark === 'auto' ? t.mark : settings.mark), bg, 3.2);
  const s = document.documentElement.style;
  s.setProperty('--bg', t.bg);
  s.setProperty('--ink', t.ink);
  s.setProperty('--soft', hex(softInk(rgb(t.ink), bg)));
  s.setProperty('--mark', hex(mark));
  s.setProperty('--on-mark', contrast(mark, [255, 255, 255]) > contrast(mark, [0, 0, 0]) ? '#fff' : '#000');
  s.setProperty('--scheme', luminance(bg) < 0.18 ? 'dark' : 'light');
  s.setProperty('--read', `var(--f-${settings.font})`);
  document.body.classList.toggle('no-guides', !settings.guides);
  $('meta[name=theme-color]').content = t.bg;
}

const listeners = new Set();
export const onSettings = fn => listeners.add(fn);
export function change(patch) {
  if ('wpm' in patch) patch.wpm = Math.max(100, Math.min(1000, Math.round(patch.wpm) || settings.wpm));
  saveSettings(patch);
  applyAppearance();
  syncForm();
  listeners.forEach(fn => fn(patch));
}

const form = $('#settings-form');
$('#marks').append(...Object.entries(MARKS).map(([value, name]) =>
  h('label', { title: name, 'aria-label': name, style: `color:${value === 'auto' ? 'inherit' : value}` },
    h('input', { type: 'radio', name: 'mark', value }), value === 'auto' ? 'A' : 'a')));

function syncForm() {
  const f = form.elements, [r, g, b] = settings.rgb;
  const values = { ...settings, r, g, b };
  for (const k of ['wpm', 'size', 'r', 'g', 'b']) { f[k].value = values[k]; fill(f[k]); }
  for (const k of ['step', 'group', 'pause', 'theme', 'font', 'mark']) f[k].value = String(values[k]);
  f.exact.value = settings.wpm;
  f.ramp.checked = settings.ramp;
  f.guides.checked = settings.guides;
  for (const o of form.querySelectorAll('output')) {
    const k = o.dataset.for;
    o.textContent = k === 'size' ? `${values.size} px` : values[k];
  }
  $('#rgb').hidden = settings.theme !== 'custom';
  $('#hex').textContent = `${hex(settings.rgb).toUpperCase()}, rgb(${settings.rgb.join(', ')})`;
}
form.addEventListener('input', e => {
  const { name, value, checked, type } = e.target, f = form.elements;
  if (name === 'exact') return; // half-typed numbers wait for the change event
  if (type === 'checkbox') change({ [name]: checked });
  else if ('rgb'.includes(name)) change({ rgb: [+f.r.value, +f.g.value, +f.b.value] });
  else change({ [name]: ['wpm', 'step', 'size', 'group', 'pause'].includes(name) ? +value : value });
});
form.elements.exact.addEventListener('change', e => change({ wpm: +e.target.value }));
form.addEventListener('submit', e => e.preventDefault());
systemDark.addEventListener('change', applyAppearance);
// A page that embeds the app can state its own light or dark mode.
new MutationObserver(applyAppearance).observe(document.documentElement, { attributeFilter: ['data-theme'] });
document.addEventListener('click', e => { if (e.target.closest('[data-open=settings]')) $('#settings').showModal(); });
applyAppearance();
syncForm();
