// The HRF Director link through the internet: whole PhoneWire frames (1 byte kind, payload) between the
// people of a group and their director, straight from one device to the other (WebRTC data channel, encrypted).
// The public PeerJS meeting point only introduces them. Where two networks do not let their devices talk, everything
// goes through our own bridge (hector/puente), still in whole frames. Used by the app (enlace.html) and by the PC's page.
//   net = HRFNet('dir' | 'member', room, out)   net.link(key)  net.send(key, Uint8Array)  net.close(key)  net.stop()
//   out(event, key, value): ready | problem | alone (the director is not there) | open | data | shut | rate (bits a second worth sending) | key (send a key picture)
window.HRFNet = function (role, room, out) {
  const VIDEO = 3, PIECE = 16000, START = 1.2e6, LOW = 2.5e5, HIGH = 2.5e6, QUIET = 12000;
  const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }];
  const BRIDGE = window.HRF_BRIDGE ?? 'wss://hrf-puente.hectorromanfores.workers.dev/';
  const at = 'hrfg-' + room, lines = new Map(), wanted = new Set(), bridges = new Map();
  let peer = null, dead = false, timer = 0, misses = 0, fresh = 0;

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
      if (!(desk && desk.readyState === 1) && ![...bridges.values()].some(b => b.readyState === 1)) out('problem', '', e.type);
      if (['network', 'server-error', 'socket-error', 'socket-closed', 'unavailable-id', 'invalid-id'].includes(e.type)) { clearTimeout(timer); timer = setTimeout(again, 3000); }
    });
  }
  // The meeting point can fail while the pictures go on between the devices: lines in use are kept.
  function again() { if (dead) return; const direct = [...lines].filter(([, l]) => !l.piece); if (peer && !peer.destroyed && direct.some(([, l]) => l.open)) { timer = setTimeout(again, 5000); return; } if (peer) peer.destroy(); direct.forEach(([k, l]) => shut(k, l)); meet(); }

  // The network changed, or several calls in a row got no answer: the line with the meeting point may be dead
  // without anyone having said so. Lines that still carry pictures are kept.
  function renew() {
    if (dead || Date.now() - fresh < 4000) return; fresh = Date.now(); misses = 0;
    if ([...lines.values()].some(l => l.open && Date.now() - l.heard < 6000)) return;
    lines.forEach((l, k) => shut(k, l)); clearTimeout(timer); if (peer) peer.destroy(); meet();
    wanted.forEach(k => { crossed(k); cross(k); }); if (desk) desk.close();
  }
  addEventListener('online', () => setTimeout(renew, 500));

  function call(key) {
    if (dead || role === 'dir' || !wanted.has(key) || lines.has(key) || !peer || !peer.open) return;
    take(peer.connect(at, { reliable: true, serialization: 'raw', metadata: { k: key } }), key);
  }
  function take(conn, key) {
    const l = line(key, conn);
    const old = lines.get(key); if (old) shut(key, old);
    lines.set(key, l);
    conn.on('open', () => {
      if (lines.get(key) !== l) return;
      const c = conn.dataChannel; c.binaryType = 'arraybuffer'; c.onmessage = e => heard(l, e.data);
      crossed(key); begin(l, c);
    });
    // Both sides know of each other and yet no way between them works: someone's operator is in the way.
    const pc = conn.peerConnection; if (pc) pc.addEventListener('iceconnectionstatechange', () => { if (pc.iceConnectionState === 'failed' && !l.open && lines.get(key) === l) out('blocked', key); });
    conn.on('close', () => shut(key, l)); conn.on('error', () => shut(key, l));
  }
  function begin(l, dc) { misses = 0; l.dc = dc; l.open = true; l.heard = l.calm = Date.now(); out('open', l.key); out('rate', l.key, l.rate); }
  const line = (key, conn, extra) => ({ conn, key, open: false, parts: [], size: 0, skip: false, rate: START, slow: 0, calm: Date.now(), heard: Date.now(), born: Date.now(), ...extra });

  // ---- the bridge
  // The director waits on it all the time; whoever films calls there when three seconds were not enough to arrive directly.
  let desk = null, deskTimer = 0;
  function sit() {
    if (dead || !BRIDGE || role !== 'dir') return;
    const ws = desk = new WebSocket(BRIDGE + room + '?r=dir'); ws.binaryType = 'arraybuffer'; ws.heard = Date.now();
    ws.onopen = () => out('ready');
    ws.onmessage = e => {
      ws.heard = Date.now(); if (typeof e.data === 'string') return;
      const b = new Uint8Array(e.data), name = new TextDecoder().decode(b.subarray(1, 1 + b[0])), what = b[1 + b[0]], old = lines.get(name);
      if (what === 0) { if (old) shut(name, old); return; }
      if (what === 1 || !old) {
        if (old) shut(name, old);
        const id = b.slice(0, 1 + b[0]), post = m => { const o = new Uint8Array(id.length + m.length); o.set(id); o.set(m, id.length); ws.send(o); };
        const l = line(name, { close: () => { if (ws.readyState === 1) ws.send(id); } }, { piece: true }); lines.set(name, l);
        begin(l, { send: post, get bufferedAmount() { return ws.bufferedAmount; }, get readyState() { return ws.readyState === 1 ? 'open' : 'closed'; } });
      }
      if (what === 2) heard(lines.get(name), b.slice(2 + b[0]).buffer);
    };
    ws.onclose = () => { if (ws !== desk) return; for (const [k, l] of [...lines]) if (l.piece) shut(k, l); clearTimeout(deskTimer); if (!dead) deskTimer = setTimeout(sit, 2500); };
  }
  function crossed(key) { const b = bridges.get(key); if (b) { bridges.delete(key); b.onclose = null; b.close(); } }
  function cross(key) {
    if (dead || !BRIDGE || role === 'dir' || !wanted.has(key) || bridges.has(key) || (lines.get(key) || {}).open) return;
    const ws = new WebSocket(BRIDGE + room + '?r=member&k=' + encodeURIComponent(key)); ws.binaryType = 'arraybuffer'; ws.heard = Date.now(); bridges.set(key, ws);
    let l = null;
    ws.onmessage = e => {
      ws.heard = Date.now();
      if (e.data === 'nobody') { out('alone', key); if (l) { const x = l; l = null; if (lines.get(key) === x) { lines.delete(key); out('shut', key); } } return; }
      if (e.data === 'dir') {
        const old = lines.get(key); if (old && old.open && old !== l) return crossed(key);
        if (old) { lines.delete(key); if (old.open) out('shut', key); try { old.conn.close(); } catch (x) { /* it never opened */ } }
        l = line(key, { close: () => crossed(key) }, { piece: true }); lines.set(key, l);
        begin(l, { send: m => ws.send(m), get bufferedAmount() { return ws.bufferedAmount; }, get readyState() { return ws.readyState === 1 ? 'open' : 'closed'; } });
      } else if (typeof e.data !== 'string' && l) heard(l, e.data);
    };
    ws.onclose = () => { if (bridges.get(key) !== ws) return; bridges.delete(key); if (l && lines.get(key) === l) shut(key, l); if (wanted.has(key)) setTimeout(() => cross(key), 2500); };
  }
  // «ping» is answered by the bridge itself without waking anything up.
  const pulse = ws => { if (ws.readyState === 1) { if (Date.now() - ws.heard > 20000) ws.close(); else ws.send('ping'); } else if (ws.readyState === 0 && Date.now() - ws.heard > 12000) ws.close(); };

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
    if (b[0] === 3) {                                             // several whole frames in one message
      const v = new DataView(data); let n = 1;
      while (n + 4 <= b.length) { const size = v.getUint32(n), end = n + 4 + size; if (!size || end > b.length) break; out('data', l.key, b.slice(n + 4, end)); n = end; }
      return;
    }
    l.parts.push(b.subarray(1)); l.size += b.length - 1;
    if (l.size > 8e6) { shut(l.key, l); return; }
    if (b[0] === 0) return;
    const whole = new Uint8Array(l.size); let n = 0; for (const p of l.parts) { whole.set(p, n); n += p.length; }
    l.parts = []; l.size = 0; if (whole.length) out('data', l.key, whole);
  }
  // The bridge counts messages, not bytes: pictures wait up to a tenth of a second to travel together.
  function pack(l, body) {
    (l.pack = l.pack || []).push(body);
    if (body[0] !== VIDEO || l.pack.length >= 3) return unpack(l);
    if (!l.packTimer) l.packTimer = setTimeout(() => unpack(l), 100);
  }
  function unpack(l) {
    clearTimeout(l.packTimer); l.packTimer = 0; const all = l.pack || []; l.pack = []; if (!all.length || l.dc.readyState !== 'open') return;
    const m = new Uint8Array(all.reduce((n, b) => n + 4 + b.length, 1)), v = new DataView(m.buffer); let n = 1; m[0] = 3;
    for (const b of all) { v.setUint32(n, b.length); m.set(b, n + 4); n += 4 + b.length; }
    try { l.dc.send(m); } catch (e) { shut(l.key, l); }
  }
  function put(l, body) {
    if (l.piece) return pack(l, body);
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
      if (!l.open) { if (now - l.born > 15000) { shut(key, l); if (role === 'member' && ++misses >= 2) renew(); } continue; }
      if (now - l.heard > QUIET) { shut(key, l); continue; }
      if (l.dc.readyState === 'open' && l.dc.bufferedAmount < 40000) try { l.dc.send(new Uint8Array([2])); } catch (e) { shut(key, l); }
      if (l.rate < HIGH && now - l.calm > 8000) { l.calm = now; l.rate = Math.min(HIGH, l.rate * 1.25); out('rate', key, Math.round(l.rate)); }
    }
    if (desk) pulse(desk); bridges.forEach(pulse);
    wanted.forEach(k => { call(k); cross(k); });
  }, 3000);
  meet(); sit();
  return {
    link(key) { wanted.add(key); call(key); }, send, renew,
    close(key) { wanted.delete(key); crossed(key); const l = lines.get(key); if (l) shut(key, l); },
    stop() { dead = true; clearInterval(beat); clearTimeout(timer); clearTimeout(deskTimer); wanted.clear(); [...bridges.keys()].forEach(crossed); lines.forEach((l, k) => shut(k, l)); if (desk) { desk.onclose = null; desk.close(); } if (peer) peer.destroy(); }
  };
};
