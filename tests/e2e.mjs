// Drives the real app in Chromium with one generated file of each type.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
// Run one half with `flow` or `fit`; both by default.
const part = process.argv[2];
let group = 'flow';
const dir = join(tmpdir(), `text-reader-e2e${part ? `-${part}` : ''}`);
await mkdir(dir, { recursive: true });
const { url, close } = await serve();
const browser = await chromium.launch();
const P = 'The quick brown fox jumps over the lazy dog, and then it rests beside the quiet river for a while. ';

/** A minimal uncompressed MOBI 6 file. */
function makeMobi(title, html, encryption = 0) {
  const text = Buffer.from(html), size = 4096, recs = [];
  for (let i = 0; i < text.length; i += size) recs.push(text.subarray(i, i + size));
  const r0 = Buffer.alloc(16 + 232 + 40), t = Buffer.from(title);
  r0.writeUInt16BE(1, 0); r0.writeUInt32BE(text.length, 4); r0.writeUInt16BE(recs.length, 8); r0.writeUInt16BE(size, 10); r0.writeUInt16BE(encryption, 12);
  r0.write('MOBI', 16); r0.writeUInt32BE(232, 20); r0.writeUInt32BE(2, 24); r0.writeUInt32BE(65001, 28); r0.writeUInt32BE(6, 36);
  r0.writeUInt32BE(248, 84); r0.writeUInt32BE(t.length, 88); r0.writeUInt32BE(9, 92); r0.writeUInt32BE(recs.length + 1, 108);
  r0.writeUInt32BE(0xffffffff, 244); t.copy(r0, 248);
  const all = [r0, ...recs], head = Buffer.alloc(78 + 8 * all.length + 2);
  head.write('test'); head.write('BOOKMOBI', 60); head.writeUInt16BE(all.length, 76);
  let at = head.length;
  all.forEach((r, i) => { head.writeUInt32BE(at, 78 + i * 8); at += r.length; });
  return Buffer.concat([head, ...all]);
}

async function fixtures() {
  const page = await browser.newPage();
  const zip = async files => {
    await page.goto(url);
    await page.addScriptTag({ url: 'vendor/jszip.min.js' });
    return Buffer.from(await page.evaluate(f => {
      const z = new window.JSZip();
      for (const [n, c] of Object.entries(f)) z.file(n, c);
      return z.generateAsync({ type: 'base64' });
    }, files), 'base64');
  };
  const container = '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>';
  const ch = (n, body) => `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>t</title></head><body><h1 id="top">Chapter ${n}</h1>${body}</body></html>`;
  const epub = {
    mimetype: 'application/epub+zip', 'META-INF/container.xml': container,
    'OPS/book.opf': `<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>The Test Book</dc:title><dc:creator>Ada Author</dc:creator></metadata><manifest><item id="n" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/><item id="a" href="ch%201.xhtml" media-type="application/xhtml+xml"/><item id="b" href="c2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>`,
    'OPS/nav.xhtml': '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="ch%201.xhtml">The Start</a></li><li><a href="c2.xhtml#top">The Middle</a></li><li><a href="c2.xhtml#deep">The Deep Part</a></li></ol></nav></body></html>',
    'OPS/ch 1.xhtml': ch(1, `<p>${P.repeat(8)}</p><p>Noted here<a epub:type="noteref" href="#x">12</a> as well.</p><script>var evil = 1</script>`),
    'OPS/c2.xhtml': ch(2, `<p>${P.repeat(8)}</p><p id="deep">A <em>zeb</em>ra appears.</p>`),
  };
  const file = {
    'book.epub': await zip(epub),
    'locked.epub': await zip({ ...epub, 'META-INF/encryption.xml': '<encryption xmlns:e="http://www.w3.org/2001/04/xmlenc#"><e:EncryptedData><e:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></e:EncryptedData></encryption>' }),
    'report.docx': await zip({
      '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      'word/document.xml': '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello from Word.</w:t></w:r></w:p></w:body></w:document>',
    }),
    'novel.mobi': makeMobi('Mobi Novel', `<html><head></head><body><h1>One</h1><p>${P.repeat(60)}</p><mbp:pagebreak/><h1>Two</h1><p>Caf\u00e9 zebra.</p></body></html>`),
    'locked.mobi': makeMobi('Locked', '<p>x</p>', 2),
    'page.html': Buffer.from('<title>Web Page</title><nav>skip me</nav><article><h1>Hi</h1><p>Body<br>text &amp; more.</p></article>'),
    'two.html': Buffer.from('<article>First piece.</article><article>Second piece.</article>'),
    'about-pdf.txt': Buffer.from('A PDF starts with %PDF-1.4 inside.'),
    'notes.md': Buffer.from('# Notes\n\nSome **bold** text.'),
    'empty.txt': Buffer.alloc(0), 'photo.jpg': Buffer.from([0xff, 0xd8, 0, 0, 1]), 'broken.pdf': Buffer.from('%PDF-1.4 nonsense'),
  };
  await page.setContent(`<style>p{text-align:justify;font:12pt/1.4 serif}</style><h1>Paper Title</h1><p>${P.repeat(20)}</p><p>${P.repeat(60)}</p><h2 style="font-size:24pt">Second Part</h2><p>${P.repeat(50)} Final zebra.</p>`);
  const pdf = { format: 'A5', margin: { top: '25mm', bottom: '25mm', left: '15mm', right: '15mm' }, displayHeaderFooter: true };
  file['paper.pdf'] = await page.pdf({ ...pdf, headerTemplate: '<div style="font-size:9px;margin:auto">RUNNING HEADER</div>', footerTemplate: '<div style="font-size:9px;margin:auto"><span class="pageNumber"></span></div>' });
  await page.setContent('<svg width="300" height="300"><rect width="300" height="300" fill="red"/></svg>');
  file['scan.pdf'] = await page.pdf();
  await page.close();
  for (const [n, b] of Object.entries(file)) await writeFile(join(dir, n), b);
}
await fixtures();

