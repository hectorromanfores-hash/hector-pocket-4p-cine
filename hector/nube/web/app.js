// HRF Nube on the phone: folders of the PC, and sending to them.
const $ = s => document.querySelector(s), el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a)) n.startsWith('on') ? e.addEventListener(n.slice(2), v) : v !== false && v != null && e.setAttribute(n, v === true ? '' : v); e.append(...k.filter(x => x != null && x !== false)); return e; };
const mem = { get: k => { try { return localStorage.getItem('nube.' + k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('nube.' + k) : localStorage.setItem('nube.' + k, v); } catch { /* private window */ } } };
const MINE = '1.2.4';
const BRIDGE = window.NUBE_BRIDGE || 'wss://hrf-puente.hectorromanfores.workers.dev/', BLOCK = 8 * 1024 * 1024;
const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), android = /Android/.test(navigator.userAgent);
const icon = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const device = /iPad/.test(navigator.userAgent) || (apple && !/iPhone/.test(navigator.userAgent)) ? 'iPad' : apple ? 'iPhone' : android ? 'móvil Android' : /Win/.test(navigator.userAgent) ? 'PC' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'ordenador';
const size = b => b < 1e3 ? b + ' B' : b < 1e6 ? Math.round(b / 1e3) + ' KB' : b < 1e9 ? (b / 1e6).toFixed(b < 1e7 ? 1 : 0).replace('.', ',') + ' MB' : (b / 1e9).toFixed(b < 1e11 ? 1 : 0).replace('.', ',') + ' GB';
const lapse = s => !isFinite(s) ? '' : s < 60 ? 'menos de 1 minuto' : s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1).replace('.', ',') + ' horas';

