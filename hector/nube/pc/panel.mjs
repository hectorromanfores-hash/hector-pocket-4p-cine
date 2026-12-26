// The program on the PC: keeps the cloud open and shows its own page, only on this computer.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Cloud, VERSION } from './nube.mjs';
import { Brain } from './cerebro.mjs';
import { Phone } from './movil.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), win = process.platform === 'win32';
const home = process.env.NUBE_HOME || path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'HRF Nube'), PORT = Number(process.env.NUBE_PORT || 47800), quiet = process.argv.includes('--callado');
const lnk = win ? path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'HRF Nube.lnk') : path.join(home, 'arranque');
fs.mkdirSync(home, { recursive: true });
const book = path.join(home, 'registro.txt'); try { if (fs.statSync(book).size > 2e6) fs.renameSync(book, book + '.viejo'); } catch { /* first time */ }
const write = (...a) => { try { fs.appendFileSync(book, new Date().toISOString() + ' ' + a.map(String).join(' ') + '\n'); } catch { /* disk full */ } };
if (win) { console.log = write; console.error = write; }
process.on('uncaughtException', e => { write('fallo', e.stack); }); process.on('unhandledRejection', e => write('fallo', e?.stack || e));

const ps = (script, env = {}) => spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, ...env } }).on('error', e => write('powershell', e.message));
const browse = url => { if (win) spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true, detached: true, stdio: 'ignore' }).unref(); };
let holder = null;
/** The PC does not go to sleep while something is coming in or going out. */
function awake(on) {
  if (!win) return;
  if (on && !holder) holder = ps("$k = Add-Type -Name P -Namespace W -PassThru -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'; $k::SetThreadExecutionState([uint32]'0x80000001') | Out-Null; [Console]::In.ReadLine() | Out-Null");
  else if (!on && holder) { holder.stdin.end('\n'); holder = null; }
}
function notify(title, text) { if (win) ps("Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $n = New-Object System.Windows.Forms.NotifyIcon; $n.Icon = [System.Drawing.SystemIcons]::Information; $n.Visible = $true; $n.ShowBalloonTip(8000, $env:NUBE_A, $env:NUBE_B, 'Info'); Start-Sleep 9; $n.Dispose()", { NUBE_A: title, NUBE_B: text }); }
const startsAlone = () => fs.existsSync(lnk);
function autostart(on) {
  if (!on) { try { fs.unlinkSync(lnk); } catch { /* it was not there */ } return Promise.resolve(); }
  if (!win) { fs.writeFileSync(lnk, ''); return Promise.resolve(); }
  return new Promise(r => ps("$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:NUBE_L); $s.TargetPath = \"$env:SystemRoot\\System32\\wscript.exe\"; $s.Arguments = '\"' + $env:NUBE_V + '\" --callado'; $s.WorkingDirectory = $env:NUBE_D; $s.Save()", { NUBE_L: lnk, NUBE_V: path.join(here, 'abrir.vbs'), NUBE_D: here }).on('close', r));
}

