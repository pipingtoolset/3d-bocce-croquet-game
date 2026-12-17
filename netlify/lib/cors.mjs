// The phone app's pages are not on the site (lib/edition.js): a store app serves them from inside itself, so a browser
// there asks the room server for leave first, and is only answered if the page's origin is on this list. These are the
// wrapper's defaults (Capacitor: capacitor://localhost on iPhone, https://localhost on Android). Any other site still
// gets no answer it can read, as before.
export const APP_ORIGINS = ['capacitor://localhost', 'https://localhost'];

const allowed = (origin) => APP_ORIGINS.includes(origin);
const heads = (origin) => ({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' });

/** Answer a request, adding the app's leave to read it when it comes from the app. A request for leave is answered here. */
export async function withCors(request, answer) {
  const origin = request.headers.get('origin') || '';
  if (request.method === 'OPTIONS') return new Response(null, { status: allowed(origin) ? 204 : 403, headers: allowed(origin) ? heads(origin) : {} });
  const res = await answer();
  if (!allowed(origin)) return res;
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(heads(origin))) out.headers.set(k, v);
  return out;
}
