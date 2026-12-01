// Capa de datos: Firebase (normal) o "demo" (?demo en la URL: datos de prueba en este navegador).
// Cada cambio en la lista escribe a la vez el artículo y su línea de historial (en un mismo lote).

import { FIREBASE_CONFIG, FIRESTORE_DB, COLECCIONES, USUARIOS } from "./firebase-config.js";

export const DEMO = new URLSearchParams(location.search).has("demo");

let fb = null, auth = null, fs = null;
let usuarioActual = null;
const oyentesSesion = new Set();

const PALETA = ["#4f8cff", "#e0679b", "#3fae7a", "#e08a3c", "#9a6be0", "#2fb3c4", "#d4553f", "#b59a2a"];
export function colorDe(texto) {
  let h = 0; for (const c of String(texto || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETA[h % PALETA.length];
}
// Nombre que se ve en la lista: el de USUARIOS si el correo está ahí; si no, lo que va antes de la @
export function usuarioPorEmail(email) {
  const e = (email || "").toLowerCase();
  const u = USUARIOS.find((x) => x.email.toLowerCase() === e);
  if (u) return u;
  const base = (e.split("@")[0] || "alguien").split(/[._+-]/)[0];
  const id = base || "alguien";
  const nombre = id.charAt(0).toUpperCase() + id.slice(1);
  return { id, nombre, email: e, color: colorDe(nombre) };
}
export const usuarioPorId = (id) => USUARIOS.find((u) => u.id === id) || { id, nombre: id ? id[0].toUpperCase() + id.slice(1) : "?", color: "#8a8f98" };
export const yo = () => usuarioActual;
export function alCambiarSesion(fn) { oyentesSesion.add(fn); fn(usuarioActual); return () => oyentesSesion.delete(fn); }
const avisarSesion = () => oyentesSesion.forEach((f) => f(usuarioActual));

export function configurado() {
  return DEMO || (FIREBASE_CONFIG && !/PEGA_AQUI/.test(JSON.stringify(FIREBASE_CONFIG)));
}

// ---------------------------------------------------------------- arranque
export async function iniciar() {
  if (DEMO) { demo.iniciar(); return; }
  if (!configurado()) return;
  fb = await import("../vendor/firebase.js");
  const app = fb.initializeApp(FIREBASE_CONFIG);
  let persistencia;
  try { persistencia = [fb.indexedDBLocalPersistence, fb.browserLocalPersistence]; } catch { persistencia = fb.inMemoryPersistence; }
  auth = fb.initializeAuth(app, { persistence: persistencia });
  let cache;
  try { cache = fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }); }
  catch { cache = fb.memoryLocalCache(); }
  try {
    fs = fb.initializeFirestore(app, { localCache: cache, experimentalAutoDetectLongPolling: true }, FIRESTORE_DB);
  } catch {
    fs = fb.initializeFirestore(app, { localCache: fb.memoryLocalCache(), experimentalAutoDetectLongPolling: true }, FIRESTORE_DB);
  }
  fb.onAuthStateChanged(auth, (u) => {
    usuarioActual = u ? { ...usuarioPorEmail(u.email), uid: u.uid } : null;
    avisarSesion();
  });
}

// Acepta un correo o un id de USUARIOS (p. ej. "servidor")
export async function entrar(correoOId, clave) {
  const conocido = USUARIOS.find((x) => x.id === correoOId);
  const email = String(conocido ? conocido.email : correoOId).trim();
  if (DEMO) return demo.entrar(usuarioPorEmail(email));
  await fb.signInWithEmailAndPassword(auth, email, clave);
}
export async function salir() {
  if (DEMO) return demo.salir();
  await fb.signOut(auth);
}

// ---------------------------------------------------------------- lectura en tiempo real
const conFecha = (d) => {
  const x = d.data({ serverTimestamps: "estimate" });
  for (const k of ["creadoEn", "compradoEn", "actualizadoEn", "cuando"]) if (x[k]?.toMillis) x[k] = x[k].toMillis();
  return { id: d.id, ...x, _pendiente: d.metadata.hasPendingWrites };
};

