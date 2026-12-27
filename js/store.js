// Books live in IndexedDB; settings and reading stats in localStorage.
let dbPromise;
function open() {
  return dbPromise ??= new Promise((ok, fail) => {
    const r = indexedDB.open('text-reader', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('books', { keyPath: 'id' });
      r.result.createObjectStore('content', { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbPromise = null; fail(r.error); };
  });
}
async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((ok, fail) => {
    const t = db.transaction(stores, mode);
    const req = fn(t);
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => fail(t.error);
  });
}

export const listBooks = () => tx(['books'], 'readonly', t => t.objectStore('books').getAll());
export const getBook = id => tx(['books'], 'readonly', t => t.objectStore('books').get(id));
export const getContent = id => tx(['content'], 'readonly', t => t.objectStore('content').get(id));
export const addBook = (meta, content) => tx(['books', 'content'], 'readwrite', t => {
  t.objectStore('books').put(meta);
  t.objectStore('content').put({ id: meta.id, ...content });
});
export const removeBook = id => tx(['books', 'content'], 'readwrite', t => {
  t.objectStore('books').delete(id);
  t.objectStore('content').delete(id);
});
/** Merge changes; does nothing if the book was removed meanwhile. */
export const patchBook = (id, patch) => tx(['books'], 'readwrite', t => {
  const s = t.objectStore('books');
  const r = s.get(id);
  r.onsuccess = () => { if (r.result) s.put({ ...r.result, ...patch }); };
});

export async function fileId(blob) {
  if (globalThis.crypto?.subtle) {
    const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return Array.from(new Uint8Array(d).slice(0, 12), b => b.toString(16).padStart(2, '0')).join('');
  }
  return `${blob.name}-${blob.size}`.replace(/[^\w-]+/g, '-');
}

const load = (key, fallback) => {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key)) }; } catch { return { ...fallback }; }
};
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

export const DEFAULTS = {
  wpm: 300, step: 25, side: 'right', group: 1, pause: 1, ramp: true, theme: 'auto', rgb: [128, 128, 128],
  mark: 'auto', font: 'atkinson', size: 64, guides: true, page: null,
};
export const settings = load('tr-settings', DEFAULTS);
export const saveSettings = patch => { Object.assign(settings, patch); save('tr-settings', settings); };

const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function recordReading(words, ms) {
  if (!words) return;
  const days = load('tr-stats', {});
  const day = days[dayKey()] ?? { words: 0, ms: 0 };
  days[dayKey()] = { words: day.words + words, ms: day.ms + ms };
  save('tr-stats', days);
}
export function readingStats() {
  const days = load('tr-stats', {});
  const d = new Date();
  const today = days[dayKey(d)] ?? { words: 0, ms: 0 };
  let streak = today.words ? 1 : 0;
  for (d.setDate(d.getDate() - 1); days[dayKey(d)]; d.setDate(d.getDate() - 1)) streak++;
  const total = Object.values(days).reduce((s, x) => ({ words: s.words + x.words, ms: s.ms + x.ms }), { words: 0, ms: 0 });
  return { today, streak, total };
}
