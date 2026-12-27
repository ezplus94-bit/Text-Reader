import { ImportError, loadScript, lib } from './util.js';
import { decodeText, textToBook, markdownToBook } from './text.js';
import { htmlToBook } from './html.js';

export { ImportError };
export const ACCEPT = '.pdf,.epub,.mobi,.azw,.azw3,.prc,.docx,.txt,.text,.md,.markdown,.html,.htm,.xhtml';

const startsWith = (b, s) => [...s].every((c, i) => b[i] === c.charCodeAt(0));

/** Trust the contents over the file name; phones often mangle names. */
async function detect(file) {
  const ext = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
  const b = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const head = Array.from(b, c => String.fromCharCode(c)).join('');
  if (head.includes('%PDF-') && !/^(txt|text|md|markdown|html?|xhtml)$/.test(ext)) return 'pdf';
  if (head.slice(60, 68) === 'BOOKMOBI') return 'mobi';
  if (startsWith(b, 'PK')) {
    if (ext === 'docx' || ext === 'epub') return ext;
    if (head.includes('application/epub+zip')) return 'epub';
    if (head.includes('[Content_Types].xml')) return 'docx';
    return null;
  }
  if (['pdf', 'epub', 'docx'].includes(ext)) return 'damaged';
  if (['mobi', 'azw', 'azw3', 'prc', 'kfx', 'azw4'].includes(ext)) return 'mobi';
  if (/^(html?|xhtml)$/.test(ext) || /^\s*<(!doctype html|html)/i.test(head)) return 'html';
  if (/^(md|markdown)$/.test(ext)) return 'md';
  const utf16 = (b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff);
  return !utf16 && b.includes(0) || startsWith(b, '\u00d0\u00cf\u0011\u00e0') || startsWith(b, '{\\rtf') ? null : 'txt';
}

const LABEL = { pdf: 'PDF', epub: 'EPUB', mobi: 'Kindle', docx: 'Word', html: 'Web page', md: 'Markdown', txt: 'Text' };

export async function parseFile(file, options = {}) {
  if (!file.size) throw new ImportError('This file is empty.');
  const name = file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Untitled';
  const kind = await detect(file);
  if (!kind) throw new ImportError('This file type isn’t supported. Use PDF, EPUB, MOBI, AZW3, DOCX, TXT, HTML or Markdown.');
  if (kind === 'damaged') throw new ImportError('This file is damaged and can’t be opened. Try downloading it again.');
  const text = async () => decodeText(new Uint8Array(await file.arrayBuffer()));
  let book;
  try {
    if (kind === 'pdf') book = await (await import('./pdf.js')).parsePdf(file, options);
    else if (kind === 'epub') book = await (await import('./epub.js')).parseEpub(file);
    else if (kind === 'mobi') book = await (await import('./mobi.js')).parseMobi(file);
    else if (kind === 'docx') {
      await loadScript(lib('mammoth.browser.min.js'), 'mammoth');
      const { value } = await window.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() },
        { convertImage: window.mammoth.images.imgElement(async () => ({ src: '' })) });
      book = htmlToBook(value, name);
    }
    else if (kind === 'html') book = htmlToBook(await text(), name);
    else if (kind === 'md') book = markdownToBook(await text(), name);
    else book = textToBook(await text(), name);
  } catch (e) {
    if (e instanceof ImportError) throw e;
    console.error(e);
    throw new ImportError('This file couldn’t be read. It may be damaged or use an unusual format.');
  }
  if (!book.blocks.some(b => /[\p{L}\p{N}]/u.test(b.text)))
    throw new ImportError('There’s no readable text in this file.');
  return { ...book, title: book.title || name, author: book.author || '', cover: book.cover ?? null, format: LABEL[kind] };
}