const cache = process.env.NUBE_CACHE || (win ? path.join(process.env.LOCALAPPDATA || home, 'HRF Nube') : path.join(home, 'cache')), brain = new Brain({ dir: path.join(cache, 'asistente'), say: t => cloud.say(t) });
/** DaVinci, and anything else that has the graphics card working, goes first. */
let looked = 0, taken = false;
async function busy() {
  if (!win) return false; if (phone.on) { why = 'Copiando las fotos del iPhone'; return true; } if (Date.now() - looked < 15000) return taken; looked = Date.now();
  const out = (f, a) => new Promise(r => execFile(f, a, { windowsHide: true, timeout: 8000 }, (e, t) => r(e ? '' : t)));
  const resolve = /Resolve\.exe/i.test(await out('tasklist.exe', ['/FI', 'IMAGENAME eq Resolve.exe', '/NH'])), room = Number((await out('nvidia-smi.exe', ['--query-gpu=memory.free', '--format=csv,noheader,nounits'])).trim().split('\n')[0]) || 0;
  taken = resolve || (room > 0 && room < (brain.proc || brain.looker?.proc ? 1500 : 8500)); why = resolve ? 'DaVinci está abierto' : taken ? 'La gráfica está ocupada' : ''; return taken;
}
let why = '';
// Free the card a few minutes after the last question, or at once when DaVinci opens and nobody is asking.
setInterval(async () => { for (const b of [brain, brain.looker]) if (b?.proc && Date.now() - b.used > (await busy() ? 60e3 : 300e3)) b.sleep(); }, 20000);
const cloud = new Cloud({ home, cache, brain, busy, notify, awake, ...(process.env.NUBE_BRIDGE ? { bridge: process.env.NUBE_BRIDGE } : {}) });
const phone = new Phone({ here, cache, say: t => cloud.say(t) });
const key = crypto.randomBytes(18).toString('base64url'), url = `http://127.0.0.1:${PORT}/`;
const FILES = { '/': ['panel.html', 'text/html; charset=utf-8'], '/panel.js': ['panel.js', 'text/javascript'], '/qrcode.js': ['qrcode.js', 'text/javascript'], '/icono.png': ['icono.png', 'image/png'] };
const server = http.createServer(async (q, a) => {
  // Only this computer, and only its own page: other web pages open here cannot give orders.
  const host = q.headers.host === `127.0.0.1:${PORT}`, u = new URL(q.url, url), head = { 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'" };
  const say = (n, o) => { a.writeHead(n, { ...head, 'Content-Type': 'application/json' }); a.end(JSON.stringify(o)); };
  if (!host) return say(403, {});
  // From another start of this same program (a web page cannot send this heading): show the page, or give way to a newer one.
  if (q.method === 'GET' && u.pathname === '/abrir') { if (!q.headers['x-hrf']) return say(403, {}); const v = q.headers['x-hrf']; if (v !== VERSION && cloud.hub) { say(200, { out: true }); await cloud.stop(); return setTimeout(() => process.exit(0), 200); } if (!q.headers['x-quiet']) browse(url); return say(200, { ok: 'hrf-nube' }); }
  if (q.method === 'GET' && FILES[u.pathname]) { const [f, t] = FILES[u.pathname]; a.writeHead(200, { ...head, 'Content-Type': t }); return a.end(u.pathname === '/' ? fs.readFileSync(path.join(here, f), 'utf8').replace('%KEY%', key) : fs.readFileSync(path.join(here, f))); }
  if (q.method !== 'POST' || u.pathname !== '/api' || q.headers['x-nube'] !== key) return say(404, {});
  let t = ''; for await (const c of q) { t += c; if (t.length > 1e5) return say(413, {}); }
  try {
    const m = JSON.parse(t); let extra = {};
    if (m.op === 'root') { const p = String(m.path || '').trim(); if (!path.isAbsolute(p) || path.parse(p).root === path.resolve(p)) throw new Error('Escribe la carpeta entera, por ejemplo F:\\nube'); if (!fs.existsSync(path.parse(p).root)) throw new Error('No encuentro el disco ' + path.parse(p).root); await cloud.open(p); }
    if (m.op === 'invite') extra = await cloud.invite(cloud.data.users.some(x => x.role === 'dueño') ? m.role : 'dueño', !!m.sure);
    if (m.op === 'answer') await cloud.answer(m.id, !!m.yes);
    if (m.op === 'kick') await cloud.kick(m.id);
    if (m.op === 'role' && m.role !== 'dueño') await cloud.role(m.id, m.role);
    if (m.op === 'auto') await autostart(!!m.on);
    if (m.op === 'folder' && cloud.disk && win) spawn('explorer.exe', [cloud.disk.real], { detached: true, stdio: 'ignore' }).unref();
    if (m.op === 'quit') { say(200, { bye: true }); await cloud.stop(); return setTimeout(() => process.exit(0), 300); }
    let free = 0; if (cloud.disk) free = await cloud.disk.free().catch(() => 0);
    say(200, { ...extra, version: VERSION, root: cloud.data.root, trouble: cloud.trouble || '', on: cloud.hub.on, free, people: cloud.people(), asks: cloud.asks(), log: cloud.log.slice(0, 30), brain: { ...brain.state, ready: brain.can, why, ...(cloud.eye ? cloud.eye.progress() : {}) }, auto: startsAlone(), now: [...cloud.puts.values()].map(x => ({ user: x.user, name: x.put.name, got: x.put.sure, size: x.put.size })) });
  } catch (e) { say(200, { no: e.code ? 'No se puede usar esa carpeta.' : e.message }); }
});
let tries = 0;
server.on('error', e => {
  if (e.code !== 'EADDRINUSE') { write(e.message); process.exit(1); }
  // It is already working: show its page, or take its place if it is another version.
  http.get(url + 'abrir', { headers: { 'x-hrf': VERSION, ...(quiet ? { 'x-quiet': '1' } : {}) } }, r => { let t = ''; r.on('data', d => { t += d; }); r.on('end', () => { if (t.includes('"out"') && tries++ < 5) setTimeout(listen, 1500); else process.exit(0); }); }).on('error', () => { if (tries++ < 5) setTimeout(listen, 1500); else process.exit(1); });
});
const listen = () => server.listen(PORT, '127.0.0.1');
server.on('listening', async () => { await cloud.start(); write('abierta', VERSION, 'encendido el PC hace', Math.round(os.uptime() / 60), 'min'); brain.prepare().catch(e => write('preparar', e.message)); const w = setInterval(() => { if (brain.can) { clearInterval(w); check(); } }, 2000); Promise.resolve().catch(e => write('preparar', e.message)); setInterval(report, 60000); setTimeout(report, 5000); freshen(); if (win) phone.start(); for (const x of ['compara', 'compara.json']) fs.rmSync(path.join(here, x), { recursive: true, force: true }); if (!quiet) browse(url); });
/** How it is going, in a file beside the program: times and failures, nothing of what people keep. */
function report() {
  let last = ''; try { last = fs.readFileSync(book, 'utf8').split('\n').slice(-25).join('\n'); } catch { /* nothing yet */ }
  const p = cloud.eye ? cloud.eye.progress() : {}; delete p.now; const t = cloud.eye?.times || [];
  try { fs.writeFileSync(path.join(here, 'estado.txt'), [`version ${VERSION}`, new Date().toString(), `asistente ${JSON.stringify(brain.state)} listo ${brain.can} mira ${brain.looker ? 'la nueva' : 'la de siempre'} voz ${!!brain.voice} habla ${brain.voices.length}`, `tiempos ${JSON.stringify(brain.stats)} aprender ${t.length ? Math.round(t.reduce((a, b) => a + b, 0) / t.length) : 0} ms`, `cosas ${JSON.stringify(p)} nvenc ${cloud.eye?.nv}`, `ocupado ${why || 'no'}`, `velocidad ${JSON.stringify(cloud.speeds || [])}`, '', last.replace(/«[^»]*»/g, '«…»')].join('\n')); } catch { /* read only */ }
}
/** Once, when everything has arrived: that it hears, sees and answers for real. */
async function check() {
  const mark = path.join(cache, 'probado-' + VERSION); if (!brain.ready || fs.existsSync(mark)) return; const out = []; const go = async (n, f) => { const t = Date.now(); try { out.push(`${n}: ${JSON.stringify(await f()).slice(0, 300)} (${Date.now() - t} ms)`); } catch (e) { out.push(`${n}: FALLO ${e.message.slice(0, 300)}`); } };
  await go('oye', async () => brain.hear(fs.readFileSync(path.join(brain.voice, 'test_wavs', 'es.wav')))); await go('habla', async () => { for (let i = 0; i < 120 && !brain.voices.length; i++) await new Promise(r => setTimeout(r, 1000)); const b = await brain.speak('He encontrado tres fotos en la playa. ¿Es alguna de estas?'); return { voces: brain.voices.length, bytes: b.length, seOye: await brain.hear(b) }; }); await go('ve', async () => brain.describe({ tipo: 'foto', nombre: 'icono.png', texto: '' }, await (await import('./ojo.mjs')).run(brain.tools.ffmpeg, ['-v', 'error', '-i', path.join(here, 'icono.png'), '-f', 'mjpeg', '-'])));
  await go('sitio', async () => (await import('./gente.mjs')).place(40.3589, 0.4085));
  await go('caras', async () => cloud.eye.faces.who([await cloud.eye.points(['-i', path.join(here, 'icono.png'), '-vf', 'scale=640:640'])], []));
  await go('pdf', async () => { const { firstPage } = await import('./ojo.mjs'); const p = await firstPage(Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')); if (!p) throw new Error('no se dibuja'); return [p.w, p.h]; });
  await go('carpeta', async () => (await import('./busca.mjs')).whither('En Compartida, una carpeta nueva que se llame Fin de año', ['Compartida', 'Ana'], 'Ana'));
  // Made-up sentences, to see that it takes them as a person would.
  for (const s of ['Busco una foto en la playa del verano pasado donde salía yo solo', 'Enséñame un vídeo, pero no me acuerdo de la fecha', 'Enséñame todas las fotos o vídeos que tengo', 'Quiero ver todas mis fotos', 'Estoy buscando un archivo, una instancia que envié al ayuntamiento, pero no me acuerdo la fecha', 'Una foto donde estaba yo en la montaña con más gente, no sé el año', 'Los vídeos de esta semana', 'La cabalgata de Papá Noel', 'Fotos en Peñíscola en agosto de 2020', 'El vídeo donde felicito el año', 'Una foto donde salimos esa persona, esa persona y yo en la playa']) await go(s, async () => { const m = await cloud.finder.read({ f: { tipo: '', desde: '', hasta: '', conceptos: [], personas: '' }, said: [], shown: [] }, s); return [m.accion, ...Object.values(m.filtro), cloud.finder.find(m.filtro, null).list.length]; }); write('prueba\n  ' + out.join('\n  ')); if (!out.some(x => x.includes('FALLO'))) fs.writeFileSync(mark, ''); report();
}
/** A newer program was left in this folder: it starts and this one gives way, when nobody is in the middle of something. */
function freshen() {
  if (!win) return; const f = path.join(here, 'panel.mjs'), was = fs.statSync(f).mtimeMs; let seen = 0;
  setInterval(() => { let t = was; try { t = fs.statSync(f).mtimeMs; } catch { return; } if (t === was) return; if (t !== seen) { seen = t; return; } if (cloud.puts.size || cloud.slow.size) return; seen = 0; write('hay una versión nueva'); spawn('wscript.exe', [path.join(here, 'abrir.vbs'), '--callado'], { detached: true, stdio: 'ignore' }).unref(); }, 30000);
}
listen();
