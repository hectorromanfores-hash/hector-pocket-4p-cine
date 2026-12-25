// Notices to a phone with the app closed (Web Push): this PC seals each one for that phone (RFC 8291) and the phone's own
// maker only carries it. Nobody else is involved and nothing of what it says can be read on the way.
import crypto from 'node:crypto';
const CARRIERS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/, un = t => Buffer.from(String(t), 'base64url');
const hk = (salt, key, info, n) => Buffer.from(crypto.hkdfSync('sha256', key, salt, info, n));

export function newPush() { const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }); return privateKey.export({ format: 'jwk' }); }
export const pushKey = j => Buffer.concat([Buffer.from([4]), un(j.x), un(j.y)]).toString('base64url');
/** What a phone gives, or nothing when it is not that. */
export function subOf(s) {
  try { const u = new URL(s.endpoint); if (u.protocol !== 'https:' || (!CARRIERS.test(u.hostname) && !(process.env.NUBE_PUSH_TEST && u.hostname === 'localhost')) || s.endpoint.length > 1000) return null; const p = un(s.keys.p256dh), a = un(s.keys.auth); return p.length === 65 && p[0] === 4 && a.length === 16 ? { endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth } : null; } catch { return null; }
}
export function seal(sub, text) {
  const e = crypto.createECDH('prime256v1'), mine = e.generateKeys(), theirs = un(sub.p256dh), salt = crypto.randomBytes(16);
  const ikm = hk(un(sub.auth), e.computeSecret(theirs), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, mine]), 32), key = hk(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), iv = hk(salt, ikm, 'Content-Encoding: nonce\0', 12);
  const c = crypto.createCipheriv('aes-128-gcm', key, iv), body = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]), rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([65]), mine, body]);
}
/** True: sent. Null: that phone no longer wants them. */
export async function push(jwk, sub, o, me) {
  const to = process.env.NUBE_PUSH_TEST ? sub.endpoint.replace('https://localhost', 'http://localhost') : sub.endpoint, b = x => Buffer.from(JSON.stringify(x)).toString('base64url'), t = b({ typ: 'JWT', alg: 'ES256' }) + '.' + b({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: me });
  const sig = crypto.sign('sha256', Buffer.from(t), { key: crypto.createPrivateKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }).toString('base64url');
  const r = await fetch(to, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000), headers: { Authorization: `vapid t=${t}.${sig}, k=${pushKey(jwk)}`, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' }, body: seal(sub, JSON.stringify(o)) });
  if (r.status === 404 || r.status === 410) return null; if (!r.ok) throw new Error('aviso ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 80)); return true;
}
