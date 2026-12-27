import * as E from './engine.js';
import { settings, getBook, getContent, patchBook, recordReading } from './store.js';
import { change, onSettings } from './settings.js';
import { Stage } from './stage.js';
import { PageText } from './page.js';
import { $, h, icon, fill, toast } from './ui.js';

const root = $('#reader'), scrub = $('#scrub'), pageEl = $('#page');
const stage = new Stage($('#stage'));
const page = new PageText($('#page-scroll'), i => { pause(); seek(i); if (!wide.matches) togglePage(false); });
const wide = matchMedia('(min-width: 1000px)');

let book = null;      // stored details
let tokens, timing, chapterWords, blocks;
let pos = 0, end = 1; // words on screen: [pos, end)
let playing = false, due = 0, shown = 0, lastSave = 0, readWords = 0, readMs = 0, wakeLock = null;

export const isOpen = () => !!book;

/** `stale` says whether the reader has gone elsewhere while the book loaded. */
export async function openReader(id, stale) {
  const [meta, content] = await Promise.all([getBook(id), getContent(id)]);
  if (stale()) return true;
  if (!meta || !content) return false;
  book = meta;
  blocks = content.blocks;
  tokens = E.tokenize(blocks);
  timing = E.buildTiming(tokens, settings.pause);
  book.chapters = content.chapters;
  chapterWords = content.chapters.map(c => tokens.blockStart[c.block]);
  page.load(blocks, tokens);
  $('#r-title').textContent = book.title;
  document.title = book.title;
  scrub.max = tokens.words.length - 1;
  const n = tokens.words.length;
  // Too many ticks would be a smear, not a landmark.
  $('#ticks').replaceChildren(...(chapterWords.length > 60 ? [] : chapterWords.filter(w => w > 0).map(w =>
    h('i', { style: `left:calc(.675rem + (100% - 1.35rem) * ${w / n})` }))));
  root.hidden = false;
  togglePage(wide.matches && settings.page !== false, false);
  showSpeed();
  seek(Math.min(book.pos ?? 0, n - 1), false);
  patchBook(id, { lastRead: Date.now() });
  return true;
}

export function closeReader() {
  if (!book) return;
  pause();
  save();
  if (document.fullscreenElement) document.exitFullscreen();
  $('#contents').close();
  book = null;
  root.hidden = true;
  document.title = 'Text Reader';
}

function save() {
  if (!book) return;
  lastSave = performance.now();
  patchBook(book.id, { pos, percent: progress() });
  recordReading(readWords, readMs);
  readWords = readMs = 0;
}
const progress = () => (end >= tokens.words.length ? 1 : pos / tokens.words.length);

function render(center) {
  end = E.chunkEnd(tokens.flags, pos, settings.group);
  const glued = [];
  for (let i = pos; i < end; i++) glued.push(!!(tokens.flags[i] & E.GLUE));
  stage.show(tokens.words.slice(pos, end), glued);
  page.show(pos, end, center);
  scrub.value = pos;
  fill(scrub);
  if (!playing) renderContext();
  renderLabels();
}
let labelKey = '';
function renderLabels() {
  const n = tokens.words.length, c = E.lastAtOrBefore(chapterWords, pos);
  const pct = Math.floor(progress() * 100), left = E.formatDuration(timing.ms(pos, n, settings.wpm));
  const saved = book.bookmarks?.includes(pos) ?? false;
  const key = [book.id, pct, left, c, saved].join('|');
  if (key === labelKey) return;
  labelKey = key;
  $('#r-percent').textContent = `${pct}%`;
  $('#r-left').textContent = pct === 100 ? 'Finished' : `${left} left`;
  $('#r-chapter').textContent = book.chapters[c]?.title ?? book.author ?? '';
  scrub.setAttribute('aria-valuetext', `${pct}%, ${left} left`);
  $('#reader [data-act=bookmark]').setAttribute('aria-pressed', saved);
}
function renderContext() {
  const s = E.lastAtOrBefore(tokens.sentenceStart, pos);
  // Long sentences are trimmed around the current word.
  const from = Math.max(tokens.sentenceStart[s] ?? 0, pos - 14);
  const to = Math.min(tokens.sentenceStart[s + 1] ?? tokens.words.length, end + 26);
  const gap = i => (i > from && i < to && !(tokens.flags[i] & E.GLUE) ? ' ' : '');
  $('#context').replaceChildren(E.joinWords(tokens, from, pos) + gap(pos),
    h('b', {}, E.joinWords(tokens, pos, end)), gap(end) + E.joinWords(tokens, end, to));
}
const showSpeed = () => { $('#r-wpm').value = settings.wpm; };

