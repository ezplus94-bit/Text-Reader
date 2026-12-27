/** An error whose message is meant for the reader. */
export class ImportError extends Error {}

export const lib = name => new URL(`../../vendor/${name}`, import.meta.url).href;

const loading = new Map();
export function loadScript(src, globalName) {
  if (window[globalName]) return Promise.resolve();
  if (!loading.has(src)) loading.set(src, new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = () => {
      loading.delete(src);
      s.remove();
      fail(new ImportError('Part of the app didn’t load. Check your connection and try again.'));
    };
    document.head.append(s);
  }));
  return loading.get(src);
}