let pick = null, pass, link = null, line = null, me = null, cur = '', items = [], state = 'wait', asked = [], sending = false, lock = null, seen = '';
function readLink(t) { const m = /(?:^|#)([a-z0-9]{24})\.([\w-]{22})(?:\.([a-z0-9]{16}))?$/.exec(String(t).trim()); return m && { room: m[1], mark: m[2], code: m[3] || '' }; }

// ---- pages
function page(...k) { $('#main').replaceChildren(...k.filter(Boolean)); }
const box = (...k) => el('section', { class: 'card' }, ...k), big = (t, f, c = '') => el('button', { class: 'big ' + c, onclick: f }, t);
const note = (t, bad) => { const n = $('#note'); n.textContent = t || ''; n.className = bad ? 'bad' : ''; clearTimeout(note.t); if (t) note.t = setTimeout(() => { n.textContent = ''; }, bad ? 9000 : 4000); };
const why = e => e && e.no ? e.no : e && e.cut ? 'Se ha cortado la conexión. Prueba otra vez.' : 'No ha salido bien. Prueba otra vez.';

function install() {
  page(box(el('h1', {}, 'Pon HRF Nube en tu ' + device), el('ol', {},
    el('li', {}, 'Pulsa ', el('b', {}, 'Compartir'), ' (el cuadrado con la flecha). Si no lo ves, pulsa antes los tres puntos ', el('b', {}, '···'), '.'),
    el('li', {}, 'Baja y pulsa ', el('b', {}, 'Añadir a pantalla de inicio'), '.'), el('li', {}, 'Pulsa ', el('b', {}, 'Añadir'), ' y abre la app desde su icono.')),
    el('p', { class: 'soft' }, 'Hazlo antes de crear tu usuario.')), el('button', { class: 'link', onclick: () => { mem.set('noicon', '1'); go(); } }, 'Seguir sin icono'));
}
function paste() {
  const i = el('input', { placeholder: 'Pega aquí el enlace', autocapitalize: 'off', autocorrect: 'off' });
  page(box(el('h1', {}, 'HRF Nube'), el('p', {}, 'Abre el enlace que te han mandado, o pégalo aquí.'), i, big('Entrar', () => { const l = readLink(i.value); if (!l) return note('Ese enlace no es de HRF Nube.', true); use(l); go(); })));
}
function form(isNew) {
  const name = el('input', { placeholder: 'Tu nombre', name: 'username', autocomplete: 'username', maxlength: 40, value: isNew ? '' : mem.get('name') || '' }), pass = el('input', { type: 'password', placeholder: 'Contraseña', name: 'password', autocomplete: isNew ? 'new-password' : 'current-password' });
  const eye = el('button', { type: 'button', class: 'eye', onclick: () => { pass.type = pass.type === 'password' ? 'text' : 'password'; eye.textContent = pass.type === 'password' ? 'Ver' : 'Ocultar'; } }, 'Ver'), ok = el('button', { class: 'big' }, isNew ? 'Crear mi usuario' : 'Entrar');
  page(el('form', { class: 'card', onsubmit: async e => {
    e.preventDefault(); if (!name.value.trim()) return note('Escribe tu nombre.', true); if (isNew && pass.value.length < 8) return note('La contraseña, de 8 letras o números como mínimo.', true);
    ok.disabled = true; try { const r = await line.ask({ op: isNew ? 'join' : 'login', code: link.code, name: name.value.trim(), pass: pass.value, device, token: isNew ? undefined : mem.get('token') || undefined }); mem.set('name', name.value.trim()); if (r.token) mem.set('token', r.token); arrived(r); } catch (x) { note(why(x), true); } ok.disabled = false;
  } }, el('h1', {}, isNew ? 'Crea tu usuario' : 'Entra en HRF Nube'), el('p', {}, isNew ? 'Se hará una carpeta con tu nombre. Solo te lo pregunta una vez.' : 'Con el nombre y la contraseña que elegiste.'), name, el('div', { class: 'row' }, pass, eye), ok),
  link.code && el('button', { class: 'link', onclick: () => form(!isNew) }, isNew ? 'Ya tengo usuario' : 'Es mi primera vez'));
}
function waiting() { page(box(el('div', { class: 'spin' }), el('h1', {}, 'Falta que te acepten'), el('p', {}, 'Se lo estamos preguntando al dueño. Deja esto abierto o vuelve más tarde.')), el('button', { class: 'link', onclick: () => { mem.set('token', null); form(false); } }, 'Entrar con otro nombre')); }
function away(off) { if (state === 'in' && seen) return; page(box(el('div', { class: 'spin' }), el('h1', {}, off ? 'El PC no está conectado' : 'Conectando con el PC…'), off && el('p', {}, 'Tiene que estar encendido y con internet. Lo sigo intentando.'))); }

// ---- the face instead of the password
const FACE = device === 'iPhone' ? 'Face ID' : device === 'iPad' ? 'Face ID o Touch ID' : android ? 'la cara o la huella' : device === 'PC' ? 'Windows Hello' : 'Touch ID';
const un = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), up = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let canFace = false; if (window.PublicKeyCredential) PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(v => { canFace = v; if (v && seen === 'files') files(); }).catch(() => {});
async function faceOn() {
  try {
    const c = await navigator.credentials.create({ publicKey: { rp: { name: 'HRF Nube' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: me.name, displayName: me.name }, challenge: crypto.getRandomValues(new Uint8Array(32)), pubKeyCredParams: [{ type: 'public-key', alg: -7 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000 } });
    await line.ask({ op: 'faceon', id: up(c.rawId), key: up(c.response.getPublicKey()) }); me.face = true; note('Hecho. La próxima vez entras con ' + FACE + '.');
  } catch (e) { note(e.no || 'No se ha activado. Puedes seguir con tu contraseña.', true); }
  files();
}
function look(r) {
  const go = async () => {
    try {
      const c = await navigator.credentials.get({ publicKey: { challenge: un(r.look.ask), allowCredentials: [{ type: 'public-key', id: un(r.look.id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
      arrived(await line.ask({ op: 'face', auth: up(c.response.authenticatorData), client: up(c.response.clientDataJSON), sig: up(c.response.signature) }));
    } catch (e) { if (e.no) { note(e.no, true); try { const n = await line.ask({ op: 'hi', token: mem.get('token') || undefined }); if (n.look) look(n); } catch (x) { /* it calls again */ } } }
  };
  page(box(el('h1', {}, 'Hola, ' + r.name), big('Entrar con ' + FACE, go)), el('button', { class: 'link', onclick: () => form(false) }, 'Entrar con mi contraseña'));
  if (document.hasFocus() && !look.once) { look.once = true; go(); }       // some phones want a touch first: the button stays
}

// ---- coming in
function use(l) { link = l; mem.set('link', `${l.room}.${l.mark}`); if (line) { line.stop(); line = null; } }
function go() {
  if (!link) return paste();
  if (apple && !icon && !mem.get('noicon') && !mem.get('token')) return install();
  if (!line) { state = 'wait'; away(); line = NubeLine(BRIDGE, link.room, link.mark, heard); }
}
async function heard(what, m) {
  if (what === 'wrong') { page(box(el('h1', {}, 'Este enlace no es de este PC'), el('p', {}, 'Pide uno nuevo.'))); return; }
  if (what === 'off' || what === 'down') { status(); if (!sending || !seen) away(what === 'off'); return; }
  if (what === 'way') return status();
  if (what === 'up') { try { const r = await line.ask({ op: 'hi', token: mem.get('token') || undefined, pass }); renew(r.v); arrived(r); } catch (e) { /* it calls again */ } return; }
  if (m.op === 'me') arrived(m); else if (m.op === 'asks') { asked = m.asks || []; if (seen === 'files') files(); else if (seen === 'people') people(); } else if (m.op === 'out') { note(m.why, true); arrived({ out: true }); }
}
/** The PC has another version: this page may be an old one that the phone keeps. It asks for the new one, once. */
async function renew(v) {
  if (!v || v === MINE || sending || mem.get('tried') === v) return; mem.set('tried', v);
  try { await Promise.all(['./', 'index.html', 'app.js', 'linea.js', 'qrcode.js', 'sw.js'].map(f => fetch(f, { cache: 'reload' }))); if (!sending) location.reload(); } catch (e) { /* next time */ }
}
function arrived(r) {
  if (r.pass) pass = r.pass;
  if (r.in) { const back = state === 'in' && seen; me = { ...me, ...r }; asked = r.asks || asked; state = 'in'; line.direct(); status(); goOn(); if (!back || seen === 'files') open(back ? cur : ''); else if (seen === 'people') people(); return; }
  talk = []; minis.clear(); state = 'out'; seen = ''; if (r.wait) return waiting(); if (r.look) return look(r); if (r.again) return form(false);
  mem.set('token', null); me = null; pass = undefined; form(!!link.code && !mem.get('name'));
}
function status() { const s = $('#way'); s.textContent = !line || !line.ready ? 'Sin conexión' : line.straight() ? 'Directo' : 'Conectado'; s.className = line && line.ready ? 'ok' : ''; }

// ---- folders
const join = (a, b) => a ? a + '/' + b : b;
let show_ = '', many = 240, all = null;      // '' everything · foto · video · doc
const KINDS = [['', 'Todo'], ['foto', 'Fotos'], ['video', 'Vídeos'], ['doc', 'Documentos']], kind = i => i.k || (pic(i.n) ? 'foto' : vid(i.n) ? 'video' : /\.(pdf|docx?|odt|rtf|txt|xlsx?|pptx?|csv)$/i.test(i.n) ? 'doc' : 'otro');
async function open(path) { if (path !== cur) { pick = null; show_ = ''; } many = 240; cur = path; all = null; seen = 'files'; files(true); if (!path && show_) return whole(); try { const r = await line.ask({ op: 'ls', path }); if (cur !== path || all) return; items = r.list.map(i => ({ ...i, p: join(path, i.n) })); files(); } catch (e) { if (cur !== path) return; if (e.no && path !== '') { note(why(e), true); return open(''); } if (e.no) note(why(e), true); } }
/** From the first page, the same buttons bring everything that this person has, wherever it is. */
async function whole(more) {
  const k = show_; if (!more) { all = { total: 0, more: null }; files(true); } try { const r = await line.ask({ op: 'todo', kind: k, ...(more || {}) }); if (show_ !== k || cur) return; items = more ? items.concat(r.list) : r.list; all = { total: r.total, more: r.more }; many = 1e9; files(); } catch (e) { if (e.no) note(why(e), true); }
}
const filter = k => { show_ = k; pick = null; many = 240; if (!cur) { if (k) return whole(); return open(''); } files(); };
const dayOf = t => { const d = new Date(t), n = new Date(), z = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), g = Math.round((z(n) - z(d)) / 864e5); return !t ? 'Sin fecha' : g === 0 ? 'Hoy' : g === 1 ? 'Ayer' : d.toLocaleDateString('es', { day: 'numeric', month: 'long', ...(d.getFullYear() === n.getFullYear() ? {} : { year: 'numeric' }) }); };
const clock = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function files(loading) {
  if (seen !== 'files' || !me) return; if (loading) items = [];
  const parts = cur.split('/').filter(Boolean), boss = me.boss, top = !cur;
  const crumbs = el('nav', {}, el('button', { onclick: () => { show_ = ''; open(''); } }, 'Nube'), ...parts.flatMap((p, i) => [el('span', {}, '›'), el('button', { onclick: () => open(parts.slice(0, i + 1).join('/')) }, p)]));
  const list = show_ && !all ? items.filter(i => !i.d && kind(i) === show_) : items, dirs = list.filter(i => i.d), rest = list.filter(i => !i.d); if (!all) rest.sort((a, b) => (b.t || 0) - (a.t || 0));
  const on = i => pick && pick.has(i.p), tap = i => () => pick ? (on(i) ? pick.delete(i.p) : pick.add(i.p), files()) : i.d ? open(i.p) : show(i), mark = i => pick && el('em', {}, on(i) ? '✓' : ''), press = i => (pick ? String(!!on(i)) : null);
  const row = i => el('button', { class: 'item' + (on(i) ? ' sel' : ''), 'aria-pressed': press(i), onclick: tap(i) }, mark(i), el('i', { class: i.d ? 'dir' : { foto: 'img', video: 'vid' }[kind(i)] || 'doc' }), el('span', {}, el('b', {}, i.n), el('small', {}, i.d ? (top ? (i.n === me.home ? 'Tu carpeta' : i.n === 'Compartida' ? 'De todos' : '') : '') : size(i.s) + (all ? ' · ' + i.p.split('/').slice(0, -1).join(' › ') : ''))));
  const tile = i => el('button', { class: 'tile' + (on(i) ? ' sel' : ''), 'aria-pressed': press(i), 'aria-label': i.n, onclick: tap(i) }, mini(i), mark(i), kind(i) === 'video' && el('small', {}, i.l ? clock(i.l) : '▶'));
  const groups = []; for (const i of rest.slice(0, many)) { const d = dayOf(i.t); if (!groups.length || groups.at(-1).d !== d) groups.push({ d, l: [] }); groups.at(-1).l.push(i); }
  const media = i => me.finds && /foto|video/.test(kind(i)), body = groups.flatMap(g => { const m = g.l.filter(media), o = g.l.filter(i => !media(i)); return [el('h3', {}, g.d), m.length ? el('div', { class: 'grid' }, ...m.map(tile)) : null, o.length ? el('div', { class: 'list' }, ...o.map(row)) : null]; }).filter(Boolean);
  const more = all ? all.more : rest.length > many;
  page(
    ...asked.map(a => el('div', { class: 'ask' }, el('span', {}, el('b', {}, a.name), ' quiere entrar desde ' + a.device), el('button', { class: 'yes', onclick: () => say(a, true) }, 'Aceptar'), el('button', { onclick: () => say(a, false) }, 'No'))),
    canFace && me.face === false && !mem.get('noface') && el('div', { class: 'ask blue' }, el('span', {}, '¿Entrar con ', el('b', {}, FACE), ' la próxima vez?'), el('button', { class: 'yes', onclick: faceOn }, 'Sí'), el('button', { onclick: () => { mem.set('noface', '1'); files(); } }, 'No')),
    el('header', { class: 'bar' }, crumbs, me.role === 'dueño' && el('button', { class: 'chip', onclick: people }, 'Personas')),
    me.finds && !pick && el('button', { class: 'find', onclick: finder }, el('i', { class: 'mic' }), 'Buscar hablando o escribiendo'),
    pick ? el('div', { class: 'three' }, el('button', { class: 'big', disabled: !pick.size, onclick: () => mover([...pick]) }, 'Mover'), el('button', { class: 'big red', disabled: !pick.size, onclick: () => del([...pick]) }, 'Borrar'), el('button', { class: 'big dim', disabled: pick.size !== 1, onclick: () => rename1([...pick][0]) }, 'Nombre')) : el('div', { class: 'two' }, big(cur ? 'Guardar aquí' : 'Guardar en mi carpeta', () => $('#pick').click()), big('Nueva carpeta', () => cur || me.role !== 'equipo' ? fresh() : note('Entra antes en tu carpeta o en Compartida.'), 'dim')),
    el('div', { class: 'tabs', role: 'group', 'aria-label': 'Qué ver' }, ...KINDS.map(([k, t]) => el('button', { 'aria-pressed': String(show_ === k), disabled: !!(!cur && k && !me.finds), onclick: () => filter(k) }, t))),
    boss && list.length ? el('div', { class: 'bar' }, el('span', { class: 'soft' }, pick ? (pick.size === 1 ? '1 elegido' : pick.size + ' elegidos') : all ? `${all.total} en todas tus carpetas` : ''), el('span', {}, pick && el('button', { class: 'chip', onclick: () => { pick = pick.size === list.length ? new Set() : new Set(list.map(i => i.p)); files(); } }, 'Todo'), ' ', el('button', { class: 'chip', onclick: () => { pick = pick ? null : new Set(); files(); } }, pick ? 'Hecho' : 'Elegir'))) : all ? el('p', { class: 'soft' }, `${all.total} en todas tus carpetas`) : null,
    !pick && cur && cur !== me.home && cur !== 'Compartida' && el('button', { class: 'link', onclick: rename }, 'Cambiar el nombre de esta carpeta'),
    loading ? el('div', { class: 'spin' }) : list.length ? el('div', { class: 'days' }, dirs.length ? el('div', { class: 'list' }, ...dirs.map(row)) : null, ...body) : el('p', { class: 'soft mid' }, show_ ? 'No hay nada de esto aquí.' : 'Todavía no hay nada aquí.'),
    more && el('button', { class: 'big dim', onclick: () => all ? whole(all.more) : (many += 240, files()) }, 'Ver más'),
    el('button', { class: 'link', onclick: leave }, `Salir (${me.name})`));
}
// Small pictures come only when they are about to be seen, four at a time, and are kept while the app is open.
const minis = new Map(), queue = []; let coming = 0;
const eyes = 'IntersectionObserver' in window ? new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting) { eyes.unobserve(e.target); queue.push(e.target); bring(); } }), { rootMargin: '300px' }) : null;
function mini(i) { const m = el('img', { alt: '', class: kind(i) === 'video' ? 'v' : '' }); m.key = i.p + '|' + i.s + '|' + (i.t || ''); m.path = i.p; if (minis.has(m.key)) m.src = minis.get(m.key); else if (eyes) eyes.observe(m); return m; }
async function bring() {
  while (coming < 4 && queue.length) { const m = queue.pop(); if (!m.isConnected || m.src) continue; if (minis.has(m.key)) { m.src = minis.get(m.key); continue; }
    coming++; line.ask({ op: 'mini', path: m.path }).then(r => { if (r.b) { if (minis.size > 1500) minis.delete(minis.keys().next().value); minis.set(m.key, 'data:image/jpeg;base64,' + r.b); m.src = minis.get(m.key); } else if ((m.again = (m.again || 0) + 1) < 8) setTimeout(() => { if (m.isConnected) { queue.push(m); bring(); } }, 4000 * m.again); }, () => {}).finally(() => { coming--; bring(); }); }
}
function askName(title, value, ok) { const i = el('input', { value, maxlength: 80 }), d = el('dialog', {}, el('form', { method: 'dialog', onsubmit: () => { if (i.value.trim()) ok(i.value.trim()); } }, el('h2', {}, title), i, el('div', { class: 'two' }, el('button', { type: 'button', class: 'big dim', onclick: () => d.close() }, 'Cancelar'), el('button', { class: 'big' }, 'Guardar')))); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); i.select(); }
const fresh = () => askName('Nueva carpeta', '', async n => { try { const r = await line.ask({ op: 'mkdir', path: cur, name: n }); open(join(cur, r.name)); } catch (e) { note(why(e), true); } });
const rename = () => { const p = cur.split('/'), old = p.pop(); askName('Cambiar el nombre', old, async n => { try { const r = await line.ask({ op: 'ren', path: cur, name: n }); open(join(p.join('/'), r.name)); } catch (e) { note(why(e), true); } }); };
// ---- only the owner: moving, deleting, the bin
const told = (r, word) => r.bad ? note((r.n ? `${word}: ${r.n}. ` : '') + r.bad, true) : note(`${word}: ${r.n === 1 ? '1 cosa' : r.n + ' cosas'}.`);
async function del(names) {
  if (!confirm(`¿Borrar ${names.length === 1 ? `«${names[0].split('/').pop()}»` : names.length + ' cosas'}? Va a la papelera y lo podrás recuperar.`)) return; const back = cur, k = show_;
  try { told(await line.ask({ op: 'del', paths: names }, undefined, 120000), 'En la papelera'); } catch (e) { note(why(e), true); } pick = null; cur = back; show_ = k; open(cur);
}
function rename1(from) {
  const i = items.find(x => x.p === from), old = i.n, dot = i.d ? -1 : old.lastIndexOf('.'), ext = dot > 0 ? old.slice(dot) : '';
  askName('Cambiar el nombre', ext ? old.slice(0, dot) : old, async n => { try { await line.ask({ op: 'ren', path: from, name: n + ext }); pick = null; } catch (e) { note(why(e), true); } open(cur); });
}
function mover(names) {
  const from = cur, list = el('div', { class: 'list' }), at = el('b', {}), ok = el('button', { class: 'big' }, 'Mover aquí'); let to = '';
  const d = el('dialog', {}, el('h2', {}, names.length === 1 ? `Mover «${names[0].split('/').pop()}» a…` : `Mover ${names.length} cosas a…`), at, list, el('button', { class: 'link', onclick: () => askName('Nueva carpeta', '', async n => { try { const r = await line.ask({ op: 'mkdir', path: to, name: n }); go(join(to, r.name)); } catch (e) { note(why(e), true); } }) }, 'Nueva carpeta aquí'), el('div', { class: 'two' }, el('button', { class: 'big dim', onclick: () => d.close() }, 'Cancelar'), ok));
  const go = async p => {
    to = p; at.textContent = p ? 'Nube › ' + p.split('/').join(' › ') : 'Nube'; ok.disabled = !all && p === from; let r; try { r = await line.ask({ op: 'ls', path: p }); } catch (e) { d.close(); return note(why(e), true); } if (to !== p) return;
    const dirs = r.list.filter(i => i.d && !names.includes(join(p, i.n)));
    list.replaceChildren(...[p && el('button', { class: 'item', onclick: () => go(p.split('/').slice(0, -1).join('/')) }, el('span', {}, '‹ Subir')), ...dirs.map(i => el('button', { class: 'item', onclick: () => go(join(p, i.n)) }, el('i', { class: 'dir' }), el('span', {}, el('b', {}, i.n)))), !dirs.length && el('p', { class: 'soft' }, 'No hay carpetas dentro.')].filter(Boolean));
  };
  ok.onclick = async () => { ok.disabled = true; try { told(await line.ask({ op: 'move', paths: names, path: to }, undefined, 120000), 'Movido'); } catch (e) { note(why(e), true); } d.close(); pick = null; open(from); };
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); go('');
}
async function trash(act) {
  seen = 'trash'; let r; try { r = await line.ask(act && act.op ? act : { op: 'trash' }, undefined, 120000); } catch (e) { return note(why(e), true); } if (seen !== 'trash') return;
  if (act && act.op) told(r, act.op === 'back' ? 'Recuperado' : 'Borrado del todo'); const t = r.trash, all = t.reduce((n, x) => n + x.s, 0);
  page(el('header', { class: 'bar' }, el('nav', {}, el('button', { onclick: people }, '‹ Volver')), el('b', {}, 'Papelera')), el('p', { class: 'soft' }, (t.length ? `Ocupa ${size(all)}. ` : 'Está vacía. ') + `En el disco quedan ${size(r.free)}.`),
    el('div', { class: 'list' }, ...t.map(x => el('div', { class: 'item who' }, el('i', { class: x.d ? 'dir' : 'doc' }), el('span', {}, el('b', {}, x.from.split('/').pop()), el('small', {}, `Estaba en ${x.from.split('/').slice(0, -1).join(' › ') || 'Nube'} · ${size(x.s)} · ${new Date(x.at).toLocaleDateString('es')}`)), el('button', { class: 'chip', onclick: () => trash({ op: 'back', ids: [x.id] }) }, 'Recuperar'), el('button', { class: 'chip red', onclick: () => confirm(`¿Borrar «${x.from.split('/').pop()}» del todo? Ya no se podrá recuperar.`) && trash({ op: 'purge', ids: [x.id] }) }, 'Borrar del todo')))),
    t.length > 1 && el('button', { class: 'big red', onclick: () => confirm(`¿Vaciar la papelera? Se borran ${t.length} cosas para siempre.`) && trash({ op: 'purge', ids: t.map(x => x.id) }) }, 'Vaciar la papelera'));
}
async function say(a, yes) { try { asked = (await line.ask({ op: 'answer', id: a.id, yes })).asks || []; files(); } catch (e) { note(why(e), true); } }
async function leave() { if (sending) return note('Espera a que acabe de guardar.', true); if (!confirm(`¿Salir? Para volver te pedirá ${me.face ? FACE + ' o ' : ''}tu contraseña.`)) return; pass = undefined; look.once = true; let r = { again: true }; try { await line.ask({ op: 'bye' }); r = await line.ask({ op: 'hi', token: mem.get('token') || undefined }); } catch (e) { /* it leaves anyway */ } me = null; talk = []; minis.clear(); arrived(r); }

// ---- people (only the owner)
const ROLES = { dueño: 'Dueño', acceso: 'Ve todas las carpetas', equipo: 'Su carpeta y Compartida' };
async function people() {
  seen = 'people'; let list = [], mine = ''; try { const r = await line.ask({ op: 'people' }); list = r.people; mine = r.me; } catch (e) { return note(why(e), true); }
  if (seen !== 'people') return;
  page(el('header', { class: 'bar' }, el('nav', {}, el('button', { onclick: () => open(cur) }, '‹ Volver')), el('b', {}, 'Personas')), big('Añadir persona', add), me.boss && el('button', { class: 'big dim', onclick: trash }, 'Papelera'),
    el('div', { class: 'list' }, ...list.map(p => el('div', { class: 'item who' }, el('i', { class: p.on ? 'on' : 'off' }), el('span', {}, el('b', {}, p.name), el('small', {}, ROLES[p.role] + (p.devices.length ? ' · ' + p.devices.join(', ') : ''))),
      p.id !== mine && p.role !== 'dueño' && el('button', { class: 'chip', onclick: () => act('role', { id: p.id, role: p.role === 'acceso' ? 'equipo' : 'acceso' }) }, p.role === 'acceso' ? 'Solo lo suyo' : 'Dar acceso a todo'),
      p.id !== mine && el('button', { class: 'chip red', onclick: () => confirm(`¿Quitar a ${p.name}? Ya no podrá entrar. Sus archivos se quedan en el PC.`) && act('kick', { id: p.id }) }, 'Quitar')))));
}
async function act(op, o) { try { await line.ask({ op, ...o }); people(); } catch (e) { note(why(e), true); } }
function add() {
  seen = 'add'; const make = async (role, sure) => {
    let r; try { r = await line.ask({ op: 'invite', role, sure }); } catch (e) { return note(why(e), true); }
    if (!sure) { const t = 'Abre este enlace para entrar en mi nube. Sirve para una persona y dura 2 días.'; try { if (navigator.share) await navigator.share({ text: t, url: r.link }); else { await navigator.clipboard.writeText(r.link); note('Enlace copiado.'); } } catch (e) { if (e.name !== 'AbortError') note('No se ha podido compartir.', true); } return; }
    const q = qrcode(0, 'M'); q.addData(r.link); q.make(); const c = el('div', { class: 'qr' }); c.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    page(box(el('h1', {}, 'Que lo enfoque con su cámara'), c, el('p', {}, 'Sirve para una persona y dura 10 minutos. ' + (role === 'acceso' ? 'Verá todas las carpetas.' : 'Verá su carpeta y Compartida.'))), big('Hecho', people));
  };
  const pick = role => page(box(el('h1', {}, '¿Está contigo?')), big('Sí: enseñarle un código', () => make(role, true)), big('No: mandarle un enlace', () => make(role, false), 'dim'), el('button', { class: 'link', onclick: people }, 'Volver'));
  page(box(el('h1', {}, '¿Qué podrá ver?')), big('Su carpeta y Compartida', () => pick('equipo')), big('Todas las carpetas', () => pick('acceso'), 'dim'), el('button', { class: 'link', onclick: people }, 'Volver'));
}

// ---- seeing and taking
const pic = n => /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp)$/i.test(n), vid = n => /\.(mp4|mov|m4v|webm)$/i.test(n);
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', pdf: 'application/pdf', txt: 'text/plain', srt: 'text/plain' };
function fetchFile(i, path, progress, sink) {
  return new Promise((yes, no) => { const way = line.best(); let stop = () => {}; const p = line.ask({ op: 'get', path }, way); progress.cancel = () => stop();
    // Pieces can come right behind the answer: they wait for it.
    p.then(r => {
      const parts = []; let got = 0, told = 0, chain = Promise.resolve(), t = setTimeout(late, 40000); function late() { end({ cut: true }); }
      const end = e => { clearTimeout(t); line.takers.delete(r.id); if (e) { line.tell({ op: 'quit', id: r.id }, way); no(e); } else chain.then(() => yes(new Blob(parts, { type: TYPES[i.n.split('.').pop().toLowerCase()] || 'application/octet-stream' })), no); };
      stop = () => end({ stop: true });
      line.takers.set(r.id, (b, at) => { if (!b) return end({ cut: true }); if (at !== got) return end({ cut: true }); clearTimeout(t); t = setTimeout(late, 40000); got += b.length; const mine = got; if (sink) chain = chain.then(() => sink(b.slice())); else parts.push(b.slice()); progress(got / r.size); if (got - told > 1e6) { told = got; chain.then(() => line.tell({ op: 'got', id: r.id, at: mine }, way)); } if (got >= r.size) end(); });
      if (!r.size) end();
    }, no); });
}
/** A piece of a file, for a video that is being watched. */
function part(path, light, at, len) {
  const way = line.best(); return new Promise((yes, no) => line.ask({ op: 'get', path, light, at, len }, way).then(r => {
    const out = new Uint8Array(r.end - r.from); let got = 0; const t = setTimeout(() => end({ cut: true }), 40000), end = e => { clearTimeout(t); line.takers.delete(r.id); e ? (line.tell({ op: 'quit', id: r.id }, way), no(e)) : yes(out); };
    line.takers.set(r.id, (b, o) => { if (!b || o !== r.from + got) return end({ cut: true }); out.set(b, got); got += b.length; if (got >= out.length) end(); }); if (!out.length) end();
  }, no));
}
let tube = null; if ('serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { tube = navigator.serviceWorker; }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', async e => { const m = e.data || {}, port = e.ports[0]; if (!port || m.q !== 'trozo') return; for (let n = 0; ; n++) try { const b = await part(m.path, m.light, m.at, m.len); return port.postMessage({ b: b.buffer }, [b.buffer]); } catch (x) { if (x.no || n > 5) return port.postMessage({ no: true }); await new Promise(r => setTimeout(r, 1500)); } }); }
async function show(i) {
  const path = i.p || join(cur, i.n), k = kind(i), bar = el('progress', { max: 1, value: 0 }), body = el('div', { class: 'view' }, el('div', { class: 'spin' })), foot = el('div', { class: 'acts' }), d = el('dialog', { class: 'full' }, el('h2', {}, i.n), body, foot, el('button', { class: 'big dim', onclick: () => d.close() }, 'Cerrar')), info = el('small', { class: 'soft' }, i.t ? `${new Date(i.t).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })} · ` : '', path.split('/').slice(0, -1).join(' › '));
  const tick = f => { bar.value = f; }; let url = '', over = false, blob = null; const here = device.startsWith('m') ? 'móvil' : device;
  const stop = () => { const v = body.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } if (url) URL.revokeObjectURL(url); url = ''; };
  d.addEventListener('close', () => { over = true; tick.cancel && tick.cancel(); stop(); d.remove(); }); d.insertBefore(info, foot); document.body.append(d); d.showModal();
  const say = t => { if (!over) body.replaceChildren(el('p', { class: 'bad' }, t)); }, fail = e => { if (!over && !e.stop) say(why(e)); };
  const whole = async () => { if (blob) return blob; if (i.s > 6e8) throw { no: 'Pesa demasiado para traerlo a este aparato. Guárdalo desde un ordenador con Chrome.' }; body.replaceChildren(bar, el('p', {}, 'Trayendo ' + size(i.s) + '…')); return blob = await fetchFile(i, path, tick); };
  const give = async b => { const f = new File([b], i.n, { type: b.type }); if ((apple || android) && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; body.replaceChildren(el('p', {}, 'Ya está aquí.'), el('button', { class: 'big', onclick: () => give(b) }, 'Guardar ahora')); return; } } const u = URL.createObjectURL(b); el('a', { href: u, download: i.n }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  const keep = el('button', { class: 'big', onclick: async () => {
    try { if (i.s > 6e8 && window.showSaveFilePicker) { const h = await showSaveFilePicker({ suggestedName: i.n }), w = await h.createWritable(); stop(); body.replaceChildren(bar); await fetchFile(i, path, tick, x => w.write(x)); await w.close(); if (!over) body.replaceChildren(el('p', {}, 'Guardado.')); return; }
      if (k === 'video') stop(); const b = await whole(); if (over) return; if (k === 'video') body.replaceChildren(el('p', {}, 'Listo para guardar.')); await give(b); } catch (e) { if (e.name !== 'AbortError') fail(e); }
  } }, `Guardar ${k === 'video' ? 'original ' : ''}en este ${here}${k === 'video' ? ` (${size(i.s)})` : ''}`);
  if (k !== 'video') { try { const b = await whole(); if (over) return; url = URL.createObjectURL(b); body.replaceChildren(k === 'foto' ? el('img', { src: url, alt: i.n, onerror: async () => { let r = null; try { r = await line.ask({ op: 'mini', path }); } catch (e) { /* no small one */ } if (!over) body.replaceChildren(...(r && r.b ? [el('img', { src: 'data:image/jpeg;base64,' + r.b, alt: i.n })] : []), el('p', { class: 'soft' }, 'Este aparato no puede enseñarla entera, pero sí guardarla.')); } }) : /\.pdf$/i.test(i.n) && !apple && !android ? el('p', {}, el('a', { href: url, target: '_blank', class: 'big' }, 'Abrir el PDF')) : el('p', {}, 'Listo. Guárdalo o ábrelo con otra app.')); foot.append(el('button', { class: 'big', onclick: () => give(b) }, `${k === 'doc' && (apple || android) ? 'Abrir o guardar' : 'Guardar en este ' + here}`)); } catch (e) { fail(e); } return; }
  let v = { light: 0 }; if (me.finds) try { v = await line.ask({ op: 'ver', path }); } catch (e) { return fail(e); } if (over) return;
  const fast = el('button', { class: 'chip', onclick: () => play(true) }, 'Ver rápido'), real = el('button', { class: 'chip', onclick: () => play(false) }, `Ver original (${size(i.s)})`), press = l => { fast.setAttribute('aria-pressed', String(l)); real.setAttribute('aria-pressed', String(!l)); };
  const play = light => {
    const old = body.querySelector('video'), at = old ? old.currentTime : 0; stop(); press(light);
    const film = src => { const m = el('video', { src, controls: true, playsinline: true, autoplay: true }); if (at) m.addEventListener('loadedmetadata', () => { m.currentTime = at; }, { once: true }); return m; };
    const load = async () => { try { if (light) { body.replaceChildren(bar, el('p', {}, 'Cargando…')); const b = await part2(path, v.light, tick); if (over) return; url = URL.createObjectURL(b); } else { const b = await whole(); if (over) return; url = URL.createObjectURL(b); } const m = film(url); m.addEventListener('error', no); body.replaceChildren(m); } catch (e) { fail(e); } };
    const no = () => { if (!over) say(light ? 'No se puede ver en este aparato. Prueba a guardarlo.' : 'Este aparato no puede con el original. Prueba «Ver rápido» o guárdalo.'); };
    if (!tube || !tube.controller || !me.finds) return load();
    const m = film(`v/${light ? 'l' : 'o'}/${light ? v.light : i.s}/${encodeURIComponent(path)}`); let ok = false; m.addEventListener('loadeddata', () => { ok = true; }); m.addEventListener('error', () => { if (!over && !ok && m.isConnected) (light || i.s < 6e8 ? load() : no()); }, { once: true }); body.replaceChildren(m);
  };
  if (v.light) foot.append(fast, real); else foot.append(real, me.finds && !v.same ? el('small', { class: 'soft' }, 'La versión rápida se está preparando.') : ''); foot.append(keep); play(!!v.light);
}
async function part2(path, total, tick) { const out = []; for (let at = 0; at < total;) { const b = await part(path, true, at, 4e6); out.push(b); at += b.length; tick(at / total); } return new Blob(out, { type: 'video/mp4' }); }