export function seek(i, persist = true) {
  pos = Math.max(0, Math.min(i, tokens.words.length - 1));
  shown = 0;
  due = performance.now() + hold();
  render(true);
  if (persist) save();
}

const hold = () => timing.ms(pos, end, settings.wpm) * (settings.ramp ? E.rampFactor(shown) : 1);

function tick(now) {
  if (!playing) return;
  if (now >= due) {
    const ms = hold();
    readWords += end - pos;
    readMs += ms;
    if (end >= tokens.words.length) { pause(); toast('You’ve reached the end.'); return; }
    shown += end - pos;
    pos = end;
    render(false);
    due = Math.max(due, now - 50) + hold(); // stay on schedule, but never race to catch up
    if (now - lastSave > 5000) save();
  }
  requestAnimationFrame(tick);
}

export function play() {
  if (playing || !book) return;
  if (end >= tokens.words.length) { pos = 0; }
  playing = true;
  shown = 0;
  root.classList.add('playing');
  setPlayButton();
  render(false);
  lastSave = performance.now();
  due = performance.now() + hold();
  requestAnimationFrame(tick);
  navigator.wakeLock?.request('screen').then(l => { if (playing && !wakeLock) wakeLock = l; else l.release(); }).catch(() => {});
}
export function pause() {
  if (!playing) return;
  playing = false;
  root.classList.remove('playing');
  setPlayButton();
  render(false);
  save();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}
const toggle = () => (playing ? pause() : play());
function setPlayButton() {
  const b = $('.play');
  b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  b.replaceChildren(icon(playing ? 'pause' : 'play'));
}

const step = dir => seek(E.sentenceStep(tokens.sentenceStart, pos, dir, tokens.words.length));
function stepWord(dir) {
  pause();
  seek(dir > 0 ? (end < tokens.words.length ? end : pos) : pos - settings.group);
}
function stepChapter(dir) {
  const at = E.lastAtOrBefore(chapterWords, pos);
  const i = dir > 0 ? at + 1 : pos - (chapterWords[at] ?? 0) > 10 ? at : at - 1;
  if (dir > 0 && i >= chapterWords.length) return;
  seek(chapterWords[Math.max(0, i)] ?? 0);
}
const speed = d => change({ wpm: settings.wpm + d * settings.step });

function bookmark() {
  const list = book.bookmarks ?? [];
  const had = list.includes(pos);
  book.bookmarks = had ? list.filter(x => x !== pos) : [...list, pos].sort((a, b) => a - b);
  patchBook(book.id, { bookmarks: book.bookmarks });
  toast(had ? 'Bookmark removed' : 'Bookmark added');
  renderLabels();
}
function togglePage(on = pageEl.hidden, remember = wide.matches) {
  const focused = document.activeElement;
  pageEl.hidden = !on;
  $('#unfold').hidden = on || !wide.matches;
  if (pageEl.contains(focused) || focused === $('#unfold')) (on ? $('.fold') : $('#unfold')).focus();
  root.classList.toggle('with-page', on);
  $('.tools [data-act=page]').setAttribute('aria-pressed', on);
  if (remember) change({ page: on });
  if (on) { if (!wide.matches) pause(); page.show(pos, end, true); }
}
const SIDES = ['right', 'bottom', 'left', 'top'];
function placePage(side) {
  root.dataset.side = side;
  for (const b of pageEl.querySelectorAll('[data-side]')) b.setAttribute('aria-pressed', b.dataset.side === side);
}
function movePage(side) {
  change({ side });
  placePage(side);
  if (pageEl.hidden) togglePage(true); else page.show(pos, end, true);
}
placePage(settings.side);
wide.addEventListener('change', () => { if (book) togglePage(wide.matches && settings.page !== false, false); });
function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
if (!document.fullscreenEnabled) $('[data-act=full]').hidden = true;

