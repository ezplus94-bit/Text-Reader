import { BookBuilder } from './html.js';
import { loadScript, ImportError, lib } from './util.js';

const xml = s => new DOMParser().parseFromString(s.replace(/^\ufeff/, ''), 'application/xml');
const all = (node, name) => (node ? Array.from(node.getElementsByTagNameNS('*', name)) : []);
const one = (node, name) => all(node, name)[0];

/** Resolve an href inside the archive to [path, fragment]. */
function resolve(base, href) {
  const url = new URL(href, `http://x/${base.split('/').map(encodeURIComponent).join('/')}`);
  const dec = s => { try { return decodeURIComponent(s); } catch { return s; } };
  return [dec(url.pathname.slice(1)), dec(url.hash.slice(1))];
}

function parseContent(str) {
  const doc = new DOMParser().parseFromString(str.replace(/^\ufeff/, ''), 'application/xhtml+xml');
  // Plenty of real books are not valid XHTML.
  if (!doc.getElementsByTagName('parsererror').length) return doc;
  // As HTML, <title/> or <a id="x"/> would swallow the text after it.
  return new DOMParser().parseFromString(str.replace(/<(title|script|style|a|span|div|p|i|b|em|strong)\b([^<>]*)\/>/gi, '<$1$2></$1>'), 'text/html');
}

export async function parseEpub(file) {
  await loadScript(lib('jszip.min.js'), 'JSZip');
  let zip;
  try { zip = await window.JSZip.loadAsync(file); }
  catch { throw new ImportError('This EPUB is damaged and can’t be opened. Try downloading it again.'); }
  const lower = new Map(Object.keys(zip.files).map(n => [n.toLowerCase(), n]));
  const entry = p => zip.file(p) ?? zip.file(lower.get(p.toLowerCase()) ?? '\0');
  const read = async p => (await entry(p)?.async('string')) ?? null;

  const encryption = await read('META-INF/encryption.xml');
  if (encryption && all(xml(encryption), 'EncryptedData').some(e =>
    !/font|obfuscation/i.test(one(e, 'EncryptionMethod')?.getAttribute('Algorithm') ?? '')))
    throw new ImportError('This book is copy-protected (DRM), so only the store’s own app can open it.');

  const container = await read('META-INF/container.xml');
  const opfPath = (container && one(xml(container), 'rootfile')?.getAttribute('full-path'))
    || Object.keys(zip.files).find(n => n.endsWith('.opf'));
  const opfText = opfPath && await read(opfPath);
  if (!opfText) throw new ImportError('This file isn’t a complete EPUB book.');
  const opf = xml(opfText);

  const manifest = new Map();
  for (const it of all(one(opf, 'manifest'), 'item')) {
    const href = it.getAttribute('href');
    if (href) manifest.set(it.getAttribute('id'), {
      path: resolve(opfPath, href)[0],
      type: it.getAttribute('media-type') ?? '',
      props: (it.getAttribute('properties') ?? '').split(/\s+/),
    });
  }
  const items = [...manifest.values()];
  const navItem = items.find(i => i.props.includes('nav'));

  const builder = new BookBuilder(), docs = new Map();
  for (const ref of all(one(opf, 'spine'), 'itemref')) {
    const item = manifest.get(ref.getAttribute('idref'));
    if (!item || docs.has(item.path) || ref.getAttribute('linear') === 'no' || item === navItem) continue;
    const str = await read(item.path);
    if (str == null) continue;
    const doc = parseContent(str);
    docs.set(item.path, doc);
    builder.add(item.path, doc.body ?? one(doc, 'body'));
  }

  const toc = [];
  const addToc = (base, href, title) => {
    if (!href) return;
    let path, id;
    try { [path, id] = resolve(base, href); } catch { return; }
    const block = builder.locate(path, () => (id ? docs.get(path)?.getElementById(id) : null));
    toc.push({ title: title.replace(/\s+/g, ' ').trim(), block });
  };
  if (navItem) {
    const nav = parseContent((await read(navItem.path)) ?? '');
    const navs = all(nav, 'nav');
    const tocNav = navs.find(n => /\btoc\b/.test(n.getAttribute('epub:type') ?? n.getAttribute('role') ?? '')) ?? navs[0];
    for (const a of all(tocNav, 'a')) addToc(navItem.path, a.getAttribute('href'), a.textContent);
  }
  if (!toc.some(t => t.block != null)) {
    const ncxItem = manifest.get(one(opf, 'spine')?.getAttribute('toc')) ?? items.find(i => /ncx/.test(i.type));
    const ncx = ncxItem && await read(ncxItem.path);
    if (ncx) for (const p of all(xml(ncx), 'navPoint'))
      addToc(ncxItem.path, one(p, 'content')?.getAttribute('src'), one(p, 'text')?.textContent ?? '');
  }

  const meta = one(opf, 'metadata');
  const coverId = all(meta, 'meta').find(m => m.getAttribute('name') === 'cover')?.getAttribute('content');
  const coverItem = items.find(i => i.props.includes('cover-image')) ?? manifest.get(coverId)
    ?? items.find(i => /^image\//.test(i.type) && /cover/i.test(i.path));
  let cover = null;
  if (coverItem && /^image\//.test(coverItem.type)) {
    const buf = await entry(coverItem.path)?.async('arraybuffer');
    if (buf) cover = new Blob([buf], { type: coverItem.type });
  }
  return {
    title: one(meta, 'title')?.textContent.trim(),
    author: all(meta, 'creator').map(c => c.textContent.trim()).filter(Boolean).join(', '),
    cover, ...builder.finish(toc),
  };
}
