// The line between a phone and this PC. It starts on the bridge (hrf-puente), encrypted from end to end: the phone
// already knows the fingerprint of this PC's key from the link. When the two networks allow it, a direct channel
// takes over; its description travels inside the encrypted line, so nobody in the middle can swap it.
//   first messages: [1][public key, 65 bytes] each way · then [2][counter, 8 bytes][AES-256-GCM: body + tag]
//   body: [1][JSON] or [10][transfer u32][offset f64][bytes]
import crypto from 'node:crypto';
import WebSocket from 'ws';
import ndc from 'node-datachannel';

const ICE = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
const te = new TextEncoder(), td = new TextDecoder();
export const json = o => Buffer.concat([Buffer.from([1]), Buffer.from(JSON.stringify(o))]);
export function piece(id, at, bytes) { const h = Buffer.alloc(13); h[0] = 10; h.writeUInt32BE(id, 1); h.writeDoubleBE(at, 5); return Buffer.concat([h, bytes]); }
export const mark = pub => crypto.createHash('sha256').update(pub).digest().subarray(0, 16).toString('base64url');

/** The bridge lets a dozen phones into each room: guests have rooms of their own, so that they never leave the owner out. */
export const guestRooms = room => [1, 2, 3].map(n => crypto.createHash('sha256').update(`${room}-${n}`).digest('hex').slice(0, 24));
export function newKey() { const e = crypto.createECDH('prime256v1'); e.generateKeys(); return e.getPrivateKey('base64url'); }

/** One phone. `take(body)` gets each opened message; `send(body)` answers by the best way there is. */
class Line {
  constructor(hub, name) { this.hub = hub; this.name = name; this.out = 0; this.in = -1; this.state = {}; this.direct = null; this.used = false; this.more = new Map(); }
  greet(theirs) {
    const e = this.hub.ecdh, shared = e.computeSecret(theirs);
    const keys = Buffer.from(crypto.hkdfSync('sha256', shared, Buffer.concat([theirs, this.hub.pub]), 'hrf-nube', 64));
    this.kin = keys.subarray(0, 32); this.kout = keys.subarray(32); this.out = 0; this.in = -1;
    this.raw(Buffer.concat([Buffer.from([1]), this.hub.pub]));
  }
  raw(b) { this.hub.post(this.name, b); }
  sealed(body) {
    const h = Buffer.alloc(9), iv = Buffer.alloc(12); h[0] = 2; h.writeBigUInt64BE(BigInt(this.out), 1); iv.writeBigUInt64BE(BigInt(this.out++), 4);
    const c = crypto.createCipheriv('aes-256-gcm', this.kout, iv); this.raw(Buffer.concat([h, c.update(body), c.final(), c.getAuthTag()]));
  }
  heard(b) {
    if (b[0] === 1 && b.length === 66 && !this.kin) { try { this.greet(b.subarray(1)); } catch { this.bye(); } return; }
    if (b[0] !== 2 || !this.kin || b.length < 26) return;
    const n = Number(b.readBigUInt64BE(1)); if (n <= this.in) return;
    const iv = Buffer.alloc(12); b.copy(iv, 4, 1, 9);
    let body; try { const d = crypto.createDecipheriv('aes-256-gcm', this.kin, iv); d.setAuthTag(b.subarray(-16)); body = Buffer.concat([d.update(b.subarray(9, -16)), d.final()]); } catch { return this.bye(); }
    this.in = n; this.used = false; this.hub.take(this, body);
  }
  get straight() { return !!(this.used && this.direct?.dc?.isOpen()); }
  send(body) { if (this.straight) { try { this.direct.dc.sendMessageBinary(body); return; } catch { this.used = false; } } if (this.kin) this.sealed(body); }
  get waiting() { return this.straight ? this.direct.dc.bufferedAmount() : this.hub.ws?.bufferedAmount ?? 0; }
  /** More channels beside the first, only for bringing files: each has a flow of its own. */
  lane(k, sdp) {
    if (!(k === 1 || k === 2)) return; this.unlane(k); const pc = new ndc.PeerConnection('nube', { iceServers: ICE, maxMessageSize: 262144 }), me = { pc, dc: null }; this.more.set(k, me); let told = false;
    const tell = () => { if (told || this.more.get(k) !== me) return; const d = pc.localDescription(); if (!d) return; told = true; this.send(json({ op: 'answer', lane: k, sdp: d.sdp })); };
    pc.onGatheringStateChange(s => { if (s === 'complete') tell(); }); pc.onDataChannel(dc => { me.dc = dc; dc.onMessage(m => { if (this.more.get(k) === me && typeof m !== 'string') this.hub.take(this, Buffer.from(m.buffer ?? m, m.byteOffset ?? 0, m.byteLength)); }); });
    pc.setRemoteDescription(sdp, 'offer'); setTimeout(tell, 2500);
  }
  unlane(k) { for (const [n, d] of this.more) if (k === undefined || n === k) { this.more.delete(n); try { d.dc?.close(); d.pc.close(); } catch { /* gone */ } } }
  /** The phone offers a direct channel; the answer goes back once this PC knows its own addresses. */
  offer(sdp) {
    this.drop();
    const pc = new ndc.PeerConnection('nube', { iceServers: ICE, maxMessageSize: 262144 }), me = this.direct = { pc, dc: null }; let told = false;
    const tell = () => { if (told || this.direct !== me) return; const d = pc.localDescription(); if (!d) return; told = true; this.sealed(json({ op: 'answer', sdp: d.sdp })); };
    pc.onGatheringStateChange(s => { if (s === 'complete') tell(); });
    pc.onDataChannel(dc => {
      me.dc = dc;
      dc.onMessage(m => { if (this.direct === me && typeof m !== 'string') { this.used = true; this.hub.take(this, Buffer.from(m.buffer ?? m, m.byteOffset ?? 0, m.byteLength)); } });
      dc.onClosed(() => { if (this.direct === me) this.used = false; });
    });
    pc.setRemoteDescription(sdp, 'offer'); setTimeout(tell, 2500);
  }
  drop() { const d = this.direct; this.direct = null; this.used = false; if (d) { try { d.dc?.close(); d.pc.close(); } catch { /* gone */ } } }
  bye() { this.raw(Buffer.alloc(0)); this.hub.gone(this.name); }
}