const errors = [];
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
page.setDefaultTimeout(8000);
page.on('pageerror', e => errors.push(String(e)));
await page.goto(url);
const stageWord = () => page.$eval('#stage .word', e => e.textContent);
const home = async () => { await page.goto(url + '#'); await page.waitForSelector('#library:not([hidden])'); };
const add = async name => { await page.setInputFiles('#file', join(dir, name)); };
const open = async name => { await home(); await add(name); await page.waitForSelector('#reader:not([hidden])'); await page.waitForFunction(() => document.querySelector('#r-percent').textContent); };
const pageText = () => page.$eval('#page-scroll', e => [...e.children].map(c => c.textContent).join('\n'));
let failed = 0;
async function check(name, fn) {
  if (part && part !== group) return;
  try { await fn(); console.log('ok   ' + name); }
  catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message.split('\n').slice(0, 6).join('\n     ')}`); await page.screenshot({ path: join(dir, `fail-${failed}.png`) }); }
}

await check('epub: metadata, contents, notes and scripts dropped', async () => {
  await open('book.epub');
  assert.equal(await page.textContent('#r-title'), 'The Test Book');
  const t = await pageText();
  assert.match(t, /Noted here as well\./); assert.match(t, /A zebra appears/); assert.doesNotMatch(t, /evil/);
  await page.keyboard.press('c');
  assert.deepEqual(await page.$$eval('#contents-list li span:first-child', e => e.map(x => x.textContent)), ['The Start', 'The Middle', 'The Deep Part']);
  await page.click('text=The Deep Part');
  assert.equal(await stageWord(), 'A');
});
await check('pdf: paragraphs joined, header and page numbers dropped, headings found', async () => {
  await open('paper.pdf');
  const t = await pageText();
  assert.doesNotMatch(t, /RUNNING HEADER/); assert.match(t, /Final zebra\./);
  assert.ok(!t.split('\n').some(l => /^\d+$/.test(l)));
  assert.equal(t.split('\n').length, 5, t.split('\n').map(l => l.slice(0, 40)).join(' | '));
  assert.equal(await page.textContent('#r-chapter'), 'Paper Title');
});
await check('mobi: text and chapters', async () => {
  await open('novel.mobi');
  assert.equal(await page.textContent('#r-title'), 'Mobi Novel');
  assert.match(await pageText(), /Café zebra/);
});
await check('docx, html and markdown', async () => {
  await open('report.docx'); assert.match(await pageText(), /Hello from Word/);
  await open('page.html'); assert.equal(await pageText(), 'Hi\nBody text & more.');
  await open('two.html'); assert.match(await pageText(), /First piece\.\s+Second piece/);
  await open('about-pdf.txt'); assert.match(await pageText(), /A PDF starts/);
  await open('notes.md'); assert.match(await pageText(), /Some bold text/);
});
await check('files that cannot be opened say why', async () => {
  for (const [f, why] of [['locked.epub', /DRM/], ['locked.mobi', /DRM/], ['scan.pdf', /scanned/], ['empty.txt', /empty/], ['photo.jpg', /isn’t supported/], ['broken.pdf', /damaged/]]) {
    await home(); await add(f);
    await page.waitForSelector('#importing .error');
    assert.match(await page.textContent('#importing .error'), why, f);
    await page.click('#importing .error button');
  }
});
await check('every word is centered on the same spot', async () => {
  await open('book.epub');
  const offs = await page.evaluate(async () => {
    const { seek } = await import('./js/reader.js'), out = [];
    const box = document.querySelector('#stage').getBoundingClientRect(), r = document.createRange();
    for (let i = 0; i < 40; i++) {
      seek(i, false);
      r.selectNodeContents(document.querySelector('#stage .word'));
      const w = r.getBoundingClientRect();
      out.push(Math.abs((w.left + w.right) / 2 - (box.left + box.right) / 2));
    }
    return out;
  });
  assert.ok(Math.max(...offs) < 1, offs.join());
});
await check('legal page: opens from the library and every link to a license works', async () => {
  await home();
  await page.click('#fine-print a');
  await page.waitForSelector('h1:text-is("Legal and privacy")');
  const links = await page.$$eval('a', as => as.map(a => a.href.replace('https://github.com/ezplus94-bit/Text-Reader/blob/main/', new URL('./', location.href))).filter(h => h.startsWith(location.origin)));
  assert.ok(links.length > 10);
  for (const l of links) assert.equal((await page.request.get(l)).status(), 200, l);
});
await check('playback speed is honest', async () => {
  await open('book.epub');
  await page.evaluate(async () => (await import('./js/settings.js')).change({ wpm: 600, ramp: false }));
  await page.click('#page-scroll [data-i="2"]');
  await page.evaluate(() => { document.activeElement.blur(); });
  await page.keyboard.press(' ');
  await page.waitForTimeout(6000);
  await page.keyboard.press(' ');
  const words = await page.$eval('#scrub', e => +e.value) - 2;
  assert.ok(words > 50 && words < 68, `${words} words in 6 s, wanted about 60`);
});
await check('place and bookmarks survive a reload', async () => {
  const at = await page.$eval('#scrub', e => e.value);
  await page.keyboard.press('b');
  await page.waitForTimeout(150);
  await page.reload();
  await page.waitForSelector('#reader:not([hidden])');
  await page.waitForFunction(v => document.querySelector('#scrub').value === v, at);
  assert.equal(await page.getAttribute('[data-act=bookmark]', 'aria-pressed'), 'true');
});
await check('search jumps to the match', async () => {
  await page.keyboard.press('/');
  await page.fill('#query', 'zebra');
  await page.click('#contents-list button');
  assert.equal(await stageWord(), 'zebra');
});
await check('playing to the end finishes the book, then restarts', async () => {
  await page.keyboard.press(' ');
  await page.waitForFunction(() => document.querySelector('#r-left').textContent === 'Finished' && !document.querySelector('.playing'));
  await page.keyboard.press(' ');
  await page.waitForTimeout(150);
  assert.ok(await page.$eval('#scrub', e => +e.value) < 5);
  await page.keyboard.press(' ');
});
await check('pasted text becomes a book; markup stays text', async () => {
  await home();
  await page.click('#shelf [data-act=paste]');
  await page.fill('#paste [name=title]', '<img src=x onerror=alert(1)>');
  await page.fill('#paste textarea', 'Just <b>words</b> here.');
  await page.click('#paste [value=ok]');
  await page.waitForSelector('#reader:not([hidden])');
  assert.match(await page.textContent('#r-title'), /<img/);
});
await check('options: rename, then remove after confirming', async () => {
  await home();
  await page.click('.book:first-child .icon');
  await page.fill('#edit [name=title]', 'Renamed');
  await page.click('#edit [value=save]');
  await page.waitForSelector('.book strong:text-is("Renamed")');
  const n = await page.locator('.book').count();
  await page.click('.book:has(strong:text-is("Renamed")) .icon');
  await page.click('#edit [value=remove]');
  await page.click('#remove [value=remove]');
  await page.waitForFunction(c => document.querySelectorAll('.book').length === c, n - 1);
});
await check('an unknown book link lands on the library', async () => {
  await page.goto(url + '#read-nope');
  await page.waitForSelector('#library:not([hidden]) .book');
});
await check('a click on a dialog’s edge keeps what was typed; outside closes it', async () => {
  await home();
  await page.click('#shelf [data-act=paste]');
  await page.fill('#paste textarea', 'Precious');
  const r = await page.locator('#paste').boundingBox();
  await page.mouse.click(r.x + 6, r.y + 6);
  assert.equal(await page.inputValue('#paste textarea'), 'Precious');
  await page.mouse.click(5, 5);
  assert.equal(await page.$eval('#paste', d => d.open), false);
});
await check('leaving while a book loads stays on the library', async () => {
  await home();
  const id = await page.$eval('.book a', a => a.getAttribute('href'));
  await page.evaluate(async h => { location.hash = h; await new Promise(r => addEventListener('hashchange', r, { once: true })); location.hash = ''; }, id);
  await page.waitForTimeout(500);
  assert.ok(await page.$eval('#reader', e => e.hidden)); assert.ok(await page.isVisible('#library'));
});
await check('any exact speed can be typed; buttons use the chosen step', async () => {
  await open('book.epub');
  const wpm = () => page.inputValue('#r-wpm');
  await page.fill('#r-wpm', '312'); await page.keyboard.press('Enter'); assert.equal(await wpm(), '312');
  await page.evaluate(async () => (await import('./js/settings.js')).change({ step: 1 }));
  await page.click('[data-act=faster]'); assert.equal(await wpm(), '313');
  await page.keyboard.press('ArrowDown'); assert.equal(await wpm(), '312');
  await page.fill('#r-wpm', '5000'); await page.keyboard.press('Enter'); assert.equal(await wpm(), '1000');
  await page.fill('#r-wpm', ''); await page.keyboard.press('Enter'); assert.equal(await wpm(), '1000');
  await page.click('#reader [data-open]');
  await page.fill('#s-wpm', '305'); await page.keyboard.press('Enter');
  await page.click('#settings [data-close]'); assert.equal(await wpm(), '305');
  await page.reload(); await page.waitForFunction(() => document.querySelector('#r-wpm').value === '305');
});
await check('page text moves to each side, collapses and expands', async () => {
  const box = s => page.locator(s).boundingBox();
  for (const side of ['left', 'top', 'bottom', 'right']) {
    await page.click(`[data-side=${side}].icon`);
    const t = await box('#page'), w = await box('#stage');
    const ok = { left: t.x + t.width <= w.x + 1, right: t.x >= w.x + w.width - 1, top: t.y + t.height <= w.y + 1, bottom: t.y >= w.y + w.height - 1 }[side];
    assert.ok(ok && w.height > 90 && t.height > 120, `${side} ${JSON.stringify([t, w])}`);
    assert.ok(await page.isVisible('#page .now'));
    await page.click('.fold'); assert.equal(await page.isVisible('#page'), false);
    assert.ok((await box('#stage')).width * (await box('#stage')).height > w.width * w.height);
    await page.click('#unfold'); assert.ok(await page.isVisible('#page'));
  }
  await page.click('[data-side=left].icon'); await page.reload();
  await page.waitForSelector('#reader[data-side=left].with-page');
  await page.keyboard.press('l'); assert.equal(await page.getAttribute('#reader', 'data-side'), 'top');
  await page.keyboard.press('l');
});
await check('works offline', async () => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await home(); await page.reload(); await open('paper.pdf');
  assert.match(await pageText(), /Final zebra/);
  await context.setOffline(false);
});
group = 'fit';
for (const [name, w, h] of [['phone', 390, 844], ['small phone', 320, 568], ['phone sideways', 844, 390], ['tablet', 820, 1180], ['tablet sideways', 1180, 820], ['computer', 1440, 900]]) {
  await check(`${name}: everything fits`, async () => {
    await page.setViewportSize({ width: w, height: h });
    for (const go of [home, () => open('book.epub')]) {
      await go();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sideways scroll');
    }
    const bad = await page.$$eval('#reader footer button, #reader .bar button', els => els.filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || r.height < 40); }).map(e => e.dataset.act));
    assert.deepEqual(bad, []);
    const s = await page.$eval('#stage', e => e.clientHeight);
    assert.ok(s > 90, `stage only ${s}px tall`);
  });
}
await check('long words fit in every font, and small text stays readable on any color', async () => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await writeFile(join(dir, 'long.txt'), 'Go https://example.com/a/very/long/address/that/goes/on/and/on?x=1 incomprehensibilities');
  await open('long.txt');
  const cut = await page.evaluate(async () => {
    const { change, contrast } = await import('./js/settings.js'), { seek } = await import('./js/reader.js');
    const box = document.querySelector('#stage'), bad = [];
    for (const font of ['atkinson', 'literata', 'dyslexic', 'system']) {
      change({ font, size: 160 });
      await document.fonts.ready;
      for (let i = 0; i <= +document.querySelector('#scrub').max; i++) {
        seek(i, false);
        const b = box.getBoundingClientRect();
        for (const s of box.querySelectorAll('.word')) {
          const range = document.createRange();
          range.selectNodeContents(s);
          const r = range.getBoundingClientRect();
          if (r.width && (r.left < b.left || r.right > b.right)) bad.push(`${font} ${s.textContent}`);
        }
      }
    }
    const channels = v => [1, 3, 5].map(i => parseInt(v.trim().slice(i, i + 2), 16));
    for (let v = 0; v <= 255; v += 15) {
      change({ theme: 'custom', rgb: [v, v, v] });
      const css = getComputedStyle(document.documentElement), get = n => channels(css.getPropertyValue(n));
      if (contrast(get('--soft'), get('--bg')) < 4.5) bad.push(`grey ${v}`);
    }
    return bad;
  });
  assert.deepEqual(cut, []);
});
await check('touch: tap toggles, hold reads until released, swipe moves', async () => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await c.newPage();
  await p.goto(url);
  await p.setInputFiles('#file', join(dir, 'book.epub'));
  await p.waitForSelector('#reader:not([hidden])');
  const cdp = await c.newCDPSession(p), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y }] });
  const playing = () => p.$eval('#reader', e => e.classList.contains('playing')), at = () => p.$eval('#scrub', e => +e.value);
  await touch('touchStart', 200, 300); await p.waitForTimeout(700);
  assert.equal(await playing(), true); await touch('touchEnd'); assert.equal(await playing(), false);
  const before = await at();
  await touch('touchStart', 300, 300); await touch('touchMove', 200, 305); await touch('touchMove', 120, 305); await touch('touchEnd');
  assert.ok(await at() > before); assert.equal(await playing(), false);
  await p.touchscreen.tap(200, 300); assert.equal(await playing(), true);
  await p.touchscreen.tap(200, 300); assert.equal(await playing(), false);
  await c.close();
});
group = part ?? 'fit';
await check('no script errors', () => assert.deepEqual(errors, []));
await browser.close();
close();
console.log(failed ? `\n${failed} failed (screenshots in ${dir})` : '\nAll passed');
process.exit(failed ? 1 : 0);
