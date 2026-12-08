/* ===== In Brass · cuenta, progreso en la nube y ranking (Firebase) =====
   - Al abrir la app hay que entrar o crear cuenta (correo + contraseña, recuperación por correo).
   - Todo el progreso (lo que la app guarda en el móvil: diario, rangos, rutinas, Ingroup…) se copia en la nube
     y se recupera al entrar en otro móvil.
   - Todos los jugadores están en el ranking; con el modo oculto no apareces.
   Firestore:
     saves/{uid}    → privado: nombre, modo oculto y copia del progreso
     players/{uid}  → público: nombre, puntos y medallas (no existe si estás en modo oculto)
     igscores/{uid} → público: mejores puntuaciones de Ingroup (ranked); no existe en modo oculto
     names/{clave}  → reserva el nombre para que sea único
   Usa del diario lo que index.html expone en window.DIX. */
import { firebaseConfig } from './firebase-config.js';

const X = window.DIX;
const { DI_RK, diRank, diMedal, diName, escH, toast } = X;

const V = '10.12.2', CDN = `https://www.gstatic.com/firebasejs/${V}/`;
const PTS = [1, 2, 4, 8, 16, 32, 64];            // Madera … Cromático
const ok = firebaseConfig && firebaseConfig.apiKey && !/^PON_/.test(firebaseConfig.apiKey);
const APPKEY = k => /^(campana|trumpetpro|ingroup-)/.test(k);
const LS = { get: k => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, String(v)), del: k => localStorage.removeItem(k) };

let fa, ff, auth, db, user = null, prof = null, board = null, myPos = null, open = null;
let busy = false, msg = '', mode = 'alta', gateState = null, signingUp = false, lastSnap = null, upT = 0, warnedBig = false;

/* ---------- progreso: foto de lo que la app guarda en el móvil ---------- */
function snapObj() { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (APPKEY(k)) o[k] = localStorage.getItem(k); } return o; }
const snapStr = () => { const o = snapObj(); return JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]])); };
function clearLocal() { Object.keys(snapObj()).forEach(k => LS.del(k)); ['ib_uid', 'ib_stamp', 'ib_synced', 'ib_prof'].forEach(LS.del); }
function saveProf() { if (prof) LS.set('ib_prof', JSON.stringify(prof)); }
function restore(data, t, uid) {
  Object.keys(snapObj()).forEach(k => LS.del(k));
  Object.entries(data || {}).forEach(([k, v]) => { if (APPKEY(k)) LS.set(k, v); });
  LS.set('ib_uid', uid); LS.set('ib_stamp', t); LS.set('ib_synced', t); saveProf();
  location.reload();
}

