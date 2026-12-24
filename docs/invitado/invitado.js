// A guest's camera without installing anything: shows it to the director over WebRTC and records here.
// Speaks the same status and orders as the HRF Director app (PhoneWire), as JSON over a data channel.
const $ = id => document.getElementById(id);
const room = (location.hash.slice(1).match(/^[a-z0-9]{16,40}$/) || [''])[0];
let stream = null, front = false, zoom = 1, torch = false, bias = 0, peer = null, data = null, call = null;
let recorder = null, parts = [], startedAt = 0, clip = null, wake = null, refused = false;

const track = () => stream && stream.getVideoTracks()[0];
const can = () => { try { return track().getCapabilities ? track().getCapabilities() : {}; } catch (e) { return {}; } };
const p2 = n => String(n).padStart(2, '0'), clock = s => p2(s / 60 | 0) + ':' + p2(s % 60);
const recording = () => !!recorder && recorder.state === 'recording';
const elapsed = () => recording() ? (Date.now() - startedAt) / 1000 | 0 : 0;

async function camera() {
  const want = { audio: { echoCancellation: false, noiseSuppression: false }, video: { facingMode: front ? 'user' : 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } };
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = await navigator.mediaDevices.getUserMedia(want);
  zoom = 1; torch = false; $('v').srcObject = stream;
  if (call && call.peerConnection) for (const s of call.peerConnection.getSenders()) {
    const t = stream.getTracks().find(t => s.track && t.kind === s.track.kind); if (t) s.replaceTrack(t);
  }
}
const apply = c => track().applyConstraints({ advanced: [c] }).catch(() => {});

function status() {
  const c = can(), set = track() ? track().getSettings() : {};
  const options = [{ key: 'front', label: 'Cámara', items: [['0', 'Trasera'], ['1', 'Delantera']], value: front ? '1' : '0', off: recording() }];
  if (c.torch) options.push({ key: 'torch', label: 'Linterna', items: [['0', 'No'], ['1', 'Sí']], value: torch ? '1' : '0', off: false });
  const max = c.zoom ? c.zoom.max : 1;
  return { recording: recording(), elapsed: elapsed(), zoom, lenses: [1, 2, 3, 5].filter(z => z <= max), bias, format: set.height ? Math.min(set.width, set.height) + 'p' : '', color: 'Normal', mode: 'video', options };
}
function tell() { if (data && data.open) data.send(JSON.stringify(status())); }

function order(o) {
  if (!o || typeof o !== 'object') return;
  if (o.refused) { refused = true; note('El director no ha aceptado', false); close(); return; }
  if ('wait' in o) { note(o.wait ? 'Esperando a que el director te acepte…' : 'El director te está viendo', !o.wait); return; }
  if (o.cmd === 'record' && !!o.on !== recording()) o.on ? record() : stop();
  else if (o.cmd === 'zoom' && +o.value) { zoom = +o.value; apply({ zoom }); }
  else if (o.cmd === 'message') message(String(o.text || '').slice(0, 120));
  else if (o.cmd === 'set' && o.key === 'front' && !recording() && (o.text === '1') !== front) { front = !front; camera().then(tell); }
  else if (o.cmd === 'set' && o.key === 'torch') { torch = o.text === '1'; apply({ torch }); }
  tell();
}
let mt; function message(t) { $('msg').textContent = t; $('msg').hidden = !t; clearTimeout(mt); mt = setTimeout(() => $('msg').hidden = true, 6000); if (navigator.vibrate) navigator.vibrate(200); }
function note(t, seen) { $('pill').textContent = (seen ? '👁 ' : '') + t; $('pill').hidden = false; }

function record() {
  if (clip && !confirm('El vídeo anterior no está guardado. ¿Grabar encima?')) return;
  const type = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  parts = []; clip = null; $('save').hidden = true;
  recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16e6 });
  recorder.ondataavailable = e => e.data.size && parts.push(e.data);
  recorder.onstop = () => { const kind = (type || 'video/mp4').split(';')[0]; clip = new File(parts, `HRF ${new Date(startedAt).toLocaleString('es-ES').replace(/[/:,]/g, '-')}.${kind.includes('mp4') ? 'mp4' : 'webm'}`, { type: kind }); parts = []; $('save').hidden = false; $('save').textContent = 'Guardar vídeo'; draw(); tell(); };
  recorder.start(1000); startedAt = Date.now(); draw(); tell();
}
function stop() { if (recording()) recorder.stop(); }
function draw() { $('rec').classList.toggle('on', recording()); $('clock').hidden = !recording(); $('clock').textContent = clock(elapsed()); $('flip').disabled = recording(); }

async function save() {
  if (!clip) return;
  try { if (navigator.canShare && navigator.canShare({ files: [clip] })) { await navigator.share({ files: [clip] }); clip = null; $('save').hidden = true; return; } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(clip); a.download = clip.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); clip = null; $('save').hidden = true;
}

function close() { if (call) call.close(); if (data) data.close(); call = data = null; }
let again; function retry() { clearTimeout(again); if (!refused) again = setTimeout(join, 2500); }
function join() {
  if (refused) return;
  if (!peer || peer.destroyed) {
    peer = new Peer({ config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] } });
    peer.on('open', join); peer.on('error', e => { note('Buscando al director…', false); if (e.type !== 'peer-unavailable') { peer.destroy(); peer = null; } retry(); });
    peer.on('disconnected', () => { if (peer && !peer.destroyed) peer.reconnect(); });
    return;
  }
  if (!peer.open || data && data.open) return;
  close(); note('Buscando al director…', false);
  const line = data = peer.connect('hrf-' + room, { reliable: true });
  line.on('open', () => { if (line !== data) return; call = peer.call('hrf-' + room, stream); tell(); });
  line.on('data', d => { try { order(JSON.parse(d)); } catch (e) { /* not ours */ } });
  line.on('close', () => { if (line === data) { close(); note('Buscando al director…', false); retry(); } });
}
$('go').onclick = async () => {
  $('err').textContent = '';
  if (!room) { $('err').textContent = 'El enlace está incompleto. Pide al director que te lo mande otra vez.'; return; }
  if (!navigator.mediaDevices || !window.MediaRecorder) { $('err').textContent = 'Ábrelo en Safari o en Chrome: toca los tres puntos o el icono de la brújula.'; return; }
  try { await camera(); } catch (e) { $('err').textContent = 'Falta el permiso de la cámara y el micrófono. Recarga la página y pulsa Permitir.'; return; }
  $('start').hidden = true; $('bar').hidden = false; join();
  const awake = async () => { try { wake = await navigator.wakeLock.request('screen'); } catch (e) { /* older phones */ } };
  awake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) awake(); });
};
$('rec').onclick = () => recording() ? stop() : record();
$('flip').onclick = () => { if (!recording()) { front = !front; camera().then(tell); } };
$('save').onclick = save;
setInterval(() => { draw(); tell(); }, 1000);
addEventListener('beforeunload', e => { if (recording() || clip) e.preventDefault(); });
