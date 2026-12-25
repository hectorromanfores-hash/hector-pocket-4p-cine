// The folder that people see. Nothing here can name anything outside it, and nothing here deletes.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const BLOCK = 8 * 1024 * 1024;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** `again`: the phone may simply go on from where it was. */
export class Fail extends Error { constructor(t, again = false) { super(t); this.again = again; } }

/** A name good for Windows, or a complaint in plain words. */
export function clean(name) {
  const t = String(name ?? '').normalize('NFC').replace(/[\u0000-\u001f<>:"/\\|?*]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').replace(/[. ]+$/, '');
  if (!t || t.length > 180 || RESERVED.test(t)) throw new Fail('Ese nombre no vale. Prueba con otro.');
  return t;
}

export class Disk {
  constructor(root) { this.root = path.resolve(root); this.busy = new Map(); }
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
    for (const k of this.busy.keys()) if (k.startsWith(from + path.sep)) throw new Fail('Se está guardando algo ahí. Espera a que acabe.');
    if (next.toLowerCase() !== from.toLowerCase() && fs.existsSync(next)) throw new Fail('Ya hay algo con ese nombre.');
    await fsp.rename(from, next); return n;
  }
  async free() { const s = await fsp.statfs(this.real); return Number(s.bavail) * Number(s.bsize); }

  /** Starts, or goes on with, a file. */
  async put(base, rel, { name, size, time, make = [] }) {
    if (!Number.isSafeInteger(size) || size < 0) throw new Fail('Ese archivo no se puede enviar.');
    let dir = await this.at(base, rel);
    for (const m of make.slice(0, 5)) { dir = path.join(dir, clean(m)); await fsp.mkdir(dir, { recursive: true }); }
    dir = await fsp.realpath(dir); if (dir !== this.real && !dir.startsWith(this.real + path.sep)) throw new Fail('Esa carpeta no existe.');
    const n = clean(name), final = path.join(dir, n);
    const same = await fsp.stat(final).catch(() => null);
    if (same?.isFile() && same.size === size && Math.abs(same.mtimeMs - time) < 2500) return { done: true, name: n };
    const tag = crypto.createHash('sha1').update(`${n}|${size}|${time}`).digest('hex').slice(0, 12), part = path.join(dir, `.~${tag}.parcial`);
    const old = this.busy.get(part); if (old) await old.stop();
    const had = await fsp.stat(part).catch(() => null);
    // The last block may be there without having been checked: it comes again.
    const from = had ? Math.max(0, Math.floor(had.size / BLOCK) - 1) * BLOCK : 0;
    if (await this.free() < size - from + 2e9) throw new Fail('No cabe en el disco del PC.');
    const file = await fsp.open(part, had ? 'r+' : 'w+'); await file.truncate(from);
    const put = new Put(this, { file, part, dir, name: n, size, time, from }); this.busy.set(part, put); return put;
  }
}

class Put {
  constructor(disk, o) { Object.assign(this, o); this.disk = disk; this.got = this.from; this.sure = this.from; this.chain = Promise.resolve(); this.open = true; this.moved = Date.now(); }
  /** Everything in its order, one thing after another. */
  queue(f) { const p = this.chain.then(() => { if (!this.open) throw new Fail('Se ha parado.', true); return f(); }); this.chain = p.catch(() => {}); return p; }
  write(at, bytes) { return this.queue(async () => { if (at !== this.got || at + bytes.length > this.size) throw new Fail('Se ha perdido un trozo.', true); await this.file.write(bytes, 0, bytes.length, at); this.got += bytes.length; this.moved = Date.now(); }); }
  /** Reads the block back from the disk and compares it with what the phone says that it sent. */
  check(at, len, hash) {
    return this.queue(async () => {
      if (at !== this.sure || at + len !== this.got || len > BLOCK) throw new Fail('Se ha perdido un trozo.', true);
      const b = Buffer.allocUnsafe(len); let n = 0; while (n < len) { const r = await this.file.read(b, n, len - n, at + n); if (!r.bytesRead) break; n += r.bytesRead; }
      if (n !== len || crypto.createHash('sha256').update(b).digest('base64') !== hash) { this.got = at; await this.file.truncate(at); throw new Fail('Un trozo ha llegado mal.', true); }
      this.sure = at + len; return this.sure;
    });
  }
  end() {
    return this.queue(async () => {
      if (this.sure !== this.size) throw new Fail('No ha llegado entero.', true);
      await this.file.sync(); await this.file.close(); this.open = false; this.disk.busy.delete(this.part);
      const when = new Date(Number.isFinite(this.time) && this.time > 0 ? this.time : Date.now()); await fsp.utimes(this.part, when, when).catch(() => {});
      const dot = this.name.lastIndexOf('.'), stem = dot > 0 ? this.name.slice(0, dot) : this.name, ext = dot > 0 ? this.name.slice(dot) : '';
      // Never over another file: the new one takes a number.
      for (let i = 1; i < 1000; i++) {
        const n = i === 1 ? this.name : `${stem} (${i})${ext}`, to = path.join(this.dir, n);
        if (fs.existsSync(to)) continue;
        await fsp.rename(this.part, to); return n;
      }
      throw new Fail('Hay demasiados archivos con ese nombre.');
    });
  }
  async stop() { if (!this.open) return; await this.chain; if (!this.open) return; this.open = false; this.disk.busy.delete(this.part); await this.file.close().catch(() => {}); }
}