export function suscribirArticulos(cb, alError) {
  if (DEMO) return demo.suscribir("articulos", cb);
  return fb.onSnapshot(fb.collection(fs, COLECCIONES.articulos), { includeMetadataChanges: true },
    (snap) => cb(snap.docs.map(conFecha), snap.metadata.fromCache), alError);
}
export function suscribirHistorial(cb, alError, max = 300) {
  if (DEMO) return demo.suscribir("historial", cb);
  const q = fb.query(fb.collection(fs, COLECCIONES.historial), fb.orderBy("cuando", "desc"), fb.limit(max));
  return fb.onSnapshot(q, (snap) => cb(snap.docs.map(conFecha)), alError);
}

// ---------------------------------------------------------------- escritura
function evento(tipo, art, extra = {}) {
  const u = usuarioActual || {};
  return { tipo, articulo: art.nombre || "", cantidad: art.cantidad || "", categoria: art.categoria || "otros",
           articuloId: art.id || "", quien: u.nombre || "?", quienId: u.id || "", ...extra };
}

async function lote(ops) {
  // ops: [{tipo:'set'|'update'|'delete', col, id?, datos?}] ; devuelve ids creados
  if (DEMO) return demo.lote(ops);
  const b = fb.writeBatch(fs);
  const ids = [];
  for (const op of ops) {
    const col = fb.collection(fs, COLECCIONES[op.col]);
    const ref = op.id ? fb.doc(col, op.id) : fb.doc(col);
    ids.push(ref.id);
    const datos = op.datos ? { ...op.datos } : null;
    if (datos) for (const k of Object.keys(datos)) if (datos[k] === "__AHORA__") datos[k] = fb.serverTimestamp();
    if (op.tipo === "set") b.set(ref, datos);
    else if (op.tipo === "update") b.update(ref, datos);
    else if (op.tipo === "delete") b.delete(ref);
  }
  // Sin esperar al servidor: con la caché local la lista se actualiza al instante y,
  // sin cobertura (en el súper), los cambios se suben solos al volver la conexión.
  const p = b.commit();
  p.catch((e) => window.dispatchEvent(new CustomEvent("error-datos", { detail: e })));
  return ids;
}

export function anadir({ nombre, cantidad = "", categoria = "otros", nota = "" }) {
  const u = usuarioActual || {};
  const art = { nombre, nombreNorm: nombre.toLowerCase(), cantidad, categoria, nota, estado: "pendiente",
                creadoPor: u.nombre || "?", creadoPorId: u.id || "", creadoEn: "__AHORA__", actualizadoEn: "__AHORA__" };
  const id = newId();
  return lote([
    { tipo: "set", col: "articulos", id, datos: art },
    { tipo: "set", col: "historial", datos: { ...evento("añadido", { ...art, id }), cuando: "__AHORA__" } },
  ]);
}

export function alternar(art) {
  const u = usuarioActual || {};
  const comprado = art.estado !== "comprado";
  return lote([
    { tipo: "update", col: "articulos", id: art.id, datos: comprado
        ? { estado: "comprado", compradoPor: u.nombre || "?", compradoPorId: u.id || "", compradoEn: "__AHORA__", actualizadoEn: "__AHORA__" }
        : { estado: "pendiente", compradoPor: "", compradoPorId: "", compradoEn: null, actualizadoEn: "__AHORA__" } },
    { tipo: "set", col: "historial", datos: { ...evento(comprado ? "comprado" : "desmarcado", art), cuando: "__AHORA__" } },
  ]);
}