// ---- the assistant: speaking or writing
let talk = [], rec = null, mute = mem.get('mute') === '1', voices = [];
const speech = window.speechSynthesis; if (speech) { const v = () => { voices = speech.getVoices().filter(x => /^es/i.test(x.lang)).sort((a, b) => /ES/.test(b.lang) - /ES/.test(a.lang)); }; v(); speech.addEventListener?.('voiceschanged', v); }
// The PC makes the voice and this only plays it: the phone's own reader stays silent in some apps. One player, woken by a touch.
const player = new Audio(); player.preload = 'auto'; let said = '', turnNo = 0;
const QUIET = (() => { const n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, t) => [...t].forEach((c, i) => { b[o + i] = c.charCodeAt(0); }); w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); })();
async function aloud(t, force) {
  if ((mute && !force) || !t) return; const mine = ++turnNo;
  if (me && me.voices && me.voices.length) try { const r = await line.ask({ op: 'voz', text: t, voice: mem.get('pcvoice') || undefined }, undefined, 30000); if (mine !== turnNo || seen !== 'find' || !r.b) return; if (said) URL.revokeObjectURL(said); said = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.b), c => c.charCodeAt(0))], { type: 'audio/mpeg' })); player.src = said; await player.play(); return; } catch (e) { if (mine !== turnNo) return; if (e && e.name === 'NotAllowedError') return note('Toca «Escuchar» para oírlo.'); if (e && e.name === 'AbortError') return; }
  if (!speech) return; const u = new SpeechSynthesisUtterance(t), v = voices.find(x => x.voiceURI === mem.get('voice')) || voices[0]; u.lang = v ? v.lang : 'es-ES'; if (v) u.voice = v; aloud.u = u; speech.speak(u);
}
function finder() {
  seen = 'find'; const list = el('div', { class: 'talk', 'aria-live': 'polite' }), i = el('input', { placeholder: 'Escribe lo que buscas', enterkeyhint: 'search', autocomplete: 'off' });
  const go = t => { t = t.trim(); if (t) { i.value = ''; turn({ op: 'pide', text: t }, t); } }, mic = el('button', { type: 'button', class: 'micb', 'aria-label': 'Hablar', onclick: () => (rec ? rec.done() : listen()) }, el('i', { class: 'mic' }));
  page(el('header', { class: 'bar' }, el('nav', {}, el('button', { onclick: () => { hush(); open(cur); } }, '‹ Volver')), el('span', {}, el('button', { class: 'chip', id: 'mute', onclick: () => { mute = !mute; mem.set('mute', mute ? '1' : null); hush(); $('#mute').textContent = mute ? 'Voz: no' : 'Voz: sí'; } }, mute ? 'Voz: no' : 'Voz: sí'), ' ', (me.voices || []).length + voices.length > 1 && el('button', { class: 'chip', onclick: pickVoice }, 'Cambiar voz'), ' ', el('button', { class: 'chip', onclick: () => { hush(); talk = []; line.ask({ op: 'olvida' }).catch(() => {}); finder(); } }, 'Empezar'))), list,
    el('form', { class: 'say', onsubmit: e => { e.preventDefault(); unlock(); go(i.value); } }, i, me.hears && navigator.mediaDevices && window.MediaRecorder && mic, el('button', { class: 'big' }, 'Buscar')));
  finder.go = go; chat();
}
const quiet = () => { turnNo++; player.pause(); if (speech && speech.speaking) speech.cancel(); }, hush = () => { quiet(); if (rec) rec.drop(); };
/** Some phones only let an app speak if its first words come from a touch. */
const unlock = () => { if (unlock.ok) return; player.src = QUIET; const p = player.play(); if (p) p.then(() => { unlock.ok = true; }, () => {}); };
function chat() {
  const b = $('.talk'); if (!b) return; const last = talk.length - 1;
  b.replaceChildren(...(talk.length ? [] : [el('p', { class: 'soft' }, 'Prueba: «una foto en la playa del verano pasado», «los vídeos de ayer» o «una instancia para el ayuntamiento».')]), ...talk.flatMap((m, n) => m.u !== undefined ? [el('p', { class: 'me' }, m.u || '…')] : [el('p', { class: 'it' + (m.bad ? ' bad' : '') }, m.busy ? el('span', { class: 'dots' }, 'Buscando…') : m.say),
    m.list && m.list.length ? el('div', { class: 'grid' }, ...m.list.filter(i => i.k !== 'doc').map((i, x) => el('button', { class: 'tile', 'aria-label': i.n, onclick: () => { hush(); show(i); } }, mini(i), i.k === 'video' && el('small', {}, clock(i.l))))) : null,
    m.list && m.list.some(i => i.k === 'doc') ? el('div', { class: 'list' }, ...m.list.filter(i => i.k === 'doc').map(i => el('button', { class: 'item', onclick: () => { hush(); show(i); } }, el('i', { class: 'doc' }), el('span', {}, el('b', {}, i.n), el('small', {}, `${dayOf(i.t)}${i.q ? ' · ' + i.q : ''}`))))) : null,
    m.total > (m.list || []).length ? el('small', { class: 'soft' }, `Enseño ${m.list.length} de ${m.total}. Con otra pista quedarán menos.`) : null, m.learning > 0 && n === last ? el('small', { class: 'soft' }, `El PC aún no ha mirado ${m.learning === 1 ? '1 archivo' : m.learning + ' archivos'}: esos solo los encuentro por nombre y fecha.`) : null,
    n === last && !m.busy && !m.bad ? el('div', { class: 'chips' }, el('button', { class: 'chip', onclick: () => { unlock(); aloud(m.say, true); } }, 'Escuchar'), ...(m.chips || []).map(c => el('button', { class: 'chip', onclick: () => { unlock(); finder.go(c); } }, c))) : null]).filter(Boolean)); const f = b.lastElementChild; if (f && talk.length) f.scrollIntoView({ block: 'end', behavior: 'smooth' });
}
async function turn(o, said, sound) {
  if (turn.on) return; turn.on = true; hush(); const me_ = { u: said }, it = { busy: true }; talk.push(me_, it); if (talk.length > 40) talk = talk.slice(-40); chat();
  try {
    let r; if (sound) { const way = line.best(), a = await line.ask({ op: 'oye', size: sound.length }, way); for (let n = 0; n < sound.length; n += 60000) await line.piece(a.id, n, sound.subarray(n, n + 60000), way); r = await line.ask({ op: 'dicho', id: a.id }, way, 120000); me_.u = r.heard || 'No se ha oído nada'; } else r = await line.ask(o, undefined, 120000);
    Object.assign(it, { busy: false, say: r.say, list: r.list, chips: r.chips, total: r.total || 0, learning: r.learning || 0 }); if (seen === 'find') { chat(); aloud(r.say); if (r.open && r.list[0]) show(r.list[0]); }
  } catch (e) { Object.assign(it, { busy: false, bad: true, say: why(e) }); chat(); } turn.on = false;
}
/** Listens until the person stops speaking, or touches again. */
async function listen() {
  unlock(); if (turn.on) return; quiet(); let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { return note(e.name === 'NotAllowedError' ? 'No tengo permiso para el micrófono. Actívalo en los ajustes del ' + device + ', o usa el micro del teclado.' : 'No puedo usar el micrófono. Prueba con el del teclado.', true); }
  if (seen !== 'find') return s.getTracks().forEach(t => t.stop());
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)), m = new MediaRecorder(s, type ? { mimeType: type, audioBitsPerSecond: 48000 } : {}), parts = [], b = $('.micb'); let keep = true, ctx = null, t = 0, spoke = 0, last = Date.now(); const t0 = Date.now();
  m.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; const end = () => { clearInterval(t); if (m.state !== 'inactive') m.stop(); };
  m.onstop = async () => { s.getTracks().forEach(x => x.stop()); if (ctx) ctx.close().catch(() => {}); rec = null; if (b) b.classList.remove('on'); if (!keep) return; const a = new Uint8Array(await new Blob(parts).arrayBuffer()); if (Date.now() - t0 < 500 || !a.length) return note('Mantente un poco más y habla cuando esté en rojo.'); turn({}, '', a); };
  rec = { done: end, drop: () => { keep = false; end(); } }; m.start(); if (b) b.classList.add('on');
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); const an = ctx.createAnalyser(), d = new Uint8Array(an.fftSize = 1024); ctx.createMediaStreamSource(s).connect(an); let floor = 6; t = setInterval(() => { an.getByteTimeDomainData(d); let p = 0; for (const x of d) p = Math.max(p, Math.abs(x - 128)); if (p < floor * 2) floor = floor * 0.95 + p * 0.05; if (p > Math.max(9, floor * 2.5)) { spoke++; last = Date.now(); } if ((spoke > 3 && Date.now() - last > 1700) || Date.now() - t0 > 25000) end(); }, 80); } catch (e) { t = setInterval(() => { if (Date.now() - t0 > 15000) end(); }, 500); }
}
function pickVoice() {
  const pc = me.voices || [], hello = 'Hola, soy tu asistente. ¿Qué buscas?', now = () => (pc.length ? mem.get('pcvoice') || pc[0].id : mem.get('voice')), box = el('div', { class: 'list' }), draw = () => box.replaceChildren(...(pc.length ? pc.map(v => [v.id, v.name, '']) : voices.slice(0, 30).map(v => [v.voiceURI, v.name, v.lang])).map(([id, name, more]) => el('button', { class: 'item' + (now() === id ? ' sel' : ''), 'aria-pressed': String(now() === id), onclick: () => { unlock(); mem.set(pc.length ? 'pcvoice' : 'voice', id); draw(); aloud(hello, true); } }, el('span', {}, el('b', {}, name), more && el('small', {}, more)))));
  draw(); const d = el('dialog', {}, el('h2', {}, 'Elige una voz'), box, el('button', { class: 'big', onclick: () => d.close() }, 'Vale')); d.addEventListener('close', () => { quiet(); d.remove(); }); document.body.append(d); d.showModal();
}

