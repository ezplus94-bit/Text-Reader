import { ImportError, lib } from './util.js';

const median = a => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0);

// Some PDFs draw an accent and its letter separately: "na¨ıve".
const ACCENT = { '´': '\u0301', '¨': '\u0308', 'ˆ': '\u0302', '˜': '\u0303' };
const joinAccents = s => s.replace(/([´¨ˆ˜])([a-zı])/gi, (_, a, c) => ((c === 'ı' ? 'i' : c) + ACCENT[a]).normalize('NFC'));

/** Group positioned text runs into lines: {text, x, y, right, size}. */
export function toLines(items) {
  const lines = [];
  let cur = null;
  const end = () => { if (cur?.text.trim()) lines.push({ ...cur, text: joinAccents(cur.text).replace(/\s+/g, ' ').trim() }); cur = null; };
  for (const it of items) {
    if (it.str === undefined) continue;
    const [, , c, d, x, y] = it.transform;
    const size = Math.hypot(c, d) || it.height;
    if (it.str.trim()) {
      if (cur && Math.abs(y - cur.y) > Math.max(size, cur.size) * 0.6) end();
      if (!cur) cur = { text: '', x, y, right: x, size };
      else if (x - cur.right > size * 0.15 && !/\s$/.test(cur.text)) cur.text += ' ';
      if (size > cur.size) { cur.size = size; cur.y = y; }
      cur.text += it.str;
      cur.right = x + it.width;
    } else if (cur && it.str) cur.text += ' ';
    if (it.hasEOL) end();
  }
  end();
  return lines;
}

/** Drop page numbers and running headers/footers. */
export function dropFurniture(pages) {
  const key = l => l.text.toLowerCase().replace(/\d+/g, '#').replace(/\b[ivxlc]+\b/g, '#');
  const edges = p => { // top and bottom two lines by position
    const s = p.slice().sort((a, b) => b.y - a.y);
    return new Set([...s.slice(0, 2), ...s.slice(-2)]);
  };
  const counts = new Map();
  const edgeSets = pages.map(edges);
  edgeSets.forEach(set => new Set([...set].map(key)).forEach(k => counts.set(k, (counts.get(k) ?? 0) + 1)));
  const threshold = Math.max(3, pages.length * 0.08);
  return pages.map((p, i) => p.filter(l => {
    if (!edgeSets[i].has(l)) return true;
    if (/^[-–—\s]*(?:page\s*)?(?:\d{1,4}|(?=[ivxlc])c{0,3}(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3}))(?:\s*(?:of|\/)\s*\d+)?[-–—\s]*$/i.test(l.text) && pages.length > 1) return false;
    return (counts.get(key(l)) ?? 0) < threshold;
  }));
}

