import * as store from './store.js';
import { applyAppearance, onSettings } from './settings.js';
import { parseFile, ACCEPT, ImportError } from './parse/index.js';
import { openReader, closeReader, isOpen } from './reader.js';
import { Stage } from './stage.js';
import { tokenize, joinWords, formatDuration, buildTiming } from './engine.js';
import { $, h, icon, toast, ask } from './ui.js';

const library = $('#library'), heroStage = new Stage($('#hero-stage'));
let books = [], coverUrls = [], demo = 0;

const SAMPLE = new URL('../samples/first-lines.txt', import.meta.url);
const INTRO = tokenize([{ text: 'Rest your eyes on the colored letter. Each word arrives in the same place, so your eyes never have to move.' }]);

function playIntro() {
  const mine = ++demo;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { heroStage.show(['remember'], []); return; }
  const ms = buildTiming(INTRO).ms;
  let i = 0;
  const next = () => {
    if (mine !== demo) return;
    heroStage.show([INTRO.words[i]], []);
    if (++i < INTRO.words.length) setTimeout(next, ms(i - 1, i, 260) + (i === 1 ? 700 : 0));
  };
  next();
}

const button = (label, act, quiet) => h('button', { class: `button${quiet ? ' quiet' : ''}`, 'data-act': act }, label);

async function showLibrary() {
  const saved = await store.listBooks().catch(e => {
    console.error(e);
    toast('Your browser is blocking storage, so books can’t be saved here.');
    return [];
  });
  books = saved.sort((a, b) => (b.lastRead ?? b.added) - (a.lastRead ?? a.added));
  $('#about').open = !books.length;
  $('#shelf').hidden = !books.length && !$('#importing').children.length;
  const current = books.find(b => b.lastRead && b.percent < 1);
  if (current) {
    demo++;
    $('#hero-title').textContent = current.title;
    $('#hero-text').textContent = current.pos ? `You’re ${Math.floor((current.percent ?? 0) * 100)}% of the way through.` : 'Ready when you are.';
    $('#hero-actions').replaceChildren(button(current.pos ? 'Continue reading' : 'Start reading', 'continue'));
    $('#hero-actions').firstChild.dataset.id = current.id;
    heroStage.show([current.title.split(/\s+/).find(w => /\p{L}{3}/u.test(w)) ?? 'Continue'], []);
    store.getContent(current.id).then(c => {
      if (!c || isOpen()) return;
      const t = tokenize(c.blocks);
      heroStage.show([t.words[Math.min(current.pos ?? 0, t.words.length - 1)]], []);
    });
  } else {
    $('#hero-title').textContent = 'Read with your eyes still';
    $('#hero-text').textContent = 'Text Reader brings the words to your eyes, instead of sending your eyes after the words. Open a book or document and read it one word at a time, at a pace you set.';
    $('#hero-actions').replaceChildren(button('Choose a file', 'choose'), button('Paste text', 'paste', true), ...(books.length ? [] : [button('Try a sample', 'sample', true)]));
    playIntro();
  }
  coverUrls.forEach(URL.revokeObjectURL);
  coverUrls = [];
  $('#books').replaceChildren(...books.map(bookCard));
  const { today, streak, total } = store.readingStats();
  $('#stats').textContent = total.words ? [
    today.words ? `Today you’ve read ${today.words.toLocaleString()} words in ${formatDuration(today.ms)}.` : 'Nothing read yet today.',
    streak > 1 ? `That’s ${streak} days in a row.` : '',
    `Altogether: ${total.words.toLocaleString()} words, ${formatDuration(total.ms)}.`].filter(Boolean).join(' ') : '';
}

function bookCard(b) {
  const blank = () => h('div', { class: 'cover blank', 'aria-hidden': 'true' }, h('span', {}, b.title));
  let cover = blank();
  if (b.cover) {
    const url = URL.createObjectURL(b.cover);
    coverUrls.push(url);
    const img = h('img', { src: url, alt: '' });
    cover = h('div', { class: 'cover' }, img);
    img.addEventListener('error', () => cover.replaceWith(blank()));
  }
  const pct = Math.floor((b.percent ?? 0) * 100);
  return h('li', { class: 'book' },
    h('a', { href: `#read-${b.id}` }, cover,
      h('div', { class: 'track', 'aria-hidden': 'true' }, h('i', { style: `width:${pct}%` })),
      h('strong', {}, b.title), h('span', { class: 'muted' }, b.author || b.format),
      h('span', { class: 'muted' }, pct >= 100 ? 'Finished' : pct ? `${pct}% read` : `${b.total.toLocaleString()} words`)),
    h('button', { class: 'icon', 'aria-label': `Options for ${b.title}`, onclick: () => editBook(b) }, icon('more')));
}

