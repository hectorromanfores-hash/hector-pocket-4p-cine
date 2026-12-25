// Faces, in a process of its own so that nothing else waits. It is given the marks of the people who asked to be
// recognised and answers only which of THEM are in a picture. What it works out about anybody else is dropped at once.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as wasm from '@tensorflow/tfjs-backend-wasm';
import * as faceapi from '@vladmandic/face-api/dist/face-api.node-wasm.js';
const api = faceapi.default || faceapi, here = path.dirname(fileURLToPath(import.meta.url));
const LIKE = 0.48;                                 // farther than this is somebody else
let ready = null;
const start = () => ready ||= (async () => {
  api.tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT', false); wasm.setWasmPaths(here + path.sep); await api.tf.setBackend('wasm'); await api.tf.ready();
  const m = here; await Promise.all([api.nets.ssdMobilenetv1.loadFromDisk(m), api.nets.faceLandmark68Net.loadFromDisk(m), api.nets.faceRecognitionNet.loadFromDisk(m)]);
})();
async function faces(w, h, rgb, sure = 0.5) {
  await start(); const t = api.tf.tensor3d(new Uint8Array(rgb), [h, w, 3], 'int32');
  try { const l = (await api.detectAllFaces(t, new api.SsdMobilenetv1Options({ minConfidence: sure, maxResults: 40 })).withFaceLandmarks().withFaceDescriptors()).map(f => ({ box: f.detection.box, score: f.detection.score, mark: Array.from(f.descriptor) })).sort((a, b) => b.score - a.score); return l.filter((f, i) => !l.slice(0, i).some(g => over(f.box, g.box) > 0.4)); } finally { t.dispose(); }
}
// The same face found twice counts once.
const over = (a, b) => { const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y); return w > 0 && h > 0 ? w * h / Math.min(a.width * a.height, b.width * b.height) : 0; };
const far = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += (a[i] - b[i]) ** 2; return Math.sqrt(n); };
process.on('message', async m => {
  try {
    if (m.op === 'marca') { const f = (await faces(m.w, m.h, Buffer.from(m.rgb, 'base64'), 0.7)).filter(x => x.box.width > m.w * 0.12); process.send({ n: m.n, faces: f.length, mark: f.length === 1 ? f[0].mark : null }); return; }
    if (m.op === 'quien') {
      const who = new Map(); let most = 0; for (const p of m.pics) { const l = await faces(p.w, p.h, Buffer.from(p.rgb, 'base64')); most = Math.max(most, l.length); for (const f of l) {
        if (f.box.width < 36) continue; let best = null; for (const u of m.people) { const d = u.marks.map(x => far(x, f.mark)).sort((a, b) => a - b), k = (d[0] + (d[1] ?? d[0])) / 2; if (k < LIKE && (!best || k < best.k)) best = { id: u.id, k }; }
        if (best) who.set(best.id, Math.min(best.k, who.get(best.id) ?? 9));
      } }
      process.send({ n: m.n, who: [...who.keys()], seen: most });
    }
  } catch (e) { process.send({ n: m.n, bad: e.message }); }
});
process.on('disconnect', () => process.exit(0));
export { faces, far };
