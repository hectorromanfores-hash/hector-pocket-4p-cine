// The program on the PC: keeps the cloud open and shows its own page, only on this computer.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Cloud, VERSION } from './nube.mjs';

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

const cloud = new Cloud({ home, notify, awake, ...(process.env.NUBE_BRIDGE ? { bridge: process.env.NUBE_BRIDGE } : {}) });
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
    say(200, { ...extra, version: VERSION, root: cloud.data.root, trouble: cloud.trouble || '', on: cloud.hub.on, free, people: cloud.people(), asks: cloud.asks(), log: cloud.log.slice(0, 30), auto: startsAlone(), now: [...cloud.puts.values()].map(x => ({ user: x.user, name: x.put.name, got: x.put.sure, size: x.put.size })) });
  } catch (e) { say(200, { no: e.code ? 'No se puede usar esa carpeta.' : e.message }); }
});
let tries = 0;
server.on('error', e => {
  if (e.code !== 'EADDRINUSE') { write(e.message); process.exit(1); }
  // It is already working: show its page, or take its place if it is another version.
  http.get(url + 'abrir', { headers: { 'x-hrf': VERSION, ...(quiet ? { 'x-quiet': '1' } : {}) } }, r => { let t = ''; r.on('data', d => { t += d; }); r.on('end', () => { if (t.includes('"out"') && tries++ < 5) setTimeout(listen, 1500); else process.exit(0); }); }).on('error', () => { if (tries++ < 5) setTimeout(listen, 1500); else process.exit(1); });
});
const listen = () => server.listen(PORT, '127.0.0.1');
server.on('listening', async () => { await cloud.start(); write('abierta', VERSION); if (!quiet) browse(url); });
listen();
