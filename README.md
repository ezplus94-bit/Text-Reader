# Text Reader

Read your own books and documents one word at a time (RSVP). One letter of each word is colored and always lands on the same spot, so your eyes stay still.

- **Opens** PDF, EPUB, MOBI, AZW3, DOCX, TXT, HTML, Markdown and pasted text
- **Library** that remembers your place, bookmarks and reading stats, all kept on your device
- **100 to 1,000 words a minute**, set to any exact number, with pauses at punctuation and 1 to 3 words at a time
- **Chapters, search and page text**: tap any word to read from there; on a computer the page text can sit on any side or fold away
- **Your look**: themes or any background color, four fonts, focus letter color, word size
- **Phone, tablet and computer**, by touch or keyboard; installs as an app and works offline

Copy-protected (DRM) books and scanned PDFs without text can't be opened.

## Run it

It has no build step, but it must be served from a web address; double-clicking `index.html` won't work. With [Node.js](https://nodejs.org) installed:

```bash
npm start
```

Then open http://localhost:8080. To use it on every device, put the folder on any static web host with HTTPS (GitHub Pages, Netlify, Cloudflare Pages).

Books don't sync: each browser has its own library.

## Tests

```bash
npm test
```

```bash
npm run test:e2e
```

The second one needs Playwright with Chromium.

## Third-party code

In `vendor/` and `fonts/`, each with its license: PDF.js (Apache-2.0), JSZip (MIT), Mammoth (BSD-2-Clause), foliate-js (MIT), and the Atkinson Hyperlegible Next, Literata and OpenDyslexic fonts (OFL).