/* ---------- ranking: puntos a partir de los rangos ---------- */
function rankSnap() {
  const scales = {}, counts = [0, 0, 0, 0, 0, 0, 0];
  let points = 0, top = -1, n = 0;
  for (const [id, b] of Object.entries(X.DI.best || {})) {
    if (!X.DI_CUR.includes(id) || !b || !Object.keys(b).length) continue;
    const r = diRank(id); if (r < 0) continue;
    scales[id] = r; counts[r]++; points += PTS[r]; n++; if (r > top) top = r;
  }
  return { points, counts, top, n, scales, glv: Math.max(-1, Math.min(6, X.glv ? X.glv() : -1)) };
}
/* Ingroup: mejor puntuación de cada modo (igscores/{uid}, público salvo en modo oculto) */
const IGM = ['int', 'tune', 'chord', 'emb'];
function igBest() {
  const best = {};
  for (const k of IGM) { try { const b = JSON.parse(LS.get('ingroup-sb-' + k) || '[]'); const v = b[0] && +b[0].s; if (v > 0) best[k] = Math.min(Math.floor(v), 1000000); } catch (e) {} }
  return best;
}
const iDoc = () => ff.doc(db, 'igscores', user.uid);
async function pushIg() {
  const best = igBest(), none = !Object.keys(best).length;
  if (prof.hidden || none) { if (prof.hidden) await ff.deleteDoc(iDoc()).catch(() => {}); return; }
  await ff.setDoc(iDoc(), { name: prof.name, key: prof.key, best, updated: ff.serverTimestamp() });
}
async function igBoard(mode) {
  if (!db || !IGM.includes(mode)) return null;
  const s = await ff.getDocs(ff.query(ff.collection(db, 'igscores'), ff.orderBy('best.' + mode, 'desc'), ff.limit(30)));
  const rows = s.docs.map(d => ({ uid: d.id, name: d.data().name, s: d.data().best[mode] }));
  let me = null;
  const mine = igBest()[mode];
  if (user && prof && !prof.hidden && mine) {
    const i = rows.findIndex(r => r.uid === user.uid);
    if (i >= 0) me = i + 1;
    else { const c = await ff.getCountFromServer(ff.query(ff.collection(db, 'igscores'), ff.where('best.' + mode, '>', mine))); me = c.data().count + 1; }
  }
  return { rows, me, uid: user && user.uid };
}
/* ranking global de Ingroup: suma de tu mejor partida en cada juego */
async function igBoardAll() {
  if (!db) return null;
  const s = await ff.getDocs(ff.query(ff.collection(db, 'igscores'), ff.limit(1000)));
  const all = s.docs.map(d => { const b = d.data().best || {}; return { uid: d.id, name: d.data().name, by: b, s: IGM.reduce((a, k) => a + (+b[k] || 0), 0) }; }).filter(r => r.s > 0).sort((a, b) => b.s - a.s);
  const uid = user && user.uid, i = uid ? all.findIndex(r => r.uid === uid) : -1;
  return { rows: all.slice(0, 50), me: i >= 0 ? i + 1 : null, mine: i >= 0 ? all[i] : null, uid, n: all.length };
}
const sDoc = () => ff.doc(db, 'saves', user.uid), pDoc = () => ff.doc(db, 'players', user.uid);

async function pushRank() {
  if (!user || !prof) return;
  if (prof.hidden) { await ff.deleteDoc(pDoc()).catch(() => {}); return; }
  await ff.setDoc(pDoc(), { name: prof.name, key: prof.key, ...rankSnap(), updated: ff.serverTimestamp() });
}
const pushAll = async () => { await pushRank(); await pushIg().catch(e => console.warn('ranked', e)); };
async function upload() {
  if (!user || !prof || !db) return;
  const data = snapObj(), size = JSON.stringify(data).length;
  if (size > 900000) { if (!warnedBig) { warnedBig = true; toast('Tu progreso es demasiado grande para guardarlo en la nube'); } return; }
  const t = +LS.get('ib_stamp') || Date.now();
  await ff.setDoc(sDoc(), { name: prof.name, key: prof.key, hidden: !!prof.hidden, data, t, updated: ff.serverTimestamp() });
  LS.set('ib_synced', t);
  await pushAll();
}
function schedule(ms = 2500) { clearTimeout(upT); upT = setTimeout(() => upload().catch(e => console.warn('nube', e)), ms); }
/* mira si ha cambiado algo en el móvil; si sí, lo sube */
function check(now) {
  if (!user || !prof || lastSnap == null) return;
  const s = snapStr();
  if (s !== lastSnap) { lastSnap = s; LS.set('ib_stamp', Date.now()); schedule(now ? 0 : 2500); }
}
setInterval(() => check(), 10000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') check(true); });
/* lo llama el diario al confirmar una escala */
function sync() { setTimeout(() => check(true), 50); }

/* ---------- al entrar: decide qué progreso vale (el más reciente) ---------- */
async function onUser(u) {
  user = u;
  if (!u) { prof = null; lastSnap = null; showGate('auth'); return; }
  if (signingUp) return;
  let s = null;
  try { s = await ff.getDoc(ff.doc(db, 'saves', u.uid)); } catch (e) { console.warn(e); }
  if (!s) {                                       // sin conexión
    if (LS.get('ib_uid') === u.uid) { prof = JSON.parse(LS.get('ib_prof') || 'null'); start(); }
    else showGate('offline');
    return;
  }
  const owner = LS.get('ib_uid');
  if (s.exists()) {
    const d = s.data();
    prof = { name: d.name, key: d.key, hidden: !!d.hidden };
    const localT = owner === u.uid ? (+LS.get('ib_stamp') || 0) : 0;
    if ((d.t || 0) > localT) { showGate('loading'); restore(d.data, d.t || Date.now(), u.uid); return; }
    start();
    if (localT > (d.t || 0)) schedule(0);
    return;
  }
  // cuenta sin copia en la nube (recién creada o de antes): el progreso de este móvil pasa a ser suyo
  if (owner && owner !== u.uid) { clearLocal(); LS.set('ib_uid', u.uid); location.reload(); return; }
  const p = await ff.getDoc(ff.doc(db, 'players', u.uid)).catch(() => null);
  if (p && p.exists()) { prof = { name: p.data().name, key: p.data().key, hidden: false }; start(); schedule(0); }
  else showGate('nombre');
}
/* reloj de la nube: escribe la ficha con serverTimestamp y la lee del servidor, para que el cambio de día no dependa de la hora del móvil */
let clockAt = 0;
async function syncClock() {
  if (!user || !prof || prof.hidden || !db || Date.now() - clockAt < 600000) return;
  clockAt = Date.now();
  try {
    await pushRank();
    const s = await ff.getDocFromServer(pDoc()), u = s.exists() && s.data().updated, ms = u && u.toMillis && u.toMillis();
    if (ms) { const T = window.IBT; if (T) { T.off = ms - Date.now(); T.ok = true; LS.set('ib_off', T.off); T.onSync && T.onSync(); } }
  } catch (e) { clockAt = 0; console.warn('reloj', e); }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncClock(); });
