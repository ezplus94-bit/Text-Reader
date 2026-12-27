import { MOBI } from '../../vendor/foliate/mobi.js';
import { BookBuilder } from './html.js';
import { ImportError } from './util.js';

async function checkHeader(file) {
  const head = new DataView(await file.slice(0, 82).arrayBuffer());
  const magic = head.byteLength >= 82
    ? String.fromCharCode(...new Uint8Array(head.buffer, 60, 8)) : '';
  if (magic !== 'BOOKMOBI')
    throw new ImportError('This Kindle file type isn’t supported. MOBI, AZW and AZW3 files are.');
  const at = head.getUint32(78);
  const rec = new DataView(await file.slice(at, at + 14).arrayBuffer());
  if (rec.byteLength >= 14 && rec.getUint16(12) !== 0)
    throw new ImportError('This Kindle book is copy-protected (DRM), so only Kindle apps can open it.');
}

const flatten = items => (items ?? []).flatMap(i => [i, ...flatten(i.subitems)]);

export async function parseMobi(file) {
  await checkHeader(file);
  // Embedded fonts are the only thing that needs unzlib, and they are never used.
  const book = await new MOBI({ unzlib: () => new Uint8Array() }).open(file);
  const builder = new BookBuilder(), docs = [];
  for (let i = 0; i < book.sections.length; i++) {
    const section = book.sections[i];
    if (section.linear === 'no') continue;
    docs[i] = await section.createDocument();
    builder.add(i, docs[i].body ?? docs[i].documentElement);
  }
  const toc = [];
  for (const item of flatten(book.toc)) {
    try {
      const target = await book.resolveHref(item.href);
      toc.push({
        title: item.label?.replace(/\s+/g, ' ').trim(),
        block: builder.locate(target.index, () => target.anchor?.(docs[target.index])),
      });
    } catch { /* a broken contents entry shouldn't stop the book */ }
  }
  let cover = null;
  try { cover = await book.getCover() ?? null; } catch { /* optional */ }
  const { title, author } = book.metadata;
  return { title, author: [author ?? []].flat().join(', '), cover, ...builder.finish(toc) };
}
