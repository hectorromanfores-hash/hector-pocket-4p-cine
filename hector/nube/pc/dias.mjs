// Folders of one special day: the owner says the name and the day, and what everybody puts in the shared folder of that day
// goes there by itself. What is in somebody's own folder never moves unless that person says so.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { whither, dates } from './busca.mjs';
import { place, town } from './gente.mjs';

const MONTHS = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' '), DAY = 864e5, SUB = { foto: 'Fotos', video: 'Vídeos', doc: 'Archivos', audio: 'Archivos', otro: 'Archivos' };
const flat = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), start = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
export const dayText = (a, b = a, year = false) => { const x = new Date(a), y = new Date(b), z = year || x.getFullYear() !== new Date().getFullYear() ? ` de ${y.getFullYear()}` : ''; return start(a) === start(b) ? `${x.getDate()} de ${MONTHS[x.getMonth()]}${z}` : x.getMonth() === y.getMonth() && x.getFullYear() === y.getFullYear() ? `${x.getDate()}-${y.getDate()} de ${MONTHS[x.getMonth()]}${z}` : `${x.getDate()} de ${MONTHS[x.getMonth()]} - ${y.getDate()} de ${MONTHS[y.getMonth()]}${z}`; };
const km = (a, b, c, d) => Math.hypot(a - c, (b - d) * Math.cos(a * Math.PI / 180)) * 111, and = l => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l.at(-1));

export class Days {
  constructor(cloud, shared) { this.c = cloud; this.shared = shared; this.talks = new Map(); }
  get all() { return (this.c.data.days ||= []); }
  /** Those whose folder is still there. */
  live() { return this.all.filter(e => fs.existsSync(path.join(this.c.disk.real, ...e.path.split('/')))); }
  match(when, lat, lon) { return when ? this.live().find(e => when >= e.from && when < e.to + DAY && (e.lat == null || lat == null || km(e.lat, e.lon, lat, lon) < 15)) : null; }
  /** Its folder has another name or place now. */
  async moved(a, b) { let y = false; for (const e of this.all) if (e.path === a || e.path.startsWith(a + '/')) { e.path = b + e.path.slice(a.length); y = true; } if (y) await this.c.save(); }