/* Chapters, bookmarks, search */
const sheet = $('#contents'), query = $('#query'), list = $('#contents-list'), note = $('#contents-note');
function openContents(tab) {
  pause();
  sheet.querySelector(`[value=${tab}]`).checked = true;
  if (!sheet.open) sheet.showModal();
  fillContents();
}
const percentAt = w => `${Math.floor((w / tokens.words.length) * 100)}%`;
const go = w => () => { sheet.close(); seek(w); };
function fillContents() {
  const tab = sheet.querySelector('[name=tab]:checked').value;
  query.hidden = tab !== 'search';
  note.textContent = '';
  let rows = [];
  if (tab === 'chapters') {
    const at = E.lastAtOrBefore(chapterWords, pos);
    rows = book.chapters.map((c, i) => h('li', {}, h('button', { onclick: go(chapterWords[i]), 'aria-current': i === at && 'true' },
      h('span', {}, c.title), h('span', { class: 'muted' }, percentAt(chapterWords[i])))));
    if (!rows.length) note.textContent = 'This file has no chapters. Use search or the page text to find your place.';
  } else if (tab === 'bookmarks') {
    rows = (book.bookmarks ?? []).map(w => h('li', {}, h('button', { onclick: go(w) },
      h('span', {}, `${E.joinWords(tokens, w, Math.min(w + 12, tokens.words.length))}…`), h('span', { class: 'muted' }, percentAt(w))),
    h('button', { class: 'icon', 'aria-label': 'Remove bookmark', onclick: () => {
      book.bookmarks = book.bookmarks.filter(x => x !== w);
      patchBook(book.id, { bookmarks: book.bookmarks });
      labelKey = ''; renderLabels(); fillContents();
    } }, icon('close'))));
    if (!rows.length) note.textContent = 'No bookmarks yet. The ribbon button saves the word you’re on.';
  } else {
    query.focus();
    if (query.value.trim()) {
      const hits = E.search(tokens, query.value);
      note.textContent = !hits.length ? 'No matches. Check the spelling or try fewer words.'
        : hits.length === 200 ? 'Showing the first 200 matches.' : `${hits.length} ${hits.length === 1 ? 'match' : 'matches'}`;
      rows = hits.map(x => h('li', {}, h('button', { onclick: go(x.word) },
        h('span', {}, `${x.before} `, h('b', {}, x.match), ` ${x.after}`), h('span', { class: 'muted' }, percentAt(x.word)))));
    }
  }
  list.replaceChildren(...rows);
  if (tab === 'chapters') list.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
  else list.scrollTop = 0;
}
$('#tabs').addEventListener('change', fillContents);
let typing;
query.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(fillContents, 180); });

/* Input */
const actions = {
  back: () => { location.hash = ''; }, full: fullscreen, play: toggle,
  prev: () => step(-1), next: () => step(1), slower: () => speed(-1), faster: () => speed(1),
  contents: () => openContents('chapters'), search: () => openContents('search'), bookmark, page: () => togglePage(),
};
root.addEventListener('click', e => {
  const b = e.target.closest('[data-act], [data-side]');
  if (!b || b === root) return;
  if (b.dataset.side) movePage(b.dataset.side); else actions[b.dataset.act]?.();
  if (e.detail) b.blur(); // so Space keeps meaning play after a mouse click
});
scrub.addEventListener('input', () => seek(+scrub.value, false));
scrub.addEventListener('change', () => { save(); });
scrub.addEventListener('pointerup', () => scrub.blur());

