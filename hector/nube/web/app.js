// HRF Nube on the phone: folders of the PC, and sending to them.
const $ = s => document.querySelector(s), el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a)) n.startsWith('on') ? e.addEventListener(n.slice(2), v) : v !== false && v != null && e.setAttribute(n, v === true ? '' : v); e.append(...k.filter(x => x != null && x !== false)); return e; };
const mem = { get: k => { try { return localStorage.getItem('nube.' + k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('nube.' + k) : localStorage.setItem('nube.' + k, v); } catch { /* private window */ } } };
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
  if (what === 'up') { try { const r = await line.ask({ op: 'hi', token: mem.get('token') || undefined, pass }); arrived(r); } catch (e) { /* it calls again */ } return; }
  if (m.op === 'me') arrived(m); else if (m.op === 'asks') { asked = m.asks || []; if (seen === 'files') files(); else if (seen === 'people') people(); } else if (m.op === 'out') { note(m.why, true); arrived({ out: true }); }
}
function arrived(r) {
  if (r.pass) pass = r.pass;
  if (r.in) { const back = state === 'in' && seen; me = { ...me, ...r }; asked = r.asks || asked; state = 'in'; line.direct(); status(); goOn(); if (!back || seen === 'files') open(back ? cur : ''); else if (seen === 'people') people(); return; }
  state = 'out'; seen = ''; if (r.wait) return waiting(); if (r.look) return look(r);
  mem.set('token', null); me = null; pass = undefined; form(!!link.code && !mem.get('name'));
}
function status() { const s = $('#way'); s.textContent = !line || !line.ready ? 'Sin conexión' : line.straight() ? 'Directo' : 'Conectado'; s.className = line && line.ready ? 'ok' : ''; }