function start() {
  LS.set('ib_uid', user.uid); saveProf();
  lastSnap = snapStr(); hideGate(); X.redraw(); setTimeout(syncClock, 800);
  if (board == null) loadBoard().then(() => X.redraw()).catch(() => {});
}

/* ---------- cuentas ---------- */
const ERR = {
  'auth/email-already-in-use': 'Ya hay una cuenta con ese correo. Entra con ella.',
  'auth/invalid-email': 'Ese correo no es válido.',
  'auth/missing-password': 'Escribe la contraseña.',
  'auth/weak-password': 'La contraseña necesita al menos 6 caracteres.',
  'auth/invalid-credential': 'Correo o contraseña incorrectos.',
  'auth/wrong-password': 'Correo o contraseña incorrectos.',
  'auth/user-not-found': 'No hay ninguna cuenta con ese correo.',
  'auth/too-many-requests': 'Demasiados intentos. Espera un momento y vuelve a probar.',
  'auth/network-request-failed': 'Sin conexión. Revisa internet y vuelve a probar.',
  'taken': 'Ese nombre ya lo tiene otro jugador. Prueba con otro.',
  'name': 'El nombre debe tener entre 3 y 20 letras o números.'
};
const errTxt = e => ERR[e && (e.code || e.message)] || 'No se ha podido completar. Vuelve a probar.';
const cleanName = s => (s || '').trim().replace(/\s+/g, ' ');
const nameOk = s => /^[\p{L}\p{N} _.-]{3,20}$/u.test(s);
const nameKey = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

async function claimName(name) {
  const key = nameKey(name);
  if (!nameOk(name) || key.length < 3) throw { code: 'name' };
  const owner = LS.get('ib_uid');
  if (owner && owner !== user.uid) clearLocal();          // datos de otra cuenta en este móvil: fuera
  const t = Date.now(); LS.set('ib_stamp', t);
  await ff.runTransaction(db, async tx => {
    const nref = ff.doc(db, 'names', key), n = await tx.get(nref);
    if (n.exists() && n.data().uid !== user.uid) throw { code: 'taken' };
    if (!n.exists()) tx.set(nref, { uid: user.uid });
    tx.set(sDoc(), { name, key, hidden: false, data: snapObj(), t, updated: ff.serverTimestamp() });
    tx.set(pDoc(), { name, key, ...rankSnap(), updated: ff.serverTimestamp() });
  });
  prof = { name, key, hidden: false }; LS.set('ib_synced', t);
}

