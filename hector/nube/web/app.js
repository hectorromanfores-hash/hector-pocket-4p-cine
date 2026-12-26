// HRF Nube on the phone: folders of the PC, and sending to them.
const $ = s => document.querySelector(s), el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a)) n.startsWith('on') ? e.addEventListener(n.slice(2), v) : v !== false && v != null && e.setAttribute(n, v === true ? '' : v); e.append(...k.filter(x => x != null && x !== false)); return e; };
const mem = { get: k => { try { return localStorage.getItem('nube.' + k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('nube.' + k) : localStorage.setItem('nube.' + k, v); } catch { /* private window */ } } };
const MINE = '1.4.28';
const BRIDGE = window.NUBE_BRIDGE || 'wss://hrf-puente.hectorromanfores.workers.dev/', BLOCK = 8 * 1024 * 1024;
const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), android = /Android/.test(navigator.userAgent);
const icon = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const device = /iPad/.test(navigator.userAgent) || (apple && !/iPhone/.test(navigator.userAgent)) ? 'iPad' : apple ? 'iPhone' : android ? 'móvil Android' : /Win/.test(navigator.userAgent) ? 'PC' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'ordenador';
const size = b => b < 1e3 ? b + ' B' : b < 1e6 ? Math.round(b / 1e3) + ' KB' : b < 1e9 ? (b / 1e6).toFixed(b < 1e7 ? 1 : 0).replace('.', ',') + ' MB' : (b / 1e9).toFixed(b < 1e11 ? 1 : 0).replace('.', ',') + ' GB';
const lapse = s => !isFinite(s) ? '' : s < 60 ? 'menos de 1 minuto' : s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1).replace('.', ',') + ' horas';