async function editBook(b) {
  const r = await ask('#edit', { title: b.title, author: b.author });
  if (r.action === 'save') await store.patchBook(b.id, { title: r.title.trim() || b.title, author: r.author.trim() });
  else if (r.action === 'restart') { await store.patchBook(b.id, { pos: 0, percent: 0 }); toast('Back to the beginning'); }
  else if (r.action === 'remove') {
    $('#remove-note').textContent = `“${b.title}” and your place in it will be deleted from this device. The original file isn’t touched.`;
    if ((await ask('#remove')).action !== 'remove') return;
    await store.removeBook(b.id);
    toast('Removed');
  } else return;
  showLibrary();
}

async function addParsed(book, id) {
  const tokens = tokenize(book.blocks);
  const { blocks, chapters, title, author, cover, format } = book;
  await store.addBook({ id, title, author, cover, format, total: tokens.words.length, added: Date.now(), pos: 0, percent: 0, bookmarks: [] }, { blocks, chapters });
  navigator.storage?.persist?.();
}

async function askPassword(wrong) {
  $('#pw-note').textContent = wrong ? 'That password didn’t work. Try again.' : 'Enter its password to read it here.';
  const r = await ask('#password');
  return r.action === 'ok' ? r.password : null;
}

export async function importFiles(files) {
  files = [...files];
  let opened = null;
  if (isOpen()) location.hash = '';
  const startedAt = location.hash;
  for (const file of files) {
    const bar = h('progress', { max: 1 });
    const row = h('li', {}, h('span', {}, `Opening ${file.name}`), bar);
    $('#importing').append(row);
    $('#shelf').hidden = false;
    try {
      const id = await store.fileId(file);
      if (!(await store.getBook(id)))
        await addParsed(await parseFile(file, { askPassword, onProgress: p => { bar.value = p; } }), id);
      else if (files.length > 1) toast('That one’s already in your library');
      opened = id;
      row.remove();
    } catch (e) {
      const full = e?.name === 'QuotaExceededError';
      if (!(e instanceof ImportError)) console.error(e);
      row.className = 'error';
      row.setAttribute('role', 'alert');
      row.replaceChildren(h('span', {}, h('strong', {}, file.name), h('br'),
        full ? 'There’s no storage left on this device for it. Remove a book and try again.'
          : e instanceof ImportError ? e.message : 'This file couldn’t be saved. If you’re in a private window, try a normal one.'),
      h('button', { class: 'icon', 'aria-label': 'Dismiss', onclick: () => { row.remove(); showLibrary(); } }, icon('close')));
    }
  }
  // Don't pull someone out of a book they opened while this one loaded.
  if (files.length === 1 && opened && location.hash === startedAt) location.hash = `#read-${opened}`;
  else if (!isOpen()) showLibrary();
}

const actions = {
  choose: () => $('#file').click(),
  paste: async () => {
    const r = await ask('#paste');
    if (r.action !== 'ok' || !r.text.trim()) return;
    const title = r.title.trim() || joinWords(tokenize([{ text: r.text.slice(0, 200) }]), 0, 6).slice(0, 60) || 'Pasted text';
    // The slash would otherwise be taken for a file extension boundary by some systems.
    importFiles([new File([r.text], `${title.replace(/\//g, ' ')}.txt`, { type: 'text/plain' })]);
  },
  sample: async () => {
    try {
      const r = await fetch(SAMPLE);
      if (!r.ok) throw new Error(r.status);
      importFiles([new File([await r.blob()], '100 famous first lines.txt')]);
    } catch { toast('The sample didn’t load. Check your connection.'); }
  },
};
library.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'continue') location.hash = `#read-${b.dataset.id}`;
  else actions[b.dataset.act]?.();
});

const input = $('#file');
// iOS greys out file types it doesn't know (MOBI, AZW3), so don't filter there.
if (!/iP(hone|ad|od)|Macintosh.*Mobile/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1)) input.accept = ACCEPT;
input.addEventListener('change', () => { const f = [...input.files]; input.value = ''; if (f.length) importFiles(f); });

let depth = 0;
const hasFiles = e => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; $('#drop').hidden = false; } });
addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  depth = 0;
  $('#drop').hidden = true;
  if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files);
});

let visit = 0;
async function route() {
  const mine = ++visit;
  closeReader();
  const id = decodeURIComponent(location.hash.match(/^#read-(.+)/)?.[1] ?? '');
  library.hidden = !!id;
  if (id) {
    demo++;
    if (await openReader(id, () => mine !== visit).catch(e => { console.error(e); return false; })) return;
    toast('That book isn’t on this device.');
    location.hash = ''; // shows the library through route()
    return;
  }
  await showLibrary();
}
addEventListener('hashchange', route);
onSettings(() => { if (!library.hidden) heroStage.redraw(); });
document.fonts.addEventListener('loadingdone', () => heroStage.redraw());
applyAppearance();
route();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
