// Production build: bundle and minify the app into dist/, copy the static files beside it.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { STATIC_FILES } from './static-files.mjs';
import { defineFor } from './edition-define.mjs';
import { BRAND } from '../lib/brand.js';

// `node scripts/build.mjs --app` builds the phone app's edition (croquet only, rooms by the site's full address, lib/edition.js)
// into dist-app, for the store wrapper to bundle. Every file the game needs is in it: the app never loads the site by URL.
const app = process.argv.includes('--app'), at = process.argv.indexOf('--out');
const out = at > 0 ? process.argv[at + 1] : app ? 'dist-app' : 'dist';
const define = defineFor(app);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({ entryPoints: ['app.js'], bundle: true, format: 'esm', minify: true, target: 'es2020', outfile: `${out}/app.js`, legalComments: 'none', logLevel: 'info', define });
await build({ entryPoints: ['app.css'], bundle: true, minify: true, external: ['fonts/*', 'art/*'], outfile: `${out}/app.css`, logLevel: 'info' });
for (const f of STATIC_FILES) await cp(f, `${out}/${f}`);
for (const d of ['art', 'fonts', 'icons', 'media']) await cp(d, `${out}/${d}`, { recursive: true, filter: f => !/[\\/]incoming([\\/]|$)/.test(f) });   // raw art drops stay out of the site
await mkdir(`${out}/licenses`, { recursive: true });
await cp('lib/vendor/THREE-LICENSE.txt', `${out}/licenses/THREE-LICENSE.txt`);
const html = await readFile(`${out}/index.html`, 'utf8');
if (!html.includes('src="app.js"') || !html.includes('href="app.css"')) throw new Error('index.html no longer points at app.js and app.css');
await writeFile(`${out}/build.txt`, `${BRAND.name}${app ? ' (app edition: croquet)' : ''}\n`);
console.log(`Built to ${out}/`);