export function editar(art, cambios) {
  const antes = [];
  if (cambios.nombre !== undefined && cambios.nombre !== art.nombre) antes.push(`antes: ${art.nombre}`);
  if (cambios.cantidad !== undefined && cambios.cantidad !== (art.cantidad || "")) antes.push(`cantidad ${art.cantidad || "—"} → ${cambios.cantidad || "—"}`);
  const datos = { ...cambios, actualizadoEn: "__AHORA__" };
  if (cambios.nombre) datos.nombreNorm = cambios.nombre.toLowerCase();
  return lote([
    { tipo: "update", col: "articulos", id: art.id, datos },
    { tipo: "set", col: "historial", datos: { ...evento("editado", { ...art, ...cambios }, { detalle: antes.join(" · ") }), cuando: "__AHORA__" } },
  ]);
}

export function eliminar(art) {
  return lote([
    { tipo: "delete", col: "articulos", id: art.id },
    { tipo: "set", col: "historial", datos: { ...evento("eliminado", art), cuando: "__AHORA__" } },
  ]);
}

// Vuelve a poner un artículo borrado (deshacer), con su mismo id y datos
export function restaurar(art) {
  const datos = {};
  for (const k of ["nombre", "nombreNorm", "cantidad", "categoria", "nota", "estado", "creadoPor", "creadoPorId", "compradoPor", "compradoPorId"])
    if (art[k] !== undefined) datos[k] = art[k];
  datos.creadoEn = art.creadoEn ? new Date(art.creadoEn) : "__AHORA__";
  if (art.compradoEn) datos.compradoEn = new Date(art.compradoEn);
  datos.actualizadoEn = "__AHORA__";
  return lote([
    { tipo: "set", col: "articulos", id: art.id, datos },
    { tipo: "set", col: "historial", datos: { ...evento("restaurado", art), cuando: "__AHORA__" } },
  ]);
}

// Quita de la lista todo lo ya comprado y deja una línea de resumen en el historial
export function terminarCompra(comprados) {
  if (!comprados.length) return;
  const ops = comprados.map((a) => ({ tipo: "delete", col: "articulos", id: a.id }));
  ops.push({ tipo: "set", col: "historial", datos: {
    ...evento("compra", { nombre: `${comprados.length} artículo${comprados.length > 1 ? "s" : ""}` }),
    articulos: comprados.map((a) => (a.cantidad ? `${a.cantidad} ${a.nombre}` : a.nombre)).slice(0, 60),
    cuando: "__AHORA__" } });
  return lote(ops);
}

function newId() {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let s = ""; const r = crypto.getRandomValues(new Uint8Array(20));
  for (const b of r) s += abc[b % abc.length];
  return s;
}

// ---------------------------------------------------------------- modo demo (sin Firebase)
const demo = {
  datos: { articulos: [], historial: [] },
  oyentes: { articulos: new Set(), historial: new Set() },
  iniciar() {
    try { this.datos = JSON.parse(localStorage.getItem("lista-demo")) || null; } catch { this.datos = null; }
    if (!this.datos) this.datos = semilla();
    let u = null; try { u = localStorage.getItem("lista-demo-user"); } catch {}
    usuarioActual = u ? usuarioPorEmail(u) : null;
    setTimeout(avisarSesion);
    addEventListener("storage", (e) => { if (e.key === "lista-demo") { this.datos = JSON.parse(e.newValue); this.emitir(); } });
  },
  entrar(u) { usuarioActual = u; try { localStorage.setItem("lista-demo-user", u.email); } catch {} avisarSesion(); },
  salir() { usuarioActual = null; try { localStorage.removeItem("lista-demo-user"); } catch {} avisarSesion(); },
  suscribir(col, cb) { const f = () => cb(col === "historial" ? [...this.datos.historial].sort((a, b) => b.cuando - a.cuando) : [...this.datos.articulos]); this.oyentes[col].add(f); f(); return () => this.oyentes[col].delete(f); },
  emitir() { try { localStorage.setItem("lista-demo", JSON.stringify(this.datos)); } catch {} for (const s of Object.values(this.oyentes)) s.forEach((f) => f()); },
  lote(ops) {
    const ids = [];
    for (const op of ops) {
      const lista = this.datos[op.col];
      const id = op.id || newId(); ids.push(id);
      const datos = op.datos ? Object.fromEntries(Object.entries(op.datos).map(([k, v]) => [k, v === "__AHORA__" ? Date.now() : v instanceof Date ? +v : v])) : null;
      const i = lista.findIndex((x) => x.id === id);
      if (op.tipo === "set") { if (i >= 0) lista[i] = { id, ...datos }; else lista.push({ id, ...datos }); }
      else if (op.tipo === "update" && i >= 0) Object.assign(lista[i], datos);
      else if (op.tipo === "delete" && i >= 0) lista.splice(i, 1);
    }
    this.emitir(); return ids;
  },
};