export function linesToBlocks(pages) {
  const lines = pages.flat();
  const body = median(lines.map(l => l.size));
  const gaps = [];
  for (const p of pages) for (let i = 1; i < p.length; i++) {
    const g = p[i - 1].y - p[i].y;
    if (g > 0 && g < body * 4) gaps.push(g);
  }
  const lead = median(gaps) || body * 1.2;
  const right = median(lines.map(l => l.right));
  const blocks = [], pageStart = [];
  let cur = null, prev = null;
  const end = () => { if (cur) blocks.push(cur.h ? { text: cur.text, h: true } : { text: cur.text }); cur = null; };
  pages.forEach((page, n) => {
    const left = median(page.map(l => l.x));
    let firstOnPage = true;
    for (const l of page) {
      const h = l.size > body * 1.18 && l.text.length < 120;
      if (cur) {
        const stops = /[.!?:"”’…)]$/.test(prev.text);
        const newPara = h !== cur.h
          || (firstOnPage ? stops && (prev.right < right - body * 3 || l.x > left + body * 0.8)
            : prev.y - l.y > Math.max(lead, l.size) * 1.45                       // extra space above
              || (l.x > left + body * 0.8 && l.x > prev.x + body * 0.8 && !h)     // indented first line
              || (stops && prev.right < right - body * 4 && !h)                  // short last line
              || /^[•▪●◦‣]/.test(l.text));
        if (newPara) end();
      }
      if (firstOnPage) { pageStart[n] = blocks.length; firstOnPage = false; }
      if (!cur) cur = { text: l.text, h };
      else if (/\p{L}[-\u00ad\u2010]$/u.test(cur.text) && /^\p{Ll}/u.test(l.text)) cur.text = cur.text.slice(0, -1) + l.text;
      else cur.text += ' ' + l.text;
      prev = l;
    }
    pageStart[n] ??= blocks.length + (cur ? 1 : 0);
  });
  end();
  for (const b of blocks) b.text = b.text.replace(/\u00ad/g, '').replace(/^[•▪●◦‣]\s*/, '');
  return { blocks, pageStart }; // keep empty blocks: pageStart counts them
}

async function readOutline(pdf, pageStart) {
  const chapters = [];
  const walk = async (items, depth) => {
    for (const it of items ?? []) {
      try {
        const dest = typeof it.dest === 'string' ? await pdf.getDestination(it.dest) : it.dest;
        const ref = dest?.[0];
        const page = typeof ref === 'number' ? ref : await pdf.getPageIndex(ref);
        if (pageStart[page] != null) chapters.push({ title: it.title.trim(), block: pageStart[page] });
      } catch { /* skip broken entries */ }
      if (depth < 2) await walk(it.items, depth + 1);
    }
  };
  await walk(await pdf.getOutline().catch(() => null), 0);
  return chapters;
}

async function renderCover(page) {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 360 / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = Math.min(viewport.height, 720);
  await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
  return new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.82));
}

export async function parsePdf(file, { onProgress, askPassword }) {
  const pdfjs = await import(lib('pdfjs/pdf.min.mjs'));
  pdfjs.GlobalWorkerOptions.workerSrc = lib('pdfjs/pdf.worker.min.mjs');
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: lib('pdfjs/cmaps/'), cMapPacked: true, isEvalSupported: false,
  });
  let cancelled = false;
  task.onPassword = async (submit, reason) => {
    const pw = await askPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
    if (pw == null) { cancelled = true; task.destroy(); } else submit(pw);
  };
  let pdf;
  try { pdf = await task.promise; }
  catch (e) {
    if (cancelled) throw new ImportError('This PDF needs its password before it can be opened.');
    console.error(e);
    throw new ImportError('This PDF is damaged and can’t be opened. Try downloading it again.');
  }
  try {
    const pages = [];
    let cover = null;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      pages.push(toLines((await page.getTextContent()).items));
      if (n === 1) cover = await renderCover(page).catch(() => null);
      page.cleanup();
      onProgress?.(n / pdf.numPages);
    }
    const chars = pages.flat().reduce((s, l) => s + l.text.length, 0);
    if (chars < Math.max(10, pages.length * 12))
      throw new ImportError('This PDF is made of scanned pictures, so there’s no text to read. Run it through a text-recognition (OCR) tool first.');
    const { blocks, pageStart } = linesToBlocks(dropFurniture(pages));
    const seen = new Set();
    let chapters = (await readOutline(pdf, pageStart))
      .filter(c => c.title && c.block < blocks.length && !seen.has(c.block) && seen.add(c.block))
      .sort((a, b) => a.block - b.block);
    if (chapters.length < 2) chapters = blocks.flatMap((b, block) => (b.h ? [{ title: b.text.slice(0, 120), block }] : []));
    const info = (await pdf.getMetadata().catch(() => null))?.info ?? {};
    const title = info.Title?.trim();
    return {
      title: title && !/^(untitled|microsoft word|.*\.(docx?|indd|pdf|tex|dvi))/i.test(title) ? title : undefined,
      author: info.Author?.trim(), cover, blocks, chapters,
    };
  } finally { task.destroy(); }
}
