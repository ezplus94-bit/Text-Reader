# Text Reader: design

**Why:** read your own books and documents quickly by RSVP (one word at a time, eyes still), comfortably enough to use every day. Approved in conversation, 2026-12-27: phone, tablet and computer all matter equally.

## Goals
- Open PDF, EPUB, MOBI/AZW3, DOCX, TXT, HTML, Markdown and pasted text.
- Library on the device; every book remembers its place. Nothing is uploaded.
- 100-1000 wpm; the number is honest (pauses are averaged in). Longer time for punctuation and long words. Ramp-up on start. 1-3 words at a time.
- Each word is centered on the same spot. (The first version aligned words on a colored letter left of center; changed 2026-12-27.)
- Chapters, search, bookmarks, tap-a-word page view, sentence shown when paused.
- Light, dark, sepia, black and custom RGB background; four fonts including a dyslexia-friendly one; size; full screen.
- Keyboard, touch (tap toggles, hold reads until released, swipe moves by sentence), reading stats, installable, offline.

## Not goals
Copy-protected books, OCR for scanned PDFs, sync between devices, accounts. Protected and scanned files must say so plainly.

## Approaches
1. **Plain web page, no build step (chosen):** matches the existing project, hosts free on GitHub Pages, one code base for all devices. Needs to be served, not double-clicked.
2. Framework and bundler: more tooling to maintain for no user-visible gain.
3. Native apps: best integration, but three code bases and app stores.

## Parts
- `js/engine.js`: words, timing, search. Pure, unit tested.
- `js/parse/*`: file to `{title, author, cover, blocks:[{h,text}], chapters:[{title,block}]}`.
- `js/store.js`: IndexedDB books; localStorage settings and stats.
- `js/reader.js`, `js/page.js`: playback screen and page text.
- `js/app.js`, `js/settings.js`: library, importing, appearance.
- `sw.js`, `manifest.webmanifest`: offline and install.

## Layout
Phone: word in the middle, thumb controls at the bottom, page text as a full-screen layer. 1000 px and wider: page text sits beside the word and follows along. Controls recede while playing.