// ---- sending
const WHO = [['iPhone', /iPhone/], ['iPad', /iPad \w|iPad Pro|iPad Air/], ['Osmo', /Osmo ?Pocket|DJI Pocket|DJI ?Osmo/i], ['Dron', /DJI (Mini|Air|Mavic|Avata|Neo|Flip)|DJI FC\d{4}|DJIMini|DJIAir|DJIMavic/i]];
const latin = b => new TextDecoder('latin1').decode(b);
/** What it was filmed with, from what the camera writes inside the file. */
async function made(f) {
  if (/^DJI_.*\.SRT$/i.test(f.name)) return 'Dron';        // only the drone writes its flight beside the video
  try {
    const head = new Uint8Array(await f.slice(0, 262144).arrayBuffer()); let t = latin(head);
    if (/^....(ftyp|moov|mdat|wide|free)/s.test(t)) {
      let at = 0; for (let n = 0; n < 60 && at + 16 <= f.size; n++) {
        const v = new DataView(await f.slice(at, at + 16).arrayBuffer()); let len = v.getUint32(0); const kind = latin(new Uint8Array(v.buffer, 4, 4)); if (len === 1) len = Number(v.getBigUint64(8)); if (len === 0) len = f.size - at; if (len < 8) break;
        if (kind === 'moov' || kind === 'udta' || kind === 'meta') { const e = Math.min(at + len, f.size); t += latin(new Uint8Array(await f.slice(at, Math.min(e, at + 4e6)).arrayBuffer())); if (len > 4e6) t += latin(new Uint8Array(await f.slice(Math.max(at, e - 4e6), e).arrayBuffer())); }
        at += len;
      }
    }
    const w = WHO.find(([, r]) => r.test(t)); if (w) return w[0];
    if (/samsung|SM-[A-Z]\d{3}|Xiaomi|Redmi|motorola|HUAWEI|OPPO|Pixel \d/i.test(t)) return 'Android';
  } catch (e) { /* unreadable: it is asked */ }
  return '';
}
const jobs = []; let running = false;
async function chosen(list) {
  const files = [...list]; if (!files.length) return; const home = me.home, there = cur, auto = there === '' || there === home;
  const rows = files.map(f => ({ f, kind: '' })), total = files.reduce((n, f) => n + f.size, 0), what = el('div', { class: 'list' }, el('div', { class: 'spin' })), ok = el('button', { class: 'big', disabled: true, onclick: () => { d.close(); rows.forEach(r => jobs.push({ f: r.f, path: auto ? home : there, make: auto ? [r.kind || 'Otros'] : [], got: 0, state: 'wait' })); goOn(); } }, 'Guardar ' + (files.length === 1 ? '1 archivo' : files.length + ' archivos'));
  const d = el('dialog', {}, el('h2', {}, files.length === 1 ? files[0].name : files.length + ' archivos'), el('p', {}, `Ocupa ${size(total)}. Va a: ${auto ? home : there}`), what, el('p', { class: 'soft' }, 'Al empezar te digo cuánto tarda. Deja la app abierta hasta que acabe.'), el('div', { class: 'two' }, el('button', { class: 'big dim', onclick: () => d.close() }, 'Cancelar'), ok));
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
  if (auto) {
    for (const r of rows) r.kind = await made(r.f);
    const stem = n => n.replace(/\.[^.]+$/, ''), by = new Map(rows.filter(r => r.kind).map(r => [stem(r.f.name), r.kind]));
    for (const r of rows) r.kind ||= by.get(stem(r.f.name)) || (/^image\//.test(r.f.type) ? 'Fotos' : '');
    const groups = [...new Set(rows.map(r => r.kind))];
    what.replaceChildren(...groups.map(k => { const g = rows.filter(r => r.kind === k), s = el('select', { onchange: () => g.forEach(r => { r.kind = s.value; }) }, ...(k ? [] : [el('option', { value: '' }, '¿Con qué se ha grabado?')]), ...['iPhone', 'Osmo', 'Dron', 'iPad', 'Android', 'Fotos', 'Otros'].map(o => el('option', { value: o, selected: o === k }, o))); return el('div', { class: 'item' }, el('span', {}, el('b', {}, g.length === 1 ? '1 archivo' : g.length + ' archivos')), s); }));
  } else what.replaceChildren();
  ok.disabled = false;
}
async function goOn() {
  if (running || state !== 'in' || !jobs.some(j => j.state === 'wait')) return bars(); running = sending = true; awake(true);
  while (jobs.some(j => j.state === 'wait')) {
    if (state !== 'in' || !line.ready) { await new Promise(r => setTimeout(r, 1000)); if (state === 'out') break; bars(); continue; }
    const j = jobs.find(x => x.state === 'wait'); j.state = 'go';
    try { await send(j); j.state = 'done'; j.got = j.f.size; j.f = { name: j.f.name, size: j.f.size }; }
    catch (e) { if (j.stop) j.state = 'stop'; else if (e.cut || (e.again && (j.tries = (j.tries || 0) + 1) < 20)) { j.state = 'wait'; await new Promise(r => setTimeout(r, 1500)); } else { j.state = 'bad'; j.why = e.name === 'NotReadableError' || e.name === 'NotFoundError' ? 'El móvil ya no deja leer este archivo. Elígelo otra vez.' : why(e); } }
    bars();
  }
  running = sending = false; awake(false); bars(); if (seen === 'files') open(cur);
}
async function send(j) {
  const f = j.f, way = line.best(), r = await line.ask({ op: 'put', path: j.path, make: j.make, name: f.name, size: f.size, time: f.lastModified }, way);
  if (r.done) return; let at = r.from, bad = null; const flying = [], PIECE = way === 'dc' ? 65000 : 524288, AHEAD = way === 'dc' ? 4e6 : 2e6; j.got = at; j.t0 = Date.now(); j.b0 = at;
  while (at < f.size) {
    const len = Math.min(BLOCK, f.size - at), b = new Uint8Array(await f.slice(at, at + len).arrayBuffer()); if (b.length !== len) throw { no: 'No se ha podido leer el archivo.' };
    const hash = crypto.subtle.digest('SHA-256', b).then(h => btoa(String.fromCharCode(...new Uint8Array(h))));
    for (let i = 0; i < len; i += PIECE) {
      if (j.stop || bad) break; const wait = Date.now(); while (line.load(way) > AHEAD) { if (Date.now() - wait > 40000) throw { cut: true }; await new Promise(x => setTimeout(x, 15)); }
      await line.piece(r.id, at + i, b.subarray(i, Math.min(len, i + PIECE)), way);
    }
    if (j.stop) { line.tell({ op: 'stop', id: r.id }, way); throw { stop: true }; } if (bad) throw bad;
    const p = line.ask({ op: 'sum', id: r.id, at, len, hash: await hash }, way, 120000).then(x => { j.got = x.sure; bars(); }).catch(e => { bad ||= e; }); flying.push(p); at += len; if (flying.length > 1) await flying.shift();
  }
  await Promise.all(flying); if (bad) throw bad; await line.ask({ op: 'end', id: r.id }, way, 120000);
}
function bars() {
  const b = $('#jobs'), live = jobs.filter(j => j.state === 'go' || j.state === 'wait'), done = jobs.filter(j => j.state === 'done').length, bad = jobs.filter(j => j.state === 'bad'); if (!jobs.length) { b.hidden = true; return; } b.hidden = false;
  const now = jobs.find(j => j.state === 'go'), left = live.reduce((n, j) => n + j.f.size - j.got, 0), all = jobs.reduce((n, j) => n + j.f.size, 0), secs = now && now.t0 ? (Date.now() - now.t0) / 1000 : 0, speed = secs > 2 && now.got > now.b0 ? (now.got - now.b0) / secs : bars.v || 0; if (speed) bars.v = speed;
  b.replaceChildren(...[live.length ? el('b', {}, `Guardando ${done + 1} de ${jobs.length}`) : el('b', {}, bad.length ? `Guardados ${done}. Han fallado ${bad.length}.` : `Guardado en el PC: ${done === 1 ? '1 archivo' : done + ' archivos'}`),
    live.length ? el('progress', { max: all || 1, value: all - left }) : null, live.length ? el('small', {}, !line.ready ? 'Sin conexión. Sigo en cuanto vuelva.' : `Faltan ${size(left)}` + (speed ? ` · ${lapse(left / speed)}` : '')) : null,
    ...bad.slice(0, 3).map(j => el('small', { class: 'bad' }, `${j.f.name}: ${j.why}`)),
    live.length ? el('button', { class: 'chip', onclick: () => { if (confirm('¿Parar? Lo que ya está guardado se queda.')) jobs.forEach(j => { if (j.state === 'wait') j.state = 'stop'; j.stop = true; }); } }, 'Parar') : el('button', { class: 'chip', onclick: () => { jobs.length = 0; bars(); } }, 'Vale')].filter(Boolean));
}
async function awake(on) { try { if (on) lock = await navigator.wakeLock.request('screen'); else if (lock) { lock.release(); lock = null; } } catch (e) { /* the phone does not offer it */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && running) awake(true); });
addEventListener('beforeunload', e => { if (sending) e.preventDefault(); });

$('#pick').addEventListener('change', e => { chosen(e.target.files); e.target.value = ''; });
document.addEventListener('dragover', e => e.preventDefault()); document.addEventListener('drop', e => { e.preventDefault(); if (state === 'in' && seen === 'files') chosen(e.dataTransfer.files); });
addEventListener('hashchange', () => { const l = readLink(location.hash); if (l) { use(l); go(); } });
{ const l = readLink(location.hash) || readLink('#' + (mem.get('link') || '')); if (l) { if (mem.get('link') !== `${l.room}.${l.mark}`) mem.set('token', null); link = l; mem.set('link', `${l.room}.${l.mark}`); }
  const m = document.createElement('link'); m.rel = 'manifest'; const here = location.href.split('#')[0], root = new URL('.', here).href;
  m.href = 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify({ name: 'HRF Nube', short_name: 'HRF Nube', start_url: here + location.hash, scope: root, display: 'standalone', background_color: '#0b1020', theme_color: '#0b1020', icons: [{ src: root + 'icono-512.png', sizes: '512x512', type: 'image/png' }, { src: root + 'icono-192.png', sizes: '192x192', type: 'image/png' }] })); document.head.append(m); go(); }
