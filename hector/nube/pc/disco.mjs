// The folder that people see. Nothing here can name anything outside it, and nothing here deletes.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const BLOCK = 8 * 1024 * 1024, AHEAD = 8;       // blocks that may be on their way beyond the last sure one
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** `again`: the phone may simply go on from where it was. */
export class Fail extends Error { constructor(t, again = false) { super(t); this.again = again; } }

/** A name good for Windows, or a complaint in plain words. */
export function clean(name) {
  const t = String(name ?? '').normalize('NFC').replace(/[\u0000-\u001f<>:"/\\|?*]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').replace(/[. ]+$/, '');
  if (!t || t.length > 180 || RESERVED.test(t)) throw new Fail('Ese nombre no vale. Prueba con otro.');
  return t;
}

/** The same name, or with a number when it is taken: nothing goes over anything. */
async function place(from, dir, name) {
  const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 1; i < 1000; i++) { const n = i === 1 ? name : `${stem} (${i})${ext}`, to = path.join(dir, n); if (fs.existsSync(to)) continue; await fsp.rename(from, to); return n; }
  throw new Fail('Hay demasiados con ese nombre.');
}
const BIN = '.papelera';

export class Disk {
  constructor(root) { this.root = path.resolve(root); this.busy = new Map(); this.clean = new Map(); }
  async ready() { await fsp.mkdir(this.root, { recursive: true }); this.real = await fsp.realpath(this.root); }
  /** `base` is what this person sees as the top; `rel` comes from the phone. */
  async at(base, rel = '') {
    const parts = String(rel).split('/').filter(Boolean);
    if (parts.length > 20) throw new Fail('Hay demasiadas carpetas una dentro de otra.');
    for (const p of parts) if (p === '..' || clean(p) !== p) throw new Fail('Esa carpeta no existe.');
    const full = path.join(this.real, ...(base ? [base] : []), ...parts);
    let real; try { real = await fsp.realpath(full); } catch { throw new Fail('Esa carpeta ya no está.'); }
    // A shortcut inside the folder must not lead out of it.
    const top = path.join(this.real, base || '');
    if (real !== top && !real.startsWith(top + path.sep)) throw new Fail('Esa carpeta no existe.');
    return real;
  }
  async list(base, rel) {
    const dir = await this.at(base, rel), out = [];
    for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name.startsWith('~') || !(e.isDirectory() || e.isFile())) continue;
      if (e.isDirectory()) out.push({ n: e.name, d: 1 });
      else { const s = await fsp.stat(path.join(dir, e.name)).catch(() => null); if (s) out.push({ n: e.name, s: s.size, t: Math.round(s.mtimeMs) }); }
    }
    return out.sort((a, b) => (b.d || 0) - (a.d || 0) || a.n.localeCompare(b.n, 'es', { numeric: true })).slice(0, 5000);
  }
  async mkdir(base, rel, name) { const dir = await this.at(base, rel), n = clean(name); await fsp.mkdir(path.join(dir, n)).catch(e => { if (e.code !== 'EEXIST') throw e; }); return n; }
  async rename(base, rel, to) {
    const parts = String(rel).split('/').filter(Boolean); if (!parts.length) throw new Fail('Esa carpeta no se puede cambiar.');
    const from = await this.at(base, rel), n = clean(to), next = path.join(path.dirname(from), n);
    this.still(from);
    if (next.toLowerCase() !== from.toLowerCase() && fs.existsSync(next)) throw new Fail('Ya hay algo con ese nombre.');
    await fsp.rename(from, next); return n;
  }
  still(full) { for (const k of this.busy.keys()) if (k === full || k.startsWith(full + path.sep)) throw new Fail('Se está guardando algo ahí. Espera a que acabe.'); }

  // ---- only for the owner
  async move(rel, to) {
    const from = await this.at('', rel), dir = await this.at('', to); if (from === this.real) throw new Fail('Eso no se puede mover.');
    if (!(await fsp.stat(dir)).isDirectory()) throw new Fail('Elige una carpeta.');
    if (dir === from || dir.startsWith(from + path.sep)) throw new Fail('No se puede meter una carpeta dentro de ella misma.');
    this.still(from); if (path.dirname(from) === dir) return path.basename(from); return place(from, dir, path.basename(from));
  }
  /** Deleting is moving to the bin, with a note of where it was. */
  async bin(rel, mate = '') {
    const from = await this.at('', rel); if (from === this.real) throw new Fail('Eso no se puede borrar.'); this.still(from);
    const id = Date.now().toString(36) + crypto.randomBytes(4).toString('hex'), dir = path.join(this.real, BIN, id), s = await fsp.stat(from); await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, 'nota.json'), JSON.stringify({ from: path.relative(this.real, from).split(path.sep).join('/'), at: Date.now(), d: s.isDirectory() ? 1 : 0, ...(mate ? { con: mate } : {}), s: s.isDirectory() ? await weigh(from) : s.size }));
    try { await fsp.mkdir(path.join(dir, 'x')); await fsp.rename(from, path.join(dir, 'x', path.basename(from))); } catch (e) { await fsp.rm(dir, { recursive: true, force: true }); throw e; }
    return id;
  }
  async binned() {
    const top = path.join(this.real, BIN), out = []; for (const id of await fsp.readdir(top).catch(() => [])) { try { out.push({ id, ...JSON.parse(await fsp.readFile(path.join(top, id, 'nota.json'), 'utf8')) }); } catch { /* not one of ours */ } }
    return out.sort((a, b) => b.at - a.at);
  }
  binAt(id) { if (!/^[a-z0-9]{10,30}$/.test(String(id))) throw new Fail('Eso ya no está en la papelera.'); return path.join(this.real, BIN, id); }
  async back(id) {
    const dir = this.binAt(id); let n; try { n = JSON.parse(await fsp.readFile(path.join(dir, 'nota.json'), 'utf8')); } catch { throw new Fail('Eso ya no está en la papelera.'); }
    const parts = n.from.split('/').map(clean), name = parts.pop(), to = path.join(this.real, ...parts); await fsp.mkdir(to, { recursive: true }); const real = await fsp.realpath(to); if (real !== this.real && !real.startsWith(this.real + path.sep)) throw new Fail('Esa carpeta no existe.');
    await place(path.join(dir, 'x', path.basename(n.from)), real, name); await fsp.rm(dir, { recursive: true, force: true }); return parts.join('/');
  }
  async purge(id) { const dir = this.binAt(id); if (!fs.existsSync(path.join(dir, 'nota.json'))) throw new Fail('Eso ya no está en la papelera.'); await fsp.rm(dir, { recursive: true, force: true }); }
  async free() { const s = await fsp.statfs(this.real); return Number(s.bavail) * Number(s.bsize); }

  /** Starts, or goes on with, a file. */
  async put(base, rel, { name, size, time, make = [], again = false }) {
    if (!Number.isSafeInteger(size) || size < 0) throw new Fail('Ese archivo no se puede enviar.');
    let dir = await this.at(base, rel);
    for (const m of make.slice(0, 5)) { dir = path.join(dir, clean(m)); await fsp.mkdir(dir, { recursive: true }); }
    dir = await fsp.realpath(dir); if (dir !== this.real && !dir.startsWith(this.real + path.sep)) throw new Fail('Esa carpeta no existe.');
    const n = clean(name), final = path.join(dir, n);
    const same = await fsp.stat(final).catch(() => null);
    if (!again && same?.isFile() && same.size === size && Math.abs(same.mtimeMs - time) < 2500) return { done: true, name: n };
    const tag = crypto.createHash('sha1').update(`${n}|${size}|${time}`).digest('hex').slice(0, 12), part = path.join(dir, `.~${tag}.parcial`);
    const old = this.busy.get(part); if (old) await old.stop();
    const had = await fsp.stat(part).catch(() => null);
    // Blocks come in any order, so behind the end there may be gaps: it goes back as far as one could be.
    // One that was closed properly has none.
    const from = !had ? 0 : this.clean.get(part) === had.size ? had.size : Math.max(0, Math.floor(had.size / BLOCK) - AHEAD) * BLOCK; this.clean.delete(part);
    if (await this.free() < size - from + 2e9) throw new Fail('No cabe en el disco del PC.');
    const file = await fsp.open(part, had ? 'r+' : 'w+'); await file.truncate(from);
    const put = new Put(this, { file, part, dir, name: n, size, time, from }); this.busy.set(part, put); return put;
  }
}