// ---- folders
const join = (a, b) => a ? a + '/' + b : b;
async function open(path) { if (path !== cur) pick = null; cur = path; seen = 'files'; files(true); try { const r = await line.ask({ op: 'ls', path }); if (cur !== path) return; items = r.list; files(); } catch (e) { if (cur !== path) return; if (e.no && path !== '') { note(why(e), true); return open(''); } if (e.no) note(why(e), true); } }
function files(loading) {
  if (seen !== 'files' || !me) return; if (loading) items = [];
  const parts = cur.split('/').filter(Boolean);
  const crumbs = el('nav', {}, el('button', { onclick: () => open('') }, 'Nube'), ...parts.flatMap((p, i) => [el('span', {}, '›'), el('button', { onclick: () => open(parts.slice(0, i + 1).join('/')) }, p)]));
  const boss = me.boss, on = i => pick && pick.has(i.n);
  const rows = items.map(i => el('button', { class: 'item' + (on(i) ? ' sel' : ''), 'aria-pressed': pick ? String(!!on(i)) : null, onclick: () => pick ? (on(i) ? pick.delete(i.n) : pick.add(i.n), files()) : i.d ? open(join(cur, i.n)) : show(i) }, pick && el('em', {}, on(i) ? '✓' : ''), el('i', { class: i.d ? 'dir' : pic(i.n) ? 'img' : vid(i.n) ? 'vid' : 'doc' }), el('span', {}, el('b', {}, i.n), i.d ? !cur && el('small', {}, i.n === me.home ? 'Tu carpeta' : i.n === 'Compartida' ? 'De todos' : '') : el('small', {}, size(i.s)))));
  page(
    ...asked.map(a => el('div', { class: 'ask' }, el('span', {}, el('b', {}, a.name), ' quiere entrar desde ' + a.device), el('button', { class: 'yes', onclick: () => say(a, true) }, 'Aceptar'), el('button', { onclick: () => say(a, false) }, 'No'))),
    canFace && me.face === false && !mem.get('noface') && el('div', { class: 'ask blue' }, el('span', {}, '¿Entrar con ', el('b', {}, FACE), ' la próxima vez?'), el('button', { class: 'yes', onclick: faceOn }, 'Sí'), el('button', { onclick: () => { mem.set('noface', '1'); files(); } }, 'No')),
    el('header', { class: 'bar' }, crumbs, me.role === 'dueño' && el('button', { class: 'chip', onclick: people }, 'Personas')),
    pick ? el('div', { class: 'three' }, el('button', { class: 'big', disabled: !pick.size, onclick: () => mover([...pick]) }, 'Mover'), el('button', { class: 'big red', disabled: !pick.size, onclick: () => del([...pick]) }, 'Borrar'), el('button', { class: 'big dim', disabled: pick.size !== 1, onclick: () => rename1([...pick][0]) }, 'Nombre')) : el('div', { class: 'two' }, big(cur ? 'Guardar aquí' : 'Guardar en mi carpeta', () => $('#pick').click()), big('Nueva carpeta', () => cur || me.role !== 'equipo' ? fresh() : note('Entra antes en tu carpeta o en Compartida.'), 'dim')),
    boss && items.length ? el('div', { class: 'bar' }, el('span', { class: 'soft' }, pick ? (pick.size === 1 ? '1 elegido' : pick.size + ' elegidos') : ''), el('span', {}, pick && el('button', { class: 'chip', onclick: () => { pick = pick.size === items.length ? new Set() : new Set(items.map(i => i.n)); files(); } }, 'Todo'), ' ', el('button', { class: 'chip', onclick: () => { pick = pick ? null : new Set(); files(); } }, pick ? 'Hecho' : 'Elegir'))) : null,
    !pick && cur && cur !== me.home && cur !== 'Compartida' && el('button', { class: 'link', onclick: rename }, 'Cambiar el nombre de esta carpeta'),
    loading ? el('div', { class: 'spin' }) : rows.length ? el('div', { class: 'list' }, ...rows) : el('p', { class: 'soft mid' }, 'Todavía no hay nada aquí.'),
    el('button', { class: 'link', onclick: leave }, `Salir (${me.name})`));
}
function askName(title, value, ok) { const i = el('input', { value, maxlength: 80 }), d = el('dialog', {}, el('form', { method: 'dialog', onsubmit: () => { if (i.value.trim()) ok(i.value.trim()); } }, el('h2', {}, title), i, el('div', { class: 'two' }, el('button', { type: 'button', class: 'big dim', onclick: () => d.close() }, 'Cancelar'), el('button', { class: 'big' }, 'Guardar')))); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); i.select(); }
const fresh = () => askName('Nueva carpeta', '', async n => { try { const r = await line.ask({ op: 'mkdir', path: cur, name: n }); open(join(cur, r.name)); } catch (e) { note(why(e), true); } });
const rename = () => { const p = cur.split('/'), old = p.pop(); askName('Cambiar el nombre', old, async n => { try { const r = await line.ask({ op: 'ren', path: cur, name: n }); open(join(p.join('/'), r.name)); } catch (e) { note(why(e), true); } }); };
// ---- only the owner: moving, deleting, the bin
const told = (r, word) => r.bad ? note((r.n ? `${word}: ${r.n}. ` : '') + r.bad, true) : note(`${word}: ${r.n === 1 ? '1 cosa' : r.n + ' cosas'}.`);
async function del(names) {
  if (!confirm(`¿Borrar ${names.length === 1 ? `«${names[0]}»` : names.length + ' cosas'}? Va a la papelera y lo podrás recuperar.`)) return;
  try { told(await line.ask({ op: 'del', paths: names.map(n => join(cur, n)) }, undefined, 120000), 'En la papelera'); } catch (e) { note(why(e), true); } pick = null; open(cur);
}
function rename1(old) {
  const i = items.find(x => x.n === old), dot = i.d ? -1 : old.lastIndexOf('.'), ext = dot > 0 ? old.slice(dot) : '';
  askName('Cambiar el nombre', ext ? old.slice(0, dot) : old, async n => { try { await line.ask({ op: 'ren', path: join(cur, old), name: n + ext }); pick = null; } catch (e) { note(why(e), true); } open(cur); });
}
function mover(names) {
  const from = cur, list = el('div', { class: 'list' }), at = el('b', {}), ok = el('button', { class: 'big' }, 'Mover aquí'); let to = '';
  const d = el('dialog', {}, el('h2', {}, names.length === 1 ? `Mover «${names[0]}» a…` : `Mover ${names.length} cosas a…`), at, list, el('button', { class: 'link', onclick: () => askName('Nueva carpeta', '', async n => { try { const r = await line.ask({ op: 'mkdir', path: to, name: n }); go(join(to, r.name)); } catch (e) { note(why(e), true); } }) }, 'Nueva carpeta aquí'), el('div', { class: 'two' }, el('button', { class: 'big dim', onclick: () => d.close() }, 'Cancelar'), ok));
  const go = async p => {
    to = p; at.textContent = p ? 'Nube › ' + p.split('/').join(' › ') : 'Nube'; ok.disabled = p === from; let r; try { r = await line.ask({ op: 'ls', path: p }); } catch (e) { d.close(); return note(why(e), true); } if (to !== p) return;
    const dirs = r.list.filter(i => i.d && !(p === from && names.includes(i.n)));
    list.replaceChildren(...[p && el('button', { class: 'item', onclick: () => go(p.split('/').slice(0, -1).join('/')) }, el('span', {}, '‹ Subir')), ...dirs.map(i => el('button', { class: 'item', onclick: () => go(join(p, i.n)) }, el('i', { class: 'dir' }), el('span', {}, el('b', {}, i.n)))), !dirs.length && el('p', { class: 'soft' }, 'No hay carpetas dentro.')].filter(Boolean));
  };
  ok.onclick = async () => { ok.disabled = true; try { told(await line.ask({ op: 'move', paths: names.map(n => join(from, n)), path: to }, undefined, 120000), 'Movido'); } catch (e) { note(why(e), true); } d.close(); pick = null; open(from); };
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
async function leave() { if (sending) return note('Espera a que acabe de guardar.', true); if (!confirm('¿Salir? Para volver tendrás que poner tu contraseña.')) return; try { await line.ask({ op: 'bye' }); } catch (e) { /* it leaves anyway */ } arrived({ out: true }); }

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
async function show(i) {
  const path = join(cur, i.n), bar = el('progress', { max: 1, value: 0 }), body = el('div', { class: 'view' }, bar, el('p', {}, 'Trayendo ' + size(i.s) + '…')), foot = el('div', { class: 'two' }), d = el('dialog', { class: 'full' }, el('h2', {}, i.n), body, foot);
  const tick = f => { bar.value = f; }; let url = '', over = false; const close = el('button', { class: 'big dim', onclick: () => d.close() }, 'Cerrar'); foot.append(close);
  d.addEventListener('close', () => { over = true; tick.cancel && tick.cancel(); if (url) URL.revokeObjectURL(url); d.remove(); }); document.body.append(d); d.showModal();
  try {
    if (i.s > 6e8) {
      if (!window.showSaveFilePicker) throw { no: 'Pesa demasiado para traerlo a este aparato. Ábrelo en un ordenador con Chrome.' };
      body.replaceChildren(el('p', {}, 'Pesa ' + size(i.s) + '. Elige dónde guardarlo.')); const b = el('button', { class: 'big', onclick: async () => { try { const h = await showSaveFilePicker({ suggestedName: i.n }), w = await h.createWritable(); b.remove(); body.replaceChildren(bar); await fetchFile(i, path, tick, x => w.write(x)); await w.close(); body.replaceChildren(el('p', {}, 'Guardado.')); } catch (e) { if (e.name !== 'AbortError' && !e.stop) body.replaceChildren(el('p', { class: 'bad' }, why(e))); } } }, 'Guardar'); foot.prepend(b); return;
    }
    const blob = await fetchFile(i, path, tick); if (over) return; url = URL.createObjectURL(blob);
    body.replaceChildren(pic(i.n) ? el('img', { src: url, alt: i.n, onerror: () => body.replaceChildren(el('p', {}, 'Este aparato no puede enseñarla, pero sí guardarla.')) }) : vid(i.n) ? el('video', { src: url, controls: true, playsinline: true }) : el('p', {}, 'Listo para guardar.'));
    foot.prepend(el('button', { class: 'big', onclick: async () => { const f = new File([blob], i.n, { type: blob.type }); if ((apple || android) && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { /* closed */ } } else { const a = el('a', { href: url, download: i.n }); a.click(); } } }, 'Guardar en este ' + (device.startsWith('m') ? 'móvil' : device)));
  } catch (e) { if (!over && !e.stop) body.replaceChildren(el('p', { class: 'bad' }, why(e))); }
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
