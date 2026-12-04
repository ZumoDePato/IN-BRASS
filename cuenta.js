/* ===== In Brass · cuentas y ranking de jugadores (Firebase) =====
   Cuentas con email y contraseña (recuperación por correo).
   Firestore:
     players/{uid}  → ficha pública: nombre, puntos, medallas por rango y escalas (+ mejores tempos, copia en la nube)
     names/{nombre} → reserva el nombre para que sea único
   Usa del diario (index.html): DI, DI_RK, X.DI_CUR, diRank, diMedal, diName, diSave, escH, toast, R, DIT. */
import { firebaseConfig } from './firebase-config.js';

// funciones y datos del diario (index.html)
const X = window.DIX;
const { DI_RK, diRank, diMedal, diName, diSave, escH, toast } = X;

const V = '10.12.2', CDN = `https://www.gstatic.com/firebasejs/${V}/`;
const PTS = [1, 2, 4, 8, 16, 32, 64];            // Madera … Cromático
const ok = firebaseConfig && firebaseConfig.apiKey && !/^PON_/.test(firebaseConfig.apiKey);

let fa, ff, auth, db, user = null, me = null, board = null, myPos = null, open = null, mode = 'alta', busy = false, msg = '', syncT = 0;

async function boot() {
  if (!ok) return;
  [fa, ff] = await Promise.all([import(CDN + 'firebase-auth.js'), import(CDN + 'firebase-firestore.js')]);
  const { initializeApp } = await import(CDN + 'firebase-app.js');
  const app = initializeApp(firebaseConfig);
  auth = fa.getAuth(app); auth.languageCode = 'es';
  db = ff.getFirestore(app);
  fa.onAuthStateChanged(auth, async u => {
    user = u; me = null;
    if (u) { try { await pull(); } catch (e) { console.warn(e); } }
    refresh(true);
  });
}

/* ---------- datos del jugador a partir del diario ---------- */
function snapshot() {
  const best = {}, scales = {}, counts = [0, 0, 0, 0, 0, 0, 0];
  let points = 0, top = -1, n = 0;
  for (const [id, b] of Object.entries(X.DI.best || {})) {
    if (!X.DI_CUR.includes(id) || !b || !Object.keys(b).length) continue;
    best[id] = b;
    const r = diRank(id);
    if (r < 0) continue;
    scales[id] = r; counts[r]++; points += PTS[r]; n++; if (r > top) top = r;
  }
  return { points, counts, top, n, scales, best };
}
const pDoc = uid => ff.doc(db, 'players', uid);

/* al entrar: junta lo de la nube con lo del móvil (se queda con el mejor tempo de cada variante) */
async function pull() {
  const s = await ff.getDoc(pDoc(user.uid));
  if (!s.exists()) return;
  me = s.data();
  const cloud = me.best || {}; X.DI.best = X.DI.best || {}; let changed = false;
  for (const [id, b] of Object.entries(cloud)) {
    const loc = X.DI.best[id] = X.DI.best[id] || {};
    for (const [p, t] of Object.entries(b)) if ((loc[p] || 0) < t) { loc[p] = t; changed = true; }
  }
  if (changed) diSave();
  await push();
}
async function push() {
  if (!user || !me) return;
  const d = { name: me.name, key: me.key, ...snapshot(), updated: ff.serverTimestamp() };
  await ff.setDoc(pDoc(user.uid), d);
  me = { ...me, ...d };
}
/* lo llama el diario cada vez que confirmas una escala */
function sync() { if (!user || !me) return; clearTimeout(syncT); syncT = setTimeout(() => push().catch(e => console.warn(e)), 1200); }

/* ---------- cuentas ---------- */
const ERR = {
  'auth/email-already-in-use': 'Ya hay una cuenta con ese correo. Entra con ella.',
  'auth/invalid-email': 'Ese correo no es válido.',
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
  await ff.runTransaction(db, async tx => {
    const nref = ff.doc(db, 'names', key), n = await tx.get(nref);
    if (n.exists() && n.data().uid !== user.uid) throw { code: 'taken' };
    if (!n.exists()) tx.set(nref, { uid: user.uid });
    tx.set(pDoc(user.uid), { name, key, ...snapshot(), updated: ff.serverTimestamp() });
  });
  me = { name, key, ...snapshot() };
}

