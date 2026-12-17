// Writes down that a phone opened the game or started a match today (lib/tally.js). It only writes: nothing on the site
// can read the counts back. The report is made on the owner's computer (npm run stats).
import { getStore } from '@netlify/blobs';
import { KINDS, dayOf, isPhone, storeFor } from '../../lib/tally.js';

const answer = status => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

/** put(key) writes one key. */
export async function handleCount(request, put, now = Date.now()) {
  if (request.method !== 'POST') return answer(405);
  const origin = request.headers.get('origin');   // a browser names the page's site: only the game's own page may count
  if (origin && origin !== new URL(request.url).origin) return answer(403);
  let body;
  try { const text = await request.text(); if (text.length > 200) return answer(413); body = JSON.parse(text); } catch { return answer(400); }
  if (!body || !KINDS.includes(body.kind) || !isPhone(body.id)) return answer(400);
  try { await put(`${body.kind}/${dayOf(now)}/${body.id}`); } catch { return answer(503); }
  return answer(204);
}

export default async req => handleCount(req, key => getStore(storeFor(req.url)).set(key, '1'));

export const config = { path: '/api/count', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