async function weigh(dir) { let n = 0; for (const e of await fsp.readdir(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) n += await weigh(p); else if (e.isFile()) n += (await fsp.stat(p)).size; } return n; }

class Put {
  constructor(disk, o) { Object.assign(this, o); this.disk = disk; this.sure = this.from; this.bits = new Map(); this.chain = Promise.resolve(); this.open = true; this.moved = Date.now(); }
  /** Everything in its order, one thing after another. */
  queue(f) { const p = this.chain.then(() => { if (!this.open) throw new Fail('Se ha parado.', true); return f(); }); this.chain = p.catch(() => {}); return p; }
  /** Inside a block the pieces come in order; the blocks, in any. */
  write(at, bytes) { return this.queue(async () => {
    const b = Math.floor(at / BLOCK) * BLOCK, k = this.bits.get(b) || { got: 0, ok: false }; if (!(at >= this.sure) || k.ok || b >= this.sure + AHEAD * BLOCK || at !== b + k.got || k.got + bytes.length > BLOCK || at + bytes.length > this.size) throw new Fail('Se ha perdido un trozo.', true);
    await this.file.write(bytes, 0, bytes.length, at); k.got += bytes.length; this.bits.set(b, k); this.moved = Date.now(); }); }
  /** Reads the block back from the disk and compares it with what the phone says that it sent. */
  check(at, len, hash) {
    return this.queue(async () => {
      const k = this.bits.get(at); if (!k || k.ok || k.got !== len || len !== Math.min(BLOCK, this.size - at)) throw new Fail('Se ha perdido un trozo.', true);
      const b = Buffer.allocUnsafe(len); let n = 0; while (n < len) { const r = await this.file.read(b, n, len - n, at + n); if (!r.bytesRead) break; n += r.bytesRead; }
      if (n !== len || crypto.createHash('sha256').update(b).digest('base64') !== hash) { this.bits.delete(at); throw new Fail('Un trozo ha llegado mal.', true); }
      k.ok = true; k.len = len; for (let x; (x = this.bits.get(this.sure))?.ok;) { this.bits.delete(this.sure); this.sure += x.len; } return this.sure;
    });
  }
  end() {
    return this.queue(async () => {
      if (this.sure !== this.size) throw new Fail('No ha llegado entero.', true);
      await this.file.sync(); await this.file.close(); this.open = false; this.disk.busy.delete(this.part);
      const when = new Date(Number.isFinite(this.time) && this.time > 0 ? this.time : Date.now()); await fsp.utimes(this.part, when, when).catch(() => {});
      return place(this.part, this.dir, this.name);
    });
  }
  async stop() { if (!this.open) return; await this.chain; if (!this.open) return; this.open = false; this.disk.busy.delete(this.part); await this.file.truncate(this.sure).then(() => this.disk.clean.set(this.part, this.sure), () => {}); await this.file.close().catch(() => {}); }
}
