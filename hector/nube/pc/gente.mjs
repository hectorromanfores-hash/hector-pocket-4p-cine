// Who is in a picture: only the people who have asked for it, each from their own phone. And where it was taken, from a
// list of towns that is here, so that no place is ever sent anywhere.
import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));

export class Faces {
  constructor(file = path.join(here, 'caras', 'caras.mjs')) { this.file = file; this.can = fs.existsSync(file); this.jobs = new Map(); this.n = 0; }
  ask(o) {
    clearTimeout(this.rest); if (!this.p) {
      const p = this.p = fork(this.file, [], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
      p.on('message', m => { const j = this.jobs.get(m.n); if (j) { this.jobs.delete(m.n); m.bad ? j.no(new Error(m.bad)) : j.yes(m); } if (!this.jobs.size) { clearTimeout(this.rest); this.rest = setTimeout(() => this.stop(), 120e3); } });
      const end = () => { if (this.p === p) this.p = null; for (const [k, j] of this.jobs) if (j.p === p) { this.jobs.delete(k); j.no(new Error('las caras se han cerrado')); } }; p.on('error', end); p.on('exit', end);
    }
    const p = this.p; return new Promise((yes, no) => { const n = ++this.n, t = setTimeout(() => { if (this.jobs.delete(n)) { no(new Error('las caras tardan')); this.stop(); } }, 180e3); this.jobs.set(n, { p, yes: x => { clearTimeout(t); yes(x); }, no: x => { clearTimeout(t); no(x); } }); p.send({ ...o, n }, e => { if (e) { const j = this.jobs.get(n); this.jobs.delete(n); j?.no(e); } }); });
  }
  mark(pic) { return this.ask({ op: 'marca', ...pic }); }
  who(pics, people) { return this.ask({ op: 'quien', pics, people }); }
  stop() { clearTimeout(this.rest); const p = this.p; this.p = null; p?.kill(); }
}
export const far = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += (a[i] - b[i]) ** 2; return Math.sqrt(n); };

const OWN = { Peniscola: 'Peñíscola', Benicarlo: 'Benicarló', Vinaros: 'Vinaròs', 'Castello de la Plana': 'Castellón de la Plana', 'Alcala de Xivert': 'Alcalà de Xivert', Oropesa: 'Oropesa', Malaga: 'Málaga', Cadiz: 'Cádiz', Cordoba: 'Córdoba', Leon: 'León', Avila: 'Ávila', Caceres: 'Cáceres', Jaen: 'Jaén', Logrono: 'Logroño', 'A Coruna': 'A Coruña', Sevilla: 'Sevilla', Gijon: 'Gijón' };
const REGION = { Catalonia: 'Cataluña Catalunya', Andalusia: 'Andalucía', Aragon: 'Aragón', Valencia: 'Comunidad Valenciana', 'Balearic Islands': 'Islas Baleares', 'Canary Islands': 'Islas Canarias', 'Basque Country': 'País Vasco Euskadi', Navarre: 'Navarra', 'Castille and Leon': 'Castilla y León', 'Castille-La Mancha': 'Castilla-La Mancha' };
let towns = null;
const COMMON = new Set('reyes santa fiesta playa puerto castillo valle campo carrera comida navidad boda bodas feria parque escuela danza baile funcion verano invierno familia amigos abril mayo junio monte sierra villa noche pascua carnaval olla barco cumpleanos viaje mesas casas fuentes torre torres roma'.split(' '));
const flat = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** A Spanish town named in the name of a folder. */
export function town(name) {
  place(40, 0); const w = (name.match(/[\p{L}'-]+/gu) || []), full = ' ' + flat(name) + ' '; let best = null; for (let i = 0; i < towns.t.length; i++) { const l = towns.t[i]; if (!l.trimEnd().endsWith(',ES')) continue; const n = l.split(',')[2], f = flat(n); if (f.length < 5 || COMMON.has(f) || !full.includes(' ' + f + ' ') || (best && best.f.length >= f.length)) continue; if (!w.some(x => flat(x) === f.split(' ')[0] && /^\p{Lu}/u.test(x))) continue; best = { f, name: OWN[n] || n, lat: towns.la[i], lon: towns.lo[i] }; } return best;
}
/** The nearest town, and the words by which that place is known. */
export function place(lat, lon, file = path.join(here, 'sitios.csv')) {
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || (Math.abs(lat) < 0.01 && Math.abs(lon) < 0.01)) return '';
  if (!towns) { const t = fs.readFileSync(file, 'utf8').split('\n').slice(1), n = t.length; towns = { t, la: new Float32Array(n), lo: new Float32Array(n) }; t.forEach((l, i) => { const c = l.split(',', 2); towns.la[i] = c[0] || 999; towns.lo[i] = c[1] || 999; }); }
  const k = Math.cos(lat * Math.PI / 180); let best = -1, d = 1e9; for (let i = 0; i < towns.t.length; i++) { const a = towns.la[i] - lat; if (a > 0.4 || a < -0.4) continue; let o = Math.abs(towns.lo[i] - lon); if (o > 180) o = 360 - o; o *= k; const x = a * a + o * o; if (x < d) { d = x; best = i; } }
  if (best < 0 || Math.sqrt(d) * 111 > 35) return ''; const c = (towns.t[best].match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map(x => x.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim());
  let land = c[5] || ''; try { land = new Intl.DisplayNames(['es'], { type: 'region' }).of(land); } catch { /* unknown */ }
  const name = c[5] === 'ES' && OWN[c[2]] || c[2], prov = (c[4] || '').replace(/^Provinc(ia|e) (de|di|of|dell.) ?/i, '').replace(/^Castello$/, 'Castellón Castelló');
  return [name, prov, c[5] === 'ES' && REGION[c[3]] || c[3], land].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
}
