# Text Reader

Read your own books and documents one word at a time (RSVP). Every word appears in the same place, centered on the screen, so your eyes stay still.

**[Open Text Reader](https://ezplus94-bit.github.io/Text-Reader/)**

- **Opens** PDF, EPUB, MOBI, AZW3, DOCX, TXT, HTML, Markdown and pasted text
- **Library** that remembers your place, bookmarks and reading stats, all kept on your device
- **100 to 1,000 words a minute**, set to any exact number, with pauses at punctuation and 1 to 3 words at a time
- **Chapters, search and page text**: tap any word to read from there; on a computer the page text can sit on any side or fold away
- **Your look**: themes or any background color, four fonts, accent color, word size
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

## License

© 2026 ezplus94-bit. All rights reserved. You may use the app and view the code, but not copy, change, republish or sell it without permission. See [LICENSE](LICENSE).

Text Reader includes software and fonts by other people under their own licenses, listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Privacy: books and reading history stay in your browser. See [Legal and privacy](https://ezplus94-bit.github.io/Text-Reader/legal.html).
