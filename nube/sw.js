// Only for watching: the player asks for pieces of a video and this passes them on to the page, which has the line with the PC.
self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), m = u.origin === location.origin && u.pathname.startsWith(new URL(self.registration.scope).pathname) && /\/v\/([lo])\/(\d+)\/([^/]+)$/.exec(u.pathname); if (m) e.respondWith(give(e, m[1] === 'l', Number(m[2]), decodeURIComponent(m[3])));
});
async function give(e, light, size, path) {
  const r = /bytes=(\d+)-(\d*)/.exec(e.request.headers.get('range') || 'bytes=0-'), at = Number(r[1]), to = Math.min(size - 1, r[2] ? Number(r[2]) : size - 1); if (at >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const len = Math.min(to - at + 1, at === 0 ? 1e6 : 2e6), page = (e.clientId && await self.clients.get(e.clientId)) || (await self.clients.matchAll({ type: 'window' }))[0]; if (!page) return Response.error();
  const b = await new Promise(y => { const c = new MessageChannel(); c.port1.onmessage = x => y(x.data); page.postMessage({ q: 'trozo', path, light, at, len }, [c.port2]); setTimeout(() => y({}), 90000); }); if (!b.b) return new Response(null, { status: 504 });
  return new Response(b.b, { status: 206, headers: { 'Content-Type': light || !/\.mov$/i.test(path) ? 'video/mp4' : 'video/quicktime', 'Accept-Ranges': 'bytes', 'Content-Length': String(b.b.byteLength), 'Content-Range': `bytes ${at}-${at + b.b.byteLength - 1}/${size}`, 'Cache-Control': 'no-store' } });
}

self.addEventListener('push', e => { let m = {}; try { m = e.data.json(); } catch (x) { /* nothing to read */ } e.waitUntil(self.registration.showNotification(String(m.title || 'HRF Nube'), { body: String(m.body || 'Hay algo nuevo.'), icon: 'icono-192.png', badge: 'icono-192.png', tag: 'nube-' + (m.body || '') })); });
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./'))); });