/** This PC's place on the bridge. It stays there all the time; the bridge answers «ping» by itself. */
export class Hub {
  constructor({ bridge, room, key, take, left = () => {}, changed = () => {}, lines = new Map() }) {
    Object.assign(this, { bridge, room, take, left, changed }); this.lines = lines; this.on = false;
    this.ecdh = crypto.createECDH('prime256v1'); this.ecdh.setPrivateKey(Buffer.from(key, 'base64url')); this.pub = this.ecdh.getPublicKey();
    this.dead = false; this.sit(); this.beat = setInterval(() => this.pulse(), 20000);
  }
  sit() {
    if (this.dead) return;
    const ws = this.ws = new WebSocket(`${this.bridge}${this.room}?r=dir`); ws.last = Date.now();
    ws.on('open', () => { this.on = true; this.changed(); });
    ws.on('message', (d, bin) => {
      ws.last = Date.now(); if (!bin || ws !== this.ws) return;
      const n = d[0], name = d.subarray(1, 1 + n).toString(), what = d[1 + n], body = d.subarray(2 + n);
      if (what === 0) return this.gone(name);
      let l = this.lines.get(name);
      if (what === 1 || !l) { if (l) this.gone(name); if (this.lines.size > 60) return; l = new Line(this, name); this.lines.set(name, l); }
      if (what === 2) l.heard(Buffer.from(body));
    });
    const again = () => { if (ws !== this.ws) return; this.ws = null; this.on = false; this.empty(); this.changed(); if (!this.dead) setTimeout(() => this.sit(), 3000); };
    ws.on('close', again); ws.on('error', () => ws.terminate());
  }
  pulse() { const ws = this.ws; if (!ws) return; if (Date.now() - ws.last > 50000) ws.terminate(); else if (ws.readyState === 1) ws.send('ping'); }
  post(name, b) { if (this.ws?.readyState === 1) { const n = te.encode(name); this.ws.send(Buffer.concat([Buffer.from([n.length]), n, b])); } }
  empty() { for (const [k, l] of [...this.lines]) if (l.hub === this) this.gone(k); }
  gone(name) { const l = this.lines.get(name); if (!l || l.hub !== this) return; this.lines.delete(name); l.drop(); l.unlane(); this.left(l); }
  stop() { this.dead = true; clearInterval(this.beat); this.empty(); this.ws?.close(); }
}
export const read = b => JSON.parse(td.decode(b.subarray(1)));
