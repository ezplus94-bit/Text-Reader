import { settings } from './store.js';

const ctx = document.createElement('canvas').getContext('2d');
ctx.fontKerning = 'none'; // measure the way the stage is drawn
export const FAMILY = {
  atkinson: 'Atkinson, system-ui, sans-serif',
  literata: 'Literata, Georgia, serif',
  dyslexic: 'OpenDyslexic, Atkinson, sans-serif',
  system: 'system-ui, sans-serif',
};
const MARGIN = 14;

/** Shows words centered in one place, shrinking any that don't fit. */
export class Stage {
  constructor(el) {
    this.el = el;
    el.innerHTML = '<div class="rule top"></div><div class="word"></div><div class="rule bottom"></div>';
    this.word = el.querySelector('.word');
    new ResizeObserver(() => { this.width = el.clientWidth; this.redraw(); }).observe(el);
    this.width = el.clientWidth;
  }
  redraw() { if (this.last) this.show(...this.last); }
  /** `glued[i]` is true when no space goes before word i. */
  show(words, glued = []) {
    this.last = [words, glued];
    if (!this.width) return;
    const text = words.reduce((s, w, i) => s + (i && !glued[i] ? ' ' : '') + w, '');
    ctx.font = `500 100px ${FAMILY[settings.font]}`;
    const wide = ctx.measureText(text).width / 100 * 1.02;
    this.word.style.fontSize = `${Math.min(settings.size, (this.width - 2 * MARGIN) / wide)}px`;
    this.word.textContent = text;
  }
}