async function act(kind, f) {
  if (busy) return; busy = true; msg = ''; refresh();
  try {
    if (kind === 'alta') {
      const name = cleanName(f.name.value), email = f.email.value.trim(), pass = f.pass.value;
      if (!nameOk(name) || nameKey(name).length < 3) throw { code: 'name' };
      const pre = await ff.getDoc(ff.doc(db, 'names', nameKey(name)));
      if (pre.exists()) throw { code: 'taken' };
      const c = await fa.createUserWithEmailAndPassword(auth, email, pass);
      user = c.user; await claimName(name);
      toast('¡Cuenta creada! Ya estás en el ranking');
    } else if (kind === 'entrar') {
      await fa.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pass.value);
    } else if (kind === 'olvido') {
      const email = f.email.value.trim();
      if (!email) throw { code: 'auth/invalid-email' };
      await fa.sendPasswordResetEmail(auth, email);
      msg = `Te hemos enviado un correo a ${email} para cambiar la contraseña. Mira también en spam.`;
    } else if (kind === 'nombre') {
      await claimName(cleanName(f.name.value));
    }
  } catch (e) { msg = '⚠ ' + errTxt(e); console.warn(e); }
  busy = false; refresh(true);
}

/* ---------- ranking ---------- */
async function loadBoard() {
  const q = ff.query(ff.collection(db, 'players'), ff.orderBy('points', 'desc'), ff.limit(50));
  const s = await ff.getDocs(q);
  board = s.docs.map(d => ({ uid: d.id, ...d.data() }));
  myPos = null;
  if (user && me) {
    const i = board.findIndex(p => p.uid === user.uid);
    if (i >= 0) myPos = i + 1;
    else { const c = await ff.getCountFromServer(ff.query(ff.collection(db, 'players'), ff.where('points', '>', me.points || 0))); myPos = c.data().count + 1; }
  }
}

/* ---------- pintar ---------- */
let host = null;
function refresh(reload) {
  if (!host || !document.body.contains(host)) return;
  if (reload && db) { board = null; loadBoard().then(() => paint()).catch(e => { console.warn(e); board = []; paint(); }); }
  paint();
}
const rkName = (txt, r) => `<b class="rkn rk-${r >= 0 ? DI_RK[r].k : 'none'}">${escH(txt)}</b>`;

function formHTML() {
  if (user && !me) return `<form class="ibf" data-ib="nombre"><h3>Elige tu nombre de jugador</h3><p class="dinote">Es lo que verán los demás en el ranking. No se puede cambiar después.</p>
    <label>Nombre<input name="name" maxlength="20" autocomplete="nickname" required></label><button class="ibgo"${busy ? ' disabled' : ''}>Guardar nombre</button></form>`;
  const t = mode === 'alta';
  return `<div class="ibf"><div class="seg ibmode"><button data-ibm="alta" aria-pressed="${t}">Crear cuenta</button><button data-ibm="entrar" aria-pressed="${!t}">Entrar</button></div>
  <form data-ib="${mode}">
   ${t ? `<label>Nombre de jugador<input name="name" maxlength="20" autocomplete="nickname" placeholder="Así te verán en el ranking" required></label>` : ''}
   <label>Correo<input name="email" type="email" autocomplete="email" placeholder="tucorreo@gmail.com" required></label>
   <label>Contraseña<input name="pass" type="password" minlength="6" autocomplete="${t ? 'new-password' : 'current-password'}" placeholder="Mínimo 6 caracteres" required></label>
   <button class="ibgo"${busy ? ' disabled' : ''}>${busy ? 'Un momento…' : t ? 'Crear cuenta y entrar al ranking' : 'Entrar'}</button>
   ${t ? '' : '<button type="button" class="iblink" data-ibx="olvido">He olvidado la contraseña</button>'}
  </form><p class="dinote">Tu correo solo sirve para entrar y recuperar la contraseña: nunca se muestra a nadie.</p></div>`;
}

