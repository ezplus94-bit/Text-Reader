// Pure reading logic: no DOM, no storage.

export const GLUE = 1;      // no space before this word
export const CLAUSE = 2;    // ends with , ; : or a dash
export const SENTENCE = 4;  // ends a sentence
export const PARA = 8;      // last word of its block

const NO_SPACE_SCRIPT = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
const HAS_CONTENT = /[\p{L}\p{N}]/u;
const OPENER = /^[«“„‘(\[{¿¡]+$/;
const SENTENCE_END = /[.!?…。！？]["'”’)\]»」』]*$/;
const CLAUSE_END = /[,;:—–、，；：]["'”’)\]»」』]*$/;
const ABBREVIATION = /^["'“‘(\[]*(?:mr|mrs|ms|dr|prof|st|sr|jr|vs|gen|col|capt|lt|rev|hon|etc|e\.g|i\.e|cf|al)\.$/i;
const INITIAL = /^["'“‘(\[]*\p{Lu}\.$/u;
// Only abbreviations when a number follows: "No. 5", but not "He said no."
const BEFORE_NUMBER = /^["'“‘(\[]*(?:nos?|vol|figs?|pp?|ch)\.$/i;
const LIST_NUMBER = /^[(\[]?(?:\d{1,3}|\p{L})[.)]$/u;
const MAX_TOKEN = 28;

const segmenter = (lang, granularity) =>
  typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(lang, { granularity }) : null;
const wordSeg = segmenter(undefined, 'word');
const graphemeSeg = segmenter(undefined, 'grapheme');

export const graphemes = s =>
  graphemeSeg ? Array.from(graphemeSeg.segment(s), x => x.segment) : Array.from(s);

function splitPiece(piece) {
  if (NO_SPACE_SCRIPT.test(piece) && wordSeg)
    return Array.from(wordSeg.segment(piece), s => s.segment);
  const parts = piece.match(/—*[^—]+—*/g) ?? [piece];
  return parts.flatMap(p => {
    if (p.length <= MAX_TOKEN) return [p];
    const g = graphemes(p), out = [];
    for (let i = 0; i < g.length; i += 20) out.push(g.slice(i, i + 20).join(''));
    return out;
  });
}

/** Turn blocks of text into a flat list of words with timing flags. */
export function tokenize(blocks) {
  const words = [], flags = [], blockStart = [], sentenceStart = [];
  for (const block of blocks) {
    const first = words.length;
    blockStart.push(first);
    let prefix = '';
    for (const piece of block.text.split(/\s+/)) {
      if (!piece) continue;
      let started = false; // has this piece produced a word yet?
      splitPiece(piece).forEach((part, k) => {
        if (!HAS_CONTENT.test(part)) {
          if (OPENER.test(part)) prefix += part;
          else if (words.length > first) words[words.length - 1] += (k ? '' : ' ') + part;
          else prefix += part;
          return;
        }
        words.push(prefix + part);
        flags.push(started ? GLUE : 0);
        started = true;
        prefix = '';
      });
    }
    if (prefix && words.length > first) words[words.length - 1] += prefix;
    let fresh = true;
    for (let i = first; i < words.length; i++) {
      if (fresh) sentenceStart.push(i);
      const w = words[i];
      fresh = SENTENCE_END.test(w) && !ABBREVIATION.test(w) && !(INITIAL.test(w) && !/^\W*I\./.test(w))
        && !(BEFORE_NUMBER.test(w) && /^\d/.test(words[i + 1] ?? '')) && !(i === first && LIST_NUMBER.test(w));
      if (fresh) flags[i] |= SENTENCE;
      else if (CLAUSE_END.test(w)) flags[i] |= CLAUSE;
    }
    if (words.length > first) flags[words.length - 1] |= PARA;
  }
  return { words, flags, blockStart, sentenceStart };
}

/** Which letter (grapheme index) the eye should rest on. */
export function focusIndex(word) {
  const g = graphemes(word);
  let start = g.findIndex(c => HAS_CONTENT.test(c));
  if (start < 0) return Math.floor(g.length / 2);
  let end = g.length;
  while (end > start && !HAS_CONTENT.test(g[end - 1])) end--;
  const len = end - start;
  const offset = len <= 1 ? 0 : len <= 5 ? 1 : len <= 9 ? 2 : len <= 13 ? 3 : 4;
  let i = start + offset;
  while (i > start && !HAS_CONTENT.test(g[i])) i--;
  return i;
}

/** Split a chunk of 1-3 words around the focus letter of its middle word. */
export function splitAtFocus(list, glued = []) {
  const mid = Math.floor((list.length - 1) / 2);
  const g = graphemes(list[mid]), f = focusIndex(list[mid]);
  const sep = i => (glued[i] ? '' : ' ');
  let before = '', after = '';
  for (let i = 0; i < mid; i++) before += list[i] + sep(i + 1);
  for (let i = mid + 1; i < list.length; i++) after += sep(i) + list[i];
  return [before + g.slice(0, f).join(''), g[f], g.slice(f + 1).join('') + after];
}

export function wordWeight(word, flag, pause = 1) {
  const len = word.length;
  let w = 1 + Math.min(0.5, Math.max(0, len - 8) * 0.05);
  if (/\d/.test(word)) w += 0.3;
  if (flag & PARA) w += 1.5 * pause;
  else if (flag & SENTENCE) w += 1.1 * pause;
  else if (flag & CLAUSE) w += 0.5 * pause;
  return w;
}

/** Cumulative timing, scaled so the chosen wpm is the true average speed. */
export function buildTiming({ words, flags }, pause = 1) {
  const cum = new Float64Array(words.length + 1);
  for (let i = 0; i < words.length; i++) cum[i + 1] = cum[i] + wordWeight(words[i], flags[i], pause);
  const mean = words.length ? cum[words.length] / words.length : 1;
  return { ms: (from, to, wpm) => ((cum[to] - cum[from]) / mean) * (60000 / wpm) };
}

/** End (exclusive) of the group shown together; never runs past a pause. */
export function chunkEnd(flags, from, size) {
  let i = from;
  while (i < flags.length && i - from < size) {
    if (flags[i++] & (CLAUSE | SENTENCE | PARA)) break;
  }
  return i;
}

export const RAMP_WORDS = 12;
/** Extra time for the first words after pressing play. */
export const rampFactor = shown => (shown >= RAMP_WORDS ? 1 : 1.8 - 0.8 * (shown / RAMP_WORDS));

/** Index of the last entry <= value in a sorted list (-1 if none). */
export function lastAtOrBefore(sorted, value) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= value) lo = mid + 1; else hi = mid;
  }
  return lo - 1;
}

export function sentenceStep(sentenceStart, pos, dir, total) {
  const at = lastAtOrBefore(sentenceStart, pos);
  if (dir > 0) return sentenceStart[at + 1] ?? Math.max(0, total - 1);
  // A little way in, "back" means the start of this sentence.
  if (pos - sentenceStart[at] > 2) return sentenceStart[at];
  return sentenceStart[Math.max(0, at - 1)] ?? 0;
}

export function joinWords(tokens, from, to) {
  let out = '';
  for (let i = from; i < to; i++) out += (i > from && !(tokens.flags[i] & GLUE) ? ' ' : '') + tokens.words[i];
  return out;
}

const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase();

export function search(tokens, query, limit = 200) {
  const q = fold(query.trim().replace(/\s+/g, ' '));
  const hits = [];
  if (!q) return hits;
  const { words, flags, blockStart } = tokens;
  for (let b = 0; b < blockStart.length && hits.length < limit; b++) {
    const from = blockStart[b], to = blockStart[b + 1] ?? words.length;
    let text = '';
    const offsets = [];
    for (let i = from; i < to; i++) {
      if (i > from && !(flags[i] & GLUE)) text += ' ';
      offsets.push(text.length);
      text += fold(words[i]);
    }
    let at = -1;
    while (hits.length < limit && (at = text.indexOf(q, at + 1)) >= 0) {
      const word = from + lastAtOrBefore(offsets, at);
      const last = from + lastAtOrBefore(offsets, at + q.length - 1) + 1;
      hits.push({
        word,
        before: joinWords(tokens, Math.max(from, word - 6), word),
        match: joinWords(tokens, word, last),
        after: joinWords(tokens, last, Math.min(to, last + 8)),
      });
    }
  }
  return hits;
}

export function formatDuration(ms) {
  const min = Math.round(ms / 60000);
  if (min < 1) return 'under a minute';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