async function act(kind, f) {
  if (busy) return; busy = true; msg = ''; paintAll();
  try {
    if (kind === 'alta') {
      const name = cleanName(f.name.value), email = f.email.value.trim(), pass = f.pass.value;
      if (!nameOk(name) || nameKey(name).length < 3) throw { code: 'name' };
      const pre = await ff.getDoc(ff.doc(db, 'names', nameKey(name)));
      if (pre.exists()) throw { code: 'taken' };
      signingUp = true;
      try { const c = await fa.createUserWithEmailAndPassword(auth, email, pass); user = c.user; await claimName(name); }
      finally { signingUp = false; }
      start(); toast('¡Cuenta creada! Ya estás en el ranking');
    } else if (kind === 'entrar') {
      await fa.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pass.value);
    } else if (kind === 'olvido') {
      const email = f.email.value.trim();
      if (!email) throw { code: 'auth/invalid-email' };
      await fa.sendPasswordResetEmail(auth, email);
      msg = `Te hemos enviado un correo a ${email} para cambiar la contraseña. Mira también en spam.`;
    } else if (kind === 'nombre') {
      await claimName(cleanName(f.name.value)); start();
    }
  } catch (e) { msg = '⚠ ' + errTxt(e); console.warn(e); }
  busy = false; paintAll();
}
async function logout() {
  if (busy) return; busy = true; paintAll();
  try { check(); await upload(); } catch (e) { console.warn(e); }
  clearLocal(); await fa.signOut(auth); location.reload();
}
async function toggleHidden() {
  if (!prof || busy) return; busy = true;
  prof.hidden = !prof.hidden; saveProf();
  try { await upload(); board = null; await loadBoard(); toast(prof.hidden ? 'Modo oculto: ya no apareces en el ranking' : 'Vuelves a aparecer en el ranking'); }
  catch (e) { prof.hidden = !prof.hidden; saveProf(); toast('No se ha podido cambiar. Revisa la conexión.'); }
  busy = false; X.redraw();
}

/* ---------- pantalla de entrada ---------- */
let gate = null;
function showGate(state) {
  gateState = state;
  if (!gate) { gate = document.createElement('div'); gate.id = 'ibGate'; document.body.appendChild(gate); bind(gate); }
  document.documentElement.classList.add('ibLocked');
  paintGate();
}
function hideGate() { gateState = null; if (gate) { gate.remove(); gate = null; } document.documentElement.classList.remove('ibLocked'); }
function formHTML() {
  if (gateState === 'nombre') return `<form class="ibform" data-ib="nombre"><p class="ibsub">Elige tu nombre de jugador: es como te verán en el ranking. No se puede cambiar después.</p>
    <label>Nombre de jugador<input name="name" maxlength="20" autocomplete="nickname" required></label><button class="ibgo"${busy ? ' disabled' : ''}>${busy ? 'Un momento…' : 'Empezar'}</button></form>`;
  const t = mode === 'alta';
  return `<div class="seg ibmode"><button data-ibm="alta" aria-pressed="${t}">Crear cuenta</button><button data-ibm="entrar" aria-pressed="${!t}">Ya tengo cuenta</button></div>
  <form class="ibform" data-ib="${mode}">
   ${t ? `<label>Nombre de jugador<input name="name" maxlength="20" autocomplete="nickname" placeholder="Así te verán en el ranking" required></label>` : ''}
   <label>Correo<input name="email" type="email" autocomplete="email" placeholder="tucorreo@gmail.com" required></label>
   <label>Contraseña<input name="pass" type="password" minlength="6" autocomplete="${t ? 'new-password' : 'current-password'}" placeholder="Mínimo 6 caracteres" required></label>
   <button class="ibgo"${busy ? ' disabled' : ''}>${busy ? 'Un momento…' : t ? 'Crear cuenta' : 'Entrar'}</button>
   ${t ? '' : '<button type="button" class="iblink" data-ibx="olvido">He olvidado la contraseña</button>'}
  </form>`;
}
function paintGate() {
  if (!gate) return;
  const body = gateState === 'loading' ? '<p class="ibsub">Cargando tu progreso…</p>'
    : gateState === 'offline' ? `<p class="ibsub">Necesitas internet para entrar en tu cuenta la primera vez.</p><button class="ibgo" data-ibx="reintentar">Reintentar</button>`
    : formHTML() + `<p class="ibnote">Tu progreso se guarda en tu cuenta y lo recuperas en cualquier móvil. Tu correo nunca se muestra a nadie.</p>`;
  gate.innerHTML = `<div class="ibbox"><img src="icon-512.png" alt="" class="iblogo"><h1>In Brass</h1><p class="ibsub">Trompeta y afinación en grupo</p>${body}${msg ? `<p class="ibmsg">${escH(msg)}</p>` : ''}</div>`;
}