// Type any speed: Enter or leaving the box applies it, Escape puts it back.
const exact = $('#r-wpm');
exact.addEventListener('focus', () => { pause(); exact.select(); });
exact.addEventListener('change', () => { change({ wpm: +exact.value }); });
exact.addEventListener('keydown', e => {
  if (e.key === 'Escape') { exact.value = settings.wpm; exact.blur(); }
  else if (e.key === 'Enter') exact.blur();
});

addEventListener('keydown', e => {
  if (!book || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (e.target === exact) return;
  const button = e.target.closest?.('button');
  if (button && (e.key === ' ' || e.key === 'Enter')) return;
  if (e.target === scrub && /^(Arrow|Page|Home|End)/.test(e.key)) return;
  if (e.target.id === 'page-scroll' && /^(Arrow(Up|Down)|Page|Home|End)/.test(e.key)) return;
  const run = {
    ' ': toggle, ArrowLeft: () => (e.shiftKey ? stepWord(-1) : step(-1)), ArrowRight: () => (e.shiftKey ? stepWord(1) : step(1)),
    ArrowUp: () => speed(1), ArrowDown: () => speed(-1), '[': () => stepChapter(-1), ']': () => stepChapter(1),
    c: actions.contents, '/': actions.search, b: bookmark, p: () => togglePage(), f: fullscreen,
    l: () => wide.matches && movePage(SIDES[(SIDES.indexOf(settings.side) + 1) % 4]),
    Escape: () => (!wide.matches && !pageEl.hidden ? togglePage(false) : playing ? pause() : actions.back()),
  }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!run || (e.repeat && e.key === ' ')) return;
  e.preventDefault();
  run();
});

// Tap toggles, hold reads until released, swipe moves.
const pad = $('#stage');
let press = null;
pad.addEventListener('pointerdown', e => {
  if (e.button || press) return;
  pad.setPointerCapture(e.pointerId);
  press = { id: e.pointerId, x: e.clientX, y: e.clientY, holding: false };
  if (!playing) press.timer = setTimeout(() => { press.holding = true; play(); }, 260);
});
const moved = e => [e.clientX - press.x, e.clientY - press.y];
pad.addEventListener('pointermove', e => {
  if (press?.id !== e.pointerId || press.holding) return;
  if (Math.hypot(...moved(e)) > 14) clearTimeout(press.timer);
});
pad.addEventListener('pointerup', e => {
  if (press?.id !== e.pointerId) return;
  const [dx, dy] = moved(e), { holding } = press;
  clearTimeout(press.timer);
  press = null;
  if (holding) pause();
  else if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) step(dx > 0 ? -1 : 1);
  else if (Math.abs(dy) > 40) speed(dy < 0 ? 1 : -1);
  else toggle();
});
pad.addEventListener('pointercancel', () => {
  if (!press) return;
  clearTimeout(press.timer);
  if (press.holding) pause();
  press = null;
});
pad.addEventListener('contextmenu', e => e.preventDefault());

document.addEventListener('visibilitychange', () => { if (document.hidden && book) { pause(); save(); } });
addEventListener('pagehide', save);
document.addEventListener('click', e => { if (e.target.closest('[data-open=settings]')) pause(); });

onSettings(patch => {
  if (!book) return;
  if ('pause' in patch) timing = E.buildTiming(tokens, settings.pause);
  if ('wpm' in patch) { showSpeed(); if (playing) due = Math.min(due, performance.now() + hold()); }
  render(false);
});
document.fonts.addEventListener('loadingdone', () => stage.redraw());
