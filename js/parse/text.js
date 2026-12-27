export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

const HEADING = /^(?:(?:chapter|part|book|section|act)\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b.{0,70}|(?:prologue|epilogue|introduction|preface|foreword|afterword|conclusion)\W*)$/i;

export const headingChapters = blocks =>
  blocks.flatMap((b, block) => (b.h ? [{ title: b.text.slice(0, 120), block }] : []));

export function textToBook(text, title) {
  text = text.replace(/\r\n?/g, '\n').replace(/\u00ad/g, '');
  const hasBlankLines = /\n[ \t]*\n/.test(text.trim());
  // Hard-wrapped text has short lines. Long ones mean each line is a paragraph.
  const lines = text.split('\n').filter(l => l.trim());
  const unwrapped = lines.filter(l => l.length > 120).length > lines.length * 0.1;
  const blocks = text.split(hasBlankLines && !unwrapped ? /\n(?:[ \t]*\n)+/ : /\n/)
    .map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean)
    .map(t => ({ text: t, h: HEADING.test(t) }));
  return { title, blocks, chapters: headingChapters(blocks) };
}

export function markdownToBook(text, title) {
  const blocks = [];
  let para = [], fenced = false;
  const clean = s => s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\](?:\([^)]*\)|\[[^\]]*\])/g, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/(\*\*|__|~~)(?=\S)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])[*_](?=\S)(.+?)[*_](?![\w*])/g, '$1$2')
    .replace(/`+([^`]+)`+/g, '$1')
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1').trim();
  const flush = () => { const t = clean(para.join(' ')); if (t) blocks.push({ text: t }); para = []; };
  const body = text.replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
  for (const line of body.split('\n')) {
    let m;
    if (/^\s*(```|~~~)/.test(line)) { flush(); fenced = !fenced; }
    else if (fenced) { if (line.trim()) blocks.push({ text: line.trim() }); }
    else if (!line.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) flush();
    else if ((m = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*$/))) { flush(); blocks.push({ text: clean(m[1]), h: true }); }
    else if ((m = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/))) { flush(); para.push(m[1]); }
    else para.push(line.replace(/^\s*>\s?/, '').trim());
  }
  flush();
  return { title, blocks, chapters: headingChapters(blocks) };
}
