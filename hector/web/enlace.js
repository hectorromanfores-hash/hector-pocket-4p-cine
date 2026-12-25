// The HRF Director link through the internet: whole PhoneWire frames (1 byte kind, payload) between the
// people of a group and their director, straight from one device to the other (WebRTC data channel, encrypted).
// The public PeerJS meeting point only introduces them. Used by the app (enlace.html) and by the PC's page.
//   net = HRFNet('dir' | 'member', room, out)   net.link(key)  net.send(key, Uint8Array)  net.close(key)  net.stop()
//   out(event, key, value): ready | problem | open | data | shut | rate (bits a second worth sending) | key (send a key picture)
window.HRFNet = function (role, room, out) {
  const VIDEO = 3, PIECE = 16000, START = 1.2e6, LOW = 2.5e5, HIGH = 2.5e6, QUIET = 12000;
  const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }];
  const at = 'hrfg-' + room, lines = new Map(), wanted = new Set();
  let peer = null, dead = false, timer = 0;

  function meet() {
    if (dead) return;
    const options = { config: { iceServers: ICE, iceTransportPolicy: window.HRF_RELAY ? 'relay' : 'all' } };
    const mine = peer = role === 'dir' ? new Peer(at, options) : new Peer(options);
    mine.on('open', () => { if (mine === peer) { out('ready'); wanted.forEach(call); } });
    mine.on('connection', c => { if (role === 'dir') take(c, c.peer + '/' + String(c.metadata && c.metadata.k || '').slice(0, 40)); else c.close(); });
    mine.on('disconnected', () => setTimeout(() => { if (mine === peer && !mine.destroyed && mine.disconnected) mine.reconnect(); }, 1500));
    mine.on('error', e => {
      if (mine !== peer) return;
      if (e.type === 'peer-unavailable') return;                 // the director is not there yet: call() tries again
      out('problem', '', e.type);
      if (['network', 'server-error', 'socket-error', 'socket-closed', 'unavailable-id', 'invalid-id'].includes(e.type)) { clearTimeout(timer); timer = setTimeout(again, 3000); }
    });
  }
  // The meeting point can fail while the pictures go on between the devices: lines in use are kept.
  function again() { if (dead) return; if (peer && !peer.destroyed && [...lines.values()].some(l => l.open)) { timer = setTimeout(again, 5000); return; } if (peer) peer.destroy(); lines.forEach((l, k) => shut(k, l)); meet(); }

  function call(key) {
    if (dead || role === 'dir' || !wanted.has(key) || lines.has(key) || !peer || !peer.open) return;
    take(peer.connect(at, { reliable: true, serialization: 'raw', metadata: { k: key } }), key);
  }
  function take(conn, key) {
    const l = { conn, key, open: false, parts: [], size: 0, skip: false, rate: START, slow: 0, calm: Date.now(), heard: Date.now(), born: Date.now() };
    const old = lines.get(key); if (old) shut(key, old);
    lines.set(key, l);
    conn.on('open', () => {
      if (lines.get(key) !== l) return;
      const c = l.dc = conn.dataChannel; c.binaryType = 'arraybuffer'; l.open = true; l.heard = Date.now();
      c.onmessage = e => heard(l, e.data);
      out('open', key); out('rate', key, l.rate);
    });
    conn.on('close', () => shut(key, l)); conn.on('error', () => shut(key, l));
  }
  function shut(key, l) {
    if (lines.get(key) !== l) return;
    lines.delete(key); try { l.conn.close(); } catch (e) { /* already gone */ }
    if (l.open) out('shut', key);
    if (wanted.has(key)) setTimeout(() => call(key), 2000);
  }
  function heard(l, data) {
    if (!(data instanceof ArrayBuffer) || !data.byteLength) return;
    l.heard = Date.now();
    const b = new Uint8Array(data);
    if (b[0] === 2) return;                                       // «still here»
    l.parts.push(b.subarray(1)); l.size += b.length - 1;
    if (l.size > 8e6) { shut(l.key, l); return; }
    if (b[0] === 0) return;
    const whole = new Uint8Array(l.size); let n = 0; for (const p of l.parts) { whole.set(p, n); n += p.length; }
    l.parts = []; l.size = 0; if (whole.length) out('data', l.key, whole);
  }
  function put(l, body) {
    try { for (let n = 0; n < body.length; n += PIECE) { const p = body.subarray(n, n + PIECE), m = new Uint8Array(p.length + 1); m[0] = n + PIECE >= body.length ? 1 : 0; m.set(p, 1); l.dc.send(m); } } catch (e) { shut(l.key, l); }
  }
  function send(key, body) {
    const l = lines.get(key); if (!l || !l.open || l.dc.readyState !== 'open') return;
    if (body[0] === VIDEO) {
      // More than about half a second waiting means a slower network: skip to the next key picture, and send less.
      const full = l.dc.bufferedAmount > Math.max(40000, l.rate / 8 * 0.6), isKey = !!(body[1] & 1);
      if (full || l.skip && !isKey) {
        const now = Date.now(); l.skip = true;
        if (now - l.slow > 1500) { l.slow = l.calm = now; l.rate = Math.max(LOW, l.rate * 0.6); out('rate', key, Math.round(l.rate)); out('key', key); }
        return;
      }
      l.skip = false;
    }
    put(l, body);
  }
  const beat = setInterval(() => {
    const now = Date.now();
    for (const [key, l] of [...lines]) {
      if (!l.open) { if (now - l.born > 15000) shut(key, l); continue; }
      if (now - l.heard > QUIET) { shut(key, l); continue; }
      if (l.dc.readyState === 'open' && l.dc.bufferedAmount < 40000) try { l.dc.send(new Uint8Array([2])); } catch (e) { shut(key, l); }
      if (l.rate < HIGH && now - l.calm > 8000) { l.calm = now; l.rate = Math.min(HIGH, l.rate * 1.25); out('rate', key, Math.round(l.rate)); }
    }
    wanted.forEach(call);
  }, 3000);
  meet();
  return {
    link(key) { wanted.add(key); call(key); }, send,
    close(key) { wanted.delete(key); const l = lines.get(key); if (l) shut(key, l); },
    stop() { dead = true; clearInterval(beat); clearTimeout(timer); lines.forEach((l, k) => shut(k, l)); if (peer) peer.destroy(); }
  };
};