let pick = null, pass, link = null, line = null, me = null, cur = '', items = [], state = 'wait', asked = [], sending = false, lock = null, seen = '';
function readLink(t) { const m = /(?:^|#)([a-z0-9]{24})\.([\w-]{22})(?:\.(v-)?([a-z0-9]{16}))?$/.exec(String(t).trim()); return m && { room: m[1], mark: m[2], code: m[4] || '', guest: !!m[3] }; }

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
  const ask_ = box(el('h1', {}, 'Hola, ' + r.name), el('p', {}, 'Un momento…')), again = () => { if (ask_.isConnected) ask_.replaceChildren(el('h1', {}, 'Hola, ' + r.name), big('Entrar con ' + FACE, go)); };
  const go = async () => {
    try {
      const c = await navigator.credentials.get({ publicKey: { challenge: un(r.look.ask), allowCredentials: [{ type: 'public-key', id: un(r.look.id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
      arrived(await line.ask({ op: 'face', auth: up(c.response.authenticatorData), client: up(c.response.clientDataJSON), sig: up(c.response.signature) }));
    } catch (e) { again(); if (e.no) { note(e.no, true); try { const n = await line.ask({ op: 'hi', token: mem.get('token') || undefined }); if (n.look) look(n); } catch (x) { /* it calls again */ } } }
  };
  page(ask_, el('button', { class: 'link', onclick: () => form(false) }, 'Entrar con mi contraseña'));
  // The face is asked for by itself, as soon as the app is in front. The button comes only if that did not work.
  if (look.once) return again(); look.once = true; const front = () => document.visibilityState === 'visible' && document.hasFocus(); let gone = false;
  const start = () => { if (gone || !front()) return; stop(); if (ask_.isConnected) go(); }, stop = () => { gone = true; clearTimeout(late); removeEventListener('focus', start); document.removeEventListener('visibilitychange', start); }, late = setTimeout(() => { if (document.visibilityState !== 'visible') return; stop(); if (ask_.isConnected) go(); }, 1200);
  addEventListener('focus', start); document.addEventListener('visibilitychange', start); start();
}

// ---- coming in
/** Somebody invited for a while. The phone keeps only a number of its own, so that the PC knows when it came in. */
let myKey = ''; const guestKey = () => { myKey ||= mem.get('invitado') || up(crypto.getRandomValues(new Uint8Array(18))); mem.set('invitado', myKey); return myKey; };
function ended() { state = 'out'; seen = 'end'; me = null; items = []; minis.clear(); document.querySelectorAll('dialog').forEach(d => d.close()); if (line) { line.stop(); line = null; } status(); page(box(el('h1', {}, 'La invitación ha terminado'), el('p', {}, 'Si quieres seguir viéndolo, pide otro código.'))); }
const hour = t => new Date(t).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
function use(l) { link = l; me = null; state = 'wait'; seen = ''; if (!l.guest) mem.set('link', `${l.room}.${l.mark}`); if (line) { line.stop(); line = null; } }
function go() {
  if (!link) return paste();
  if (!link.guest && apple && !icon && !mem.get('noicon') && !mem.get('token')) return install();
  if (!line) { state = 'wait'; away(); if (link.guest) return hall(link); line = NubeLine(BRIDGE, link.room, link.mark, heard); }
}
/** The rooms for guests, the same that the PC knows (pc/linea.mjs). A full one closes at once, and the next is tried. */
async function hall(l) {
  const r = await Promise.all([1, 2, 3].map(async n => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${l.room}-${n}`)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 24)));
  let i = Math.floor(Math.random() * 3); if (l === link && !line) line = NubeLine(BRIDGE, () => r[i++ % 3], l.mark, heard);
}
async function heard(what, m) {
  if (what === 'wrong') { page(box(el('h1', {}, 'Este enlace no es de este PC'), el('p', {}, 'Pide uno nuevo.'))); return; }
  if (what === 'off' || what === 'down') { status(); if (!sending || !seen) away(what === 'off'); return; }
  if (what === 'way') return status();
  if (what === 'up' && link.guest) { try { const r = await line.ask({ op: 'visita', code: link.code, key: guestKey() }); renew(r.v); arrived(r); } catch (e) { if (e.no) ended(); } return; }
  if (what === 'up') { try { const r = await line.ask({ op: 'hi', token: mem.get('token') || undefined, pass }); renew(r.v); arrived(r); } catch (e) { /* it calls again */ } return; }
  if (m.op === 'me') arrived(m); else if (m.op === 'asks') { asked = m.asks || []; if (seen === 'files') files(); else if (seen === 'people') people(); } else if (m.op === 'out') { if (link.guest) return ended(); note(m.why, true); arrived({ out: true }); }
}
/** The PC has another version: this page may be an old one that the phone keeps. It asks for the new one, once. */
async function renew(v) {
  if (!v || v === MINE || sending || mem.get('tried') === v) return; mem.set('tried', v);
  try { await Promise.all(['./', 'index.html', 'app.js', 'linea.js', 'qrcode.js', 'sw.js'].map(f => fetch(f, { cache: 'reload' }))); if (!sending) location.reload(); } catch (e) { /* next time */ }
}
function arrived(r) {
  if (link.guest) { if (!r.in) return ended(); const back = seen === 'files'; me = r; asked = []; state = 'in'; line.direct(); status(); open(back ? cur : 'Compartida'); return; }
  if (r.pass) pass = r.pass;
  if (r.in) { const back = state === 'in' && seen; me = { ...me, ...r }; asked = r.asks || asked; state = 'in'; line.direct(); status(); goOn(); if (!back) setTimeout(askHints, 800); if (!back || seen === 'files') open(back ? cur : ''); else if (seen === 'people') people(); return; }
  talk = []; minis.clear(); state = 'out'; seen = ''; if (r.wait) return waiting(); if (r.look) return look(r); if (r.again) return form(false);
  mem.set('token', null); me = null; pass = undefined; form(!!link.code && !mem.get('name'));
}
async function pushOn() {
  try {
    if (await Notification.requestPermission() !== 'granted') return note('No has dado permiso. Se cambia en Ajustes › Notificaciones › HRF Nube.', true); const g = await navigator.serviceWorker.ready, old = await g.pushManager.getSubscription(); if (old) await old.unsubscribe();
    const p = await g.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: un(me.vapid) }), a = await line.ask({ op: 'avisame', sub: p.toJSON() }); me.push = a.push; note(a.sent ? 'Activado. Te llega uno de prueba ahora.' : 'Activado, pero el de prueba no ha salido.', !a.sent);
  } catch (e) { note(e.no || 'No se han podido activar los avisos en este aparato.', true); } if (seen === 'files') files(); else if (seen === 'people') people();
}
async function pushOff() { try { me.push = (await line.ask({ op: 'avisame' })).push; const g = await navigator.serviceWorker.ready, s = await g.pushManager.getSubscription(); if (s) await s.unsubscribe(); note('Avisos quitados.'); } catch (e) { note(why(e), true); } people(); }
function status() { const s = $('#way'); s.textContent = !line || !line.ready ? 'Sin conexión' : line.straight() ? 'Directo' : 'Conectado'; s.className = line && line.ready ? 'ok' : ''; }

// ---- folders
const join = (a, b) => a ? a + '/' + b : b;
let show_ = '', many = 240, all = null;      // '' everything · foto · video · doc
const KINDS = [['', 'Todo'], ['foto', 'Fotos'], ['video', 'Vídeos'], ['doc', 'Documentos']], kind = i => i.k || (pic(i.n) ? 'foto' : vid(i.n) ? 'video' : /\.(pdf|docx?|odt|rtf|txt|xlsx?|pptx?|csv)$/i.test(i.n) ? 'doc' : 'otro');
// Where one was before, with its place on the page.
let trail = []; const leaveMark = () => { const l = trail.at(-1); if (!l || l.p !== cur || l.k !== show_) trail.push({ p: cur, k: show_, y: scrollY }); if (trail.length > 60) trail.shift(); };
/** The iPhone names its folders 202009_a: here they are said as a month. On the disk they keep their name, so the copy of the phone still knows them. */
const MES = 'Enero Febrero Marzo Abril Mayo Junio Julio Agosto Septiembre Octubre Noviembre Diciembre'.split(' ');
const nice = n => { const m = /^(20\d\d)(0[1-9]|1[0-2])_([a-z])$/.exec(n); return m ? `${m[1]}-${m[2]} ${MES[m[2] - 1]}${m[3] === 'a' ? '' : ` (${m[3].charCodeAt(0) - 96})`}` : n; };
const way_ = p => p.split('/').map(nice).join(' › '), last_ = p => nice(p.split('/').pop());
async function goBack() { const t = trail.pop() || { p: cur.split('/').slice(0, -1).join('/'), k: '', y: 0 }; pick = null; cur = t.p; show_ = t.k; await open(t.p); if (cur === t.p && show_ === t.k) scrollTo(0, t.y); }
async function open(path) { if (path !== cur) { leaveMark(); pick = null; show_ = ''; } many = 240; cur = path; all = null; seen = 'files'; files(true); if (show_ && me.finds) return whole(); try { const r = await line.ask({ op: 'ls', path }); if (cur !== path || all) return; items = r.list.map(i => ({ ...i, p: join(path, i.n) })); files(); } catch (e) { if (cur !== path) return; if (e.no && path !== '') { note(why(e), true); return open(''); } if (e.no) note(why(e), true); } }
/** The same buttons bring everything of a kind that there is here and in the folders inside; from the first page, in the
    person's own folder: what is everybody's is seen from inside the shared one. */
async function whole(more) {
  const k = show_, at = cur; if (!more) { all = { total: 0, more: null }; files(true); } try { const r = await line.ask({ op: 'todo', kind: k, path: at || me.home, ...(more || {}) }); if (show_ !== k || cur !== at) return; items = more ? items.concat(r.list) : r.list; all = { total: r.total, more: r.more }; many = 1e9; files(); } catch (e) { if (e.no) note(why(e), true); }
}
const filter = k => { if (k !== show_) leaveMark(); show_ = k; pick = null; many = 240; if (k && me.finds) return whole(); if (!cur || all) return open(cur); files(); };
const dayOf = t => { const d = new Date(t), n = new Date(), z = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), g = Math.round((z(n) - z(d)) / 864e5); return !t ? 'Sin fecha' : g === 0 ? 'Hoy' : g === 1 ? 'Ayer' : d.toLocaleDateString('es', { day: 'numeric', month: 'long', ...(d.getFullYear() === n.getFullYear() ? {} : { year: 'numeric' }) }); };
const clock = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
let hints = []; const shush = new Set();      // answered already while sending: not asked again
/** What this person has in their own folder that is of a day of everybody's. */
async function askHints() { if (!me || !me.finds) return; try { hints = (await line.ask({ op: 'avisos' })).list || []; for (const h of hints) if (shush.has(h.id)) await line.ask({ op: 'lleva', id: h.id, kinds: [] }); hints = hints.filter(h => !shush.has(h.id)); } catch (e) { return; } if (seen === 'files' && !pick) files(); }
const count = (f, v, d) => [f && (f === 1 ? '1 foto' : f + ' fotos'), v && (v === 1 ? '1 vídeo' : v + ' vídeos'), d && (d === 1 ? '1 documento' : d + ' documentos')].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' y $1');
const hintCard = h => { const go = async (kinds, e) => { e.target.disabled = true; try { const r = await line.ask({ op: 'lleva', id: h.id, kinds }, undefined, 120000); if (r.n) note(`Hecho: ${r.n === 1 ? '1 cosa está' : r.n + ' cosas están'} con las de todos.`); } catch (x) { note(why(x), true); } hints = hints.filter(x => x !== h); open(cur); askHints(); }, b = (t, k, c = '') => el('button', { class: 'chip ' + c, onclick: e => go(k, e) }, t);
  return el('section', { class: 'card hint' }, el('p', {}, 'Tienes ', el('b', {}, count(h.foto, h.video)), ` del ${h.day}. Hay una carpeta de todos: `, el('b', {}, h.name), '.'), el('p', {}, `${h.others ? `${h.others} ya ${/ y /.test(h.others) ? 'han' : 'ha'} puesto lo suyo. ` : ''}¿Pones lo tuyo con lo de todos?`), el('div', { class: 'chips' }, h.foto && h.video ? b('Fotos y vídeos', ['foto', 'video'], 'yes') : b('Sí', ['foto', 'video'], 'yes'), h.foto && h.video ? b('Solo vídeos', ['video']) : null, h.foto && h.video ? b('Solo fotos', ['foto']) : null, b('No, es solo mío', []))); };
function files(loading) {
  if (seen !== 'files' || !me || (sweep && sweep.on)) return; if (loading) items = [];
  const parts = cur.split('/').filter(Boolean), boss = me.boss, top = !cur;
  const crumbs = el('nav', {}, el('button', { onclick: () => { if (cur || show_) leaveMark(); show_ = ''; if (!cur) open(''); else { cur = ''; open(''); } } }, 'Nube'), ...parts.flatMap((p, i) => [el('span', {}, '›'), el('button', { onclick: () => open(parts.slice(0, i + 1).join('/')) }, nice(p))]));
  const list = show_ && !all ? items.filter(i => !i.d && kind(i) === show_) : items, dirs = list.filter(i => i.d), rest = list.filter(i => !i.d); if (!all) rest.sort((a, b) => (b.t || 0) - (a.t || 0));
  const on = i => pick && pick.has(i.p), tap = i => () => pick ? !mayDrop(i) ? note(i.d ? 'Las carpetas de todos solo las borra el dueño.' : 'Eso lo subió otra persona: solo lo puede borrar el dueño.', true) : (on(i) ? pick.delete(i.p) : pick.add(i.p), files()) : i.d ? open(i.p) : show(i), mark = i => pick && el('em', {}, on(i) ? '✓' : ''), press = i => (pick ? String(!!on(i)) : null);
  const row = i => el('button', { 'data-p': i.p, class: 'item' + (on(i) ? ' sel' : ''), 'aria-pressed': press(i), onclick: tap(i) }, mark(i), el('i', { class: i.d ? 'dir' : { foto: 'img', video: 'vid' }[kind(i)] || 'doc' }), el('span', {}, el('b', {}, i.d ? nice(i.n) : i.n), el('small', {}, i.d ? (top ? (i.n === me.home ? 'Tu carpeta' : i.n === 'Compartida' ? 'De todos' : '') : '') : size(i.s) + (all ? ' · ' + way_(i.p.split('/').slice(0, -1).join('/')) : ''))));
  const tile = i => el('button', { 'data-p': i.p, class: 'tile' + (on(i) ? ' sel' : ''), 'aria-pressed': press(i), 'aria-label': i.n, onclick: tap(i) }, mini(i), mark(i), i.v ? el('small', { class: 'lv' }, 'LIVE') : kind(i) === 'video' && el('small', {}, i.l ? clock(i.l) : '▶'));
  const paper = i => el('button', { 'data-p': i.p, class: 'paper' + (on(i) ? ' sel' : ''), 'aria-pressed': press(i), onclick: tap(i) }, mark(i), el('span', { class: 'pg' }, mini(i)), el('b', {}, i.n), el('small', {}, all ? way_(i.p.split('/').slice(cur ? cur.split('/').length : 0, -1).join('/')) || size(i.s) : size(i.s)));
  const groups = []; for (const i of rest.slice(0, many)) { const d = dayOf(i.t); if (!groups.length || groups.at(-1).d !== d) groups.push({ d, l: [] }); groups.at(-1).l.push(i); }
  const media = i => me.finds && /foto|video/.test(kind(i)), body = groups.flatMap(g => { const m = g.l.filter(media), p = g.l.filter(i => me.finds && kind(i) === 'doc'), o = g.l.filter(i => !media(i) && !p.includes(i)); return [el('h3', {}, g.d), m.length ? el('div', { class: 'grid' }, ...m.map(tile)) : null, p.length ? el('div', { class: 'docs' }, ...p.map(paper)) : null, o.length ? el('div', { class: 'list' }, ...o.map(row)) : null]; }).filter(Boolean);
  document.body.classList.toggle('picking', !!pick);
  const more = all ? all.more : rest.length > many;
  page(
    ...asked.map(a => el('div', { class: 'ask' }, el('span', {}, el('b', {}, a.name), ' quiere entrar desde ' + a.device), el('button', { class: 'yes', onclick: () => say(a, true) }, 'Aceptar'), el('button', { onclick: () => say(a, false) }, 'No'))),
    me.boss && !cur && me.vapid && !me.push && 'PushManager' in window && 'Notification' in window && Notification.permission !== 'denied' && !mem.get('nopush') && el('div', { class: 'ask' }, el('span', {}, `Que el ${device} te avise cuando alguien quiera entrar.`), el('button', { class: 'yes', onclick: pushOn }, 'Activar avisos'), el('button', { onclick: () => { mem.set('nopush', '1'); files(); } }, 'Ahora no')),
    me.low > 0 && !cur && el('div', { class: 'ask' }, el('span', {}, `Queda poco sitio en el disco: ${size(me.low)}.`), el('button', { class: 'yes', onclick: people }, 'Ver')),
    ...(cur && cur.split('/')[0] !== me.home ? [] : pick ? [] : hints.map(hintCard)),
    !me.guest && canFace && me.face === false && !mem.get('noface') && el('div', { class: 'ask blue' }, el('span', {}, '¿Entrar con ', el('b', {}, FACE), ' la próxima vez?'), el('button', { class: 'yes', onclick: faceOn }, 'Sí'), el('button', { onclick: () => { mem.set('noface', '1'); files(); } }, 'No')),
    el('header', { class: 'bar' }, crumbs, me.role === 'dueño' && el('button', { class: 'chip', onclick: people }, 'Personas')),
    me.guest && el('p', { class: 'soft' }, `Puedes verlo hasta las ${hour(me.guest)}.`),
    me.finds && !me.guest && !pick && el('button', { class: 'find', onclick: finder }, el('i', { class: 'mic' }), 'Buscar hablando o escribiendo'),
    me.guest ? null : pick && !boss ? el('div', { class: 'three', style: 'grid-template-columns:1fr' }, el('button', { class: 'big red', disabled: !pick.size, onclick: () => del([...pick]) }, 'Borrar')) : pick ? el('div', { class: 'three' }, el('button', { class: 'big', disabled: !pick.size, onclick: () => mover([...pick]) }, 'Mover'), el('button', { class: 'big red', disabled: !pick.size, onclick: () => del([...pick]) }, 'Borrar'), el('button', { class: 'big dim', disabled: pick.size !== 1, onclick: () => rename1([...pick][0]) }, 'Nombre')) : el('div', { class: 'two' }, big(cur ? 'Guardar aquí' : 'Guardar en mi carpeta', () => $('#pick').click()), big('Nueva carpeta', () => cur || me.role !== 'equipo' ? fresh() : note('Entra antes en tu carpeta o en Compartida.'), 'dim')),
    el('div', { class: 'tabs', role: 'group', 'aria-label': 'Qué ver' }, ...KINDS.map(([k, t]) => el('button', { 'aria-pressed': String(show_ === k), disabled: !!(!cur && k && !me.finds), onclick: () => filter(k) }, t))),
    list.some(mayDrop) || (cur || show_) ? el('div', { class: 'bar' }, !pick && (cur || show_) ? el('button', { class: 'chip back', onclick: goBack }, '‹ Atrás') : '', el('span', { class: 'soft' }, pick ? (pick.size === 1 ? '1 elegido' : pick.size + ' elegidos') : all ? `${all.total} ${cur ? 'aquí y en las carpetas de dentro' : 'en tu carpeta'}` : ''), el('span', {}, pick && el('button', { class: 'chip', onclick: () => { const l = list.filter(mayDrop); pick = pick.size === l.length ? new Set() : new Set(l.map(i => i.p)); files(); } }, 'Todo'), ' ', !list.some(mayDrop) ? null : el('button', { class: 'chip', onclick: () => { pick = pick ? null : new Set(); files(); } }, pick ? 'Hecho' : 'Elegir'))) : all ? el('p', { class: 'soft' }, `${all.total} ${cur ? 'aquí y en las carpetas de dentro' : 'en tu carpeta'}`) : null,
    !me.guest && !pick && cur && cur !== me.home && cur !== 'Compartida' && el('button', { class: 'link', onclick: rename }, 'Cambiar el nombre de esta carpeta'),
    loading ? el('div', { class: 'spin' }) : list.length ? el('div', { class: 'days' }, dirs.length ? el('div', { class: 'list' }, ...dirs.map(row)) : null, ...body) : el('p', { class: 'soft mid' }, show_ ? 'No hay nada de esto aquí.' : 'Todavía no hay nada aquí.'),
    more && el('button', { class: 'big dim', onclick: () => all ? whole(all.more) : (many += 240, files()) }, 'Ver más'),
    !pick && !cur && me.faces && el('button', { class: 'link', onclick: () => enrol() }, me.known ? 'Ya te reconozco en las fotos' : 'Reconocerme en las fotos'),
    !me.guest && !pick && !cur && el('button', { class: 'link', onclick: trySpeed }, 'Probar velocidad'),
    !me.guest && el('button', { class: 'link', onclick: leave }, `Salir (${me.name})`));
}
// Small pictures come only when they are about to be seen, four at a time, and are kept while the app is open.
const minis = new Map(), queue = []; let coming = 0;
const eyes = 'IntersectionObserver' in window ? new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting) { eyes.unobserve(e.target); queue.push(e.target); bring(); } }), { rootMargin: '300px' }) : null;
function mini(i) { const m = el('img', { alt: '', class: kind(i) === 'video' ? 'v' : '' }); m.key = i.p + '|' + i.s + '|' + (i.t || ''); m.path = i.p; if (minis.has(m.key)) { const v = minis.get(m.key); if (v.startsWith('t:')) return lines(v.slice(2)); m.src = v; } else if (eyes) eyes.observe(m); return m; }
const lines = t => el('pre', { class: 'pp', 'aria-hidden': 'true' }, t || 'Sin vista previa');
async function bring() {
  while (coming < 4 && queue.length) { const m = queue.pop(); if (!m.isConnected || m.src) continue; if (minis.has(m.key)) { m.src = minis.get(m.key); continue; }
    coming++; line.ask({ op: 'mini', path: m.path }).then(r => { if (r.t !== undefined) { minis.set(m.key, 't:' + r.t); m.replaceWith(lines(r.t)); } else if (r.b) { if (minis.size > 1500) minis.delete(minis.keys().next().value); minis.set(m.key, 'data:image/jpeg;base64,' + r.b); m.src = minis.get(m.key); } else if ((m.again = (m.again || 0) + 1) < 8) setTimeout(() => { if (m.isConnected) { queue.push(m); bring(); } }, 4000 * m.again); }, () => {}).finally(() => { coming--; bring(); }); }
}
// Picking many with one movement: sideways begins it, then any direction; going back undoes it; near an edge the page
// moves by itself. Up and down from the start is still moving the page (the browser decides that: touch-action).
let sweep = null;
function sweepTo(x, y) {
  const w = sweep, e = document.elementFromPoint(Math.max(2, Math.min(innerWidth - 2, x)), Math.max(2, Math.min(innerHeight - 2, y))), b = e && e.closest('[data-p]'), at = b ? w.all.indexOf(b) : -1; if (at < 0 || at === w.at) return; w.at = at;
  const lo = Math.min(w.from, at), hi = Math.max(w.from, at); pick = new Set(w.had); for (let n = lo; n <= hi; n++) { const p = w.all[n].dataset.p, i = w.by.get(p); if (i && mayDrop(i)) w.add ? pick.add(p) : pick.delete(p); }
  for (const t of w.all) { const y = pick.has(t.dataset.p), m = t.querySelector('em'); if (t.classList.contains('sel') !== y) { t.classList.toggle('sel', y); t.setAttribute('aria-pressed', String(y)); if (m) m.textContent = y ? '✓' : ''; } }
}
function sweepEdge() { const w = sweep; if (!w) return; const top = 150, low = innerHeight - 110, d = w.y < top ? (w.y - top) / 7 : w.y > low ? (w.y - low) / 7 : 0; if (w.on && d) { scrollBy(0, Math.max(-22, Math.min(22, d))); sweepTo(w.x, w.y); } w.t = requestAnimationFrame(sweepEdge); }
const sweepStart = (b, x, y) => { const all = [...document.querySelectorAll('#main [data-p]')]; sweep = { all, by: new Map(items.map(i => [i.p, i])), from: all.indexOf(b), at: -1, had: new Set(pick), add: !pick.has(b.dataset.p), x, y, x0: x, y0: y, on: false }; };
const sweepMove = (x, y, e, any) => { const w = sweep; if (!w) return; w.x = x; w.y = y; if (!w.on) { const dx = Math.abs(x - w.x0), dy = Math.abs(y - w.y0); if (Math.max(dx, dy) < 9) return; if (!any && dy > dx) { sweep = null; return; } w.on = true; w.t = requestAnimationFrame(sweepEdge); } if (e.cancelable) e.preventDefault(); sweepTo(x, y); };
const sweepEnd = () => { const w = sweep; sweep = null; if (!w) return; cancelAnimationFrame(w.t); if (w.on) { sweepEnd.at = Date.now(); files(); } };
{ const can = e => seen === 'files' && pick && !document.querySelector('dialog[open]') && e.target.closest && e.target.closest('#main [data-p]');
  document.addEventListener('touchstart', e => { const b = can(e); if (e.touches.length > 1) return sweepEnd(); if (b) sweepStart(b, e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  document.addEventListener('touchmove', e => { if (sweep) sweepMove(e.touches[0].clientX, e.touches[0].clientY, e); }, { passive: false }); document.addEventListener('touchend', sweepEnd); document.addEventListener('touchcancel', sweepEnd);
  document.addEventListener('pointerdown', e => { const b = e.pointerType === 'mouse' && e.button === 0 && can(e); if (b) sweepStart(b, e.clientX, e.clientY); }); document.addEventListener('pointermove', e => { if (sweep && e.pointerType === 'mouse') sweepMove(e.clientX, e.clientY, e, true); }); document.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') sweepEnd(); });
  document.addEventListener('dragstart', e => { if (pick) e.preventDefault(); });
  document.addEventListener('click', e => { if (Date.now() - (sweepEnd.at || 0) < 350) { e.preventDefault(); e.stopPropagation(); } }, true); }
function askName(title, value, ok) { const i = el('input', { value, maxlength: 80 }), d = el('dialog', {}, el('form', { method: 'dialog', onsubmit: () => { if (i.value.trim()) ok(i.value.trim()); } }, el('h2', {}, title), i, el('div', { class: 'two' }, el('button', { type: 'button', class: 'big dim', onclick: () => d.close() }, 'Cancelar'), el('button', { class: 'big' }, 'Guardar')))); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); i.select(); }
const fresh = () => askName('Nueva carpeta', '', async n => { try { const r = await line.ask({ op: 'mkdir', path: cur, name: n }); open(join(cur, r.name)); } catch (e) { note(why(e), true); } });
const rename = () => { const p = cur.split('/'), old = p.pop(); askName('Cambiar el nombre', nice(old), async n => { if (n === nice(old)) return; try { const r = await line.ask({ op: 'ren', path: cur, name: n }); open(join(p.join('/'), r.name)); } catch (e) { note(why(e), true); } }); };
// ---- only the owner: moving, deleting, the bin
const told = (r, word) => r.bad ? note((r.n ? `${word}: ${r.n}. ` : '') + r.bad, true) : note(`${word}: ${r.n === 1 ? '1 cosa' : r.n + ' cosas'}.`);
/** The owner, anywhere; the others, inside their own folder and what they sent to everybody's. */
const mayDrop = i => !!(me.boss || i.w || i.p.startsWith(me.home + '/')), BIN = () => me.boss ? 'Va a la papelera y lo podrás recuperar.' : 'Si te equivocas, el dueño lo puede recuperar.';
async function del(names) {
  if (!confirm(`¿Borrar ${names.length === 1 ? `«${last_(names[0])}»` : names.length + ' cosas'}? ${BIN()}`)) return; const back = cur, k = show_;
  try { told(await line.ask({ op: 'del', paths: names }, undefined, 120000), 'En la papelera'); } catch (e) { note(why(e), true); } pick = null; cur = back; show_ = k; open(cur);
}
function rename1(from) {
  const i = items.find(x => x.p === from), old = i.d ? nice(i.n) : i.n, dot = i.d ? -1 : old.lastIndexOf('.'), ext = dot > 0 ? old.slice(dot) : '';
  askName('Cambiar el nombre', ext ? old.slice(0, dot) : old, async n => { if (n + ext === old) return; try { await line.ask({ op: 'ren', path: from, name: n + ext }); pick = null; } catch (e) { note(why(e), true); } open(cur); });
}
function mover(names) {
  const from = cur, list = el('div', { class: 'list' }), at = el('b', {}), ok = el('button', { class: 'big' }, 'Mover aquí'); let to = '';
  const d = el('dialog', {}, el('h2', {}, names.length === 1 ? `Mover «${last_(names[0])}» a…` : `Mover ${names.length} cosas a…`), at, list, el('button', { class: 'link', onclick: () => askName('Nueva carpeta', '', async n => { try { const r = await line.ask({ op: 'mkdir', path: to, name: n }); go(join(to, r.name)); } catch (e) { note(why(e), true); } }) }, 'Nueva carpeta aquí'), el('div', { class: 'two' }, el('button', { class: 'big dim', onclick: () => d.close() }, 'Cancelar'), ok));
  const go = async p => {
    to = p; at.textContent = p ? 'Nube › ' + way_(p) : 'Nube'; ok.disabled = !all && p === from; let r; try { r = await line.ask({ op: 'ls', path: p }); } catch (e) { d.close(); return note(why(e), true); } if (to !== p) return;
    const dirs = r.list.filter(i => i.d && !names.includes(join(p, i.n)));
    list.replaceChildren(...[p && el('button', { class: 'item', onclick: () => go(p.split('/').slice(0, -1).join('/')) }, el('span', {}, '‹ Subir')), ...dirs.map(i => el('button', { class: 'item', onclick: () => go(join(p, i.n)) }, el('i', { class: 'dir' }), el('span', {}, el('b', {}, nice(i.n))))), !dirs.length && el('p', { class: 'soft' }, 'No hay carpetas dentro.')].filter(Boolean));
  };
  ok.onclick = async () => { ok.disabled = true; try { told(await line.ask({ op: 'move', paths: names, path: to }, undefined, 120000), 'Movido'); } catch (e) { note(why(e), true); } d.close(); pick = null; open(from); };
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); go('');
}
async function trash(act) {
  seen = 'trash'; let r; try { r = await line.ask(act && act.op ? act : { op: 'trash' }, undefined, 120000); } catch (e) { return note(why(e), true); } if (seen !== 'trash') return;
  if (act && act.op) told(r, act.op === 'back' ? 'Recuperado' : 'Borrado del todo'); const t = r.trash, all = t.reduce((n, x) => n + x.s, 0);
  page(el('header', { class: 'bar' }, el('nav', {}, el('button', { onclick: people }, '‹ Volver')), el('b', {}, 'Papelera')), el('p', { class: 'soft' }, (t.length ? `Ocupa ${size(all)}. ` : 'Está vacía. ') + `En el disco quedan ${size(r.free)}.`),
    el('div', { class: 'list' }, ...t.map(x => el('div', { class: 'item who' }, el('i', { class: x.d ? 'dir' : 'doc' }), el('span', {}, el('b', {}, last_(x.from)), el('small', {}, `Estaba en ${way_(x.from.split('/').slice(0, -1).join('/')) || 'Nube'} · ${size(x.s)} · ${new Date(x.at).toLocaleDateString('es')}`)), el('button', { class: 'chip', onclick: () => trash({ op: 'back', ids: [x.id] }) }, 'Recuperar'), el('button', { class: 'chip red', onclick: () => confirm(`¿Borrar «${last_(x.from)}» del todo? Ya no se podrá recuperar.`) && trash({ op: 'purge', ids: [x.id] }) }, 'Borrar del todo')))),
    t.length > 1 && el('button', { class: 'big red', onclick: () => confirm(`¿Vaciar la papelera? Se borran ${t.length} cosas para siempre.`) && trash({ op: 'purge', ids: t.map(x => x.id) }) }, 'Vaciar la papelera'));
}
async function say(a, yes) { try { asked = (await line.ask({ op: 'answer', id: a.id, yes })).asks || []; files(); } catch (e) { note(why(e), true); } }
async function leave() { if (sending) return note('Espera a que acabe de guardar.', true); if (!confirm(`¿Salir? Para volver te pedirá ${me.face ? FACE + ' o ' : ''}tu contraseña.`)) return; pass = undefined; look.once = true; let r = { again: true }; try { await line.ask({ op: 'bye' }); r = await line.ask({ op: 'hi', token: mem.get('token') || undefined }); } catch (e) { /* it leaves anyway */ } me = null; talk = []; minis.clear(); arrived(r); }

// ---- being recognised: each person asks for it, with their own face, on their own phone
function enrol(fresh_) {
  if (me.known) { page(box(el('h1', {}, fresh_ ? `✓ Todo bien, ${me.name}` : 'Ya te reconozco'), el('p', {}, (fresh_ ? 'Ya te reconozco. ' : '') + 'Prueba a pedir: «fotos donde salgo yo». Las de antes las va mirando el PC poco a poco.'), big('Vale', () => open('')), el('button', { class: 'link', onclick: shots }, 'Repetir mis fotos'), el('button', { class: 'link', onclick: async () => { if (!confirm('¿Dejar de reconocerte? Se borra lo que el PC sabe de tu cara.')) return; try { Object.assign(me, await line.ask({ op: 'sincara' })); note('Borrado.'); open(''); } catch (e) { note(why(e), true); } } }, 'Dejar de reconocerme'))); seen = 'enrol'; return; }
  shots();
}
function shots() {
  seen = 'enrol'; const ok = el('input', { type: 'checkbox', id: 'adult' }), go = big('Empezar', () => { if (!ok.checked) return note('Marca antes la casilla.', true); camera(); });
  page(el('header', { class: 'bar' }, el('nav', {}, el('button', { onclick: () => open('') }, '‹ Volver'))), box(el('h1', {}, 'Reconocerme en las fotos'), el('p', {}, 'Te haces 3 fotos y el PC aprende tu cara. Así podrás pedir «una foto donde salgo yo».'),
    el('ul', {}, el('li', {}, 'Las 3 fotos no se guardan. El PC guarda unos números de tu cara, y no salen de él.'), el('li', {}, 'Quien use esta Nube podrá buscarte por tu nombre, solo en las fotos que ya puede ver.'), el('li', {}, 'Lo puedes borrar aquí cuando quieras.')),
    el('label', { class: 'check', for: 'adult' }, ok, el('span', {}, `Soy ${me.name}, tengo 18 años o más y quiero que se me reconozca.`)), go));
}
async function camera() {
  let s; try { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } } }); } catch (e) { return note(e.name === 'NotAllowedError' ? 'No tengo permiso para la cámara. Actívalo en los ajustes del ' + device + '.' : 'No puedo usar la cámara de este aparato.', true); }
  const off = () => s.getTracks().forEach(t => t.stop()); if (seen !== 'enrol') return off();
  const v = el('video', { autoplay: true, playsinline: true, muted: true, class: 'face' }), SAY = ['Mira al frente', 'Gira la cara un poco a un lado', 'Ahora un poco al otro lado'], what = el('h1', {}, SAY[0]), n = el('p', { class: 'soft' }, 'Foto 1 de 3'), b = big('Hacer foto', async () => {
    b.disabled = true; try {
      const k = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight)), c = el('canvas', { width: Math.round(v.videoWidth * k), height: Math.round(v.videoHeight * k) }); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); const j = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))).arrayBuffer());
      const way = line.best(), a = await line.ask({ op: 'cara', size: j.length }, way); for (let i = 0; i < j.length; i += 60000) await line.piece(a.id, i, j.subarray(i, i + 60000), way);
      const r = await line.ask({ op: 'cara', id: a.id, adult: true }, way, 120000); if (r.poor) { off(); return page(box(el('h1', {}, 'No han quedado bien'), el('p', {}, 'No estoy seguro de reconocerte con esas fotos. Ponte de frente a una luz, sin gafas de sol ni gorra, y acerca un poco el móvil.'), big('Volver a hacer las fotos', camera), el('button', { class: 'link', onclick: () => open('') }, 'Ahora no'))); }
      if (!r.left) { off(); Object.assign(me, r); return seen === 'enrol' && enrol(true); }
      b.textContent = 'Hacer foto';
      what.textContent = SAY[3 - r.left]; n.textContent = `Foto ${4 - r.left} de 3`;
    } catch (e) { note(why(e), true); b.textContent = 'Repetir esta foto'; if (/otra vez/.test(e.no || '') && /misma/.test(e.no)) { what.textContent = SAY[0]; n.textContent = 'Foto 1 de 3'; } } b.disabled = false;
  });
  v.muted = true; v.srcObject = s; page(el('header', { class: 'bar' }, el('nav', {}, el('button', { onclick: () => { off(); open(''); } }, '‹ Volver'))), box(what, v, n, b)); v.play().catch(() => {}); const w = setInterval(() => { if (!v.isConnected) { clearInterval(w); off(); } }, 1000);
}

// ---- people (only the owner)
const ROLES = { dueño: 'Dueño', acceso: 'Ve todas las carpetas', equipo: 'Su carpeta y Compartida' };
async function people() {
  seen = 'people'; let list = [], mine = '', disk = null, visits = []; try { const r = await line.ask({ op: 'people' }); visits = r.visits || []; list = r.people; mine = r.me; disk = r.disk; } catch (e) { return note(why(e), true); }
  if (seen !== 'people') return;
  page(el('header', { class: 'bar' }, el('nav', {}, el('button', { onclick: () => open(cur) }, '‹ Volver')), el('b', {}, 'Personas')), disk && box(el('b', {}, `Quedan ${size(disk.free)} de ${size(disk.all)}`), el('progress', { max: disk.all, value: disk.all - disk.free, 'aria-label': 'Espacio ocupado del disco' }), disk.free < 20e9 && el('p', { class: 'bad' }, 'Queda poco sitio. Borra algo y vacía la papelera, o pon otro disco.')), big('Enseñar un QR para mirar', guests), big('Añadir persona', add, 'dim'), visits.length ? box(el('b', {}, 'Invitados que solo miran'), ...visits.map(v => el('p', { class: 'soft' }, `${v.until > Date.now() ? 'Se puede entrar hasta las ' + hour(v.until) : 'Ya no entra nadie nuevo. El último acaba a las ' + hour(v.last)} · ${v.on === 1 ? '1 mirando ahora' : v.on + ' mirando ahora'}`)), el('button', { class: 'chip red', onclick: () => confirm('¿Cerrar ya el acceso de los invitados?') && act('cierra') }, 'Cerrar el acceso ya')) : null, me.vapid && 'PushManager' in window ? el('button', { class: 'link', onclick: me.push ? pushOff : pushOn }, me.push ? 'Avisos activados. Quitar' : 'Activar avisos en este ' + device) : null, me.boss && el('button', { class: 'big dim', onclick: trash }, 'Papelera'),
    el('div', { class: 'list' }, ...list.map(p => el('div', { class: 'item who' }, el('i', { class: p.on ? 'on' : 'off' }), el('span', {}, el('b', {}, p.name), el('small', {}, ROLES[p.role] + (p.devices.length ? ' · ' + p.devices.join(', ') : '')), el('small', {}, `Ocupa ${size(p.used || 0)}${p.limit ? ' de ' + size(p.limit) : ''}`), p.limit ? el('progress', { max: p.limit, value: Math.min(p.used, p.limit), 'aria-label': 'Espacio usado' }) : null),
      p.role !== 'dueño' && el('select', { 'aria-label': `Límite de ${p.name}`, onchange: e => act('limit', { id: p.id, gb: +e.target.value }) }, ...[...new Set([0, 5, 10, 25, 50, 100, 250, 500, 1000, Math.round((p.limit || 0) / 1e9)])].sort((a, b) => a - b).map(g => el('option', { value: g, selected: g * 1e9 === (p.limit || 0) }, g ? `Límite: ${size(g * 1e9)}` : 'Sin límite'))),
      p.id !== mine && p.role !== 'dueño' && el('button', { class: 'chip', onclick: () => act('role', { id: p.id, role: p.role === 'acceso' ? 'equipo' : 'acceso' }) }, p.role === 'acceso' ? 'Solo lo suyo' : 'Dar acceso a todo'),
      p.id !== mine && el('button', { class: 'chip red', onclick: () => confirm(`¿Quitar a ${p.name}? Ya no podrá entrar. Sus archivos se quedan en el PC.`) && act('kick', { id: p.id }) }, 'Quitar')))));
}
async function act(op, o) { try { await line.ask({ op, ...o }); people(); } catch (e) { note(why(e), true); } }
/** For the people who are here now: they look for a while, without a user. */
function guests() {
  seen = 'add'; const go = async hours => {
    let r; try { r = await line.ask({ op: 'convida', hours }); } catch (e) { return note(why(e), true); }
    const q = qrcode(0, 'M'); q.addData(r.link); q.make(); const c = el('div', { class: 'qr' }); c.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    page(box(el('h1', {}, 'Que lo enfoquen con su cámara'), c, el('p', {}, `Cada uno puede mirar ${r.hours === 1 ? '1 hora' : r.hours + ' horas'} desde que entra. Se puede entrar hasta las ${hour(r.until)}.`), el('p', { class: 'soft' }, 'Solo pueden mirar lo de Compartida.'), el('button', { class: 'link', onclick: async () => { try { if (navigator.share) await navigator.share({ url: r.link }); else { await navigator.clipboard.writeText(r.link); note('Enlace copiado.'); } } catch (e) { if (e.name !== 'AbortError') note('No se ha podido compartir.', true); } } }, 'Mandar el enlace')), big('Hecho', people));
  };
  page(box(el('h1', {}, '¿Cuánto tiempo puede mirar cada uno?'), el('p', {}, 'Cuenta desde que entra. Sin usuario ni contraseña. Verán todo lo que haya en Compartida.')), big('2 horas', () => go(2)), big('1 hora', () => go(1), 'dim'), big('4 horas', () => go(4), 'dim'), el('button', { class: 'link', onclick: people }, 'Volver'));
}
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
function fetchFile(i, path, progress, sink, more) {
  return new Promise((yes, no) => { const way = line.best(); let stop = () => {}; const p = line.ask({ op: 'get', path, ...more }, way); progress.cancel = () => stop();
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
/** A Live photo: still until it is held, or until its button is pressed; then its few seconds of film. */
function liven(i, path, over) {
  const at = join(path.split('/').slice(0, -1).join('/'), i.v); let got = null, url = '', want = 0, last = null;
  const reel = () => got ||= (async () => {
    let b = null; if (me.finds) try { const q = await line.ask({ op: 'ver', path: at }); if (q.light) b = await part2(at, q.light, () => {}); } catch (e) { /* the whole one, then */ }
    b ||= await fetchFile({ n: i.v, s: i.vs }, at, () => {}); if (over()) throw { stop: true }; return url = URL.createObjectURL(b);
  })().catch(e => { got = null; throw e; });
  const frame = im => {
    const m = el('video', { playsinline: true, preload: 'auto', style: 'grid-area:1/1;width:100%;height:100%;object-fit:contain;opacity:0;pointer-events:none;background:var(--c)' }); m.muted = true; im.style.gridArea = '1/1'; im.draggable = false;
    const box_ = el('div', { class: 'live', style: 'display:grid;position:relative;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;touch-action:manipulation' }, im, m, el('small', { style: 'position:absolute;left:8px;top:8px;background:#000a;border-radius:6px;padding:2px 8px;font-size:13px;pointer-events:none' }, 'LIVE'));
    const off = () => { want++; m.pause(); m.style.opacity = 0; };
    const on = async loud => {
      const mine = ++want; try { const u = await reel(); if (mine !== want || over()) return; if (!m.src) m.src = u; m.currentTime = 0; m.muted = !loud; try { await m.play(); } catch (e) { if (!loud || e.name !== 'NotAllowedError') throw e; m.muted = true; await m.play(); } if (mine === want) m.style.opacity = 1; else m.pause(); }
      catch (e) { if (mine !== want || e.stop || e.name === 'AbortError') return; off(); note(e.no || (e.cut ? 'Se ha cortado. Prueba otra vez.' : 'Este aparato no puede moverla, pero sí guardarla.'), true); }
    };
    m.addEventListener('ended', off); box_.addEventListener('pointerdown', e => { if (e.isPrimary && e.button === 0) on(false); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) box_.addEventListener(n, off); box_.addEventListener('contextmenu', e => e.preventDefault());
    last = on; return box_;
  };
  return { at, frame, reel, play: () => last && last(true), end: () => { want++; if (url) URL.revokeObjectURL(url); url = ''; } };
}
async function show(i) {
  const path = i.p || join(cur, i.n), k = kind(i), bar = el('progress', { max: 1, value: 0 }), body = el('div', { class: 'view' }, el('div', { class: 'spin' })), foot = el('div', { class: 'acts' }), d = el('dialog', { class: 'full' }, el('h2', {}, i.n), body, foot, mayDrop({ p: path, w: i.w }) ? el('button', { class: 'big red', onclick: async () => { if (!confirm(`¿Borrar «${i.n}»? ${BIN()}`)) return; stop(); try { const r = await line.ask({ op: 'del', paths: [path] }, undefined, 120000); if (r.bad) return note(r.bad, true); d.close(); note('En la papelera.'); if (seen === 'files') { items = items.filter(x => x.p !== path); if (all) all.total--; files(); } else for (const m of talk) if (m.list) { m.list = m.list.filter(x => x.p !== path); if (seen === 'find') chat(); } } catch (e) { d.close(); note(why(e), true); } } }, 'Borrar') : '', el('button', { class: 'big dim', onclick: () => d.close() }, 'Cerrar')), info = el('small', { class: 'soft' }, i.t ? `${new Date(i.t).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })} · ` : '', way_(path.split('/').slice(0, -1).join('/')));
  const tick = f => { bar.value = f; }; let url = '', over = false, blob = null; const live = i.v ? liven(i, path, () => over) : null, frame = im => live ? live.frame(im) : im; const here = device.startsWith('m') ? 'móvil' : device;
  const stop = () => { const v = body.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } if (url) URL.revokeObjectURL(url); url = ''; };
  d.addEventListener('close', () => { over = true; tick.cancel && tick.cancel(); stop(); live && live.end(); d.remove(); }); d.insertBefore(info, foot); document.body.append(d); d.showModal();
  const say = t => { if (!over) body.replaceChildren(el('p', { class: 'bad' }, t)); }, fail = e => { if (!over && !e.stop) say(why(e)); };
  const whole = async () => { if (blob) return blob; if (i.s > 6e8) throw { no: 'Pesa demasiado para traerlo a este aparato. Guárdalo desde un ordenador con Chrome.' }; body.replaceChildren(bar, el('p', {}, 'Trayendo ' + size(i.s) + '…')); return blob = await fetchFile(i, path, tick); };
  const give = async (b, n = i.n) => { const f = new File([b], n, { type: b.type }); if ((apple || android) && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; body.replaceChildren(el('p', {}, 'Ya está aquí.'), el('button', { class: 'big', onclick: () => give(b, n) }, 'Guardar ahora')); return; } } const u = URL.createObjectURL(b); el('a', { href: u, download: n }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  if (live) { const b = el('button', { class: 'chip', onclick: () => live.play() }, '▶ Ver Live'), s = me.guest ? null : el('button', { class: 'chip', onclick: async () => { s.disabled = true; try { await give(await fetchFile({ n: i.v, s: i.vs }, live.at, () => {}), i.v); } catch (e) { if (e.name !== 'AbortError') note(why(e), true); } s.disabled = false; } }, 'Guardar su vídeo'); foot.append(b, ...(s ? [s] : [])); }
  const keep = el('button', { class: 'big', onclick: async () => {
    try { if (i.s > 6e8 && window.showSaveFilePicker) { const h = await showSaveFilePicker({ suggestedName: i.n }), w = await h.createWritable(); stop(); body.replaceChildren(bar); await fetchFile(i, path, tick, x => w.write(x)); await w.close(); if (!over) body.replaceChildren(el('p', {}, 'Guardado.')); return; }
      if (k === 'video') stop(); const b = await whole(); if (over) return; if (k === 'video') body.replaceChildren(el('p', {}, 'Listo para guardar.')); await give(b); } catch (e) { if (e.name !== 'AbortError') fail(e); }
  } }, `Guardar ${k === 'video' ? 'original ' : ''}en este ${here}${k === 'video' ? ` (${size(i.s)})` : ''}`);
  if (k !== 'video') { try { let first = null; if (k === 'doc' && me.finds) { try { first = await line.ask({ op: 'mini', path, big: true }); } catch (e) { /* none */ } if (over) return; }
    if (k === 'foto' && me.finds && i.s > 4e5) { let q = null; try { const b = await fetchFile({ n: 'x.jpg' }, path, tick, null, { big: true }); q = { b: await new Promise(y => { const r = new FileReader(); r.onload = () => y(String(r.result).split(',')[1]); r.readAsDataURL(b); }) }; } catch (e) { /* the whole one, then */ } if (over) return;
      if (q && q.b) { body.replaceChildren(frame(el('img', { src: 'data:image/jpeg;base64,' + q.b, alt: i.n }))); const real = el('button', { class: 'chip', onclick: async () => { real.disabled = true; try { const b = await whole(); if (over) return; url = URL.createObjectURL(b); body.replaceChildren(frame(el('img', { src: url, alt: i.n, onerror: () => { body.replaceChildren(frame(el('img', { src: 'data:image/jpeg;base64,' + q.b, alt: i.n }))); note('Este aparato no puede enseñar la original, pero sí guardarla.'); } }))); real.remove(); } catch (e) { fail(e); } } }, `Ver original (${size(i.s)})`); foot.append(real, el('button', { class: 'big', onclick: async () => { try { const b = await whole(); if (over) return; body.replaceChildren(frame(el('img', { src: 'data:image/jpeg;base64,' + q.b, alt: i.n }))); await give(b); } catch (e) { if (e.name !== 'AbortError') fail(e); } } }, 'Guardar en este ' + here)); return; } }
    const b = await whole(); if (over) return; url = URL.createObjectURL(b); const top = !first ? null : first.b ? el('img', { class: 'first', src: 'data:image/jpeg;base64,' + first.b, alt: 'Primera página' }) : first.t ? lines(first.t) : null; body.replaceChildren(...(top ? [top] : []), k === 'foto' ? frame(el('img', { src: url, alt: i.n, onerror: async () => { let r = null; try { r = await line.ask({ op: 'mini', path }); } catch (e) { /* no small one */ } if (!over) body.replaceChildren(...(r && r.b ? [frame(el('img', { src: 'data:image/jpeg;base64,' + r.b, alt: i.n }))] : []), el('p', { class: 'soft' }, 'Este aparato no puede enseñarla entera, pero sí guardarla.')); } })) : /\.pdf$/i.test(i.n) && !apple && !android ? el('p', {}, el('a', { href: url, target: '_blank', class: 'big' }, 'Abrir el PDF')) : el('p', {}, top ? 'Para verlo entero, ábrelo.' : 'Listo. Guárdalo o ábrelo con otra app.')); foot.append(el('button', { class: 'big', onclick: () => give(b) }, `${k === 'doc' && (apple || android) ? 'Abrir o guardar' : 'Guardar en este ' + here}`)); } catch (e) { fail(e); } return; }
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
  if (v.light) foot.append(fast, real); else foot.append(real, me.finds && !v.same ? el('small', { class: 'soft' }, 'La versión rápida se está preparando.') : ''); if (me.guest) { fast.remove(); real.remove(); if (!v.light && !v.same) return say('Este vídeo todavía se está preparando. Prueba en un rato.'); } else foot.append(keep);
  play(!!v.light);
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
  b.replaceChildren(...(talk.length ? [] : [el('p', { class: 'soft' }, 'Prueba: «una foto en Peñíscola del verano pasado», «fotos donde salgo yo», «el vídeo donde felicito el año» o «una instancia para el ayuntamiento».')]), ...talk.flatMap((m, n) => m.u !== undefined ? [el('p', { class: 'me' }, m.u || '…')] : [el('p', { class: 'it' + (m.bad ? ' bad' : '') }, m.busy ? el('span', { class: 'dots' }, 'Buscando…') : m.say),
    m.list && m.list.length ? el('div', { class: 'grid' }, ...m.list.filter(i => i.k !== 'doc').map((i, x) => el('button', { class: 'tile', 'aria-label': i.n, onclick: () => { hush(); show(i); } }, mini(i), i.v ? el('small', { class: 'lv' }, 'LIVE') : i.k === 'video' && el('small', {}, clock(i.l))))) : null,
    m.list && m.list.some(i => i.k === 'doc') ? el('div', { class: 'list' }, ...m.list.filter(i => i.k === 'doc').map(i => el('button', { class: 'item', onclick: () => { hush(); show(i); } }, el('span', { class: 'pg sm' }, mini(i)), el('span', {}, el('b', {}, i.n), el('small', {}, `${dayOf(i.t)}${i.q ? ' · ' + i.q : ''}`))))) : null,
    m.total > (m.list || []).length ? el('small', { class: 'soft' }, `Enseño ${m.list.length} de ${m.total}. Con otra pista quedarán menos.`) : null, m.learning > 0 && n === last ? el('small', { class: 'soft' }, `El PC aún no ha mirado ${m.learning === 1 ? '1 archivo' : m.learning + ' archivos'}: esos solo los encuentro por nombre y fecha.`) : null,
    m.faces > 0 && n === last ? el('small', { class: 'soft' }, `Aún me faltan ${m.faces} por mirar para reconocer caras.`) : null,
    n === last && !m.busy && !m.bad ? el('div', { class: 'chips' }, el('button', { class: 'chip', onclick: () => { unlock(); aloud(m.say, true); } }, 'Escuchar'), ...(m.chips || []).map(c => el('button', { class: 'chip', onclick: () => { unlock(); finder.go(c); } }, c))) : null]).filter(Boolean)); const f = b.lastElementChild; if (f && talk.length) f.scrollIntoView({ block: 'end', behavior: 'smooth' });
}
async function turn(o, said, voice) {
  if (turn.on) return; turn.on = true; hush(); const me_ = { u: said }, it = { busy: true }; talk.push(me_, it); if (talk.length > 40) talk = talk.slice(-40); chat();
  try {
    let r; if (voice) { r = await sound(voice, { op: 'dicho' }); me_.u = r.heard || 'No se ha oído nada'; } else r = await line.ask(o, undefined, 120000);
    Object.assign(it, { busy: false, say: r.say, list: r.list, chips: r.chips, total: r.total || 0, learning: r.learning || 0, faces: r.faces || 0 }); if (seen === 'find') { chat(); aloud(r.say); if (r.open && r.list[0]) show(r.list[0]); }
  } catch (e) { Object.assign(it, { busy: false, bad: true, say: why(e) }); chat(); } turn.on = false;
}
/** Listens until the person stops speaking, or touches again. */
const listen = () => { unlock(); if (turn.on) return; quiet(); return hearing($('.micb'), () => seen === 'find', a => turn({}, '', a)); };
async function hearing(b, alive, done) {
  let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { return note(e.name === 'NotAllowedError' ? 'No tengo permiso para el micrófono. Actívalo en los ajustes del ' + device + ', o usa el micro del teclado.' : 'No puedo usar el micrófono. Prueba con el del teclado.', true); }
  if (!alive()) return s.getTracks().forEach(t => t.stop());
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)), m = new MediaRecorder(s, type ? { mimeType: type, audioBitsPerSecond: 48000 } : {}), parts = []; let keep = true, ctx = null, t = 0, spoke = 0, last = Date.now(); const t0 = Date.now();
  m.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; const end = () => { clearInterval(t); if (m.state !== 'inactive') m.stop(); };
  m.onstop = async () => { s.getTracks().forEach(x => x.stop()); if (ctx) ctx.close().catch(() => {}); rec = null; if (b) b.classList.remove('on'); if (!keep) return; const a = new Uint8Array(await new Blob(parts).arrayBuffer()); if (Date.now() - t0 < 500 || !a.length) return note('Mantente un poco más y habla cuando esté en rojo.'); done(a); };
  rec = { done: end, drop: () => { keep = false; end(); } }; m.start(); if (b) b.classList.add('on');
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); const an = ctx.createAnalyser(), d = new Uint8Array(an.fftSize = 1024); ctx.createMediaStreamSource(s).connect(an); let floor = 6; t = setInterval(() => { an.getByteTimeDomainData(d); let p = 0; for (const x of d) p = Math.max(p, Math.abs(x - 128)); if (p < floor * 2) floor = floor * 0.95 + p * 0.05; if (p > Math.max(9, floor * 2.5)) { spoke++; last = Date.now(); } if ((spoke > 3 && Date.now() - last > 1700) || Date.now() - t0 > 25000) end(); }, 80); } catch (e) { t = setInterval(() => { if (Date.now() - t0 > 15000) end(); }, 500); }
}
const canHear = () => me.hears && navigator.mediaDevices && window.MediaRecorder;
/** Sends what was said and brings the PC's answer. */
async function sound(a, o) { const way = line.best(), r = await line.ask({ op: 'oye', size: a.length }, way); for (let n = 0; n < a.length; n += 60000) await line.piece(r.id, n, a.subarray(n, n + 60000), way); return line.ask({ ...o, id: r.id }, way, 120000); }
function pickVoice() {
  const pc = me.voices || [], hello = 'Hola, soy tu asistente. ¿Qué buscas?', now = () => (pc.length ? mem.get('pcvoice') || pc[0].id : mem.get('voice')), box = el('div', { class: 'list' }), draw = () => box.replaceChildren(...(pc.length ? pc.map(v => [v.id, v.name, '']) : voices.slice(0, 30).map(v => [v.voiceURI, v.name, v.lang])).map(([id, name, more]) => el('button', { class: 'item' + (now() === id ? ' sel' : ''), 'aria-pressed': String(now() === id), onclick: () => { unlock(); mem.set(pc.length ? 'pcvoice' : 'voice', id); draw(); aloud(hello, true); } }, el('span', {}, el('b', {}, name), more && el('small', {}, more)))));
  draw(); const d = el('dialog', {}, el('h2', {}, 'Elige una voz'), box, el('button', { class: 'big', onclick: () => d.close() }, 'Vale')); d.addEventListener('close', () => { quiet(); d.remove(); }); document.body.append(d); d.showModal();
}

// ---- sending
const WHO = [['iPhone', /iPhone/], ['iPad', /iPad \w|iPad Pro|iPad Air/], ['Osmo', /Osmo ?Pocket|DJI Pocket|DJI ?Osmo/i], ['Dron', /DJI (Mini|Air|Mavic|Avata|Neo|Flip)|DJI FC\d{4}|DJIMini|DJIAir|DJIMavic/i]];
const latin = b => new TextDecoder('latin1').decode(b);
/** The day and the place that the camera wrote inside: read here, without sending anything. */
function facts(b, t) {
  const out = {}, c = /(20\d\d)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)[+-]\d{4}/.exec(t), g = /([+-]\d{2}\.\d{3,})([+-]\d{3}\.\d{3,})/.exec(t); if (c) out.when = new Date(+c[1], c[2] - 1, +c[3], +c[4], +c[5]).getTime(); if (g) { out.lat = +g[1]; out.lon = +g[2]; }
  const at = t.search(/Exif\0\0(MM\0\*|II\*\0)/); if (at < 0 || at > b.length - 100) return out;
  try {
    const v = new DataView(b.buffer, b.byteOffset + at + 6), le = t[at + 6] === 'I', u16 = o => v.getUint16(o, le), u32 = o => v.getUint32(o, le), dir = o => { const m = new Map(), n = Math.min(200, u16(o)); for (let i = 0; i < n; i++) { const e = o + 2 + i * 12; m.set(u16(e), { n: u32(e + 4), at: e + 8 }); } return m; }, str = e => { const o = e.n > 4 ? u32(e.at) : e.at; return t.substr(at + 6 + o, e.n).replace(/\0.*$/s, ''); };
    const a = dir(u32(4)); if (a.has(0x8769)) { const x = dir(u32(a.get(0x8769).at)), w = x.has(0x9003) && /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(str(x.get(0x9003))); if (w) out.when = new Date(+w[1], w[2] - 1, +w[3], +w[4], +w[5]).getTime(); }
    if (a.has(0x8825)) { const x = dir(u32(a.get(0x8825).at)), deg = (e, r) => { const o = u32(e.at), q = i => u32(o + i * 8) / (u32(o + i * 8 + 4) || 1), d = q(0) + q(1) / 60 + q(2) / 3600; return /[SW]/.test(r) ? -d : d; }; if (x.has(2) && x.has(4)) { out.lat = deg(x.get(2), str(x.get(1))); out.lon = deg(x.get(4), str(x.get(3))); } }
  } catch (e) { /* unreadable */ } return out;
}
/** What it was filmed with, from what the camera writes inside the file. */
made.last = {};
async function made(f) {
  made.last = {};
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
    Object.assign(made.last, facts(head, t));
    const w = WHO.find(([, r]) => r.test(t)); if (w) return w[0];
    if (/samsung|SM-[A-Z]\d{3}|Xiaomi|Redmi|motorola|HUAWEI|OPPO|Pixel \d/i.test(t)) return 'Android';
  } catch (e) { /* unreadable: it is asked */ }
  return '';
}
const jobs = []; let running = false;
const recent = () => { try { return JSON.parse(mem.get('recent') || '[]').filter(p => typeof p === 'string' && (me.boss || me.role === 'acceso' || [me.home, 'Compartida'].includes(p.split('/')[0]))); } catch { return []; } };
/** Everything that was picked goes to one place, and that place is seen and ticked before anything is sent. */
async function chosen(list) {
  if (me.guest) return;
  const files = [...list]; if (!files.length) return; const home = me.home, rows = files.map(f => ({ f, kind: '' })), total = files.reduce((n, f) => n + f.size, 0), many = files.length === 1 ? '1 archivo' : files.length + ' archivos';
  // A place: { p: folder, make: a new one inside, auto: separated by camera inside the person's own }
  const AUTO = { p: home, auto: true }, key = o => (o.auto ? '*' : o.make ? o.p + '/' + o.make : o.p), opts = []; const add = (o, first) => { const i = opts.findIndex(x => key(x) === key(o)); if (i >= 0) return opts[i]; first ? opts.unshift(o) : opts.push(o); return o; };
  let to = cur && cur !== home ? add({ p: cur }) : null; for (const p of recent()) if (opts.length < 4) add({ p }); add(AUTO); // Nothing goes to a folder that others see unless the person ticks it.
  const priv = o => o.p.split('/')[0] === home; to ||= mem.get('auto') === '0' && priv(opts[0]) ? opts[0] : AUTO;
  const box = el('div', { class: 'list', role: 'radiogroup', 'aria-label': 'Dónde guardarlo' }), what = el('div', { class: 'list' }), tell = el('p', { class: 'soft', 'aria-live': 'polite' }), ok = el('button', { class: 'big', disabled: true, onclick: () => {
    d.close(); const at = key(to); mem.set('auto', to.auto ? null : '0'); if (!to.auto) mem.set('recent', JSON.stringify([at, ...recent().filter(p => p !== at)].slice(0, 3)));
    launch(rows.map(r => ({ f: r.f, path: to.p, make: to.auto ? [r.kind || 'Otros'] : to.make ? [to.make] : [] })));
  } }, 'Guardar ' + many);
  let touched = false; const choose = o => { touched = true; to = add(o, true); draw(); }, draw = () => {
    box.replaceChildren(...opts.map(o => el('button', { class: 'item tick' + (o === to ? ' sel' : ''), role: 'radio', 'aria-checked': String(o === to), onclick: () => { touched = true; to = o; draw(); } }, el('em', {}, o === to ? '✓' : ''), el('i', { class: 'dir' }), el('span', {}, el('b', {}, o.auto ? 'Mi carpeta' : o.make || last_(o.p)), el('small', {}, o.auto ? 'Separado por iPhone, dron, Osmo…' : o.idea && o.n ? `${way_(o.p)} · ya hay ${o.n} de ese mismo día` : o.idea ? `Te propongo una carpeta nueva en ${way_(o.p)}` : o.make ? `Carpeta nueva en ${way_(o.p)}` : way_(o.p))))));
    what.hidden = !to.auto; };
  const mic = canHear() && el('button', { class: 'big dim', onclick: () => { if (rec) return rec.done(); tell.textContent = 'Di, por ejemplo: «en Compartida, una carpeta nueva que se llame Fin de año».'; hearing(mic, () => d.open, async a => {
    tell.textContent = 'Un momento…'; try { const r = await sound(a, { op: 'donde' }); if (!d.open) return; if (r.path && !r.ask) { choose({ p: r.path, ...(r.make ? { make: r.make } : {}) }); tell.textContent = `«${r.heard}». Mira que esté bien y pulsa Guardar.`; } else if (r.ask) { tell.textContent = ''; fresh1(r.path); } else tell.textContent = r.heard ? `He oído «${r.heard}», pero no encuentro esa carpeta. Dilo de otra forma o elígela.` : 'No te he oído bien.'; } catch (e) { tell.textContent = why(e); } }); } }, 'Decirlo');
  const fresh1 = p => newFolder(p || (to.auto ? home : to.p), (p, n) => choose({ p, make: n }));
  const d = el('dialog', {}, el('h2', {}, '¿Dónde lo guardo?'), el('p', { class: 'soft' }, `${files.length === 1 ? files[0].name : many} · ${size(total)}`), box, el('div', { class: mic ? 'three flat' : 'two' }, el('button', { class: 'big dim', onclick: () => picker(p => choose({ p }), (p, n) => choose({ p, make: n })) }, 'Otra carpeta'), el('button', { class: 'big dim', onclick: () => fresh1() }, 'Nueva'), mic || null), tell, what, el('p', { class: 'soft' }, 'Deja la app abierta hasta que acabe.'), el('div', { class: 'two' }, el('button', { class: 'big dim', onclick: () => d.close() }, 'Cancelar'), ok));
  d.addEventListener('close', () => { if (rec) rec.drop(); d.remove(); }); document.body.append(d); draw(); what.replaceChildren(el('div', { class: 'spin' })); d.showModal(); let full = false; line.ask({ op: 'cabe' }).then(r => { if (total <= r.left) return; full = true; ok.disabled = true; tell.className = 'bad'; tell.textContent = `No cabe: esto ocupa ${size(total)} y ${r.why === 'limite' ? 'te quedan' : 'en el disco quedan'} ${size(r.left)}. ${r.why === 'limite' && !me.boss ? 'Elige menos o pide más sitio al dueño.' : 'Elige menos.'}`; }, () => {});
  for (const r of rows) { r.kind = await made(r.f); Object.assign(r, { when: made.last.when, lat: made.last.lat, lon: made.last.lon }); }
  const stem = n => n.replace(/\.[^.]+$/, ''), by = new Map(rows.filter(r => r.kind).map(r => [stem(r.f.name), r.kind]));
  for (const r of rows) r.kind ||= by.get(stem(r.f.name)) || (/^image\//.test(r.f.type) ? 'Fotos' : '');
  const groups = [...new Set(rows.map(r => r.kind))];
  what.replaceChildren(...groups.map(k => { const g = rows.filter(r => r.kind === k), s = el('select', { 'aria-label': 'Con qué se ha grabado', onchange: () => g.forEach(r => { r.kind = s.value; }) }, ...(k ? [] : [el('option', { value: '' }, '¿Con qué se ha grabado?')]), ...['iPhone', 'Osmo', 'Dron', 'iPad', 'Android', 'Fotos', 'Otros'].map(o => el('option', { value: o, selected: o === k }, o))); return el('div', { class: 'item' }, el('span', {}, el('b', {}, g.length === 1 ? '1 archivo' : g.length + ' archivos')), s); }));
  ok.disabled = full;
  if (!me.finds || full) return; let plan; try { plan = await line.ask({ op: 'plan', rows: rows.map(r => ({ w: r.when, la: r.lat, lo: r.lon, k: /\.(pdf|docx?|odt|rtf|txt|md|csv|xlsx?|ods|pptx?|odp|pages|numbers|key)$/i.test(r.f.name) ? 'doc' : /^video/.test(r.f.type) || vid(r.f.name) ? 'video' : 'foto' })), shared: cur.split('/')[0] === 'Compartida' }, undefined, 60000); } catch (e) { return; } if (!d.open || full) return; const g = plan.groups;
  // One day alone is only an idea among the others; a day of everybody's, or several groups, are worth sorting.
  if (g.length === 1 && !(g[0].shared && g[0].sub)) { if (g[0].i.length < rows.length * 0.7 || g[0].doc) return; const q = g[0], o = add({ p: q.path, ...(q.make ? { make: q.make } : {}) }, true); o.n = q.n || 0; o.idea = true; if (!touched && to.auto && q.n && priv(o)) to = o; draw(); return; }
  if (!g.length || touched) return; tidyUp(d, rows, plan, l => { d.close(); launch(l); });
}
/** Several days, papers, or a day of everybody's: a place for each group, seen and accepted before anything is sent. */
function tidyUp(d, rows, plan, done) {
  const old = [...d.childNodes], g = plan.groups.map(x => ({ ...x, on: true, with: x.shared ? null : false, foto_: true, video_: true, to: { p: x.shared ? me.home : x.path, make: x.shared ? x.title : x.make } })), tot = k => g.reduce((n, x) => n + (x[k] || 0), 0), kindOf = i => plan.kinds[i];
  plan.kinds = {}; rows.forEach((r, i) => { plan.kinds[i] = /^video/.test(r.f.type) || vid(r.f.name) ? 'video' : 'foto'; });
  const list = el('div', { class: 'list' }), ok = el('button', { class: 'big', onclick: () => {
    const all_ = [], put = (i, path, make) => all_.push({ f: rows[i].f, path, make }), auto = i => put(i, me.home, [rows[i].kind || 'Otros']);
    for (const x of g) if (x.id) shush.add(x.id); for (const x of g) for (const i of x.i) { if (x.with && (x.doc || x[kindOf(i) + '_'])) put(i, x.path, x.sub ? [x.doc ? 'Archivos' : kindOf(i) === 'video' ? 'Vídeos' : 'Fotos'] : []); else if (x.ask) x.doc ? put(i, me.home, ['Documentos']) : auto(i); else if (x.on) put(i, x.to.p, x.to.make ? [x.to.make] : []); else auto(i); } plan.loose.forEach(auto); done(all_);
  } }, 'Organízalo');
  const draw = () => { ok.disabled = g.some(x => x.shared && x.with === null); list.replaceChildren(...g.map(x => {
    if (x.shared) { const t = k => x[k] ? el('button', { class: 'chip', 'aria-pressed': String(x[k + '_']), onclick: () => { x[k + '_'] = !x[k + '_']; draw(); } }, `${x[k + '_'] ? '✓ ' : ''}${k === 'foto' ? count(x.foto) : count(0, x.video)}`) : null;
      if (x.ask) return el('div', { class: 'grp' }, el('b', {}, count(x.foto, x.video, x.doc) + (x.doc ? '' : ' sin fecha')), el('p', {}, x.doc ? '' : 'Pasa con las de WhatsApp. ', x.i.length === 1 ? '¿Es de ' : '¿Son de ', el('b', {}, x.title), '?'), el('div', { class: 'two' }, el('button', { class: 'big ' + (x.with === true ? '' : 'dim'), 'aria-pressed': String(x.with === true), onclick: () => { x.with = true; draw(); } }, 'Sí, con lo de todos'), el('button', { class: 'big ' + (x.with === false ? '' : 'dim'), 'aria-pressed': String(x.with === false), onclick: () => { x.with = false; draw(); } }, 'No, a mi carpeta')));
      return el('div', { class: 'grp' }, el('b', {}, `${count(x.foto, x.video)} del ${x.when}`), el('p', {}, 'Hay una carpeta de todos: ', el('b', {}, x.title), x.others ? `. ${x.others} ya ${/ y /.test(x.others) ? 'han' : 'ha'} puesto lo suyo.` : '.', ' ¿Pones lo tuyo con lo de todos?'), x.with && x.foto && x.video ? el('div', { class: 'chips' }, t('foto'), t('video')) : null,
        el('div', { class: 'two' }, el('button', { class: 'big ' + (x.with === true ? '' : 'dim'), 'aria-pressed': String(x.with === true), onclick: () => { x.with = true; draw(); } }, 'Con lo de todos'), el('button', { class: 'big ' + (x.with === false ? '' : 'dim'), 'aria-pressed': String(x.with === false), onclick: () => { x.with = false; draw(); } }, 'Solo para mí'))); }
    return el('div', { class: 'grp' + (x.on ? ' sel' : '') }, el('button', { class: 'item tick' + (x.on ? ' sel' : ''), role: 'checkbox', 'aria-checked': String(x.on), onclick: () => { x.on = !x.on; draw(); } }, el('em', {}, x.on ? '✓' : ''), el('i', { class: 'dir' }), el('span', {}, el('b', {}, x.to.make || last_(x.to.p)), el('small', {}, `${count(x.foto, x.video, x.doc)} · ${x.to.make ? 'carpeta nueva en ' : ''}${way_(x.to.p)}`))), el('button', { class: 'link', onclick: () => picker(p => { x.to = { p }; x.on = true; draw(); }, (p, n) => { x.to = { p, make: n }; x.on = true; draw(); }) }, 'Cambiar carpeta'));
  })); };
  draw(); d.replaceChildren(...[el('h2', {}, '¿Te lo organizo?'), el('p', { class: 'soft' }, `He visto ${count(tot('foto'), tot('video'), tot('doc'))}${plan.days > 1 ? `, de ${plan.days} días distintos` : ''}.`), list, plan.loose.length ? el('p', { class: 'soft' }, `${plan.loose.length === 1 ? 'Hay 1 sin fecha: va' : `Hay ${plan.loose.length} sin fecha: van`} a tu carpeta.`) : null, el('p', { class: 'soft' }, 'Lo que no tenga tic va a tu carpeta, sin ordenar.'), el('div', { class: 'two' }, el('button', { class: 'big dim', onclick: () => d.replaceChildren(...old) }, 'Todo junto'), ok), el('button', { class: 'link', onclick: () => d.close() }, 'Cancelar')].filter(Boolean));
}
/** A name for a new folder, written or said. */
function newFolder(p, done) {
  const i = el('input', { maxlength: 80, placeholder: 'Nombre', enterkeyhint: 'done' }), mic = canHear() && el('button', { type: 'button', class: 'micb', 'aria-label': 'Decir el nombre', onclick: () => { if (rec) return rec.done(); hearing(mic, () => d.open, async a => { try { const r = await sound(a, { op: 'donde', just: true }), t = (r.heard || '').replace(/[.]+$/, '').trim(); if (t) i.value = t.charAt(0).toUpperCase() + t.slice(1); else note('No te he oído bien.', true); } catch (e) { note(why(e), true); } }); } }, el('i', { class: 'mic' }));
  const d = el('dialog', {}, el('form', { method: 'dialog', onsubmit: () => { const n = i.value.trim(); if (n) done(p, n); } }, el('h2', {}, 'Carpeta nueva'), el('p', { class: 'soft' }, `Dentro de ${way_(p)}`), el('div', { class: 'say in' }, i, mic || null), el('div', { class: 'two' }, el('button', { type: 'button', class: 'big dim', onclick: () => d.close() }, 'Cancelar'), el('button', { class: 'big' }, 'Vale'))));
  d.addEventListener('close', () => { if (rec) rec.drop(); d.remove(); }); document.body.append(d); d.showModal();
}
/** Going in and out of the folders until the right one. */
function picker(done, make) {
  const box = el('div', { class: 'list' }), at = el('b', {}), ok = el('button', { class: 'big', onclick: () => { d.close(); done(to); } }, 'Aquí'), add = el('button', { class: 'link', onclick: () => newFolder(to, (p, n) => { d.close(); make(p, n); }) }, 'Carpeta nueva aquí'); let to = '';
  const d = el('dialog', {}, el('h2', {}, 'Elige la carpeta'), at, box, add, el('div', { class: 'two' }, el('button', { class: 'big dim', onclick: () => d.close() }, 'Cancelar'), ok));
  const go = async p => { to = p; at.textContent = p ? 'Nube › ' + way_(p) : 'Nube'; ok.disabled = add.disabled = !p; let r; try { r = await line.ask({ op: 'ls', path: p }); } catch (e) { d.close(); return note(why(e), true); } if (to !== p) return; const dirs = r.list.filter(i => i.d);
    box.replaceChildren(...[p && el('button', { class: 'item', onclick: () => go(p.split('/').slice(0, -1).join('/')) }, el('span', {}, '‹ Subir')), ...dirs.map(i => el('button', { class: 'item', onclick: () => go(join(p, i.n)) }, el('i', { class: 'dir' }), el('span', {}, el('b', {}, nice(i.n))))), !dirs.length && el('p', { class: 'soft' }, 'No hay más carpetas dentro.')].filter(Boolean)); };
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); go('');
}
// Several files at a time, and several blocks of each, over all the ways that there are. The small ones first.
let paused = false, way1 = '', sentTo = [], flight = 0; const free = [], lanesOf = () => way1 === 'ws' ? ['ws'] : line.ways();
const rest = ms => new Promise(r => setTimeout(r, ms));
async function goOn() {
  if (running || paused || state !== 'in' || !jobs.some(j => j.state === 'wait')) return bars(); running = sending = true; awake(true); bars();
  const total = jobs.reduce((n, j) => n + (j.state === 'wait' ? j.f.size - j.got : 0), 0);
  if (total > 2.5e8 && !jobs.asked) { jobs.asked = true; bars.note = 'Buscando el camino más rápido…'; bars(); try { const t = await speeds(1500); if (t.varios < 1.15 * t.uno) line.unlane(); way1 = t.puente > 1.4 * Math.max(t.uno, t.varios) && Math.max(...jobs.map(j => j.f.size)) < 4e9 ? 'ws' : ''; const secs = total / Math.max(t.uno, t.varios, way1 ? t.puente : 0, 1); bars.note = ''; if (secs > 1500 && !await slow(total, secs, t.casa)) { paused = true; running = sending = false; awake(false); return bars(); } } catch (e) { bars.note = ''; } }
  else if (total > 5e6) await line.reach(5000);
  sentTo = [];
  const one = async () => { for (;;) {
    const j = jobs.filter(x => x.state === 'wait').sort((x, y) => x.f.size - y.f.size)[0]; if (!j || state === 'out') return;
    if (state !== 'in' || !line.ready) { await rest(1000); bars(); continue; }
    j.state = 'go';
    try { await send(j); j.state = 'done'; j.got = j.f.size; j.f = { name: j.f.name, size: j.f.size }; }
    catch (e) { if (j.stop) j.state = 'stop'; else if (e.cut || (e.again && (j.tries = (j.tries || 0) + 1) < 20)) { j.state = 'wait'; await rest(1500); if (way1 !== 'ws') await line.reach(5000); } else { j.state = 'bad'; j.why = e.name === 'NotReadableError' || e.name === 'NotFoundError' ? 'El móvil ya no deja leer este archivo. Elígelo otra vez.' : why(e); } }
    bars();
  } };
  await Promise.all([one(), one(), one()]);
  running = sending = false; jobs.asked = false; way1 = ''; line && line.unlane(); awake(false); bars(); setTimeout(askHints, 6000); setTimeout(askHints, 30000); if (!jobs.some(j => j.state === 'bad')) setTimeout(() => { if (!running && !paused && !jobs.some(j => j.state !== 'done' && j.state !== 'stop')) { jobs.length = 0; bars(); } }, 9000); if (seen === 'files') open(cur);
}
/** One block at a time on each way, so that inside a block everything comes in order. */
const taken = new Set(); async function lane() { const t = Date.now(); for (;;) { const w = lanesOf().find(x => !taken.has(x)); if (w && flight < 6) { taken.add(w); flight++; return w; } if (Date.now() - t > 90000) throw { cut: true }; await rest(8); } }
async function send(j) {
  const f = j.f, r = await line.ask({ op: 'put', path: j.path, make: j.make, name: f.name, size: f.size, time: f.lastModified, mode: j.mode }, line.best(), 60000);
  if (r.done) return; let at = r.from, bad = null, sure = r.from; j.got = j.b0 = at; const flying = new Set();
  while (at < f.size && !bad && !j.stop) {
    // Never farther ahead than what the PC keeps open for one file.
    while (at - sure >= 6 * BLOCK && !bad && !j.stop) await rest(15); if (bad || j.stop) break;
    const way = await lane(), from = at, len = Math.min(BLOCK, f.size - at), PIECE = way === 'ws' ? 524288 : 65000, AHEAD = way === 'ws' ? 2e6 : 3e6; at += len; let held = true; const loose = () => { if (held) { held = false; taken.delete(way); } };
    try {
      const b = new Uint8Array(await f.slice(from, from + len).arrayBuffer()); if (b.length !== len) throw { no: 'No se ha podido leer el archivo.' };
      const hash = crypto.subtle.digest('SHA-256', b).then(h => btoa(String.fromCharCode(...new Uint8Array(h))));
      for (let i = 0; i < len; i += PIECE) { if (j.stop || bad) break; const t = Date.now(); while (line.load(way) > AHEAD) { if (Date.now() - t > 40000) throw { cut: true }; await rest(4); } await line.piece(r.id, from + i, b.subarray(i, Math.min(len, i + PIECE)), way); }
      if (j.stop || bad) { loose(); flight--; break; }
      const p = line.ask({ op: 'sum', id: r.id, at: from, len, hash: await hash }, way, 120000).then(x => { sure = Math.max(sure, x.sure); j.got = Math.min(f.size, j.got + len); sentTo.push([Date.now(), len]); bars(); }).catch(e => { bad ||= e; }).finally(() => { flight--; flying.delete(p); }); flying.add(p); loose();
    } catch (e) { loose(); flight--; bad ||= e; }
  }
  await Promise.all([...flying]); if (j.stop) { line.tell({ op: 'stop', id: r.id }, line.best()); throw { stop: true }; } if (bad) throw bad; await line.ask({ op: 'end', id: r.id }, line.best(), 120000);
}
function bars() {
  const b = $('#jobs'), live = jobs.filter(j => j.state === 'go' || j.state === 'wait'), done = jobs.filter(j => j.state === 'done').length, bad = jobs.filter(j => j.state === 'bad'); if (!jobs.length) { b.hidden = true; return; } b.hidden = false;
  const left = live.reduce((n, j) => n + j.f.size - j.got, 0), all = jobs.reduce((n, j) => n + j.f.size, 0), now = Date.now(); sentTo = sentTo.filter(x => now - x[0] < 20000); const span = sentTo.length > 2 ? (now - sentTo[0][0]) / 1000 : 0, speed = span > 2 ? sentTo.slice(1).reduce((n, x) => n + x[1], 0) / span : 0;
  b.replaceChildren(...[live.length ? el('b', {}, paused ? `En espera: ${live.length === 1 ? '1 archivo' : live.length + ' archivos'}` : `Guardando ${Math.min(jobs.length, done + 1)} de ${jobs.length}`) : el('b', {}, bad.length ? `Guardados ${done}. Han fallado ${bad.length}.` : `Guardado en el PC: ${done === 1 ? '1 archivo' : done + ' archivos'}`),
    live.length ? el('progress', { max: all || 1, value: all - left }) : null, live.length ? el('small', {}, paused ? 'Deja la app abierta. Cuando tengas wifi, pulsa Seguir.' : bars.note || (!line || !line.ready ? 'Sin conexión. Sigo en cuanto vuelva.' : `Faltan ${size(left)}` + (speed ? ` · ${lapse(left / speed)} · ${size(speed)}/s` : ''))) : null,
    ...bad.slice(0, 3).map(j => el('small', { class: 'bad' }, `${j.f.name}: ${j.why}`)),
    paused && live.length ? el('button', { class: 'chip yes', onclick: () => { paused = false; jobs.asked = false; goOn(); } }, 'Seguir') : null,
    live.length ? el('button', { class: 'chip', onclick: () => { if (confirm('¿Parar? Lo que ya está guardado se queda.')) { jobs.forEach(j => { if (j.state === 'wait') j.state = 'stop'; j.stop = true; }); paused = false; bars(); } } }, 'Parar') : el('button', { class: 'chip', onclick: () => { jobs.length = 0; bars(); } }, 'Vale')].filter(Boolean));
}
setInterval(() => { if (running) bars(); }, 3000);
/** Bytes a second of each way, sending things that the PC throws away. */
async function pace(ways, ms) {
  const { id } = await line.ask({ op: 'mide' }), junk = crypto.getRandomValues(new Uint8Array(65000)), end = Date.now() + ms;
  await Promise.all(ways.map(async w => { while (Date.now() < end) { if (line.load(w) > 1.5e6) { await rest(4); continue; } await line.piece(id, 0, junk, w); } })); const t = Date.now(); while (ways.some(w => line.load(w) > 0) && Date.now() - t < 4000) await rest(10); await rest(250);
  const r = await line.ask({ op: 'mide', id }); return r.ms > 50 ? r.got / r.ms * 1000 : 0;
}
async function speeds(ms) { const o = { uno: 0, varios: 0, puente: 0, casa: false }; line.unlane(); if (await line.reach(12000)) { o.casa = await line.home(); o.uno = await pace(['dc'], ms); const w = await line.widen(); if (w.length > 1) o.varios = await pace(w, ms); } if (!o.casa) o.puente = await pace(['ws'], ms); line.ask({ op: 'medido', ...o, last: line.last }).catch(() => {}); return o; }
/** A long wait is known before it begins. */
function slow(total, secs, casa) { return new Promise(yes => { let v = false; const d = el('dialog', {}, el('h2', {}, `Tardará unas ${lapse(secs).replace(/^(\d+) min$/, '$1 minutos').replace(/^1,0 horas/, '1 hora')}`.replace('unas ' + Math.round(secs / 60) + ' minutos', 'unos ' + Math.round(secs / 60) + ' minutos')), el('p', {}, casa ? `Son ${size(total)}. Estás en el wifi de casa: acércate al router y prueba otra vez.` : `Son ${size(total)}. Si estás con datos móviles, los gastas de tu tarifa. En casa con el wifi va mucho más rápido.`), el('p', { class: 'soft' }, 'Hay que dejar la app abierta hasta que acabe.'), el('button', { class: 'big', onclick: () => { d.close(); } }, casa ? 'Esperar' : 'Esperar al wifi'), el('button', { class: 'big dim', onclick: () => { v = true; d.close(); } }, 'Enviar ahora')); d.addEventListener('close', () => { d.remove(); yes(v); }); document.body.append(d); d.showModal(); }); }
async function trySpeed() {
  if (running) return note('Espera a que acabe lo que se está enviando.', true); const box = el('div', {}, el('div', { class: 'spin' }), el('p', {}, 'Probando… Son unos segundos.')), d = el('dialog', {}, el('h2', {}, 'Probar velocidad'), box, el('button', { class: 'big dim', onclick: () => d.close() }, 'Cerrar')); d.addEventListener('close', () => { d.remove(); if (!running) line.unlane(); }); document.body.append(d); d.showModal();
  try { const t = await speeds(2500), v = Math.max(t.uno, t.varios, t.puente), mb = Math.round(v * 8 / 1e6); if (!d.open) return;
    box.replaceChildren(el('h1', {}, `${size(v)} por segundo`), el('p', {}, t.casa ? 'Vas directo al PC por el wifi de casa.' : t.uno ? 'Vas directo al PC, por internet.' : 'No he podido ir directo al PC: vas dando la vuelta por internet, que es más lento.'), el('p', {}, `10 GB tardarían ${lapse(1e10 / v)}.`), el('p', { class: 'soft' }, t.casa ? (mb < 150 ? 'Para una casa es poco: acércate al router.' : 'Va bien.') : !t.uno ? 'Si estás en casa, mira que el wifi esté encendido y que sea el mismo del PC, y prueba otra vez.' : mb < 60 ? 'Con esta conexión, lo grande mejor en casa.' : 'Va bien.'), el('small', { class: 'soft' }, `Un canal ${size(t.uno)}/s · varios ${size(t.varios)}/s · puente ${size(t.puente)}/s`)); } catch (e) { box.replaceChildren(el('p', { class: 'bad' }, why(e))); }
}
/** What is there already, before sending anything: one question for all. */
async function twice(put) {
  let l; try { l = (await line.ask({ op: 'hay', rows: put.map(p => ({ p: p.path, m: p.make, n: p.f.name, s: p.f.size })) }, undefined, 60000)).list; } catch (e) { return put; }
  // The iPhone gives some photos a name of its own, always the same: that is not a repeated name.
  l = l.filter(x => x.k !== 'nombre' || !/^(image|imagen|photo|video|trim[.\w-]*|full\w*)\.\w+$/i.test(put[x.i].f.name)); if (!l.length) return put; const same = l.filter(x => x.k !== 'nombre'), other = l.filter(x => x.k === 'nombre'), drop = l.filter(x => x.k !== 'otro').length > 0 && l.every(x => x.k === 'otro' || x.drop), at = [...new Set(same.filter(x => x.k === 'otro').map(x => x.at))], num = n => n === 1 ? '1 archivo' : n + ' archivos';
  return new Promise(yes => { let v = null; const mode = m => () => { v = m; d.close(); }, names = l.slice(0, 3).map(x => put[x.i].f.name).join(', ') + (l.length > 3 ? '…' : '');
    const d = el('dialog', {}, el('h2', {}, same.length ? (put.length === 1 ? 'Este archivo ya está guardado' : `${same.length} de estos ${put.length} ya ${same.length === 1 ? 'está guardado' : 'están guardados'}`) : 'Ya hay otro con ese nombre'), el('p', { class: 'soft' }, names), at.length ? el('p', {}, `Ya lo tienes en ${at.slice(0, 2).map(way_).join(' y en ')}${at.length > 2 ? ' y en otras carpetas' : ''}.`) : '', other.length ? el('p', {}, same.length ? `Y ${num(other.length)} se ${other.length === 1 ? 'llama' : 'llaman'} igual que otro, pero ${other.length === 1 ? 'es distinto' : 'son distintos'}: no se ${other.length === 1 ? 'salta' : 'saltan'}.` : 'Se llaman igual, pero no son el mismo archivo.') : '',
      same.length ? el('button', { class: 'big', onclick: mode('salta') }, put.length === 1 ? 'No volver a ponerlo' : 'Saltar los repetidos') : '', el('button', { class: 'big' + (same.length ? ' dim' : ''), onclick: mode('copia') }, same.length ? 'Guardar otra copia' : 'Guardar los dos'), drop ? el('button', { class: 'big dim', onclick: mode('cambia') }, 'Reemplazar') : '', el('button', { class: 'link', onclick: () => d.close() }, 'Cancelar'));
    d.addEventListener('close', () => { d.remove(); if (!v) return yes([]); const by = new Map(l.map(x => [x.i, x])); yes(put.filter((p, i) => { const x = by.get(i); if (!x) return true; if (v === 'salta') { if (x.k !== 'nombre') return false; p.mode = 'copia'; return true; } p.mode = v === 'cambia' && x.k !== 'otro' ? 'cambia' : 'copia'; return true; })); }); document.body.append(d); d.showModal(); });
}
async function launch(put) { note('Mirando si ya están…'); put = await twice(put); for (const p of put) jobs.push({ got: 0, state: 'wait', ...p }); if (put.length) { note('Voy.'); goOn(); } else note('No hay nada nuevo que enviar.'); }
async function awake(on) { try { if (on) lock = await navigator.wakeLock.request('screen'); else if (lock) { lock.release(); lock = null; } } catch (e) { /* the phone does not offer it */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && running) awake(true); });
addEventListener('beforeunload', e => { if (sending) e.preventDefault(); });

$('#pick').addEventListener('change', e => { chosen(e.target.files); e.target.value = ''; });
document.addEventListener('dragover', e => e.preventDefault()); document.addEventListener('drop', e => { e.preventDefault(); if (state === 'in' && seen === 'files') chosen(e.dataTransfer.files); });
addEventListener('hashchange', () => { const l = readLink(location.hash); if (l) { use(l); go(); } });
{ const l = readLink(location.hash) || readLink('#' + (mem.get('link') || '')); if (l && l.guest) link = l; else if (l) { if (mem.get('link') !== `${l.room}.${l.mark}`) mem.set('token', null); link = l; mem.set('link', `${l.room}.${l.mark}`); }
  const m = document.createElement('link'); m.rel = 'manifest'; const here = location.href.split('#')[0], root = new URL('.', here).href;
  m.href = 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify({ name: 'HRF Nube', short_name: 'HRF Nube', start_url: here + location.hash, scope: root, display: 'standalone', background_color: '#0b1020', theme_color: '#0b1020', icons: [{ src: root + 'icono-512.png', sizes: '512x512', type: 'image/png' }, { src: root + 'icono-192.png', sizes: '192x192', type: 'image/png' }] })); document.head.append(m); go(); }