/* ---------- pestaña Ranking ---------- */
async function loadBoard() {
  const s = await ff.getDocs(ff.query(ff.collection(db, 'players'), ff.orderBy('points', 'desc'), ff.limit(50)));
  board = s.docs.map(d => ({ uid: d.id, ...d.data() }));
  myPos = null;
  if (user && prof && !prof.hidden) {
    const i = board.findIndex(p => p.uid === user.uid);
    if (i >= 0) myPos = i + 1;
    else { const c = await ff.getCountFromServer(ff.query(ff.collection(db, 'players'), ff.where('points', '>', rankSnap().points))); myPos = c.data().count + 1; }
  }
}
const rkName = (txt, r) => `<b class="rkn rk-${r >= 0 ? DI_RK[r].k : 'none'}">${escH(txt)}</b>`;
const ini = n => (n || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
const ava = (p, big) => { const r = typeof p.top === 'number' ? p.top : -1; return `<em class="med rk-${r >= 0 ? DI_RK[r].k : 'none'} ibava${big ? ' mbig' : ''}${r >= 0 ? ' im' : ''}" aria-hidden="true"${r >= 0 ? ` style="--im:url(img/rk/emb-${DI_RK[r].k}.webp)"` : ''}><i>${r >= 0 ? '' : escH(ini(p.name))}</i></em>`; };
const fmt = n => (n || 0).toLocaleString('es-ES');
function detHTML(p) {
  return `<div class="ibdet">${Object.entries(p.scales || {}).filter(([id]) => X.DI_CUR.includes(id)).sort((a, b) => b[1] - a[1])
    .map(([id, r]) => `<span>${diMedal(r)}${rkName(diName(id), r)}</span>`).join('') || '<p class="dinote">Aún sin escalas con rango.</p>'}</div>`;
}
function rowHTML(p, i) {
  const top = typeof p.top === 'number' ? p.top : -1, mine = user && p.uid === user.uid, c = p.counts || [];
  const hi = DI_RK.map((r, k) => c[k] ? `${c[k]} ${r.n}` : '').filter(Boolean).reverse().slice(0, 1).join(' · ');
  const gl = typeof p.glv === 'number' && p.glv >= 0 ? 'Nivel ' + DI_RK[p.glv].n : '';
  return `<li class="ibrow${mine ? ' me' : ''}"><button data-ibp="${p.uid}"><span class="ibpos">${i + 1}</span>${ava(p)}
   <span class="ibn">${rkName(p.name || '—', top)}<small>${mine ? 'Tú · ' : ''}${p.n || 0} ${p.n === 1 ? 'escala' : 'escalas'}${hi ? ' · ' + hi : ''}${gl ? ' · ' + gl : ''}</small></span><strong>${fmt(p.points)}</strong></button>${open === p.uid ? detHTML(p) : ''}</li>`;
}
/* podio: 2.º – 1.º – 3.º sobre un escenario con focos */
function podiumHTML(b) {
  const slot = (p, place) => {
    if (!p) return `<div class="ibpl p${place} empty"><em class="med rk-none ibava${place === 1 ? ' mbig' : ''}"><i>?</i></em><b class="ibpn">—</b><small>&nbsp;</small><div class="ibped"><b>${place}</b></div></div>`;
    const top = typeof p.top === 'number' ? p.top : -1;
    return `<div class="ibpl p${place}${user && p.uid === user.uid ? ' me' : ''}"><button data-ibp="${p.uid}" aria-label="${escH(p.name)}, puesto ${place}, ${fmt(p.points)} puntos">
     ${place === 1 ? `<svg class="ibcrown" viewBox="0 0 160 70" aria-hidden="true"><defs><linearGradient id="ibtg" gradientUnits="userSpaceOnUse" x1="0" y1="6" x2="0" y2="64"><stop offset="0" stop-color="#fff3c4"/><stop offset=".35" stop-color="#e8b93e"/><stop offset=".55" stop-color="#fbe08a"/><stop offset="1" stop-color="#9a6b12"/></linearGradient></defs><g fill="none" stroke="url(#ibtg)" stroke-linecap="round" stroke-linejoin="round"><path d="M13 29H116" stroke-width="4.5"/><path d="M58 40H40a7.5 7.5 0 0 0 0 15h62a13 13 0 0 0 0-26" stroke-width="4"/></g><g fill="url(#ibtg)"><path d="M3 23.5q5 0 7 3.5h5v4h-5q-2 3.5-7 3.5z"/><path d="M108 26.7C128 26 142 18 151 7v44C142 40 128 32 108 31.3z"/><rect x="150" y="5" width="5" height="48" rx="2.5"/><rect x="59" y="22" width="9" height="39" rx="2"/><rect x="72" y="22" width="9" height="39" rx="2"/><rect x="85" y="22" width="9" height="39" rx="2"/><path d="M62 13h3v9h-3zM75 13h3v9h-3zM88 13h3v9h-3z"/><rect x="58.5" y="10" width="10" height="4" rx="2"/><rect x="71.5" y="10" width="10" height="4" rx="2"/><rect x="84.5" y="10" width="10" height="4" rx="2"/><rect x="58" y="20" width="11" height="4" rx="1.5"/><rect x="71" y="20" width="11" height="4" rx="1.5"/><rect x="84" y="20" width="11" height="4" rx="1.5"/><rect x="60" y="60" width="7" height="4" rx="1.5"/><rect x="73" y="60" width="7" height="4" rx="1.5"/><rect x="86" y="60" width="7" height="4" rx="1.5"/></g></svg>` : ''}
     ${ava(p, place === 1)}${rkName(p.name || '—', top).replace('class="rkn', 'class="ibpn rkn')}<small>${fmt(p.points)} pts</small></button><div class="ibped"><b>${place}</b></div></div>`;
  };
  return `<div class="ibstage"><span class="ibbeam" style="--r:-14deg"></span><span class="ibbeam" style="--r:14deg;animation-delay:-3s"></span><span class="ibbeam" style="--r:0deg"></span>
   ${[[10, 18, 14, 0], [86, 14, 11, .6], [78, 36, 16, 1.1], [18, 44, 10, 1.5]].map(([x, y, f, d]) => `<span class="ibspk" aria-hidden="true" style="left:${x}%;top:${y}%;font-size:${f}px;animation-delay:${d}s">✦</span>`).join('')}
   <div class="ibsth"><small>Ranking In Brass</small><h2>El podio</h2></div>
   <div class="ibpod">${slot(b[1], 2)}${slot(b[0], 1)}${slot(b[2], 3)}</div></div>
   ${open && b.slice(0, 3).some(p => p.uid === open) ? `<div class="ibpdet">${detHTML(b.find(p => p.uid === open))}</div>` : ''}`;
}
function meHTML(m) {
  if (prof.hidden) return `<div class="ibme hid"><span class="ibpos">–</span>${diMedal(m.top, true)}<span class="ibn">${rkName(prof.name, m.top)}<small>Modo oculto: no apareces en el ranking</small></span><strong>${fmt(m.points)}<small> pts</small></strong></div>`;
  const above = myPos > 1 && board && board[myPos - 2] && board[myPos - 2].uid !== user.uid ? board[myPos - 2] : null;
  const gap = above ? Math.max(1, (above.points || 0) - m.points + 1) : 0;
  const pct = above ? Math.max(4, Math.min(100, Math.round(m.points / ((above.points || 0) + 1) * 100))) : 100;
  const tip = myPos === 1 ? '¡Vas primero! Defiende el puesto.' : above ? `Te faltan <b>${fmt(gap)} pts</b> para adelantar a <b>${escH(above.name)}</b>.` : 'Sube rangos en el diario para escalar puestos.';
  return `<div class="ibme"><div class="ibmeh"><span class="ibpos">${myPos || '…'}</span>${diMedal(m.top, true)}<span class="ibn">${rkName(prof.name, m.top)}<small>Tú · ${m.n} ${m.n === 1 ? 'escala' : 'escalas'} con rango</small></span><strong>${fmt(m.points)}<small> pts</small></strong></div>
   ${above ? `<div class="ibgap"><div class="bar"><i style="width:${pct}%"></i></div><b>${myPos - 1}.º</b></div>` : ''}<small class="ibtip">${tip}</small></div>`;
}
let host = null;
function paint() {
  if (!host || !document.body.contains(host)) return;
  if (!ok) { host.innerHTML = `<h2 class="trof">Ranking</h2><p class="dinote">El ranking aún no está conectado.</p>`; return; }
  if (!user || !prof) { host.innerHTML = `<h2 class="trof">Ranking</h2><p class="dinote">Conectando…</p>`; return; }
  const m = rankSnap(), b = board || [];
  host.innerHTML = `${board == null ? '<div class="ibstage"><div class="ibsth"><small>Ranking In Brass</small><h2>El podio</h2></div><p class="dinote" style="position:relative;text-align:center">Cargando…</p></div>' : podiumHTML(b)}
  ${meHTML(m)}
  ${b.length > 3 ? `<h2 class="sect">Clasificación</h2><ol class="iblist" start="4">${b.slice(3).map((p, i) => rowHTML(p, i + 3)).join('')}</ol>` : board && !b.length ? '<p class="dinote">Aún no hay nadie. ¡Sé el primero!</p>' : ''}
  <details class="rkhelp ibhow"><summary>Cómo se puntúa</summary><div class="ibpts">${DI_RK.map((r, k) => `<span>${diMedal(k)}<small>${PTS[k]}</small></span>`).join('')}</div><p class="dinote">Cada escala suma los puntos de su rango. Los tempos los apunta cada jugador al confirmar sus escalas: es un ranking por honor.</p></details>
  <div class="ibopts"><button class="ibsw" data-ibx="oculto" role="switch" aria-checked="${!!prof.hidden}"><span><b>Modo oculto</b><small>Juega sin aparecer en el ranking</small></span><i></i></button></div>
  <div class="ibacct"><small>Sesión iniciada como <b>${escH(prof.name)}</b> · ${escH(user.email || '')}</small><button class="iblink" data-ibx="salir">Cerrar sesión</button></div>`;
}
function paintAll() { paintGate(); paint(); }

function bind(el) {
  el.addEventListener('submit', e => { const f = e.target.closest('form[data-ib]'); if (!f) return; e.preventDefault(); act(f.dataset.ib, f); });
  el.addEventListener('click', e => {
    const m = e.target.closest('[data-ibm]'); if (m) { mode = m.dataset.ibm; msg = ''; paintAll(); return; }
    const x = e.target.closest('[data-ibx]');
    if (x) { const a = x.dataset.ibx;
      if (a === 'salir') logout();
      else if (a === 'oculto') toggleHidden();
      else if (a === 'olvido') act('olvido', x.closest('form'));
      else if (a === 'reintentar') location.reload();
      return; }
    const p = e.target.closest('[data-ibp]'); if (p) { open = open === p.dataset.ibp ? null : p.dataset.ibp; paint(); }
  });
}
function render(el) {
  if (host !== el) { host = el; bind(el); }
  if (user && prof) loadBoard().then(paint).catch(e => { console.warn(e); if (board == null) board = []; paint(); });
  paint();
}

/* ---------- arranque ---------- */
async function boot() {
  if (!ok) return;
  if (!LS.get('ib_uid')) showGate('loading');        // primera vez: no se ve la app hasta entrar
  try {
    const [app, a, f] = await Promise.all([import(CDN + 'firebase-app.js'), import(CDN + 'firebase-auth.js'), import(CDN + 'firebase-firestore.js')]);
    fa = a; ff = f;
    const fapp = app.initializeApp(firebaseConfig);
    auth = fa.getAuth(fapp); auth.languageCode = 'es';
    db = ff.getFirestore(fapp);
  } catch (e) {
    console.warn('Firebase sin conexión', e);
    if (!LS.get('ib_uid')) showGate('offline');      // ya habías entrado: la app funciona sin conexión
    return;
  }
  fa.onAuthStateChanged(auth, u => onUser(u).catch(e => { console.warn(e); if (u && LS.get('ib_uid') === u.uid) start(); }));
}

window.IB = { igBoard, igBoardAll, render, sync, logout, info: () => user && prof ? { name: prof.name, email: user.email || '' } : null };
boot();
X.redraw();