function rowHTML(p, i) {
  const top = typeof p.top === 'number' ? p.top : -1, mine = user && p.uid === user.uid, c = p.counts || [];
  const hi = DI_RK.map((r, k) => c[k] ? `${c[k]} ${r.n}` : '').filter(Boolean).reverse().slice(0, 2).join(' · ');
  const det = open === p.uid ? `<div class="ibdet">${Object.entries(p.scales || {}).filter(([id]) => X.DI_CUR.includes(id)).sort((a, b) => b[1] - a[1])
    .map(([id, r]) => `<span>${diMedal(r)}${rkName(diName(id), r)}</span>`).join('') || '<p class="dinote">Aún sin escalas con rango.</p>'}</div>` : '';
  return `<li class="ibrow${mine ? ' me' : ''}${i < 3 ? ' p' + (i + 1) : ''}"><button data-ibp="${p.uid}"><span class="ibpos">${i + 1}</span>${diMedal(top)}
   <span class="ibn">${rkName(p.name || '—', top)}<small>${p.n || 0} ${p.n === 1 ? 'escala' : 'escalas'}${hi ? ' · ' + hi : ''}</small></span><strong>${p.points || 0}<small> pts</small></strong></button>${det}</li>`;
}

function paint() {
  if (!host) return;
  if (!ok) { host.innerHTML = `<h2 class="trof">Ranking</h2><p class="dinote">El ranking aún no está conectado: falta poner la configuración de Firebase en <b>firebase-config.js</b>.</p>`; return; }
  if (!auth) { host.innerHTML = `<h2 class="trof">Ranking</h2><p class="dinote">Conectando…</p>`; return; }
  const mineC = me ? snapshot() : null;
  host.innerHTML = `<h2 class="trof">Ranking</h2><p class="trofs">Trompetistas de In Brass ordenados por puntos de sus escalas.</p>
  <div class="ibpts">${DI_RK.map((r, k) => `<span>${diMedal(k)}<small>${PTS[k]}</small></span>`).join('')}</div>
  ${user && me ? `<div class="ibme"><span class="ibpos">${myPos || '–'}</span>${diMedal(mineC.top, true)}<span class="ibn">${rkName(me.name, mineC.top)}<small>${mineC.n} escalas con rango · progreso guardado en la nube</small></span><strong>${mineC.points}<small> pts</small></strong></div>
   <div class="ibacts"><button class="iblink" data-ibx="recargar">Actualizar</button><button class="iblink" data-ibx="salir">Cerrar sesión</button></div>` : formHTML()}
  ${msg ? `<p class="ibmsg">${escH(msg)}</p>` : ''}
  <h2 class="sect">Top 50</h2>
  ${board == null ? '<p class="dinote">Cargando ranking…</p>' : board.length ? `<ol class="iblist">${board.map(rowHTML).join('')}</ol>` : '<p class="dinote">Aún no hay nadie. ¡Sé el primero!</p>'}
  <p class="dinote">Los tempos los apunta cada jugador al confirmar sus escalas: es un ranking por honor.</p>`;
}

function render(el) {
  host = el;
  el.onsubmit = e => { const f = e.target.closest('form[data-ib]'); if (!f) return; e.preventDefault(); act(f.dataset.ib, f); };
  el.onclick = e => {
    const m = e.target.closest('[data-ibm]'); if (m) { mode = m.dataset.ibm; msg = ''; paint(); return; }
    const x = e.target.closest('[data-ibx]');
    if (x) { const a = x.dataset.ibx;
      if (a === 'salir') { fa.signOut(auth); msg = ''; }
      else if (a === 'recargar') refresh(true);
      else if (a === 'olvido') act('olvido', x.closest('form'));
      return; }
    const p = e.target.closest('[data-ibp]'); if (p) { open = open === p.dataset.ibp ? null : p.dataset.ibp; paint(); }
  };
  if (board == null && db) refresh(true); else paint();
}

window.IB = { render, sync };
boot().catch(e => { console.warn('Firebase', e); });
X.redraw();
