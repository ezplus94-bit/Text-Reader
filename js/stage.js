import { splitAtFocus } from './engine.js';
import { settings } from './store.js';

const RTL = /[\u0590-\u08ff]/;
const ctx = document.createElement('canvas').getContext('2d');
ctx.fontKerning = 'none'; // measure the way the stage is drawn
export const FAMILY = {
  atkinson: 'Atkinson, system-ui, sans-serif',
  literata: 'Literata, Georgia, serif',
  dyslexic: 'OpenDyslexic, Atkinson, sans-serif',
  system: 'system-ui, sans-serif',
};
const AXIS = 0.4, MARGIN = 14;

/** A word display whose focus letter never moves. */
export class Stage {
  constructor(el) {
    this.el = el;
    el.innerHTML = '<div class="rule top"></div><div class="word"><span class="before"></span><span class="pivot"></span><span class="after"></span></div><div class="rule bottom"></div>';
    this.word = el.querySelector('.word');
    [this.before, this.pivot, this.after] = this.word.children;
    new ResizeObserver(() => { this.width = el.clientWidth; this.redraw(); }).observe(el);
    this.width = el.clientWidth;
  }
  redraw() { if (this.last) this.show(...this.last); }
  show(words, glued) {
    this.last = [words, glued];
    if (!this.width) return;
    const whole = words.some(w => RTL.test(w));
    // Right-to-left scripts join their letters, so the word is kept whole.
    const [a, p, z] = whole ? ['', words.join(' '), ''] : splitAtFocus(words, glued);
    ctx.font = `500 100px ${FAMILY[settings.font]}`;
    const wide = s => ctx.measureText(s).width / 100 * 1.02;
    const half = wide(p) / 2;
    const room = whole ? this.width / 2 - MARGIN : null;
    const size = Math.min(settings.size,
      (room ?? this.width * AXIS - MARGIN) / (wide(a) + half),
      (room ?? this.width * (1 - AXIS) - MARGIN) / (wide(z) + half));
    this.el.classList.toggle('whole', whole);
    this.word.style.fontSize = `${size}px`;
    this.word.style.setProperty('--half', `${half * size / 1.02}px`);
    this.before.textContent = a;
    this.pivot.textContent = p;
    this.after.textContent = z;
  }
}
