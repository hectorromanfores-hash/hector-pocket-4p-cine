// HRF Director bridge: passes bytes between a director and its team when their networks do not let them talk
// directly. It keeps nothing. One room per group; whoever does not know the group's code reaches nobody.
//   wss://…/<room>?r=dir             the director (the newest one wins)
//   wss://…/<room>?r=member&k=<key>  one camera
// Members send plain bytes. The director's side carries 1 byte (length of the peer's name), the name, and the bytes;
// with no bytes it means that this peer came (from the bridge), left, or has to leave (from the director).
import { DurableObject } from 'cloudflare:workers';

export class Room extends DurableObject {
  constructor(state, env) { super(state, env); state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); }

  async fetch(request) {
    const u = new URL(request.url), dir = u.searchParams.get('r') === 'dir';
    const pair = new WebSocketPair(), [mine, theirs] = [pair[1], pair[0]];
    if (dir) for (const w of this.ctx.getWebSockets('dir')) w.close(4001, 'replaced');
    else if (this.ctx.getWebSockets('member').length >= 12) return new Response('full', { status: 429 });
    const name = dir ? '' : crypto.randomUUID().slice(0, 8) + '/' + (u.searchParams.get('k') || '').replace(/[^\w-]/g, '').slice(0, 40);
    this.ctx.acceptWebSocket(mine, dir ? ['dir'] : ['member', name]); mine.serializeAttachment({ dir, name });
    if (dir) for (const w of this.ctx.getWebSockets('member')) { mine.send(tag(w.deserializeAttachment().name, 1)); w.send('dir'); }
    else { const d = this.director(); if (d) { d.send(tag(name, 1)); mine.send('dir'); } else mine.send('nobody'); }
    return new Response(null, { status: 101, webSocket: theirs });
  }

  director() { return this.ctx.getWebSockets('dir').find(w => w.readyState === 1); }

  webSocketMessage(ws, data) {
    if (typeof data === 'string') return;
    const me = ws.deserializeAttachment(), b = new Uint8Array(data);
    if (!me.dir) { const d = this.director(); if (d) d.send(tag(me.name, 2, b)); return; }
    const n = b[0], to = new TextDecoder().decode(b.subarray(1, 1 + n)), body = b.subarray(1 + n);
    for (const w of this.ctx.getWebSockets(to)) body.length ? w.send(body) : w.close(4000, 'bye');
  }

  webSocketClose(ws) { this.left(ws); }
  webSocketError(ws) { this.left(ws); }
  left(ws) {
    const me = ws.deserializeAttachment();
    if (me.dir) { if (!this.director()) for (const w of this.ctx.getWebSockets('member')) w.send('nobody'); }
    else { const d = this.director(); if (d) d.send(tag(me.name, 0)); }
    try { ws.close(1000); } catch (e) { /* closed already */ }
  }
}

// name + 0 left, 1 came, 2 bytes follow
function tag(name, what, body) {
  const n = new TextEncoder().encode(name), out = new Uint8Array(2 + n.length + (body ? body.length : 0));
  out[0] = n.length; out.set(n, 1); out[1 + n.length] = what; if (body) out.set(body, 2 + n.length); return out;
}

export default {
  async fetch(request, env) {
    const room = new URL(request.url).pathname.slice(1);
    if (request.headers.get('Upgrade') !== 'websocket' || !/^[a-z0-9]{16,40}$/.test(room)) return new Response('HRF Director', { status: 200 });
    return env.ROOM.get(env.ROOM.idFromName(room)).fetch(request);
  }
};
