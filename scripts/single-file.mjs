/**
 * After `vite build`, fold the one JavaScript file into the HTML page.
 *
 * Result: dist/skill-ceiling-offline.html, a single file with no other files beside it and
 * no network requests. Copy it to a booth laptop or a USB stick and open it in a browser.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
let html = readFileSync(new URL('index.html', dist), 'utf8');

const tag = /<script\b[^>]*\bsrc="([^"]+\.js)"[^>]*><\/script>/;
const m = html.match(tag);
if (!m) throw new Error('single-file: no script tag found in dist/index.html');
const js = readFileSync(new URL(m[1].replace(/^\.\//, ''), dist), 'utf8');
if (/\bimport\s*[({"']/.test(js) && /from\s*["']\.\//.test(js)) {
  throw new Error('single-file: the bundle imports other files; it must be one chunk');
}
// A literal "</script>" inside the code would end the tag early.
const safe = js.replace(/<\/script/gi, '<\\/script');
html = html.replace(tag, () => `<script type="module">\n${safe}\n</script>`);
html = html.replace(/<link\b[^>]*rel="modulepreload"[^>]*>\s*/g, '');

writeFileSync(new URL('skill-ceiling-offline.html', dist), html);
console.log(`single-file: dist/skill-ceiling-offline.html (${Math.round(html.length / 1024)} KB)`);
