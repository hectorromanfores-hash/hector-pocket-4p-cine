// What there is in the folder: a small list kept beside the program (never in the folder itself), with a small picture of
// each thing, a light copy of each video and, when the assistant has looked at it, a few words about what it is.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { place } from './gente.mjs';

const EXT = { foto: 'jpg jpeg png gif webp heic heif avif bmp tif tiff dng', video: 'mp4 mov m4v webm mkv avi mts m2ts 3gp mpg mpeg', doc: 'pdf doc docx odt rtf txt md xls xlsx ods csv ppt pptx odp pages numbers key', audio: 'mp3 m4a wav aac flac ogg opus' };
const KIND = new Map(Object.entries(EXT).flatMap(([k, v]) => v.split(' ').map(e => [e, k])));
export const stem = p => p.replace(/\.[^./]+$/, ''), still = n => /\.(hei[cf]|jpe?g)$/i.test(n), brief = (secs, size) => (secs ? secs < 5 : size < 12e6);
export const kindOf = n => KIND.get(n.split('.').pop().toLowerCase()) || 'otro';
const MONTHS = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' '), DAYS = 'domingo lunes martes miércoles jueves viernes sábado'.split(' ');
const wait = ms => new Promise(r => setTimeout(r, ms));

/** Runs a tool quietly, behind whatever the person is doing. */
export function run(bin, args, { input, limit = 600e3, max = 64e6, signal } = {}) {
  return new Promise((yes, no) => {
    const p = spawn(bin, args, { windowsHide: true, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'], signal }), out = []; let n = 0, err = '';
    try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed */ }
    const t = setTimeout(() => p.kill('SIGKILL'), limit);
    p.stdout.on('data', d => { n += d.length; if (n > max) p.kill('SIGKILL'); else out.push(d); }); p.stderr.on('data', d => { err = (err + d).slice(-1500); });
    p.on('error', e => { clearTimeout(t); no(e); }); p.on('close', c => { clearTimeout(t); c === 0 ? yes(Buffer.concat(out)) : no(new Error(path.basename(bin) + ' ' + c + ' ' + err.trim().split('\n').slice(-2).join(' | '))); });
    if (input) { p.stdin.on('error', () => {}); p.stdin.end(input); }
  });
}

export class Eye {
  constructor({ disk, home, cache, tools, brain, faces = null, people = () => [], busy = async () => false }) {
    Object.assign(this, { disk, tools, brain, faces, people, busy }); this.mini = path.join(cache, 'mini'); this.light = path.join(cache, 'ligero'); this.off = false; this.bad = new Map(); this.now = '';
    fs.mkdirSync(this.mini, { recursive: true }); fs.mkdirSync(this.light, { recursive: true });
    const db = this.db = new DatabaseSync(path.join(home, 'indice.db'));
    db.exec(`pragma journal_mode=wal; pragma synchronous=normal;
      create table if not exists cosas(id integer primary key, ruta text unique, nombre text, tipo text, peso integer, fecha integer, hecha integer, ancho integer, alto integer, dura real, lat real, lon real, aparato text, info integer default 0, mini integer default 0, ligero integer default 0, visto integer default 0, que text default '', texto text default '', gente integer);
      create index if not exists c_hecha on cosas(hecha); create virtual table if not exists busca using fts5(todo, tokenize='unicode61 remove_diacritics 2');`);
    // Since 1.3: where, who (only who asked for it), how many faces, what is said, and whether each was looked at.
    const has = new Set(db.prepare('pragma table_info(cosas)').all().map(c => c.name)), add = (n, t) => { if (!has.has(n)) db.exec(`alter table cosas add column ${n} ${t}`); };
    add('sitio', 'text'); add('caras', 'integer default 0'); add('quienes', "text default ''"); add('cuantas', 'integer'); add('oido', 'integer default 0'); add('dicho', "text default ''"); add('autor', "text default ''"); const dated = !has.has('sabida'); add('sabida', 'integer default 0'); if (dated) db.exec("update cosas set info=0 where tipo in ('foto','video')"); this.authors = new Map();
    this.q = new Map(); if (!has.has('sitio')) for (const c of db.prepare('select id from cosas').all()) this.words(c.id);
  }
  p(sql) { let s = this.q.get(sql); if (!s) this.q.set(sql, s = this.db.prepare(sql)); return s; }
  get(id) { return this.p('select * from cosas where id=?').get(id); }
  at(ruta) { return this.p('select * from cosas where ruta=?').get(ruta); }
  full(c) { return path.join(this.disk.real, ...c.ruta.split('/')); }
  start() { this.loop(); }
  stop() { this.off = true; this.halt?.abort(); }
  /** Something came, moved or went. */
  poke() { this.fresh = true; this.wake?.(); }

  // ---- the list
  async scan() {
    this.fresh = false; const seen = new Map(), walk = async (dir, rel) => {
      for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (e.name.startsWith('.') || e.name.startsWith('~')) continue; const r = rel ? rel + '/' + e.name : e.name, f = path.join(dir, e.name);
        if (e.isDirectory()) await walk(f, r); else if (e.isFile()) { const s = await fsp.stat(f).catch(() => null); if (s) seen.set(r, { s: s.size, t: Math.round(s.mtimeMs) }); }
      }
    };
    await fsp.access(this.disk.real); await walk(this.disk.real, '');
    const gone = new Map(); for (const c of this.p('select id,ruta,nombre,peso,fecha from cosas').all()) { const x = seen.get(c.ruta); if (x && x.s === c.peso && Math.abs(x.t - c.fecha) < 2500) seen.delete(c.ruta); else gone.set(c.id, c); }
    // The same thing in another place keeps all that is known about it.
    const by = new Map(); for (const c of gone.values()) by.set(c.peso + '|' + c.fecha, c);
    this.db.exec('begin'); try {
      for (const [r, x] of seen) {
        const old = by.get(x.s + '|' + x.t), name = r.split('/').pop();
        if (old && gone.has(old.id) && !this.at(r)) { gone.delete(old.id); this.p('update cosas set ruta=?, nombre=? where id=?').run(r, name, old.id); this.words(old.id); seen.delete(r); }
      }
      for (const c of gone.values()) this.forget(c.id);
      for (const [r, x] of seen) { const i = this.p('insert into cosas(ruta,nombre,tipo,peso,fecha,hecha) values(?,?,?,?,?,?)').run(r, r.split('/').pop(), kindOf(r), x.s, x.t, x.t); const by = this.authors.get(r); if (by) { this.p('update cosas set autor=? where ruta=?').run(by, r); this.authors.delete(r); } this.words(Number(i.lastInsertRowid)); }
      this.db.exec('commit'); this.dusty = true;
    } catch (e) { this.db.exec('rollback'); throw e; }
  }
  /** A Live photo of the iPhone is two files with one name: the photo and a few seconds of film. Which goes with which. */
  lives() {
    if (this.twins && !this.dusty) return this.twins; this.dusty = false; const by = new Map(), photo = new Map(), film = new Map(), rows = this.p("select id,ruta,nombre,tipo,dura,peso from cosas where tipo='foto' or (tipo='video' and nombre like '%.mov')").all();
    for (const c of rows) if (c.tipo === 'foto' && still(c.nombre)) { const k = stem(c.ruta).toLowerCase(); if (!by.has(k) || /\.hei[cf]$/i.test(c.nombre)) by.set(k, c.id); }
    for (const c of rows) if (c.tipo === 'video' && brief(c.dura, c.peso)) { const p = by.get(stem(c.ruta).toLowerCase()); if (p && !photo.has(p)) { photo.set(p, c); film.set(c.id, p); } }
    this.db.exec('create temp table if not exists vivas(id integer primary key); delete from temp.vivas'); const add = this.p('insert into temp.vivas(id) values(?)'); for (const k of film.keys()) add.run(k);
    return this.twins = { photo, film };
  }
  /** A list to be shown: the film of a Live photo is not a thing apart, it is that photo. */
  fold(l, films = false, no = null) {
    const { film } = this.lives(), had = new Set(), out = []; for (const x of l) { let c = x; if (film.has(x.id)) { if (films) continue; c = this.get(film.get(x.id)); if (!c || no?.has(c.id)) continue; } if (!had.has(c.id)) { had.add(c.id); out.push(c); } } return out;
  }
  forget(id) { this.dusty = true; this.p('delete from cosas where id=?').run(id); this.p('delete from busca where rowid=?').run(id); this.bad.delete(id); for (const f of [this.small(id), this.large(id), this.lite(id)]) fs.rm(f, { force: true }, () => {}); }
  small(id) { return path.join(this.mini, id + '.jpg'); } large(id) { return path.join(this.mini, id + '.g.jpg'); } lite(id) { return path.join(this.light, id + '.mp4'); }
  /** The words by which it can be found. */
  words(id) {
    const c = this.get(id); if (!c) return; const d = new Date(c.hecha), m = d.getMonth(), season = ['invierno', 'primavera', 'verano', 'otoño'][Math.floor(((m + 1) % 12) / 3)];
    const kind = { foto: 'foto imagen', video: 'vídeo', doc: 'documento papel archivo', audio: 'audio sonido' }[c.tipo] || '';
    this.p('delete from busca where rowid=?').run(id); this.p('insert into busca(rowid,todo) values(?,?)').run(id, [c.ruta.replace(/[/_.-]/g, ' '), c.nombre, kind, MONTHS[m], d.getFullYear(), DAYS[d.getDay()], season, c.aparato, /DJI|^FC\d|Osmo|Pocket/i.test(c.aparato + ' ' + c.nombre) ? (/Osmo|Pocket|OP4/i.test(c.aparato + ' ' + c.ruta) ? 'osmo pocket' : 'dron drone desde el aire') : '', c.sitio, c.que, c.texto, c.dicho].filter(Boolean).join(' '));
  }

  /** It was moved here, not by the person: the list knows at once. */
  moved(id, ruta) { this.dusty = true; const old = this.at(ruta); if (old && old.id !== id) this.forget(old.id); this.p('update cosas set ruta=?, nombre=? where id=?').run(ruta, ruta.split('/').pop(), id); this.words(id); }

  // ---- the work, one thing at a time: first what is seen in the lists, then the light copies, then the assistant's look
  async loop() {
    let last = 0; while (!this.off) {
      try {
        if (this.fresh || Date.now() - last > 90e3) { await this.scan(); last = Date.now(); }
        if (await this.step()) continue;
      } catch (e) { console.error('índice', e.message); }
      this.now = ''; await Promise.race([wait(8000), new Promise(r => { this.wake = r; })]); await wait(300);
    }
  }
  next(where) { return this.p(`select * from cosas where ${where} order by hecha desc limit 40`).all().find(c => (this.bad.get(c.id + where) || 0) < Date.now()); }
  async step() {
    if (!this.tools.ffmpeg) return false;
    const work = async (where, name, f) => {
      const c = this.next(where); if (!c) return false; this.now = `${name}: ${c.nombre}`;
      try { await f(c); } catch (e) { if (this.brain.talking && name === 'Aprendiendo') return true; const k = c.id + where, n = (this.tries ||= new Map()).get(k) || 0; this.tries.set(k, n + 1); this.bad.set(k, Date.now() + Math.min(24, 0.05 * 6 ** n) * 3600e3); console.error(name, c.tipo, c.nombre.split('.').pop(), e.message); if (where === 'info=0' && n >= 2) this.set(c.id, { info: 1 }); }
      return true;
    };
    if (await work('info=0', 'Mirando', c => this.look(c))) return true;
    if (await work("mini=0 and info=1 and tipo in ('foto','video','doc')", 'Miniatura', c => this.shrink(c))) return true;
    if (await work("sitio is null and info=1 and lat is not null", 'Sitio', c => this.set(c.id, { sitio: place(c.lat, c.lon) }))) return true;
    const quiet = !(await this.busy());
    // To be found comes first: what is seen and who, side by side, the videos before the photos.
    const seek = x => work(`visto=0 and ${x}info=1 and mini>0`, 'Aprendiendo', c => this.learn(c)), whose = x => work(`caras=0 and mini=1 and tipo in (${x})`, 'Buscando caras', c => this.meet(c)), can = quiet && this.brain.can && !this.brain.talking, known = quiet && this.faces?.can && this.people().length;
    // The faces are looked for beside the rest, on the processor: what is seen goes on the card and need not wait.
    if (known && !this.lane) { this.lane = (async () => (await whose("'video'")) || (await whose("'foto','video'")))().catch(e => { console.error('caras', e.message); }).finally(() => { this.lane = null; }); }
    // What is everybody's is opened by many, on their phones: its light copies do not wait for the assistant.
    if (quiet && await work("ruta like 'Compartida/%' and ligero=0 and info=1 and tipo='video'", 'Copia ligera', c => this.copy(c))) return true;
    if (can && (await seek("tipo='video' and ") || await seek(''))) return true;
    if (this.lane && await this.lane) return true;
    if (quiet && await work("ligero=0 and info=1 and tipo='video'", 'Copia ligera', c => this.copy(c))) return true;
    if (quiet && this.brain.voice && await work("oido=0 and info=1 and tipo='video'", 'Escuchando', c => this.listen(c))) return true;
    return false;
  }
  set(id, o) { if ('dura' in o) this.dusty = true; const k = Object.keys(o); this.p(`update cosas set ${k.map(x => x + '=?').join(',')} where id=?`).run(...k.map(x => o[x] ?? null), id); this.words(id); }

  async look(c) {
    const f = this.full(c), o = { info: 1 };
    if (c.tipo === 'foto') { const e = await exif(f); if (e.taken) o.hecha = e.taken; if (e.model) o.aparato = e.model; if (e.lat != null) { o.lat = e.lat; o.lon = e.lon; } }
    // WhatsApp takes the date out of the photo, but on Android it leaves the day in the name.
    if (c.tipo === 'foto' && !o.hecha) { const w = /(?:IMG|VID)-(20\d\d)(\d\d)(\d\d)-WA\d|WhatsApp \w+ (20\d\d)-(\d\d)-(\d\d)/i.exec(c.nombre), d = w && new Date(w[1] || w[4], (w[2] || w[5]) - 1, w[3] || w[6], 12).getTime(); if (d > 1.2e12 && d < Date.now() + 864e5) o.hecha = d; }
    if (c.tipo === 'video') {
      const j = JSON.parse(await run(this.tools.ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', f], { limit: 60e3 })), v = j.streams.find(s => s.codec_type === 'video'), t = { ...v?.tags, ...j.format.tags };
      const when = Date.parse(t['com.apple.quicktime.creationdate'] || t.creation_time || ''); if (when > 9e11) o.hecha = when;
      o.dura = Number(j.format.duration) || 0; o.ancho = v?.width || 0; o.alto = v?.height || 0; const m = t['com.apple.quicktime.model'] || (/DJI/i.test(JSON.stringify(t)) ? 'DJI' : ''); if (m) o.aparato = m;
      const g = /^([+-][\d.]+)([+-][\d.]+)/.exec(t['com.apple.quicktime.location.ISO6709'] || ''); if (g) { o.lat = +g[1]; o.lon = +g[2]; }
    }
    if (c.tipo === 'doc') o.texto = (await words(f)).slice(0, 20000);
    if (o.hecha) o.sabida = 1; this.set(c.id, o); await this.onseen?.(this.get(c.id));
  }
  /** A small picture for the lists and a larger one for the assistant. */
  async shrink(c) {
    if (c.tipo === 'doc') return this.sheet(c);
    let f = this.full(c), pre = [], input, turn = ''; const bin = this.tools.ffmpeg, S = n => `scale=${n}:${n}:force_original_aspect_ratio=decrease:force_divisible_by=2`;
    const save = async (args, g, s) => { for (const [vf, to] of [[g, this.large(c.id)], [s, this.small(c.id)]]) { const b = plain(await run(bin, ['-v', 'error', '-y', ...args(vf), '-frames:v', '1', '-map_metadata', '-1', '-q:v', '4', '-f', 'mjpeg', '-'], { input, limit: 180e3 })); if (b.length < 200) throw new Error('sin imagen'); await fsp.writeFile(to, b); } };
    if (c.tipo === 'foto') {
      ({ pre, input, turn, f } = await this.photo(c));
      await save(vf => [...pre, '-i', f, '-vf', turn + vf + ',format=yuvj420p'], S(1024), S(320));
    } else {
      const d = c.dura || 0, tone = await this.tone(f), at = x => ['-ss', String(Math.max(0, d * x).toFixed(2))];
      input = undefined; const pic = vf => ['-ss', String(Math.min(1, d * 0.1).toFixed(2)), '-i', f, '-map', '0:v:0', '-vf', tone + vf + ',format=yuvj420p'];
      // Four moments together, for the assistant.
      const four = d > 4 ? () => [...[0.06, 0.34, 0.62, 0.9].flatMap(x => [...at(x), '-i', f]), '-filter_complex', [0, 1, 2, 3].map(i => `[${i}:v:0]${tone}scale=640:640:force_original_aspect_ratio=decrease,pad=640:640:-1:-1,setsar=1[p${i}]`).join(';') + ';[p0][p1][p2][p3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0,format=yuvj420p'] : null;
      await save(vf => (vf ? pic(vf) : four()), four ? '' : S(1024), S(320));
    }
    this.set(c.id, { mini: 1 });
  }
  /** How to read a photo the right way up, whatever its kind. */
  async photo(c) {
    const f = this.full(c); if (/\.(heic|heif)$/i.test(c.nombre)) { const h = await heic(await fsp.readFile(f)); return { input: h.data, pre: ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${h.w}x${h.h}`], f: '-', turn: '' }; }
    const o = (await exif(f)).turn; return { f, pre: ['-noautorotate'], turn: { 3: 'hflip,vflip,', 6: 'transpose=1,', 8: 'transpose=2,', 2: 'hflip,', 4: 'vflip,', 5: 'transpose=0,', 7: 'transpose=3,' }[o] || '' };
  }
  /** The first page of a paper; of the kinds that cannot be drawn here, its first lines. */
  async sheet(c) {
    let b = null; if (/\.pdf$/i.test(c.nombre) && c.peso < 150e6) b = await firstPage(await fsp.readFile(this.full(c)));
    if (!b) return this.set(c.id, { mini: 2 });
    for (const [n, to] of [[1400, this.large(c.id)], [320, this.small(c.id)]]) { const j = await run(this.tools.ffmpeg, ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${b.w}x${b.h}`, '-i', '-', '-vf', `scale=${n}:${n}:force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuvj420p`, '-frames:v', '1', '-q:v', '4', '-f', 'mjpeg', '-'], { input: b.data, limit: 60e3 }); if (j.length < 200) throw new Error('sin imagen'); await fsp.writeFile(to, j); }
    this.set(c.id, { mini: 1 });
  }
  /** Raw points, for the faces. */
  async points(args, input) { const b = await run(this.tools.ffmpeg, ['-v', 'error', ...args, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'ppm', '-pix_fmt', 'rgb24', '-'], { input, limit: 120e3 }); const h = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(b.toString('latin1', 0, 60)); if (!h) throw new Error('sin imagen'); return { w: +h[1], h: +h[2], rgb: b.subarray(h[0].length).toString('base64') }; }
  /** Which of the people who asked for it are in a photo or a video. Of anybody else, only how many there are. */
  async meet(c) {
    const people = this.people(), round = this.round || 0, size = 'scale=1600:1600:force_original_aspect_ratio=decrease:force_divisible_by=2', who = new Set(); let most = 0;
    const see = async pics => { const r = await this.faces.who(pics, people); r.who.forEach(x => who.add(x)); most = Math.max(most, r.seen); };
    if (c.tipo === 'foto') { const p = await this.photo(c); await see([await this.points([...p.pre, '-i', p.f, '-vf', p.turn + size], p.input)]); }
    else { const f = this.full(c), tone = await this.tone(f), d = c.dura || 0, n = Math.max(1, Math.min(24, Math.round(d / 2))); for (let i = 0; i < n; i++) { if (this.off || round !== (this.round || 0)) return; await see([await this.points(['-ss', String((d * (i + 0.5) / n).toFixed(2)), '-i', f, '-map', '0:v:0', '-vf', tone + size])]); } }
    if (round === (this.round || 0)) this.set(c.id, { caras: 1, quienes: who.size ? ',' + [...who].join(',') + ',' : '', cuantas: most });
  }
  /** Somebody came to be recognised, or no longer wants it. */
  again(gone) { this.round = (this.round || 0) + 1; if (gone) for (const c of this.p('select id,quienes from cosas where quienes like ?').all(`%,${gone},%`)) this.p('update cosas set quienes=? where id=?').run(c.quienes.replace(`,${gone},`, ',').replace(/^,$/, ''), c.id); else this.p("update cosas set caras=0 where tipo in ('foto','video')").run(); for (const k of this.bad.keys()) if (String(k).includes('caras=0')) this.bad.delete(k); this.wake?.(); }
  /** What is said in a video, a piece at a time so that somebody who asks can go first. */
  async listen(c) {
    const f = this.full(c), a = String(await run(this.tools.ffprobe, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', f], { limit: 60e3 })).trim(); let t = '';
    if (a) for (let at = 0; at < Math.min(c.dura || 0, 5400) && t.length < 20000; at += 24) { if (this.off) return; if (await this.busy()) { await wait(2000); return; } const s = await run(this.tools.ffmpeg, ['-v', 'error', '-ss', String(at), '-t', '25', '-i', f, '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { limit: 120e3 }); if (s.length > 16000) t += ' ' + await this.brain.words(s); }
    this.set(c.id, { oido: 1, dicho: t.trim().slice(0, 20000) });
  }
  async tone(f) {
    const t = String(await run(this.tools.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=color_transfer', '-of', 'csv=p=0', f], { limit: 60e3 }));
    return /arib-std-b67|smpte2084/.test(t) ? 'scale=1280:1280:force_original_aspect_ratio=decrease:force_divisible_by=2,zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,' : '';
  }
  /** Something that a phone opens at once; the original is not touched. */
  async copy(c) {
    if (c.dura > 0 && c.peso / c.dura < 450e3 && /\.(mp4|m4v)$/i.test(c.nombre) && Math.min(c.ancho, c.alto) <= 1080) return this.set(c.id, { ligero: 2 });
    const s = await fsp.statfs(this.light); if (Number(s.bavail) * Number(s.bsize) < 30e9 + c.dura * 5e5) throw new Error('poco sitio para copias ligeras');
    const f = this.full(c), to = this.lite(c.id), tmp = to + '.nuevo', tone = await this.tone(f); this.halt = new AbortController();
    const go = (dec, enc) => run(this.tools.ffmpeg, ['-v', 'error', '-y', ...dec, '-i', f, '-map', '0:v:0', '-map', '0:a:0?', '-vf', `${tone}scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)',fps='min(30,source_fps)',format=yuv420p`, ...enc, '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', '-map_metadata', '-1', '-f', 'mp4', tmp], { limit: 6 * 3600e3, signal: this.halt.signal });
    const nv = ['-c:v', 'h264_nvenc', '-preset', 'p4', '-b:v', '2500k', '-maxrate', '4000k', '-bufsize', '6000k', '-g', '60'], cpu = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-maxrate', '4000k', '-bufsize', '8000k', '-g', '60'];
    const watch = setInterval(async () => { if (await this.busy()) this.halt.abort(); }, 5000);
    try { if (this.nv !== false) try { await go(['-hwaccel', 'cuda'], nv); this.nv = true; } catch (e) { if (this.halt.signal.aborted) throw e; if (!this.nv) this.nv = false; await go([], cpu); } else await go([], cpu); await fsp.rename(tmp, to); this.set(c.id, { ligero: 1 }); }
    catch (e) { await fsp.rm(tmp, { force: true }); if (this.halt.signal.aborted) { await wait(2000); return; } throw e; } finally { clearInterval(watch); }
  }
  async learn(c) {
    const t0 = Date.now(), r = await this.brain.describe(c, c.tipo === 'doc' ? null : await fsp.readFile(this.large(c.id)), c.tipo === 'doc' && c.mini === 1 ? await fsp.readFile(this.large(c.id)).catch(() => null) : null); if (!r) throw new Error('el asistente no responde');
    this.set(c.id, { visto: 1, que: r.que, gente: r.gente, ...(c.tipo === 'doc' ? {} : { texto: r.texto }) }); (this.times ||= []).push(Date.now() - t0); this.times = this.times.slice(-50);
  }
  progress() { const n = (w) => this.p(`select count(*) n from cosas where ${w}`).get().n; return { all: n("tipo in ('foto','video','doc')"), learnt: n('visto=1'), light: n("tipo='video' and ligero=0"), faces: this.people().length ? n("tipo in ('foto','video') and caras=0") : 0, heard: n("tipo='video' and oido=1 and dicho<>''"), placed: n("sitio<>''"), sheets: n("tipo='doc' and mini=1"), spoken: n("tipo='video' and oido=0"), now: this.now }; }
}

// ---- pictures
const plain = b => { if (b[0] !== 0xff || b[1] !== 0xd8) return b; const out = [b.subarray(0, 2)]; let i = 2; while (i + 4 < b.length && b[i] === 0xff && b[i + 1] !== 0xda) { const n = 2 + b.readUInt16BE(i + 2); if (b[i + 1] !== 0xe1) out.push(b.subarray(i, i + n)); i += n; } out.push(b.subarray(i)); return Buffer.concat(out); };
let lib = null;
async function heic(b) {
  if (!lib) { const m = (await import('libheif-js/wasm-bundle.js')).default; if (m.ready) await m.ready; lib = m; }
  const d = new lib.HeifDecoder(), im = d.decode(b); if (!im.length) throw new Error('HEIC ilegible'); const w = im[0].get_width(), h = im[0].get_height(), data = new Uint8ClampedArray(w * h * 4);
  await new Promise((y, n) => im[0].display({ data, width: w, height: h }, r => (r ? y() : n(new Error('HEIC'))))); im.forEach(x => x.free?.()); return { w, h, data: Buffer.from(data.buffer) };
}
export async function exif(f) {
  const h = await fsp.open(f, 'r'); try {
    const apple = /\.(heic|heif)$/i.test(f), b = Buffer.alloc(apple ? Math.min(30e6, (await h.stat()).size) : 400e3), n = (await h.read(b, 0, b.length, 0)).bytesRead, all = b.subarray(0, n); let at = [all.indexOf('Exif\0\0MM\0*', 0, 'latin1'), all.indexOf('Exif\0\0II*\0', 0, 'latin1')].filter(i => i >= 0).sort((x, y) => x - y)[0] ?? -1;
    if (at < 0 && apple) { const x = [all.indexOf('MM\0*\0\0\0\x08', 0, 'latin1'), all.indexOf('II*\0\x08\0\0\0', 0, 'latin1')].filter(i => i >= 0); at = x.length ? Math.min(...x) - 6 : -1; } if (at < 0) return {};
    const t = b.subarray(at + 6, n), le = t.toString('latin1', 0, 2) === 'II', u16 = o => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), u32 = o => (le ? t.readUInt32LE(o) : t.readUInt32BE(o)), out = {};
    const dir = o => { const m = new Map(); const k = u16(o); for (let i = 0; i < k && i < 200; i++) { const e = o + 2 + i * 12; m.set(u16(e), { type: u16(e + 2), n: u32(e + 4), at: e + 8 }); } return m; };
    const str = e => { const o = e.n > 4 ? u32(e.at) : e.at; return t.toString('latin1', o, o + e.n).replace(/\0.*$/s, '').trim(); }, rat = (o, i) => u32(o + i * 8) / (u32(o + i * 8 + 4) || 1);
    const a = dir(u32(4)); if (a.has(0x112)) out.turn = u16(a.get(0x112).at); if (a.has(0x110)) out.model = str(a.get(0x110)); let when = a.has(0x132) ? str(a.get(0x132)) : '';
    if (a.has(0x8769)) { const x = dir(u32(a.get(0x8769).at)); if (x.has(0x9003)) when = str(x.get(0x9003)); }
    const w = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(when); if (w && +w[1] > 1980) out.taken = new Date(+w[1], w[2] - 1, +w[3], +w[4], +w[5], +w[6]).getTime();
    if (a.has(0x8825)) { const g = dir(u32(a.get(0x8825).at)); if (g.has(2) && g.has(4)) { const deg = (e, r) => { const o = u32(e.at), v = rat(o, 0) + rat(o, 1) / 60 + rat(o, 2) / 3600; return /[SW]/.test(r) ? -v : v; }; out.lat = deg(g.get(2), str(g.get(1))); out.lon = deg(g.get(4), str(g.get(3))); } }
    return out;
  } catch { return {}; } finally { await h.close(); }
}

// ---- papers
let pdfium = null;
/** The first page of a PDF, drawn on white. */
export async function firstPage(b) {
  pdfium ||= import('@hyzyla/pdfium').then(m => m.PDFiumLibrary.init()); const lib = await pdfium; let d; try { d = await lib.loadDocument(b); } catch { return null; }
  try { const p = d.getPage(0), z = p.getOriginalSize(), r = await p.render({ scale: Math.min(3, 1400 / Math.max(z.originalWidth, z.originalHeight)), render: 'bitmap' }); return { w: r.width, h: r.height, data: Buffer.from(r.data) }; } finally { d.destroy(); }
}
const xml = t => t.replace(/<(?:\/w:p|\/a:p|\/text:p|\/row|w:br|\/text:h)[^>]*>/g, '\n').replace(/<(?:\/c|w:tab|\/w:tc)[^>]*>/g, ' ').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
const tidy = t => t.replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
/** The parts of a zipped document that hold its words. */
function unzip(b, want) {
  let e = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (e < 0) return ''; let o = b.readUInt32LE(e + 16), n = b.readUInt16LE(e + 10), out = '';
  while (n-- && o + 46 < b.length) { const m = b.readUInt16LE(o + 10), c = b.readUInt32LE(o + 20), l = b.readUInt16LE(o + 28), x = b.readUInt16LE(o + 30), k = b.readUInt16LE(o + 32), at = b.readUInt32LE(o + 42), name = b.toString('utf8', o + 46, o + 46 + l); if (want.test(name) && out.length < 4e6) { const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), d = b.subarray(s, s + c); out += '\n' + (m === 8 ? zlib.inflateRawSync(d, { maxOutputLength: 30e6 }) : d).toString('utf8'); } o += 46 + l + x + k; }
  return out;
}
export async function words(f) {
  const s = await fsp.stat(f), x = f.split('.').pop().toLowerCase(); if (s.size > 150e6) return '';
  const b = await fsp.readFile(f);
  if (/^(txt|md|csv)$/.test(x)) { const t = b.subarray(0, 200e3).toString('utf8'); return tidy(t.includes('\ufffd') ? b.subarray(0, 200e3).toString('latin1') : t); }
  if (/^(docx|xlsx|pptx|odt|ods|odp)$/.test(x)) return tidy(xml(unzip(b, /^(word\/(document|header\d*|footer\d*)|xl\/sharedStrings|ppt\/slides\/slide\d+|content)\.xml$/)));
  if (x === 'rtf') return tidy(b.toString('latin1').replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\{\\\*[^{}]*\}/g, '').replace(/\\par[d]?\b/g, '\n').replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, ''));
  if (/^(doc|xls|ppt)$/.test(x)) return tidy((b.toString('utf16le').match(/[\x20-\x7e\u00a1-\u017f\n\r]{6,}/g) || []).concat(b.toString('latin1').match(/[\x20-\x7e\xa1-\xff]{12,}/g) || []).join('\n').slice(0, 60000));
  if (x === 'pdf') {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'); const job = getDocument({ data: new Uint8Array(b), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 }), d = await job.promise; let t = '';
    try { for (let i = 1; i <= Math.min(d.numPages, 30) && t.length < 20000; i++) { const p = await d.getPage(i); t += (await p.getTextContent()).items.map(y => y.str + (y.hasEOL ? '\n' : ' ')).join('') + '\n'; p.cleanup(); } } finally { await job.destroy(); } return tidy(t);
  }
  return '';
}
/** A scanned PDF is a photo inside a folder: this takes the first photos out. */
export async function scans(f) {
  const b = await fsp.readFile(f), out = []; let i = 0; while (out.length < 2 && (i = b.indexOf('/DCTDecode', i)) >= 0) { const s = b.indexOf(Buffer.from([0xff, 0xd8, 0xff]), i), e = s < 0 ? -1 : b.indexOf('endstream', s); if (e < 0) break; if (e - s > 30e3 && s - i < 3000) out.push(b.subarray(s, e)); i = e; } return out;
}
