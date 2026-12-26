// The phone's end of the line with the PC (its other end is pc/linea.mjs): encrypted over the bridge, direct when it can be.
window.NubeLine = function (bridge, room, mark, on) {
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const te = new TextEncoder(), td = new TextDecoder(), S = crypto.subtle, waits = new Map(), takers = new Map();
  const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  let ws = null, dead = false, turn = 0, n = 0, kin, kout, outN = 0, inN = -1, seal = Promise.resolve(), open = Promise.resolve(), ready = false, heard = 0, pc = null, dc = null, timer = 0, tries = 0;
  const iv = c => { const v = new Uint8Array(12); new DataView(v.buffer).setBigUint64(4, BigInt(c)); return v; };
  const join = (...a) => { const o = new Uint8Array(a.reduce((x, y) => x + y.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

  async function call() {
    if (dead || ws) return; const mine = ++turn; ready = false; outN = 0; inN = -1; seal = open = Promise.resolve();
    const pair = await S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']), pub = new Uint8Array(await S.exportKey('raw', pair.publicKey));
    if (dead || mine !== turn || ws) return;
    const w = ws = new WebSocket(bridge + (typeof room === 'function' ? room() : room) + '?r=member&k=nube'); w.binaryType = 'arraybuffer'; heard = Date.now();
    w.onmessage = e => {
      heard = Date.now(); if (w !== ws) return;
      if (typeof e.data === 'string') { if (e.data === 'dir') w.send(join(new Uint8Array([1]), pub)); if (e.data === 'nobody') cut('off'); return; }
      const b = new Uint8Array(e.data);
      open = open.then(async () => {
        if (w !== ws) return;
        if (b[0] === 1 && !ready) {
          const theirs = b.slice(1), seen = b64(new Uint8Array(await S.digest('SHA-256', theirs)).slice(0, 16));
          if (seen !== mark) { on('wrong'); return stop(); }          // not the PC of the link
          const key = await S.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
          const base = await S.importKey('raw', await S.deriveBits({ name: 'ECDH', public: key }, pair.privateKey, 256), 'HKDF', false, ['deriveBits']);
          const k = new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: join(pub, theirs), info: te.encode('hrf-nube') }, base, 512));
          kout = await S.importKey('raw', k.slice(0, 32), 'AES-GCM', false, ['encrypt']); kin = await S.importKey('raw', k.slice(32), 'AES-GCM', false, ['decrypt']);
          ready = true; tries = 0; on('up'); return;
        }
        if (b[0] !== 2 || !ready) return;
        const c = Number(new DataView(b.buffer, b.byteOffset).getBigUint64(1)); if (c <= inN) return; inN = c;
        take(new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: iv(c) }, kin, b.subarray(9))));
      }).catch(() => { if (w === ws) w.close(); });
    };
    w.onclose = () => { if (w === ws) cut('down'); };
  }
  function cut(why) {
    const w = ws; ws = null; ready = false; if (w) { w.onclose = null; w.close(); } undirect();
    fail(); on(why); clearTimeout(timer); if (!dead) timer = setTimeout(call, why === 'off' ? 6000 : Math.min(15000, 1000 * 1.7 ** tries++));
  }
  function fail() { const w = [...waits.values()], t = [...takers.values()]; waits.clear(); takers.clear(); w.forEach(p => p.no({ cut: true })); t.forEach(f => f(null)); }
  function take(b) {
    if (b[0] === 10) { const v = new DataView(b.buffer, b.byteOffset), t = takers.get(v.getUint32(1)); if (t) t(b.subarray(13), v.getFloat64(5)); return; }
    if (b[0] !== 1) return; const m = JSON.parse(td.decode(b.subarray(1)));
    if (m.op === 'answer' && m.lane) { const x = more.get(m.lane); if (x && x.pc.signalingState === 'have-local-offer') x.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(() => unlane(m.lane)); return; }
    if (m.op === 'answer') { if (pc && pc.signalingState === 'have-local-offer') pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(undirect); return; }
    if (m.re !== undefined) { const p = waits.get(m.re); if (p) { waits.delete(m.re); m.no ? p.no(m) : p.yes(m); } return; }
    on('said', m);
  }
  const straight = () => !!dc && dc.readyState === 'open', more = new Map(), chan = way => way === 'dc' ? dc : (more.get(+way.slice(2)) || {}).dc;
  async function post(body, way) {
    if (way !== 'ws') { const c = chan(way); if (!c || c.readyState !== 'open') throw { cut: true }; c.send(body); return; }
    const w = ws; if (!ready) throw { cut: true };
    const c = outN++;
    const p = seal.then(async () => { const e = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv: iv(c) }, kout, body)); if (w !== ws || w.readyState !== 1) throw { cut: true }; const h = new Uint8Array(9); h[0] = 2; new DataView(h.buffer).setBigUint64(1, BigInt(c)); w.send(join(h, e)); });
    seal = p.catch(() => {}); return p;
  }
  function ask(o, way = best(), limit = 45000) {
    return new Promise((yes, no) => {
      const k = ++n, t = setTimeout(() => { if (waits.delete(k)) no({ cut: true }); }, limit), end = f => x => { clearTimeout(t); f(x); };
      waits.set(k, { yes: end(yes), no: end(no) });
      post(join(new Uint8Array([1]), te.encode(JSON.stringify({ ...o, n: k }))), way).catch(e => { if (waits.delete(k)) end(no)(e); });
    });
  }
  const best = () => straight() ? 'dc' : 'ws';
  const load = way => { if (way === 'ws') return ws ? ws.bufferedAmount : 0; const c = chan(way); return c ? c.bufferedAmount : 0; };
  /** More direct channels, only for sending files: each has a flow of its own, and together they carry more. */
  function lane(k) {
    if (more.has(k) || !straight()) return Promise.resolve(); const p = new RTCPeerConnection({ iceServers: ICE }), c = p.createDataChannel('nube'), x = { pc: p, dc: null }; c.binaryType = 'arraybuffer'; more.set(k, x);
    return new Promise(done => {
      const over = () => { if (more.get(k) === x) unlane(k); done(); }; c.onopen = () => { x.dc = c; done(); }; c.onclose = over; p.onconnectionstatechange = () => { if (p.connectionState === 'failed') over(); }; setTimeout(() => x.dc || over(), 9000);
      (async () => { await p.setLocalDescription(await p.createOffer()); await new Promise(r => { if (p.iceGatheringState === 'complete') r(); p.onicegatheringstatechange = () => p.iceGatheringState === 'complete' && r(); setTimeout(r, 1500); }); await post(join(new Uint8Array([1]), te.encode(JSON.stringify({ op: 'offer', lane: k, sdp: p.localDescription.sdp }))), best()); })().catch(over);
    });
  }
  function unlane(k) { for (const [n, x] of [...more]) if (k === undefined || n === k) { more.delete(n); try { x.pc.close(); } catch (e) { /* closed */ } } }
  const ways = () => straight() ? ['dc', ...[1, 2].filter(k => { const x = more.get(k); return x && x.dc && x.dc.readyState === 'open'; }).map(k => 'dc' + k)] : ['ws'];
  const widen = async () => { if (straight()) await Promise.all([lane(1), lane(2)]); return ways(); };
  /** Whether both ends are in the same house: the other end is seen by its address inside the network. */
  async function home() { if (!pc || !straight()) return false; try { const s = await pc.getStats(), all = new Map(); s.forEach(x => all.set(x.id, x)); let y = false; all.forEach(x => { if (x.type === 'candidate-pair' && (x.selected || (x.nominated && x.state === 'succeeded'))) { const a = all.get(x.localCandidateId), b = all.get(x.remoteCandidateId); if (a && b && b.candidateType === 'host' && a.candidateType !== 'srflx') y = true; } }); return y; } catch (e) { return false; } }

  // Tried once the PC knows who this is, and again whenever it is lost: without it everything goes the long way round.
  let known = false, again = 0, missed = 0, last = '';
  const retry = () => { clearTimeout(again); if (!known || dead || straight()) return; again = setTimeout(() => { if (ready && document.visibilityState === 'visible') direct(); else retry(); }, [1500, 5000, 15000, 40000][Math.min(3, missed)]); };
  /** Waits a little for the direct way, trying now. */
  async function reach(ms) { const t = Date.now(); missed = 0; while (!straight() && Date.now() - t < ms) { if (ready) direct(); await new Promise(r => setTimeout(r, 100)); } return straight(); }
  async function direct() {
    known = true; if (straight() || pc || !window.RTCPeerConnection || window.NUBE_BRIDGE_ONLY) return;
    const p = pc = new RTCPeerConnection({ iceServers: ICE }), c = p.createDataChannel('nube'); c.binaryType = 'arraybuffer';
    const over = () => { if (p !== pc) return; const was = !!dc; last = (was ? 'cortado ' : 'no llega ') + p.iceConnectionState; if (!was) missed++; undirect(); if (was) { fail(); on('way'); } retry(); };
    c.onopen = () => { if (p === pc) { dc = c; missed = 0; on('way'); } }; c.onmessage = e => { heard = Date.now(); if (p === pc) take(new Uint8Array(e.data)); };
    c.onclose = over; p.onconnectionstatechange = () => { if (p.connectionState === 'failed') over(); };
    try {
      await p.setLocalDescription(await p.createOffer());
      await new Promise(r => { if (p.iceGatheringState === 'complete') r(); p.onicegatheringstatechange = () => p.iceGatheringState === 'complete' && r(); setTimeout(r, 2500); });
      if (p === pc) await post(join(new Uint8Array([1]), te.encode(JSON.stringify({ op: 'offer', sdp: p.localDescription.sdp }))), 'ws');
    } catch (e) { if (p === pc) over(); }
    setTimeout(() => { if (p === pc && !dc) over(); }, 12000);
  }
  function undirect() { unlane(); const p = pc; pc = dc = null; if (p) try { p.close(); } catch (e) { /* closed */ } }
  function stop() { dead = true; clearInterval(beat); clearTimeout(timer); undirect(); const w = ws; ws = null; if (w) { w.onclose = null; w.close(); } }
  const beat = setInterval(() => { if (!ws) return; if (Date.now() - heard > 40000) return cut('down'); if (ws.readyState === 1) ws.send('ping'); }, 12000);
  const back = () => { clearTimeout(timer); call(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible' || dead) return; if (!ws) back(); else if (Date.now() - heard > 25000) { cut('down'); back(); } });
  addEventListener('online', () => { if (!dead) { cut('down'); back(); } });
  call();
  return { ask, direct, reach, undirect, get last() { return last; }, widen, unlane, ways, home, stop, best, straight, load, takers, tell: (o, way) => post(join(new Uint8Array([1]), te.encode(JSON.stringify(o))), way).catch(() => {}), piece(id, at, bytes, way) { const h = new Uint8Array(13), v = new DataView(h.buffer); h[0] = 10; v.setUint32(1, id); v.setFloat64(5, at); return post(join(h, bytes), way); }, get ready() { return ready; } };
};
