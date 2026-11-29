// Offsite backup endpoint on Cloudflare: a private R2 bucket behind one secret.
// The server uploads its nightly archive here; nothing in the bucket is public.
//
//   PUT    /b/<key>          store a file            (body = the file)
//   GET    /b/<key>          download it
//   DELETE /b/<key>          remove it
//   GET    /list?prefix=...  what is stored (name, size, date)
//
// Every request needs  Authorization: Bearer <BACKUP_TOKEN>  (set with `wrangler secret put BACKUP_TOKEN`).
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const given = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!env.BACKUP_TOKEN || !(await same(given, env.BACKUP_TOKEN))) return json({ error: 'unauthorized' }, 401);

    if (url.pathname === '/list' && request.method === 'GET') {
      const out = []; let cursor;
      do {
        const page = await env.BUCKET.list({ prefix: url.searchParams.get('prefix') || '', cursor, limit: 1000 });
        for (const o of page.objects) out.push({ key: o.key, size: o.size, uploaded: o.uploaded });
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      return json({ objects: out });
    }

    const m = url.pathname.match(/^\/b\/([a-z0-9][a-z0-9._\/-]{0,200})$/);
    if (!m || m[1].includes('..')) return json({ error: 'not found' }, 404);
    const key = m[1];
    if (request.method === 'PUT') {
      const stored = await env.BUCKET.put(key, request.body, { httpMetadata: { contentType: request.headers.get('Content-Type') || 'application/octet-stream' } });
      return json({ ok: true, key, size: stored.size }, 201);
    }
    if (request.method === 'GET') {
      const obj = await env.BUCKET.get(key);
      if (!obj) return json({ error: 'not found' }, 404);
      return new Response(obj.body, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(obj.size), 'Cache-Control': 'no-store' } });
    }
    if (request.method === 'DELETE') { await env.BUCKET.delete(key); return json({ ok: true }); }
    return json({ error: 'method not allowed' }, 405);
  },
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
// compare without leaking where the two strings differ
async function same(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const p = new Uint8Array(x), q = new Uint8Array(y);
  let diff = 0; for (let i = 0; i < p.length; i++) diff |= p[i] ^ q[i];
  return diff === 0;
}
