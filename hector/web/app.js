// Between the app and enlace.js. Bytes cross as base64.
const tell = o => webkit.messageHandlers.hrf.postMessage(o);
const b64 = u => { let s = ''; for (let n = 0; n < u.length; n += 32768) s += String.fromCharCode.apply(null, u.subarray(n, n + 32768)); return btoa(s); };
const raw = t => { const s = atob(t), u = new Uint8Array(s.length); for (let n = 0; n < s.length; n++) u[n] = s.charCodeAt(n); return u; };
const net = HRFNet(window.HRF_ROLE, window.HRF_ROOM, (e, k, v) => tell({ e, k: k || '', v: v instanceof Uint8Array ? b64(v) : v === undefined ? '' : String(v) }));
window.hrfSend = (k, t) => net.send(k, raw(t));
window.hrfLink = k => net.link(k);
window.hrfClose = k => net.close(k);
window.hrfRenew = () => net.renew();
window.hrfStop = () => net.stop();
