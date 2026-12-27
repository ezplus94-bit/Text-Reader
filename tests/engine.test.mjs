import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { textToBook, markdownToBook, decodeText } from '../js/parse/text.js';

const tok = (...t) => E.tokenize(t.map(text => ({ text })));

test('splits words, keeps abbreviations inside a sentence', () => {
  const t = tok('Mr. Smith left. He ran, fast.');
  assert.deepEqual(t.words, ['Mr.', 'Smith', 'left.', 'He', 'ran,', 'fast.']);
  assert.deepEqual(t.sentenceStart, [0, 3]);
  assert.ok(t.flags[4] & E.CLAUSE);
  assert.ok(t.flags[5] & E.PARA);
});
test('sentence ends: "no." versus "No. 5", initials, list numbers', () => {
  assert.deepEqual(tok('He said no. She left.').sentenceStart, [0, 3]);
  assert.deepEqual(tok('See No. 5 now. J. Smith and I. Done.').sentenceStart, [0, 4, 8]);
  assert.deepEqual(tok('1. Call me Ishmael. Next.').sentenceStart, [0, 4]);
});
test('plain text: one paragraph per long line, even with some blank lines', () => {
  const long = 'word '.repeat(40).trim();
  assert.equal(textToBook(`Title\n\n${long}\n${long}\n${long}`, 'x').blocks.length, 4);
});
test('dashes and stray punctuation never become empty flashes', () => {
  assert.deepEqual(tok('wait—what').words, ['wait—', 'what']);
  assert.deepEqual(tok('one - two . . .').words, ['one -', 'two . . .']);
  assert.deepEqual(tok('« Bonjour »').words, ['«Bonjour »']);
  assert.deepEqual(tok('* * *', 'x').words, ['x']);
});
test('text without spaces is segmented and rejoins exactly', () => {
  const s = '私は本を読みます。面白いです。';
  const t = tok(s);
  assert.ok(t.words.length > 4);
  assert.equal(E.joinWords(t, 0, t.words.length), s);
  assert.equal(t.sentenceStart.length, 2);
});
test('very long tokens are broken up', () => {
  assert.ok(tok('https://example.com/' + 'a'.repeat(100)).words.every(w => w.length <= 28));
});
test('focus letter sits left of centre and skips punctuation', () => {
  assert.equal(E.focusIndex('I'), 0);
  assert.equal(E.focusIndex('word'), 1);
  assert.equal(E.focusIndex('remember'), 2);
  assert.equal(E.focusIndex('“remember,”'), 3);
  assert.equal(E.focusIndex('internationalize'), 4);
  assert.deepEqual(E.splitAtFocus(['in', 'the', 'end']), ['in t', 'h', 'e end']);
});
test('chosen wpm is the true average, pauses included', () => {
  const t = tok('One two, three. '.repeat(100));
  assert.ok(Math.abs(E.buildTiming(t).ms(0, 300, 300) - 60000) < 1e-6);
  const ms = E.buildTiming(t).ms;
  assert.ok(ms(2, 3, 300) > ms(1, 2, 300) && ms(1, 2, 300) > ms(0, 1, 300));
});
test('groups stop at pauses', () => {
  const t = tok('One two three. Four five');
  assert.equal(E.chunkEnd(t.flags, 0, 2), 2);
  assert.equal(E.chunkEnd(t.flags, 2, 3), 3);
});
test('sentence stepping', () => {
  const s = [0, 5, 10];
  assert.equal(E.sentenceStep(s, 9, -1, 15), 5);
  assert.equal(E.sentenceStep(s, 5, -1, 15), 0);
  assert.equal(E.sentenceStep(s, 0, -1, 15), 0);
  assert.equal(E.sentenceStep(s, 6, 1, 15), 10);
  assert.equal(E.sentenceStep(s, 12, 1, 15), 14);
});
test('search ignores accents, case and curly quotes, across words', () => {
  const t = tok('Gabriel García Márquez', 'It’s a cat');
  assert.equal(E.search(t, 'garcia mar')[0].word, 1);
  assert.equal(E.search(t, "it's a")[0].word, 3);
  assert.equal(E.search(t, 'zebra').length, 0);
});
test('text: old encodings, hard wraps, chapters', () => {
  assert.equal(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9])), 'café');
  assert.equal(decodeText(new Uint8Array([0xff, 0xfe, 0x68, 0, 0x69, 0])), 'hi');
  const b = textToBook('Chapter 1\n\nIt was a\r\ndark night.\n\nChapter 2\n\nThen day.', 'x');
  assert.deepEqual(b.blocks.map(x => x.text), ['Chapter 1', 'It was a dark night.', 'Chapter 2', 'Then day.']);
  assert.deepEqual(b.chapters.map(c => c.block), [0, 2]);
});
test('markdown markup is removed', () => {
  const b = markdownToBook('# Title\n\nSome **bold** and [a link](http://x.y).\n\n- item _one_\n- snake_case_name', 'x');
  assert.deepEqual(b.blocks.map(x => x.text), ['Title', 'Some bold and a link.', 'item one', 'snake_case_name']);
});
