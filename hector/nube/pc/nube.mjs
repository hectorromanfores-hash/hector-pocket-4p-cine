// HRF Nube on the PC: who may come in, and what each one may do.
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { Hub, guestRooms, json, piece, mark, newKey, read } from './linea.mjs';
import { Disk, Fail, clean } from './disco.mjs';
import { Eye, kindOf, stem, still, brief } from './ojo.mjs';
import { Finder, whither } from './busca.mjs';
import { Faces, far, place } from './gente.mjs';
import { Days } from './dias.mjs';
import { newPush, pushKey, subOf, push } from './avisos.mjs';

const scrypt = promisify(crypto.scrypt);
const code = n => { const a = 'abcdefghijkmnpqrstuvwxyz23456789'; return [...crypto.randomBytes(n)].map(b => a[b % 32]).join(''); };
const sha = t => crypto.createHash('sha256').update(String(t)).digest('base64url');
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const text = (t, n = 60) => String(t ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
export const PAGE = process.env.NUBE_PAGE || 'https://hectorromanfores-hash.github.io/hector-pocket-4p-cine/nube/';
export const VERSION = '1.4.28';
/** Everybody's folder. */
const SHARED = 'Compartida';
/** Through the bridge only what is reasonable; bigger things need the direct way. */
/** A guest: a code for some hours, without name or password. Only looks, and only at what is everybody's. */
/** In a folder: the photo says which film is its own, and the film is not in the list. */
const pairs = l => { const by = new Map(), off = new Set(); for (const i of l) if (!i.d && still(i.n)) { const k = stem(i.n).toLowerCase(); if (!by.has(k) || /\.hei[cf]$/i.test(i.n)) by.set(k, i); } for (const i of l) if (!i.d && /\.mov$/i.test(i.n) && brief(i.l || 0, i.s)) { const o = by.get(stem(i.n).toLowerCase()); if (o && !o.v) { o.v = i.n; o.vs = i.s; off.add(i); } } return l.filter(i => !off.has(i)); };
const GUEST = '*', GUEST_MAY = new Set(['ls', 'mini', 'ver', 'get', 'quit', 'todo']);
const BY_BRIDGE = 4e9, TRIES = 5, LOCK = 15 * 60e3;

export class Cloud {
  constructor({ home, cache = home, brain = null, busy, bridge = 'wss://hrf-puente.hectorromanfores.workers.dev/', notify = () => {}, awake = () => {} }) {
    Object.assign(this, { cache, brain, busy }); this.home = home; this.bridge = bridge; this.notify = (a, b) => { notify(a, b); this.boss(b); }; this.awake = awake; this.file = path.join(home, 'datos.json'); this.puts = new Map(); this.log = []; this.pending = new Map(); this.fails = new Map(); this.slow = new Map(); this.passes = new Map();
  }
  async start() {
    await fsp.mkdir(this.home, { recursive: true });
    let raw = null; try { raw = await fsp.readFile(this.file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    this.data = raw ? JSON.parse(raw) : { room: code(24), key: newKey(), root: '', users: [], invites: [] };
    if (!this.data.push) this.data.push = newPush(); for (const p of this.data.passes || []) if (p.until > Date.now()) this.passes.set(p.k, { device: p.device, until: p.until });
    await this.save();
    if (this.data.root) await this.open(this.data.root).catch(e => { this.trouble = 'No encuentro el disco: ' + this.data.root; });
    this.sits = room => new Hub({ bridge: this.bridge, room, key: this.data.key, take: (l, b) => this.take(l, b), left: l => this.left(l), changed: () => this.changed?.(), lines: this.hub?.lines });
    this.hub = this.sits(this.data.room); this.rooms();
    this.watch = setInterval(() => { this.sweep(); this.tidy(); if (!this.disk && this.data.root) this.open(this.data.root).catch(() => {}); }, 30000);
  }
  async stop() { clearInterval(this.watch); this.eye?.stop(); this.faces?.stop(); this.brain?.sleep(); this.brain?.looker?.sleep(); this.halls?.forEach(h => h.stop()); this.hub?.stop(); for (const p of this.puts.values()) await p.put.stop(); }
  save() { return this.saving = (this.saving || Promise.resolve()).then(async () => { const t = this.file + '.nuevo'; await fsp.writeFile(t, JSON.stringify(this.data, null, 1), { mode: 0o600 }); await fsp.rename(t, this.file); }); }
  async open(root) { const d = new Disk(root); await d.ready(); this.disk = d; if (this.brain) { this.eye?.stop(); this.brain.root = () => d.real; this.eye = new Eye({ disk: d, home: this.home, cache: this.cache, tools: this.brain.tools, brain: this.brain, busy: this.busy, faces: this.faces ||= new Faces(), people: () => this.known() }); this.days ||= new Days(this, SHARED); this.eye.onseen = c => this.days.seen(c).catch(e => console.error('día', e.message)); this.finder = new Finder(this.eye, this.brain, () => this.data.users); this.eye.start(); } this.trouble = ''; if (this.data.root !== d.root) { this.data.root = d.root; await this.save(); } await fsp.mkdir(path.join(d.real, SHARED), { recursive: true }); for (const u of this.data.users) if (u.folder) await fsp.mkdir(path.join(d.real, u.folder), { recursive: true }); }
  /** Who already came in stays in, also when this program starts again: only a mark of the key is kept, never the key. */
  keepPasses() { this.data.passes = [...this.passes].filter(([, p]) => p.until > Date.now()).slice(-300).map(([k, p]) => ({ k, ...p })); return this.save(); }
  /** To the owner's phones, even with the app closed. */
  async boss(text, only) {
    for (const u of this.data?.users || []) if (u.role === 'dueño') for (const d of u.devices) if (d.push && d.ok && (!only || d.id === only)) try { if (await push(this.data.push, d.push, { title: 'HRF Nube', body: text }, PAGE) === null) { delete d.push; await this.save(); } else if (only) return true; } catch (e) { console.error('aviso', e.message.replace(/https?:\S+/g, '')); }
    return false;
  }
  say(t) { this.log.unshift({ at: Date.now(), t }); this.log.length = Math.min(this.log.length, 200); this.changed?.(); }
  get link() { return `${PAGE}#${this.data.room}.${mark(this.hub.pub)}`; }
  user(id) {
    if (String(id || '')[0] !== GUEST) return this.data.users.find(u => u.id === id);
    const [who, k] = id.split('/'), v = (this.data.visits || []).find(x => x.id === who), until = v?.in?.[k]; return until > Date.now() ? { id, name: 'Invitado', role: 'invitado', folder: SHARED, devices: [], guest: until } : undefined;
  }

  // ---- guests
  /** An invitation lets people in for some hours, and each one looks for that long from the moment of coming in. */
  ending(v) { return Math.max(v.until, ...Object.values(v.in || {})); }
  /** Their rooms are open only while there is an invitation. */
  rooms() {
    const any = (this.data.visits || []).some(v => this.ending(v) > Date.now()); if (any && !this.halls) this.halls = guestRooms(this.data.room).map(this.sits);
    if (!any && this.halls) { const h = this.halls; this.halls = null; setTimeout(() => h.forEach(x => x.stop()), 800); }
  }
  async visit(hours) {
    if (!this.disk) throw new Fail('Primero elige la carpeta en el PC.'); const h = [1, 2, 4, 12, 24].includes(Number(hours)) ? Number(hours) : 2, c = code(16), until = Date.now() + h * 3600e3;
    this.data.visits = (this.data.visits || []).filter(v => this.ending(v) > Date.now()).slice(-9); this.data.visits.push({ id: GUEST + code(10), h: sha(c), hours: h, until, in: {} }); await this.save(); this.rooms(); this.say(`Invitación para ver Compartida: ${h === 1 ? '1 hora' : h + ' horas'} para cada uno`);
    return { link: `${this.link}.v-${c}`, until, hours: h };
  }
  /** The time is counted here, never on the phone, which only says who it is: coming back does not begin it again. */
  async look(m, l) {
    const v = (this.data.visits || []).find(x => same(x.h, sha(m.code))), now = Date.now(), out = { out: true, ended: true }; if (!v) return out;
    const k = sha(m.key ? text(m.key, 64) : code(20)).slice(0, 16), all = v.in ||= {};
    if (!Object.hasOwn(all, k)) { if (v.until <= now || Object.keys(all).length >= 300) return out; all[k] = now + (v.hours || 2) * 3600e3; await this.save(); }
    if (all[k] <= now) return out;
    const id = v.id + '/' + k; if (l.state.user !== id) { this.left(l); l.state = { user: id, device: GUEST + code(10) }; } return this.me(this.user(id));
  }
  async endVisits() { this.data.visits = []; await this.save(); this.sweep(); this.say('Se ha cerrado el acceso de los invitados'); }
  /** Whoever is still inside when the time is over goes out, also in the middle of a video. */
  sweep() { for (const l of this.hub?.lines.values() || []) if (String(l.state.user || '')[0] === GUEST && !this.user(l.state.user)) { l.send(json({ op: 'out', ended: true, why: 'La invitación ha terminado.' })); this.left(l); l.state = {}; setTimeout(() => { l.drop(); l.unlane(); }, 400); } if (this.hub) this.rooms(); }

  // ---- people
  /** `sure`: shown in person, so whoever uses it comes in at once. */
  async invite(role, sure) {
    if (!['dueño', 'acceso', 'equipo'].includes(role)) throw new Fail('Falta elegir qué puede hacer.');
    if (!this.disk) throw new Fail('Primero elige la carpeta en el PC.');
    const c = code(16), until = Date.now() + (sure ? 10 * 60e3 : 48 * 3600e3);
    this.data.invites = this.data.invites.filter(i => i.until > Date.now()).slice(-30); this.data.invites.push({ h: sha(c), role, sure, until }); await this.save();
    return { link: `${this.link}.${c}`, until };
  }
  async join(m, l) {
    this.guard('invite');
    const i = this.data.invites.find(x => x.until > Date.now() && same(x.h, sha(m.code)));
    if (!i) { this.miss('invite'); throw new Fail('Este código ya se ha usado o ha caducado. Pide otro.'); }
    const name = clean(text(m.name, 40)), pass = String(m.pass ?? '');
    if (pass.length < 8) throw new Fail('La contraseña tiene que tener 8 letras o números como mínimo.');
    if (name.toLowerCase() === SHARED.toLowerCase() || this.data.users.some(u => u.name.toLowerCase() === name.toLowerCase())) throw new Fail('Ya hay alguien con ese nombre. Pon otro, por ejemplo con tu apellido.');
    this.data.invites = this.data.invites.filter(x => x !== i);
    const salt = crypto.randomBytes(16).toString('base64url'), u = { id: code(10), name, role: i.role, folder: name, salt, hash: (await scrypt(pass, salt, 32)).toString('base64url'), devices: [] };
    if (this.data.users.some(x => x.name.toLowerCase() === name.toLowerCase())) throw new Fail('Ya hay alguien con ese nombre. Pon otro.');
    this.data.users.push(u); await this.disk.ready(); await fsp.mkdir(path.join(this.disk.real, u.folder), { recursive: true });
    this.say(`${name} ha creado su usuario`); return this.device(u, m, l, i.sure);
  }
  guard(k) { const f = this.fails.get(k); if (f && f.until > Date.now()) throw new Fail(`Demasiados intentos. Espera ${Math.ceil((f.until - Date.now()) / 60e3)} minutos.`); }
  miss(k) { const f = this.fails.get(k) || { n: 0, until: 0 }; f.n++; f.at = Date.now(); if (f.n >= TRIES) { f.n = 0; f.until = Date.now() + LOCK; const who = k === 'invite' ? 'un código de invitación' : k.startsWith('face') ? 'el reconocimiento facial' : `«${k}»`; this.say(`Alguien ha fallado ${TRIES} veces con ${who}. Bloqueado 15 minutos.`); this.notify('HRF Nube', `Alguien ha fallado ${TRIES} veces con ${who}.`); } this.fails.set(k, f); }
  async login(m, l) {
    const k = text(m.name, 40).toLowerCase(); this.guard(k);
    const u = this.data.users.find(x => x.name.toLowerCase() === k), h = await scrypt(String(m.pass ?? '').slice(0, 200), u?.salt || 'x', 32);
    if (!u || !same(h.toString('base64url'), u.hash)) { this.miss(k); throw new Fail('El nombre o la contraseña no son correctos.'); }
    this.fails.delete(k); return this.device(u, m, l, false);
  }
  async device(u, m, l, sure) {
    const what = text(m.device, 40) || 'un aparato', old = m.token && u.devices.find(d => same(d.h, sha(m.token)));
    if (old?.ok) return this.enter(l, u, old);
    if (old && this.pending.has(old.id)) { this.pending.get(old.id).line = l; l.state.wants = old.id; return { wait: true, token: m.token }; }
    if (old) u.devices = u.devices.filter(d => d !== old);
    const token = crypto.randomBytes(32).toString('base64url'), d = { id: code(10), h: sha(token), name: what, ok: sure, seen: Date.now() };
    u.devices = u.devices.filter(x => x.ok).slice(-9); u.devices.push(d); await this.save();
    if (sure) return { ...this.enter(l, u, d), token };
    this.pending.set(d.id, { user: u.id, line: l, at: Date.now() }); l.state.wants = d.id;
    this.say(`${u.name} quiere entrar desde ${what}`); this.notify('HRF Nube', `${u.name} quiere entrar desde ${what}.`); this.tell('dueño');
    return { wait: true, token };
  }
  /** `pass` lets the same open app come back after a cut without asking for the face again. */
  enter(l, u, d) {
    l.state.user = u.id; l.state.device = d.id; l.state.face = null; if (d.shut) { delete d.shut; this.save(); } d.seen = Date.now(); this.changed?.();
    const pass = crypto.randomBytes(24).toString('base64url'), now = Date.now(); for (const [k, p] of this.passes) if (p.until < now) this.passes.delete(k);
    this.passes.set(sha(pass), { device: d.id, until: now + 12 * 3600e3 }); this.keepPasses(); return { ...this.me(u), pass, face: !!d.face, ...(u.role === 'dueño' ? { vapid: pushKey(this.data.push), push: !!d.push } : {}) };
  }
  /** The phone recognised its owner (face, finger): it signs this PC's question with a key that never leaves it. */
  async face(m, l) {
    const f = l.state.face; l.state.face = null; const u = f && this.user(f.user), d = u?.devices.find(x => x.id === f.device); if (!d?.ok || !d.face) throw new Fail('Entra con tu contraseña.');
    this.guard('face' + d.id); const b = t => Buffer.from(String(t ?? ''), 'base64url'), auth = b(m.auth), client = b(m.client), page = new URL(PAGE); let good = false;
    try {
      const c = JSON.parse(client.toString()), key = crypto.createPublicKey({ key: b(d.face.key), format: 'der', type: 'spki' });
      good = c.type === 'webauthn.get' && c.challenge === f.ask && c.origin === page.origin && auth.length >= 37 && auth.subarray(0, 32).equals(crypto.createHash('sha256').update(page.hostname).digest()) && (auth[32] & 5) === 5
        && crypto.verify('sha256', Buffer.concat([auth, crypto.createHash('sha256').update(client).digest()]), key, b(m.sig));
    } catch { /* not good */ }
    if (!good) { this.miss('face' + d.id); throw new Fail('No te ha reconocido. Entra con tu contraseña.'); }
    return this.enter(l, u, d);
  }
  async faceOn(m, l, u) {
    const d = u.devices.find(x => x.id === l.state.device); if (!d) return; if (!m.key) { delete d.face; await this.save(); return; }
    try { const k = crypto.createPublicKey({ key: Buffer.from(String(m.key), 'base64url'), format: 'der', type: 'spki' }); if (k.asymmetricKeyType !== 'ec' || k.asymmetricKeyDetails.namedCurve !== 'prime256v1') throw 0; } catch { throw new Fail('Este aparato no lo permite.'); }
    d.face = { id: text(m.id, 400), key: String(m.key) }; await this.save();
  }
  me(u) { return { in: true, name: u.name, role: u.role, home: u.guest ? '' : u.folder, guest: u.guest || 0, boss: u.role === 'dueño', finds: !!this.eye, faces: !u.guest && !!this.eye?.faces.can, known: !!u.marks, hears: !u.guest && !!this.brain?.voice, voices: this.brain?.voices || [], v: VERSION, low: u.role === 'dueño' && this.disk ? (r => (r && r.free < 20e9 ? r.free : 0))(this.room()) : 0, asks: u.role === 'dueño' ? this.asks() : undefined }; }
  async token(m, l) {
    const h = sha(m.token); for (const u of this.data.users) for (const d of u.devices) if (same(d.h, h)) {
      if (d.ok) {
        const p = m.pass && this.passes.get(sha(m.pass)); if ((!d.face && !d.shut) || (p && p.device === d.id && p.until > Date.now())) return this.enter(l, u, d);
        if (!d.face) return { again: true, name: u.name };
        l.state.face = { user: u.id, device: d.id, ask: crypto.randomBytes(32).toString('base64url') }; return { look: { id: d.face.id, ask: l.state.face.ask }, name: u.name };
      }
      if (this.pending.has(d.id)) { this.pending.get(d.id).line = l; l.state.wants = d.id; return { wait: true }; }
    }
    return { out: true };
  }
  asks() { return [...this.pending].map(([id, p]) => { const u = this.user(p.user), d = u?.devices.find(x => x.id === id); return d && { id, name: u.name, device: d.name }; }).filter(Boolean); }
  visits() { const on = [...this.hub.lines.values()].map(l => String(l.state.user || '').split('/')[0]); return (this.data.visits || []).filter(v => this.ending(v) > Date.now()).map(v => ({ until: v.until, last: this.ending(v), on: on.filter(x => x === v.id).length })); }
  /** The owner says yes or no to a device. */
  async answer(id, yes) {
    const p = this.pending.get(id); if (!p) return; this.pending.delete(id);
    const u = this.user(p.user), d = u?.devices.find(x => x.id === id); if (!d) return;
    if (yes) d.ok = true; else u.devices = u.devices.filter(x => x !== d);
    await this.save(); this.say(`${u.name}, ${d.name}: ${yes ? 'aceptado' : 'rechazado'}`);
    if (this.hub.lines.get(p.line.name) === p.line) p.line.send(json(yes ? { op: 'me', ...this.enter(p.line, u, d) } : { op: 'out', why: 'No te han aceptado en este aparato.' }));
    this.tell('dueño');
  }
  /** The people who asked to be recognised. */
  known() { return this.data.users.filter(u => u.marks?.length).map(u => ({ id: u.id, marks: u.marks })); }
  async unmark(u) { if (!u.marks) return; delete u.marks; await this.save(); this.eye?.again(u.id); }
  /** Three pictures just taken by the person with their own phone: what is kept is some numbers, never the picture. */
  async mark(l, u, b, adult) {
    if (!adult) throw new Fail('Solo para mayores de 18 años.'); if (!this.eye?.faces.can || !this.brain.tools.ffmpeg) throw new Fail('El PC todavía se está preparando para esto. Prueba en un rato.');
    let r; try { r = await this.eye.faces.mark(await this.eye.points(['-f', 'mjpeg', '-i', '-', '-vf', 'scale=800:800:force_original_aspect_ratio=decrease:force_divisible_by=2'], b)); } catch (e) { console.error('cara', e.message); throw new Fail('No he podido mirar la foto. Prueba otra vez.'); }
    if (!r.mark) throw new Fail(r.faces > 1 ? 'Sale más de una persona. Ponte tú solo.' : 'No te veo bien la cara. Acércate y busca más luz.');
    const s = l.state.marks ||= []; if (s.length && Math.min(...s.map(x => far(x, r.mark))) > 0.55) { l.state.marks = null; throw new Fail('No parece la misma persona. Empezamos otra vez.'); }
    s.push(r.mark); if (s.length === 3 && [0, 1, 2].some(i => [0, 1, 2].every(j => i === j || far(s[i], s[j]) > 0.5))) { l.state.marks = null; return { left: 0, poor: true }; } if (s.length < 3) return { left: 3 - s.length }; l.state.marks = null; u.marks = s; await this.save(); this.eye.again(); this.say(`${u.name} ha pedido que se le reconozca en las fotos`); return { left: 0, ...this.me(u) };
  }
  async kick(id) { const u = this.user(id); if (!u) return; await this.unmark(u); this.data.users = this.data.users.filter(x => x !== u); for (const x of this.data.users) if (x.calls) for (const k of Object.keys(x.calls)) if (x.calls[k] === id) delete x.calls[k]; for (const [k, p] of this.pending) if (p.user === id) this.pending.delete(k); await this.save(); for (const l of this.hub.lines.values()) if (l.state.user === id) { l.send(json({ op: 'out', why: 'Ya no tienes acceso.' })); this.left(l); l.state = {}; } this.say(`${u.name} ya no puede entrar. Sus archivos siguen aquí.`); }
  async role(id, role) { const u = this.user(id); if (u && !u.guest && ['acceso', 'equipo', 'dueño'].includes(role)) { u.role = role; await this.save(); for (const l of this.hub.lines.values()) if (l.state.user === id) l.send(json({ op: 'me', ...this.me(u) })); this.changed?.(); } }
  tell(role) { for (const l of this.hub.lines.values()) { const u = this.user(l.state.user); if (u?.role === role) l.send(json({ op: 'asks', asks: this.asks() })); } this.changed?.(); }
  people() { const on = new Set([...this.hub.lines.values()].map(l => l.state.user)); return this.data.users.map(u => ({ id: u.id, name: u.name, role: u.role, known: !!u.marks, used: this.used(u), limit: u.limit || 0, on: on.has(u.id), devices: u.devices.filter(d => d.ok).map(d => d.name) })); }
  tidy() { const now = Date.now(); if (this.disk && now - (this.warned || 0) > 24 * 3600e3) { const d = this.room(); if (d && d.free < 20e9) { this.warned = now; this.notify('HRF Nube', `Quedan ${Math.round(d.free / 1e9)} GB en el disco de la nube.`); } } for (const [k, f] of this.fails) if (f.until < now && now - f.at > LOCK) this.fails.delete(k); for (const [k, p] of this.pending) if (now - p.at > 24 * 3600e3) this.pending.delete(k); for (const [k, p] of this.puts) if (now - p.put.moved > 10 * 60e3) { p.put.stop(); this.puts.delete(k); } this.stir(); }
  stir() { const on = this.puts.size > 0 || [...this.slow.values()].some(Boolean); if (on !== this.up) { this.up = on; this.awake(on); } }

  // ---- what a phone asks
  async take(l, b) {
    if (b[0] === 10) return this.bytes(l, b);
    if (b[0] !== 1) return;
    let m; try { m = read(b); } catch { return; }
    if (m.op === 'offer') { if (l.state.user && typeof m.sdp === 'string' && m.sdp.length < 20000) try { m.lane ? l.lane(m.lane, m.sdp) : l.offer(m.sdp); } catch { m.lane ? l.unlane(m.lane) : l.drop(); } return; }
    if (m.op === 'got') { const g = l.state.gets?.get(m.id); if (g) { g.sure = Math.max(g.sure, Number(m.at) || 0); g.wake?.(); } return; }
    const back = o => l.send(json({ re: m.n, ...o }));
    try { back(await this.does(l, m) || { ok: true }); }
    catch (e) { if (!(e instanceof Fail)) console.error(new Date().toISOString(), m.op, e.message); back({ again: !!e.again, no: e instanceof Fail ? e.message : e.code === 'ENOSPC' ? 'No cabe en el disco del PC.' : 'El PC no ha podido hacerlo. Prueba otra vez.' }); }
  }
  async does(l, m) {
    switch (m.op) {
      case 'hi': return { ...(m.token ? await this.token(m, l) : { out: true }), v: VERSION };
      case 'visita': return { ...await this.look(m, l), v: VERSION };
      case 'join': return this.join(m, l);
      case 'login': return this.login(m, l);
      case 'face': return this.face(m, l);
    }
    const u = this.user(l.state.user); if (!u) return { out: true };
    if (u.guest && !GUEST_MAY.has(m.op)) throw new Fail('Con esta invitación solo se puede mirar.');
    if (m.op === 'bye') {
      // The phone stays known: next time it only has to show who holds it.
      const d = u.devices.find(x => x.id === l.state.device); if (d) d.shut = true; for (const [k, p] of this.passes) if (p.device === l.state.device) this.passes.delete(k); if (d) delete d.push; await this.keepPasses(); this.left(l); l.state = {}; return { out: true }; }
    if (m.op === 'avisame') {
      if (u.role !== 'dueño') throw new Fail('Los avisos son para el dueño.'); const d = u.devices.find(x => x.id === l.state.device); if (!d) return; if (!m.sub) { delete d.push; await this.save(); return { push: false }; }
      const x = subOf(m.sub); if (!x) throw new Fail('Este aparato no da avisos que pueda usar.'); d.push = x; await this.save(); return { push: true, sent: await this.boss('Los avisos ya funcionan. Te avisaré cuando alguien quiera entrar.', d.id) };
    }
    // How fast each way is: what comes is counted and thrown away.
    if (m.op === 'mide') { if (m.id) { const t = l.state.test; l.state.test = null; return t && t.id === m.id ? { got: t.got, ms: t.last - t.first } : { got: 0, ms: 0 }; } const id = this.last = ((this.last || 0) % 4e9) + 1; l.state.test = { id, got: 0, first: 0, last: 0 }; return { id }; }
    if (m.op === 'medido') { const n = x => Math.round(Number(x) || 0); this.speeds = [{ at: new Date().toISOString().slice(0, 16), uno: n(m.uno), varios: n(m.varios), puente: n(m.puente), casa: !!m.casa, fallo: String(m.last || '').slice(0, 40) }, ...(this.speeds || [])].slice(0, 12); return; }
    if (m.op === 'faceon') { await this.faceOn(m, l, u); return; }
    if (['invite', 'answer', 'people', 'kick', 'role', 'limit', 'convida', 'cierra'].includes(m.op)) {
      if (u.role !== 'dueño') throw new Fail('Eso solo lo puede hacer el dueño.');
      if (m.op === 'convida') return this.visit(m.hours); if (m.op === 'cierra') await this.endVisits();
      if (m.op === 'invite') return this.invite(m.role === 'acceso' ? 'acceso' : 'equipo', !!m.sure);
      if (m.op === 'answer') { await this.answer(m.id, !!m.yes); return { asks: this.asks() }; }
      if (m.op === 'kick') { if (m.id === u.id) throw new Fail('No puedes echarte a ti mismo.'); await this.kick(m.id); }
      if (m.op === 'role') { if (m.id === u.id || m.role === 'dueño') throw new Fail('Eso no se puede cambiar aquí.'); await this.role(m.id, m.role); }
      if (m.op === 'limit') { const x = this.user(m.id), gb = Number(m.gb); if (!x || !(gb >= 0 && gb <= 20000)) throw new Fail('Ese límite no vale.'); if (gb) x.limit = Math.round(gb * 1e9); else delete x.limit; await this.save(); }
      return { visits: this.visits(), people: this.people(), me: u.id, disk: this.disk ? this.room() : null };
    }
    if (!this.disk) throw new Fail('El PC no encuentra el disco. ¿Está conectado?');
    // Everyone starts at the same top. The team sees there only its own folder and everybody's.
    const base = '', p = String(m.path ?? '').split('/').filter(Boolean).join('/'), first = p.split('/')[0], team = u.role === 'equipo' || !!u.guest;
    if (team && first && first !== u.folder && first !== SHARED) throw new Fail('Esa carpeta no existe.');
    if (team && !first && m.op !== 'ls' && ['mkdir', 'put', 'ren', 'get'].includes(m.op)) throw new Fail('Entra antes en tu carpeta o en Compartida.');
    const tops = team ? [u.folder, SHARED] : null, eye = this.eye;
    if (['todo', 'mini', 'ver', 'pide', 'oye', 'dicho', 'olvida', 'voz', 'cara', 'sincara', 'donde', 'propon', 'plan', 'avisos', 'lleva'].includes(m.op)) {
      if (!eye) throw new Fail('Falta actualizar HRF Nube en el PC.');
      const one = () => { const c = eye.at(p); if (!c || !this.finder.allowed(c, tops)) throw new Fail('Ese archivo ya no está.'); return c; };
      if (m.op === 'todo') {
        const w = p ? Finder.mine([p]) : Finder.mine(tops), k = ['foto', 'video', 'doc'].includes(m.kind) ? m.kind : 'foto', at = Number(m.before) || 9e15, id = Number(m.id) || 0;
        eye.lives(); if (k === 'video') w.sql += ' and id not in (select id from temp.vivas)';   // those are seen with their photo
        const l = eye.db.prepare(`select * from cosas where tipo=? and ${w.sql} and (hecha<? or (hecha=? and id<?)) order by hecha desc, id desc limit 121`).all(k, ...w.args, at, at, id), n = eye.db.prepare(`select count(*) n from cosas where tipo=? and ${w.sql}`).get(k, ...w.args).n;
        return { list: this.finder.cards(l.slice(0, 120), u.id), more: l.length > 120 ? { before: l[119].hecha, id: l[119].id } : null, total: n };
      }
      if (m.op === 'mini') { const c = one(); if (!c.mini) return { wait: true }; if (c.mini === 2) return { t: (c.texto || '').slice(0, 700) }; const b = await fsp.readFile(m.big ? eye.large(c.id) : eye.small(c.id)).catch(() => null); return b ? { b: b.toString('base64') } : { wait: true }; }
      if (m.op === 'ver') { const c = one(), s = c.ligero === 1 ? await fsp.stat(eye.lite(c.id)).catch(() => null) : null; return { size: c.peso, light: s ? s.size : 0, same: c.ligero === 2, secs: c.dura || 0, k: c.tipo, t: c.hecha }; }
      if (m.op === 'voz') { const t = text(m.text, 500); if (!t) return {}; // One after another, and only the last one asked for.
        const k = l.state.speech = (l.state.speech || 0) + 1, before = l.state.speaking; let free; l.state.speaking = new Promise(r => { free = r; }); await before; if (k !== l.state.speech) { free(); return {}; } try { return { b: (await this.brain.speak(t, m.voice)).toString('base64') }; } catch (e) { console.error('hablar', e.message); throw new Fail('No he podido decirlo en voz alta.'); } finally { free(); } }
      if (m.op === 'olvida') { this.finder.forget(l.state.device); return; }
      if (m.op === 'sincara') { l.state.marks = null; await this.unmark(u); return this.me(u); }
      if (m.op === 'cara' && m.id) { const v = l.state.voice; l.state.voice = null; if (!v || v.id !== m.id || v.got !== v.b.length) throw new Fail('No ha llegado bien. Prueba otra vez.'); return this.mark(l, u, v.b, m.adult === true); }
      if (m.op === 'oye' || m.op === 'cara') { if (m.op === 'oye' && !this.brain.voice) throw new Fail('El asistente todavía no entiende la voz. Escríbelo.'); const size = Number(m.size); if (!(size > 0 && size < 6e6)) throw new Fail(m.op === 'cara' ? 'Esa foto no vale.' : 'Es demasiado largo. Dilo más corto.'); const id = this.last = ((this.last || 0) % 4e9) + 1; l.state.voice = { id, b: Buffer.alloc(size), got: 0 }; return { id }; }
      if (m.op === 'donde') {
        let t = text(m.text, 300); if (m.id) { const v = l.state.voice; l.state.voice = null; if (!v || v.id !== m.id || v.got !== v.b.length) throw new Fail('No te he oído bien. Prueba otra vez.'); try { t = await this.brain.hear(v.b); } catch (e) { console.error('oír', e.message); throw new Fail('No te he oído bien. Prueba otra vez.'); } }
        if (m.just) return { heard: t }; return { heard: t, ...(whither(t, await this.folders(tops), u.folder) || { path: '', make: '' }) };
      }
      if (m.op === 'plan') return this.days.plan(u, tops, (Array.isArray(m.rows) ? m.rows : []).slice(0, 5000), !!m.shared);
      if (m.op === 'avisos') return { list: this.days.hints(u) };
      if (m.op === 'lleva') return { n: await this.days.share(u, String(m.id), (Array.isArray(m.kinds) ? m.kinds : []).filter(k => k === 'foto' || k === 'video')) };
      if (m.op === 'propon') {
        const at = Number(m.when); if (!(at > 9e11)) return {}; const g = this.days.plan(u, tops, [{ k: 'foto', w: at, la: m.lat, lo: m.lon }]).groups[0]; return g ? { path: g.path, make: g.make, n: g.n || 0 } : {};
      }
      const turn = async t => { const k = l.state.device; if (this.talking?.has(k)) throw new Fail('Un momento, estoy con lo de antes.'); (this.talking ||= new Set()).add(k); try { return await this.days.talk(k, u, t) || await this.finder.ask(k, tops, t, u.id, u.calls || {}, async (w, id) => { (u.calls ||= {})[w] = id; await this.save(); }); } finally { this.talking.delete(k); } };
      if (m.op === 'dicho') { const v = l.state.voice; l.state.voice = null; if (!v || v.id !== m.id || v.got !== v.b.length) throw new Fail('No te he oído bien. Prueba otra vez.'); let t = ''; try { t = await this.brain.hear(v.b); } catch (e) { console.error('oír', e.message); throw new Fail('No te he oído bien. Prueba otra vez.'); } return { heard: t, ...(await turn(t)) }; }
      return turn(m.text);
    }
    if (['move', 'del', 'trash', 'back', 'purge'].includes(m.op)) {
      const list = Array.isArray(m.paths) ? m.paths.slice(0, 2000).map(x => String(x).split('/').filter(Boolean).join('/')) : [];
      const mine = m.op === 'del' && list.length && list.every(x => this.mayDrop(u, x));
      if (u.role !== 'dueño' && !mine) throw new Fail(m.op === 'del' ? 'Solo puedes borrar lo de tu carpeta y lo que hayas subido tú.' : 'Eso solo lo puede hacer el dueño.');
      const ids = Array.isArray(m.ids) ? m.ids.slice(0, 5000) : [];
      for (const x of list) if (!x || this.fixed(x)) throw new Fail(`«${x || 'Nube'}» no se puede borrar ni mover: la usa la app.`);
      // One that fails does not stop the others: what was done and what was not is said at the end.
      const each = async (a, f) => { let n = 0, no = ''; for (const x of a) try { await f(x); n++; } catch (e) { if (!(e instanceof Fail)) console.error(m.op, e.message); no ||= e instanceof Fail ? e.message : 'El PC tiene abierto alguno de esos archivos. Ciérralo y prueba otra vez.'; } return { n, bad: no }; };
      let out = {}; setTimeout(() => eye?.poke(), 1500);
      // The two halves of a Live photo go together, whatever is done with it.
      const film = async x => { const v = await this.mate(x); return v && (u.role === 'dueño' || this.mayDrop(u, v)) ? v : ''; };
      if (m.op === 'move') { out = await each(list, async x => { const v = await film(x), n = await this.disk.move(x, p); if (v) try { const f = await this.disk.move(v, p), w = stem(n) + path.extname(v); if (f !== w) await this.disk.rename('', (p ? p + '/' : '') + f, w); } catch (e) { await this.disk.move((p ? p + '/' : '') + n, x.split('/').slice(0, -1).join('/')).catch(() => {}); throw e; } await this.days?.moved(x, (p ? p + '/' : '') + n); }); if (out.n) this.say(`${u.name} ha movido ${out.n === 1 ? `«${list[0]}»` : out.n + ' cosas'} a «${p || 'Nube'}»`); }
      if (m.op === 'del') { out = await each(list, async x => { const v = await film(x), id = await this.disk.bin(x); if (v) await this.disk.bin(v, id); }); if (out.n) this.say(`${u.name} ha mandado a la papelera ${out.n === 1 ? `«${list[0]}»` : out.n + ' cosas'}`); }
      if (m.op === 'back') { const con = await this.disk.binned(); out = await each(ids, async x => { await this.disk.back(x); for (const y of con) if (y.con === x) await this.disk.back(y.id); }); if (out.n) this.say(`${u.name} ha recuperado ${out.n === 1 ? '1 cosa' : out.n + ' cosas'} de la papelera`); }
      if (m.op === 'purge') { const con = await this.disk.binned(); out = await each(ids, async x => { await this.disk.purge(x); for (const y of con) if (y.con === x) await this.disk.purge(y.id); }); if (out.n) this.say(`${u.name} ha borrado del todo ${out.n === 1 ? '1 cosa' : out.n + ' cosas'}`); }
      return m.op === 'move' || m.op === 'del' ? out : { ...out, trash: await this.trash(), free: await this.disk.free() };
    }
    switch (m.op) {
      case 'hay': {
        // What is there already: the same thing in the same place, the same thing elsewhere, or another with that name.
        const out = []; for (const [i, x] of (Array.isArray(m.rows) ? m.rows : []).slice(0, 5000).entries()) { const n = String(x.n || '').normalize('NFC'), to = [String(x.p || ''), ...(Array.isArray(x.m) ? x.m : [])].filter(Boolean).join('/'), ruta = to + '/' + n; if (tops && !tops.includes(ruta.split('/')[0])) continue; if (ruta.split('/').some(y => y === '..' || y === '.')) continue;
          const s = await fsp.stat(path.join(this.disk.real, ...ruta.split('/'))).catch(() => null); if (s?.isFile()) { out.push({ i, k: s.size === x.s ? 'aqui' : 'nombre', drop: this.mayDrop(u, ruta) }); continue; }
          if (!eye || x.s < 20000) continue; const e = eye.p('select ruta from cosas where nombre=? and peso=? limit 20').all(n, x.s).find(c => (!tops || tops.includes(c.ruta.split('/')[0]))); if (e) out.push({ i, k: 'otro', at: e.ruta.split('/').slice(0, -1).join('/') }); }
        return { list: out };
      }
      case 'cabe': return this.fits(u);
      case 'ls': { const list = (await this.disk.list(base, p)).filter(i => i.d || !/\.aae$/i.test(i.n));  // the phone's own notes of what was retouched: kept, not shown
        for (const i of list) if (!i.d) { const c = eye?.at(p ? p + '/' + i.n : i.n); i.k = kindOf(i.n); if (c) { i.t = c.hecha; i.m = c.mini ? 1 : 0; i.l = c.dura || 0; if (c.autor === u.id) i.w = 1; } } return { list: team && !first ? list.filter(i => i.d && (i.n === u.folder || i.n === SHARED)) : pairs(list) }; }
      case 'mkdir': return { name: await this.disk.mkdir(base, p, m.name) };
      case 'ren': {
        if (this.fixed(p)) throw new Fail('El nombre de esta carpeta no se puede cambiar.');
        const v = await this.mate(p), up = p.split('/').slice(0, -1).join('/'), into = x => (up ? up + '/' : '') + x; let went = ''; if (v) went = await this.disk.rename('', v, stem(String(m.name)) + path.extname(v));
        let name; try { name = await this.disk.rename(base, p, m.name); } catch (e) { if (went) await this.disk.rename('', into(went), v.split('/').pop()).catch(() => {}); throw e; } await this.days?.moved(p, p.split('/').slice(0, -1).concat(name).join('/')); eye?.poke(); return { name };
      }
      case 'put': {
        if (!l.straight && m.size > BY_BRIDGE) throw new Fail('Es muy grande para esta conexión. Prueba desde un wifi de casa: allí va directo.');
        const room = this.fits(u); if (m.size > room.left && !this.told?.has(u.id)) { (this.told ||= new Set()).add(u.id); setTimeout(() => this.told.delete(u.id), 3600e3); this.say(`A ${u.name} no le cabe lo que quiere guardar (${room.why === 'limite' ? 'ha llegado a su límite' : 'el disco está lleno'})`); this.notify('HRF Nube', room.why === 'limite' ? `${u.name} ha llegado a su límite de espacio.` : 'El disco de la nube está casi lleno.'); }
        if (m.size > room.left) throw new Fail(room.why === 'limite' ? 'No cabe: has llegado a tu límite de espacio. Pide más al dueño.' : 'No cabe en el disco del PC.');
        const put = await this.disk.put(base, p, { name: m.name, size: m.size, time: Number(m.time) || 0, make: Array.isArray(m.make) ? m.make : [], again: m.mode === 'copia' || m.mode === 'cambia' });
        if (put.done) return { done: true, name: put.name };
        const id = this.last = ((this.last || 0) % 4e9) + 1; this.puts.set(id, { put, line: l, user: u.name, by: u.id, swap: m.mode === 'cambia' }); this.stir(); this.changed?.(); return { id, from: put.from };
      }
      case 'sum': { const x = this.mine(l, m.id); try { return { sure: await x.put.check(m.at, m.len, String(m.hash)) }; } catch (e) { await x.put.stop(); this.puts.delete(m.id); throw e; } }
      case 'end': { const x = this.mine(l, m.id); if (x.swap) { const o = path.relative(this.disk.real, path.join(x.put.dir, x.put.name)).split(path.sep).join('/'); if (this.mayDrop(u, o) && fs.existsSync(path.join(x.put.dir, x.put.name)) && x.put.sure === x.put.size) await this.disk.bin(o); } const name = await x.put.end(), rel = path.relative(this.disk.real, path.join(x.put.dir || path.dirname(x.put.final || ''), name)).split(path.sep).join('/'); eye?.authors.set(rel, u.id); (this.fresh ||= []).push({ by: u.id, path: rel, size: x.put.size }); this.fresh = this.fresh.slice(-300); this.puts.delete(m.id); this.stir(); this.say(`${u.name} ha guardado «${name}»`); eye?.poke(); return { name }; }
      case 'stop': { const x = this.puts.get(m.id); if (x?.line === l) { await x.put.stop(); this.puts.delete(m.id); this.stir(); } return; }
      case 'get': {
        // The original of a video is several gigabytes: a guest watches the light copy.
        if (u.guest && !m.light && kindOf(p) === 'video' && eye?.at(p)?.ligero !== 2) throw new Fail('Este vídeo todavía se está preparando. Prueba en un rato.');
        let light = null; if (m.light) { const c = eye?.at(p); if (!c || !this.finder.allowed(c, tops) || c.ligero !== 1) throw new Fail('La copia ligera aún no está.'); light = eye.lite(c.id); }
        if (m.big) { const c = eye?.at(p); if (!c || !this.finder.allowed(c, tops) || c.mini !== 1) throw new Fail('La copia ligera aún no está.'); light = eye.large(c.id); }
        return this.give(l, base, p, light, Number(m.at) || 0, Number(m.len) || 0);
      }
      case 'quit': { const g = l.state.gets?.get(m.id); if (g) { g.off = true; g.wake?.(); } return; }
    }
    throw new Fail('Actualiza HRF Nube.');
  }
  /** The film that goes with a Live photo, as it is on the disk now. */
  async mate(p) {
    if (!still(p)) return ''; const at = x => path.join(this.disk.real, ...x.split('/')), s = stem(p); if (!/\.hei[cf]$/i.test(p) && ['.HEIC', '.heic'].some(e => fs.existsSync(at(s + e)))) return '';
    for (const e of ['.MOV', '.mov']) { const f = await fsp.stat(at(s + e)).catch(() => null); if (f?.isFile() && brief(this.eye?.at(s + e)?.dura || 0, f.size)) return s + e; } return '';
  }
  /** The bin, with each Live photo once. */
  async trash() { const l = await this.disk.binned(), ids = new Map(l.map(x => [x.id, x])); return l.filter(x => { const o = x.con && ids.get(x.con); if (o) o.s += x.s; return !o; }); }
  /** What somebody takes up: their own folder and what they have put in everybody's. */
  used(u) {
    let n = 0; if (this.eye) { const own = u.folder.replace(/[\\%_]/g, '\\$&') + '/%'; n = this.eye.p("select coalesce(sum(peso),0) n from cosas where ruta like ? escape '\\' or (autor=? and ruta like ? escape '\\')").get(own, u.id, SHARED + '/%').n; }
    for (const x of this.puts.values()) if (x.by === u.id) n += x.put.size; for (const x of this.fresh ||= []) if (x.by === u.id && !this.eye?.at(x.path)) n += x.size; return n;
  }
  room() { try { const s = fs.statfsSync(this.disk.real); return { free: Number(s.bavail) * Number(s.bsize), all: Number(s.blocks) * Number(s.bsize) }; } catch { return null; } }
  /** What still fits for this person: their limit, or what the disk has. */
  fits(u) { const d = this.room(), disk = d ? Math.max(0, d.free - 2e9) : Infinity, own = u.limit ? Math.max(0, u.limit - this.used(u)) : Infinity; return { left: Math.min(disk, own), why: own < disk ? 'limite' : 'disco', limit: u.limit || 0 }; }
  /** What this person may throw away: anything the owner; the others, their own folder and what they sent to everybody's. */
  mayDrop(u, x) { if (u.role === 'dueño') return true; if (x.split('/').some(y => y === '..' || y === '.')) return false; if (x.startsWith(u.folder + '/')) return true; if (!x.startsWith(SHARED + '/')) return false; const c = this.eye?.at(x); return c ? c.autor === u.id : (this.fresh || []).findLast(y => y.path === x)?.by === u.id; }
  /** Every folder that this person may see. */
  async folders(tops) {
    const out = [], walk = async (d, rel, deep) => { if (out.length > 3000 || deep > 8) return; for (const e of await fsp.readdir(d, { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && !/^[.~]/.test(e.name)) { const r = rel ? rel + '/' + e.name : e.name; if (!rel && tops && !tops.includes(r)) continue; out.push(r); await walk(path.join(d, e.name), r, deep + 1); } };
    await walk(this.disk.real, '', 0); return out;
  }
  /** The top folders that the app itself needs: everybody's and each person's. */
  fixed(p) { const k = p.toLowerCase(); return k === SHARED.toLowerCase() || this.data.users.some(x => x.folder.toLowerCase() === k); }
  mine(l, id) { const x = this.puts.get(id); if (!x || x.line !== l) throw new Fail('Se ha cortado. Sigo por donde iba.', true); return x; }
  bytes(l, b) { if (b.length < 14) return; const q = l.state.test; if (q && q.id === b.readUInt32BE(1)) { q.last = Date.now(); if (!q.first) q.first = q.last; else q.got += b.length; return; } const v = l.state.voice; if (v && v.id === b.readUInt32BE(1)) { const at = b.readDoubleBE(5), x = b.subarray(13); if (at === v.got && at + x.length <= v.b.length) { x.copy(v.b, at); v.got += x.length; } return; } const x = this.puts.get(b.readUInt32BE(1)); if (x?.line === l) x.put.write(b.readDoubleBE(5), b.subarray(13)).catch(() => {}); }

  /** Sends a file to the phone, never more than 8 MB ahead of what it says it has. */
  async give(l, base, rel, other, from = 0, len = 0) {
    const full = other || await this.disk.at(base, rel), s = await fsp.stat(full); if (!s.isFile()) throw new Fail('Eso es una carpeta.');
    if (!Number.isSafeInteger(from) || from < 0 || from > s.size) throw new Fail('Ese trozo no existe.'); const end = len > 0 ? Math.min(s.size, from + len) : s.size;
    const id = this.last = ((this.last || 0) % 4e9) + 1, g = { sure: from, off: false }; (l.state.gets ||= new Map()).set(id, g);
    const alive = () => !g.off && this.hub.lines.get(l.name) === l && l.state.gets?.get(id) === g;
    setTimeout(async () => {
      const f = await fsp.open(full, 'r').catch(() => null); if (!f) return; this.slow.set(id, true); this.stir();
      try {
        for (let at = from; at < end && alive();) {
          if (at - g.sure > 8e6) { await new Promise(r => { g.wake = r; setTimeout(r, 1000); }); if (Date.now() - (g.at ||= Date.now()) > 60e3 && g.was === g.sure) break; if (g.was !== g.sure) { g.was = g.sure; g.at = Date.now(); } continue; }
          const b = Buffer.allocUnsafe(Math.min(l.straight ? 65000 : 262144, end - at)), r = await f.read(b, 0, b.length, at); if (!r.bytesRead) break;
          l.send(piece(id, at, b.subarray(0, r.bytesRead))); at += r.bytesRead;
        }
      } finally { await f.close(); l.state.gets?.delete(id); this.slow.delete(id); this.stir(); }
    }, 0);
    return { id, size: s.size, from, end };
  }
  left(l) { for (const [id, x] of this.puts) if (x.line === l) { x.put.stop(); this.puts.delete(id); } l.state.gets = null; this.stir(); this.changed?.(); }
}
