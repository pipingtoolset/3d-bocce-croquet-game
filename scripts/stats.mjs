// How the game is doing, from the counts the site keeps (lib/tally.js). Run on a computer signed in to Netlify:
//   npm run stats                                          the last 14 days
//   npm run stats -- --from 2027-01-04 --to 2027-01-15     a stretch of days, both included
//   npm run stats -- --preview                             the counts made by preview deploys
import { spawnSync } from 'node:child_process';
import { report, dayOf, addDays } from '../lib/tally.js';

const SITE = '3802d4df-eff0-48ad-9bda-37b8bc19fbd2';
const args = process.argv.slice(2), today = dayOf(Date.now());
const opt = (name, d) => { const i = args.indexOf(`--${name}`); return i < 0 ? d : args[i + 1]; };
const to = opt('to', today), from = opt('from', addDays(to, -13)), store = args.includes('--preview') ? 'stats-preview' : 'stats';
for (const d of [from, to]) if (!/^\d{4}-\d\d-\d\d$/.test(d || '')) { console.error('Days are written YYYY-MM-DD.'); process.exit(1); }

const out = spawnSync(`netlify blobs:list ${store} --json`, { shell: true, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, NETLIFY_SITE_ID: SITE } });
let keys;
try { keys = JSON.parse(out.stdout.slice(out.stdout.indexOf('{'))).blobs.map(b => b.key); }
catch { console.error('Could not read the counts. Is this computer signed in (netlify login)?\n' + (out.stderr || out.stdout || '')); process.exit(1); }

const r = report(keys, { from, to, today });
console.log(`BackYard Bocce & Croquet, ${from} to ${to}${store === 'stats' ? '' : ' (preview deploys)'}\n`);
console.log(`Players (started a match)     ${r.players}`);
console.log(`Visitors (opened the game)    ${r.visitors}`);
console.log(`Next-day return               ${r.returned === null ? 'no new players with a full next day yet' : `${(r.returned * 100).toFixed(1)}% (${r.back} of ${r.fresh} new players)`}`);
console.log(`Rooms made                    ${r.rooms.made}`);
console.log(`Rooms that started a match    ${r.rooms.started}`);
console.log(`  with 3 or more people       ${r.rooms.withThree}`);
if (r.days.length) { console.log(''); console.table(Object.fromEntries(r.days.map(({ day, ...d }) => [day, d]))); }