  // ---- saying it
  /** The part of the conversation that makes folders. Gives back nothing when it is about something else. */
  async talk(key, u, text) {
    const s = flat(text), t = this.talks.get(key); if (t && Date.now() - t.at > 600e3) this.talks.delete(key);
    const yes = /^(si|vale|ok|okay|claro|hazlo|creala|metelas|metelo|adelante|perfecto|de acuerdo|venga)\b/.test(s), no = /^(no\b|cancela|dejalo|nada)/.test(s), out = (say, chips = []) => ({ say, list: [], chips });
    if (t && Date.now() - t.at < 600e3) {
      t.at = Date.now();
      if (t.step === 'dia') { if (no && !/dia/.test(s)) { this.talks.delete(key); return out('Vale, no creo nada.'); } if (/ningun dia|no es de un dia|sin dia/.test(s)) t.plain = true; else { const d = dates(s); if (!d.desde) return out('No he entendido el día. Dímelo así: «24 de diciembre».', ['Hoy', 'Ayer', 'No es de un día']); t.from = Date.parse(d.desde + 'T00:00:00'); t.to = Date.parse((d.hasta || d.desde) + 'T00:00:00'); } return this.confirm(key, t); }
      if (t.step === 'crear') { if (yes) return this.make(key, u, t); if (no) { this.talks.delete(key); return out('Vale, no creo nada.'); } }
      if (t.step === 'meter') { if (yes) { this.talks.delete(key); const n = await this.gather(t.e, t.ids); return out(`Hecho. He metido ${n === 1 ? '1 cosa' : n + ' cosas'} en «${t.e.name}».`); } if (no) { this.talks.delete(key); return out('Vale, las dejo donde están.'); } }
      this.talks.delete(key);
    }
    if (!/\b(crea|creame|crear|haz|hazme|hacer|abre|abreme|quiero)\b.{0,40}\bcarpeta\b/.test(s) || /\b(busca|encuentra|ensename|ver)\b/.test(s)) return null;
    if (u.role !== 'dueño' && (/compartida/.test(s) || dates(s).desde)) return out('Las carpetas de Compartida las crea el dueño. En la tuya puedes crear las que quieras con «Nueva carpeta».');
    const d = dates(s), M = MONTHS.join('|'); let clean = text.replace(/[,.;]?\s*(y\s+)?(para\s+)?(que\s+)?(todo|todas?|lo\s+que|cuando|si\s+algu|los\s+v[ií]deos|las\s+fotos)\b.*$/i, '');
    clean = clean.replace(new RegExp(`[,.]?\\s*(que\\s+es\\s+|es\\s+)?(para\\s+(el|lo\\s+del?)\\s+|del?\\s+(d[ií]a\\s+)?|el\\s+(d[ií]a\\s+)?|para\\s+)?(d[ií]a\\s+)?\\d{1,2}(\\s*(al|a|y)\\s*\\d{1,2})?\\s+de\\s+(${M})(\\s+(de|del)\\s+\\d{4})?`, 'i'), '').replace(/[,.]?\s*(de|del|para)\s+(hoy|ayer|anteayer)\b/i, '');
    const w = whither(clean, await this.c.folders(null), u.folder); if (!w) return null; if (!w.make) return out(w.ask || !w.path ? '¿Cómo quieres que se llame? Dímelo así: «crea en Compartida una carpeta que se llame Cabalgata, del 24 de diciembre».' : `La carpeta «${w.path.split('/').pop()}» ya existe.`);
    const job = { at: Date.now(), step: '', path: d.desde && !/mi carpeta/.test(s) && !w.path.startsWith(this.shared) ? this.shared : w.path, name: w.make }; this.talks.set(key, job);
    if (job.path.split('/')[0] !== this.shared) { job.plain = true; return this.confirm(key, job); }
    if (d.desde) { job.from = Date.parse(d.desde + 'T00:00:00'); job.to = Date.parse((d.hasta || d.desde) + 'T00:00:00'); if (job.to - job.from < 32 * DAY) return this.confirm(key, job); }
    job.step = 'dia'; const top = this.c.eye.db.prepare("select hecha from cosas where sabida=1 and ruta like ? order by hecha desc limit 3000").all(this.shared + '/%'), n = new Map(); for (const r of top) n.set(start(r.hecha), (n.get(start(r.hecha)) || 0) + 1);
    return out(`¿De qué día es «${job.name}»? Así meto ahí lo que suban de ese día.`, [...[...n].sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => dayText(x[0])), 'Hoy', 'No es de un día']);
  }
  confirm(key, t) {
    t.step = 'crear'; const at = t.path.split('/').join(' › '); if (t.plain) return { say: `¿Creo la carpeta «${t.name}» en ${at}?`, list: [], chips: ['Sí, créala', 'No'] };
    t.spot = town(t.name); return { say: `¿Creo «${t.name}» en ${at}? Lo que suban a Compartida del ${dayText(t.from, t.to)}${t.spot ? `, hecho cerca de ${t.spot.name},` : ''} irá ahí solo, separado en fotos, vídeos y archivos.`, list: [], chips: ['Sí, créala', 'No'] };
  }
  async make(key, u, t) {
    const name = await this.c.disk.mkdir('', t.path, t.name), p = t.path + '/' + name; this.c.say(`${u.name} ha creado la carpeta «${name}»`); if (t.plain) { this.talks.delete(key); return { say: `Hecho. Ya tienes «${name}».`, list: [], chips: [], made: p }; }
    const e = { id: crypto.randomBytes(6).toString('hex'), name, path: p, from: t.from, to: t.to, ...(t.spot ? { lat: t.spot.lat, lon: t.spot.lon } : {}) }; this.c.data.days = this.all.filter(x => x.path !== p); this.all.push(e); await this.c.save();
    const ids = this.inDay(e, this.shared + '/%').filter(c => !c.ruta.startsWith(p + '/')).map(c => c.id); if (!ids.length) { this.talks.delete(key); return { say: `Hecho. Lo que suban de ese día irá a «${name}».`, list: [], chips: [], made: p }; }
    Object.assign(t, { step: 'meter', e, ids, at: Date.now() }); return { say: `Creada. En Compartida ya hay ${ids.length === 1 ? '1 cosa' : ids.length + ' cosas'} de ese día. ¿${ids.length === 1 ? 'La' : 'Las'} meto también?`, list: this.c.finder.cards(ids.slice(0, 60).map(i => this.c.eye.get(i)), u.id), chips: ['Sí', 'No'], made: p };
  }
  inDay(e, like) { return this.c.eye.db.prepare("select * from cosas where sabida=1 and tipo in ('foto','video') and hecha>=? and hecha<? and ruta like ? escape '\\'").all(e.from, e.to + DAY, like).filter(c => e.lat == null || c.lat == null || km(e.lat, e.lon, c.lat, c.lon) < 15); }

  // ---- putting things there
  async put(e, c) { const to = e.path + '/' + SUB[this.film(c) ? 'foto' : c.tipo]; await fsp.mkdir(path.join(this.c.disk.real, ...to.split('/')), { recursive: true }); const n = await this.c.disk.move(c.ruta, to); this.c.eye.moved(c.id, to + '/' + n); }
  /** The film of a Live photo goes where its photo goes. */
  film(c) { return this.c.eye.lives().film.has(c.id); }
  async gather(e, ids) { let n = 0; for (const i of ids) { const c = this.c.eye.get(i); if (c) try { await this.put(e, c); n++; } catch (x) { console.error('día', x.message); } } if (n) this.c.say(`${n === 1 ? 'Una cosa ha' : n + ' cosas han'} ido a «${e.name}»`); return n; }
  /** Something new was looked at: when it is loose in the shared folder and of one of those days, it goes to its place. */
  async seen(c) {
    if (!c.autor || !c.sabida || !/^(foto|video)$/.test(c.tipo)) return; const dir = c.ruta.split('/').slice(0, -1).join('/'), e = this.match(c.hecha, c.lat, c.lon); if (e && (dir === this.shared || dir === e.path)) await this.gather(e, [c.id]);
  }

  // ---- each person, about what is theirs
  who(e, me) { const n = this.c.eye.db.prepare("select autor a, count(*) n from cosas where ruta like ? escape '\\' group by autor").all(e.path.replace(/[\\%_]/g, '\\$&') + '/%'); return { n: n.reduce((x, y) => x + y.n, 0), names: n.filter(x => x.a && x.a !== me).map(x => this.c.user(x.a)?.name).filter(Boolean).slice(0, 3) }; }
  own(u, e) { return this.inDay(e, u.folder.replace(/[\\%_]/g, '\\$&') + '/%').filter(c => c.id > (u.told?.[e.id] || 0)); }
  hints(u) { return this.live().map(e => { const l = this.own(u, e), w = this.who(e, u.id); return { id: e.id, name: e.name, day: dayText(e.from, e.to), foto: l.filter(c => c.tipo === 'foto').length, video: l.filter(c => c.tipo === 'video' && !this.film(c)).length, others: and(w.names) }; }).filter(x => x.foto + x.video > 0).slice(0, 3); }
  /** «Solo los vídeos»: those go, and about the rest it is not asked again. */
  async share(u, id, kinds) {
    const e = this.live().find(x => x.id === id); if (!e) return 0; const l = this.own(u, e); (u.told ||= {})[id] = l.reduce((n, c) => Math.max(n, c.id), u.told[id] || 0); await this.c.save();
    const go = l.filter(c => kinds.includes(this.film(c) ? 'foto' : c.tipo)); for (const c of go) this.c.eye.set(c.id, { autor: u.id }); const pairs = go.filter(c => this.film(c)).length; return await this.gather(e, go.map(c => c.id)) - pairs;
  }

  // ---- many things at once
  /** Sorts what somebody is about to send, only by the day and the place written inside each file. */
  plan(u, tops, rows, shared = false) {
    const out = [], docs = [], loose = [], days = new Map(), ev = new Map();
    rows.forEach((r, i) => { const w = Number(r.w); if (r.k === 'doc') return docs.push(i); if (!(w > 9e11 && w < Date.now() + DAY)) return loose.push(i); const e = this.match(w, r.la, r.lo); if (e) return ev.set(e, [...(ev.get(e) || []), i]); const k = start(w); days.set(k, [...(days.get(k) || []), i]); });
    const kinds = l => ({ foto: l.filter(i => rows[i].k === 'foto').length, video: l.filter(i => rows[i].k === 'video').length });
    for (const [e, l] of ev) { const w = this.who(e, u.id); out.push({ i: l, id: e.id, title: e.name, when: dayText(e.from, e.to), shared: true, path: e.path, sub: true, n: w.n, others: and(w.names), ...kinds(l) }); }
    const runs = []; for (const k of [...days.keys()].sort((a, b) => a - b)) { const last = runs.at(-1); if (last && k - last.b < 1.5 * DAY) { last.b = k; last.l.push(...days.get(k)); } else runs.push({ a: k, b: k, l: [...days.get(k)] }); }
    for (const r of runs) {
      const g = r.l.map(i => rows[i]).filter(x => x.la != null), n = new Map(); for (const x of g.slice(0, 200)) { const p = place(Number(x.la), Number(x.lo)).split(', ')[0]; if (p) n.set(p, (n.get(p) || 0) + 1); } const spot = [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
      const near = r.a === r.b ? this.near(tops, r.a, spot) : null; if (near) { const sh = near.path.split('/')[0] === this.shared, w = this.who(near, u.id); out.push({ i: r.l, title: near.path.split('/').pop(), when: dayText(r.a), path: near.path, n: near.n, shared: sh, others: sh ? and(w.names) : '', ...kinds(r.l) }); }
      else out.push({ i: r.l, title: `${spot ? spot + ', ' : ''}${dayText(r.a, r.b, true)}`, when: dayText(r.a, r.b), path: u.folder, make: `${spot ? spot + ', ' : ''}${dayText(r.a, r.b, true)}`, ...kinds(r.l) });
    }
    // Papers, and photos without a day (WhatsApp takes it out), cannot be told: it is asked, when there is a day to ask about.
    const last = [...ev].sort((a, b) => b[1].length - a[1].length)[0]?.[0] || (shared ? this.live().filter(e => Date.now() - e.to < 60 * DAY).sort((a, b) => b.to - a.to)[0] : null);
    if (last) for (const [l, doc] of [[loose, 0], [docs, 1]]) if (l.length) { out.push({ i: l.splice(0), title: last.name, when: dayText(last.from, last.to), shared: true, path: last.path, sub: true, ask: doc ? 'doc' : 'sinfecha', others: '', doc: doc ? 1 : 0, ...(doc ? { foto: 0, video: 0 } : {}) }); const g = out.at(-1); if (doc) g.doc = g.i.length; else Object.assign(g, kinds(g.i)); }
    if (docs.length) out.push({ i: docs, title: 'Documentos', path: u.folder, make: 'Documentos', doc: docs.length, foto: 0, video: 0 }); return { groups: out, loose, days: days.size + new Set([...ev.values()].flat().map(i => start(rows[i].w))).size };
  }
  /** The folder where most things of that same day already are. */
  near(tops, from, here = '') {
    const own = new RegExp('^(' + this.c.data.users.map(x => x.folder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(/(iPhone|iPad|Dron|Osmo|Android|Fotos|Otros|Documentos))?$'), n = new Map(), w = tops ? { sql: '(' + tops.map(() => "ruta like ? escape '\\'").join(' or ') + ')', args: tops.map(t => t.replace(/[\\%_]/g, '\\$&') + '/%') } : { sql: '1', args: [] };
    for (const c of this.c.eye.db.prepare(`select ruta, sitio from cosas where hecha>=? and hecha<? and ${w.sql}`).all(from, from + DAY, ...w.args)) { const f = c.ruta.split('/').slice(0, -1).join('/'); if (!f || f === this.shared || own.test(f) || (here && c.sitio && !c.sitio.startsWith(here))) continue; n.set(f, (n.get(f) || 0) + 1); }
    const b = [...n].sort((x, y) => y[1] - x[1])[0]; return b ? { path: b[0], n: b[1] } : null;
  }
}
