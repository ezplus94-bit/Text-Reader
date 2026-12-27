import { GLUE, lastAtOrBefore } from './engine.js';

const AHEAD = 40, BEHIND = 20, MAX = 260;

/** Scrolling page text. Only the blocks near the reader are in the DOM. */
export class PageText {
  constructor(el, onPick) {
    this.el = el;
    el.addEventListener('click', e => {
      const w = e.target.closest('[data-i]');
      if (w && !String(getSelection())) { el.blur(); onPick(+w.dataset.i); }
    });
    el.addEventListener('scroll', () => this.grow(), { passive: true });
  }
  load(blocks, tokens) {
    this.blocks = blocks;
    this.tokens = tokens;
    this.lo = this.hi = 0;
    this.now = null;
    this.el.replaceChildren();
  }
  make(b) {
    const { words, flags, blockStart } = this.tokens;
    const el = document.createElement(this.blocks[b].h ? 'h2' : 'p');
    el.dir = 'auto';
    for (let i = blockStart[b]; i < (blockStart[b + 1] ?? words.length); i++) {
      if (i > blockStart[b] && !(flags[i] & GLUE)) el.append(' ');
      const s = document.createElement('span');
      s.dataset.i = i;
      s.textContent = words[i];
      el.append(s);
    }
    return el;
  }
  range(from, to) {
    const f = document.createDocumentFragment();
    for (let b = from; b < to; b++) f.append(this.make(b));
    return f;
  }
  grow() {
    if (!this.blocks || this.el.hidden || !this.el.clientHeight) return;
    const { el } = this;
    if (el.scrollTop < 500 && this.lo > 0) {
      const from = Math.max(0, this.lo - BEHIND), tall = el.scrollHeight, top = el.scrollTop;
      el.prepend(this.range(from, this.lo));
      this.lo = from;
      el.scrollTop = top + el.scrollHeight - tall;
    }
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 900 && this.hi < this.blocks.length) {
      const to = Math.min(this.blocks.length, this.hi + AHEAD);
      el.append(this.range(this.hi, to));
      this.hi = to;
    }
  }
  /** Highlight words [from, to) and keep them in view. */
  show(from, to, center) {
    if (!this.blocks || !this.el.clientHeight) return;
    const b = lastAtOrBefore(this.tokens.blockStart, from);
    if (b < this.lo || b >= this.hi || this.hi - this.lo > MAX) {
      this.lo = Math.max(0, b - BEHIND);
      this.hi = Math.min(this.blocks.length, b + AHEAD);
      this.el.replaceChildren(this.range(this.lo, this.hi));
      this.now = null;
      center = true;
    }
    this.now?.forEach(s => s.classList.remove('now'));
    const first = this.tokens.blockStart[b], spans = this.el.children[b - this.lo].children;
    this.now = [];
    for (let i = from; i < to; i++) if (spans[i - first]) { spans[i - first].classList.add('now'); this.now.push(spans[i - first]); }
    const w = this.now[0];
    if (!w) return;
    const box = this.el.getBoundingClientRect(), y = w.getBoundingClientRect().top - box.top;
    if (center || y < box.height * 0.12 || y > box.height * 0.72) this.el.scrollTop += y - box.height * 0.35;
    this.grow();
  }
}
