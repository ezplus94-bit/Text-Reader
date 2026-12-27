// Turn an inert, parsed HTML document into plain text blocks.
const BLOCK = new Set('address article aside blockquote body center dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main ol p pre section summary table tbody td tfoot th thead tr ul'.split(' '));
const SKIP = new Set('script style noscript template head title svg math iframe object audio video select textarea button rt rp'.split(' '));

const isNoteRef = el => {
  const type = `${el.getAttribute('epub:type') ?? ''} ${el.getAttribute('role') ?? ''}`;
  if (/noteref/.test(type)) return true;
  return el.localName === 'sup' && /^[\s[(]*[\d*†‡§]{1,4}[\s\])]*$/.test(el.textContent);
};

/** Returns {blocks, at}: `at` maps each element to the block it begins in. */
export function htmlToBlocks(root, { skipNav = true } = {}) {
  const blocks = [], at = new Map();
  let text = '', heading = false;
  const flush = () => {
    for (const part of text.split(/\n[ \t\r\f]*\n\s*/)) {
      const t = part.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();
      if (t) blocks.push(heading ? { text: t, h: true } : { text: t });
    }
    text = '';
  };
  const visit = node => {
    if (node.nodeType === 3 || node.nodeType === 4) {
      text += node.data.replace(/[\n\r]+/g, ' ');
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.localName;
    if (SKIP.has(tag) || (skipNav && tag === 'nav') || node.hasAttribute('hidden') || isNoteRef(node)) return;
    if (tag === 'br') { text += '\n'; return; }
    const block = BLOCK.has(tag);
    if (block) flush();
    at.set(node, blocks.length);
    const was = heading;
    if (/^h[1-6]$/.test(tag)) heading = true;
    for (const child of node.childNodes) visit(child);
    if (block) flush();
    heading = was;
  };
  if (root) { visit(root); flush(); }
  return { blocks, at };
}

/** Collects sections in order and resolves table-of-contents targets. */
export class BookBuilder {
  blocks = [];
  sections = new Map();
  add(key, root) {
    const start = this.blocks.length;
    const { blocks, at } = htmlToBlocks(root);
    for (const b of blocks) this.blocks.push(b);
    this.sections.set(key, { start, at });
  }
  locate(key, findElement) {
    const s = this.sections.get(key);
    if (!s) return null;
    let el = findElement?.();
    while (el && !s.at.has(el)) el = el.parentElement;
    return s.start + (el ? s.at.get(el) : 0);
  }
  finish(toc) {
    const last = this.blocks.length - 1;
    const seen = new Set();
    let chapters = toc
      .filter(c => c.title && c.block != null && c.block <= last)
      .sort((a, b) => a.block - b.block)
      .filter(c => !seen.has(c.block) && seen.add(c.block));
    if (chapters.length < 2) {
      const heads = this.blocks.flatMap((b, block) => (b.h ? [{ title: b.text.slice(0, 120), block }] : []));
      if (heads.length > chapters.length) chapters = heads;
    }
    return { blocks: this.blocks, chapters };
  }
}

export const parseHTML = html => new DOMParser().parseFromString(html, 'text/html');

export function htmlToBook(html, title) {
  const doc = parseHTML(html);
  const b = new BookBuilder();
  const articles = doc.querySelectorAll('article');
  b.add(0, doc.querySelector('main') ?? (articles.length === 1 ? articles[0] : doc.body));
  if (!b.blocks.length) b.add(0, doc.body);
  return { title: doc.title.trim() || title, ...b.finish([]) };
}
