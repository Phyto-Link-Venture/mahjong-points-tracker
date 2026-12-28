// Builds dist/ from index.html: compiles the JSX ahead of time (instead of in every visitor's browser)
// and puts everything in one hashed script. index.html itself still works unbuilt for quick local edits.
import { transform } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';

const out = 'dist.new';
await rm(out, { recursive: true, force: true });
await mkdir(`${out}/assets`, { recursive: true });

let html = await readFile('index.html', 'utf8');
const parts = [];
for (const f of ['react/umd/react.production.min.js', 'react-dom/umd/react-dom.production.min.js', 'qrcodejs/qrcode.min.js']) {
  parts.push(await readFile(`node_modules/${f}`, 'utf8'));
}
const locals = [...html.matchAll(/<script(?: type="text\/babel")? src="([\w-]+\.jsx?)"><\/script>/g)].map(m => m[1]);
if (!locals.includes('app.jsx')) throw new Error('app.jsx not found in index.html');
for (const f of locals) {
  // Each JSX file gets its own scope; shared pieces are attached to window. Plain .js files already do this themselves.
  const { code } = await transform(await readFile(f, 'utf8'), { loader: 'jsx', minify: true, ...(f.endsWith('.jsx') ? { format: 'iife' } : {}), target: 'es2020', sourcefile: f });
  parts.push(code);
}

async function asset(name, ext, content) {
  const file = `assets/${name}.${createHash('sha256').update(content).digest('hex').slice(0, 10)}.${ext}`;
  await writeFile(`${out}/${file}`, content);
  return `/${file}`;
}
const js = await asset('app', 'js', parts.join('\n;\n'));
const css = await asset('styles', 'css', (await transform(await readFile('styles.css', 'utf8'), { loader: 'css', minify: true })).code);

html = html
  .replace(/^\s*<script[^>]*(unpkg\.com|qrcodejs)[^>]*><\/script>\n/gm, '')
  .replace(/^\s*<script(?: type="text\/babel")? src="[\w-]+\.jsx?"><\/script>\n/gm, '')
  .replace('<link rel="stylesheet" href="styles.css">', `<link rel="stylesheet" href="${css}">\n  <link rel="preload" as="script" href="${js}">`)
  .replace('<div id="root"></div>', `<div id="root"></div>\n  <script src="${js}"></script>`);
if (!html.includes(css) || /babel|unpkg/.test(html)) throw new Error('index.html was not rewritten as expected');
await writeFile(`${out}/index.html`, html);
await cp('voice', `${out}/voice`, { recursive: true }).catch(e => { if (e.code !== 'ENOENT') throw e; });   // recorded announcer lines, if there are any
for (const f of ['manifest.json', 'service-worker.js', 'icon-192.png', 'icon-512.png']) await cp(f, `${out}/${f}`);

await rm('dist.old', { recursive: true, force: true });
await rename('dist', 'dist.old').catch(() => {});
await rename(out, 'dist');
await rm('dist.old', { recursive: true, force: true });
console.log(`built ${locals.length} files -> ${js}`);