function semilla() {
  const ahora = Date.now(), m = 60e3, h = 60 * m, d = 24 * h;
  const A = (nombre, cantidad, categoria, quien, hace, extra = {}) => ({ id: newId(), nombre, nombreNorm: nombre.toLowerCase(), cantidad, categoria, nota: "", estado: "pendiente", creadoPor: quien, creadoPorId: quien.toLowerCase(), creadoEn: ahora - hace, actualizadoEn: ahora - hace, ...extra });
  const articulos = [
    A("Leche semidesnatada", "6", "lacteos", "Marina", 3 * h),
    A("Plátanos", "", "fruta", "Diego", 40 * m),
    A("Tomates", "1 kg", "fruta", "Marina", 5 * h, { nota: "Para la ensalada del sábado" }),
    A("Aguacates", "3", "fruta", "Diego", 26 * h),
    A("Pan de molde", "", "panaderia", "Diego", 2 * h),
    A("Pechugas de pollo", "500 g", "carne", "Marina", 7 * h),
    A("Salmón", "", "carne", "Marina", 30 * h),
    A("Huevos", "1 docena", "lacteos", "Diego", 50 * m),
    A("Yogures griegos", "", "lacteos", "Marina", 9 * m),
    A("Arroz", "", "despensa", "Diego", 3 * d),
    A("Tomate frito", "2", "despensa", "Marina", 2 * d),
    A("Café", "", "desayuno", "Diego", 12 * m),
    A("Agua con gas", "", "bebidas", "Marina", 4 * h),
    A("Papel higiénico", "", "higiene", "Diego", 20 * h),
    A("Lavavajillas", "", "limpieza", "Marina", 6 * h, { estado: "comprado", compradoPor: "Marina", compradoEn: ahora - 5 * m }),
    A("Cebollas", "", "fruta", "Diego", 8 * h, { estado: "comprado", compradoPor: "Diego", compradoEn: ahora - 3 * m }),
  ];
  const historial = [];
  for (const a of articulos) historial.push({ id: newId(), tipo: "añadido", articulo: a.nombre, cantidad: a.cantidad, categoria: a.categoria, quien: a.creadoPor, quienId: a.creadoPorId, cuando: a.creadoEn });
  for (const a of articulos.filter((x) => x.estado === "comprado")) historial.push({ id: newId(), tipo: "comprado", articulo: a.nombre, cantidad: a.cantidad, categoria: a.categoria, quien: a.compradoPor, cuando: a.compradoEn });
  historial.push({ id: newId(), tipo: "eliminado", articulo: "Mostaza", categoria: "despensa", quien: "Marina", cuando: ahora - 22 * h });
  historial.push({ id: newId(), tipo: "compra", articulo: "9 artículos", articulos: ["Leche", "Pan", "Manzanas", "Queso", "Pasta", "Cerveza", "Detergente", "Gel", "Galletas"], quien: "Diego", cuando: ahora - 2 * d - 3 * h });
  historial.push({ id: newId(), tipo: "editado", articulo: "Huevos", cantidad: "1 docena", categoria: "lacteos", detalle: "cantidad 6 → 1 docena", quien: "Marina", cuando: ahora - 30 * m });
  return { articulos, historial };
}
