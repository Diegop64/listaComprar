import * as D from "./datos.js";
import { CATEGORIAS, CAT, detectarCategoria, interpretar, normalizar } from "./categorias.js";
import { USUARIOS } from "./firebase-config.js";
const colorNombre = (n) => USUARIOS.find((u) => u.nombre === n)?.color || D.colorDe(n);

// ------------------------------------------------------------------ estado
const S = {
  usuario: null,
  articulos: [],
  historial: [],
  cargado: false,
  sinConexion: !navigator.onLine,
  vista: "lista",                 // lista | historial
  pantalla: false,                // modo pantalla (kiosko del móvil)
  carroAbierto: false,
  filtroHist: "todo",
  vistos: new Set(),              // ids ya pintados (para animar solo lo nuevo)
  resaltar: null,
};
let desuscribir = [];

const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const app = $("#app");

// ------------------------------------------------------------------ rutas: #pantalla (con autologin opcional)
function leerRuta() {
  const h = decodeURIComponent(location.hash.slice(1));
  const partes = h.split(/[;&]/);
  S.pantalla = partes[0] === "pantalla";
  document.documentElement.classList.toggle("modo-pantalla", S.pantalla);
  const kv = Object.fromEntries(partes.slice(1).map((p) => p.split("=")));
  // ;z=1.4 -> letra y todo lo demás más grande (lo usa el kiosko con su ajuste de tamaño)
  const z = parseFloat(kv.z);
  if (z > 0.5 && z <= 3) { document.documentElement.style.setProperty("--z", z); document.documentElement.classList.add("con-zoom"); }
  return kv;
}

// ------------------------------------------------------------------ utilidades de tiempo
const fmtHora = (ms) => new Date(ms).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
function hace(ms) {
  if (!ms) return "ahora";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "ahora";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  if (d === 1) return "ayer";
  if (d < 7) return `hace ${d} días`;
  return new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}
function etiquetaDia(ms) {
  const d = new Date(ms), hoy = new Date();
  const dias = Math.round((new Date(hoy.toDateString()) - new Date(d.toDateString())) / 864e5);
  if (dias === 0) return "Hoy";
  if (dias === 1) return "Ayer";
  const t = d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// ------------------------------------------------------------------ conocimiento a partir del historial
function aprendido() {
  // categoría que usasteis la última vez para cada nombre + frecuencia de cada cosa
  const cats = {}, frec = {}, ultimo = {};
  for (const a of S.articulos) cats[normalizar(a.nombre)] = a.categoria;
  for (const e of [...S.historial].reverse()) {
    if (!e.articulo || e.tipo === "compra") continue;
    const n = normalizar(e.articulo);
    if (e.categoria) cats[n] = cats[n] || e.categoria;
    if (e.tipo === "añadido") {
      frec[n] = (frec[n] || 0) + 1;
      ultimo[n] = { nombre: e.articulo, categoria: e.categoria, cantidad: e.cantidad || "" };
    }
  }
  return { cats, frec, ultimo };
}
function frecuentes(max = 14) {
  const { frec, ultimo } = aprendido();
  const enLista = new Set(S.articulos.filter((a) => a.estado !== "comprado").map((a) => normalizar(a.nombre)));
  return Object.entries(frec).filter(([n]) => !enLista.has(n))
    .sort((a, b) => b[1] - a[1]).slice(0, max).map(([n]) => ultimo[n]);
}
const BASICOS = ["Leche", "Pan", "Huevos", "Plátanos", "Tomates", "Agua", "Café", "Papel higiénico", "Yogures", "Pollo", "Arroz", "Pasta", "Aceite", "Queso", "Manzanas", "Cebollas", "Patatas", "Detergente", "Galletas", "Cerveza"];
function sugerencias(texto) {
  const q = normalizar(interpretar(texto).nombre);
  if (!q) return [];
  const { frec, ultimo, cats } = aprendido();
  const pool = new Map();
  for (const [n, f] of Object.entries(frec)) pool.set(n, { ...ultimo[n], peso: f + 2 });
  for (const b of BASICOS) { const n = normalizar(b); if (!pool.has(n)) pool.set(n, { nombre: b, categoria: cats[n] || detectarCategoria(b), peso: 1 }); }
  const enLista = new Set(S.articulos.filter((a) => a.estado !== "comprado").map((a) => normalizar(a.nombre)));
  return [...pool.entries()]
    .filter(([n]) => n !== q && (n.startsWith(q) || n.includes(" " + q) || (q.length > 2 && n.includes(q))))
    .sort((a, b) => (b[0].startsWith(q) - a[0].startsWith(q)) || b[1].peso - a[1].peso)
    .slice(0, 6).map(([n, v]) => ({ ...v, yaEsta: enLista.has(n) }));
}

// ------------------------------------------------------------------ iconos SVG
const ICO = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  enviar: '<svg viewBox="0 0 24 24"><path d="M12 19V6M6 11.5L12 5.5l6 6"/></svg>',
  basura: '<svg viewBox="0 0 24 24"><path d="M4.5 7h15M10 4h4M6.5 7l1 12.5h9l1-12.5M10 11v5.5M14 11v5.5"/></svg>',
  lapiz: '<svg viewBox="0 0 24 24"><path d="M4.5 19.5l1-4L15.5 5.5l3 3-10 10-4 1zM13.5 7.5l3 3"/></svg>',
  deshacer: '<svg viewBox="0 0 24 24"><path d="M9 7L4.5 11.5 9 16M5 11.5h9.5a5 5 0 0 1 0 10H12"/></svg>',
  carro: '<svg viewBox="0 0 24 24"><path d="M3.5 4.5h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h7.6a1.5 1.5 0 0 0 1.5-1.1l1.6-6.3H6.6"/><circle cx="10" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/></svg>',
  bolsa: '<svg viewBox="0 0 24 24"><path d="M5.5 8.5h13l-1 11h-11zM9 8.5V7a3 3 0 0 1 6 0v1.5"/></svg>',
  reloj: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/></svg>',
  lista: '<svg viewBox="0 0 24 24"><path d="M9 7h10M9 12h10M9 17h10M5 7h.01M5 12h.01M5 17h.01"/></svg>',
  nube: '<svg viewBox="0 0 24 24"><path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.6 4.2 4.2 0 0 0 7 18zM4 4l16 16"/></svg>',
  flecha: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  salir: '<svg viewBox="0 0 24 24"><path d="M14 4.5h4.5v15H14M10 8l-4 4 4 4M6 12h9"/></svg>',
  pantalla: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M9 20h6"/></svg>',
};

function avatar(nombre, color, cls = "") {
  return `<span class="avatar ${cls}" style="--c:${color}">${esc((nombre || "?").charAt(0))}</span>`;
}

// ------------------------------------------------------------------ pantalla: no configurado
function vistaSinConfig() {
  app.innerHTML = `
  <div class="centro">
    <div class="logo">${ICO.bolsa}</div>
    <h1>Falta conectar Firebase</h1>
    <p class="mute">Pega la configuración de tu app web en <code>js/firebase-config.js</code> (Firebase Console → Configuración del proyecto → Tus apps).</p>
    <a class="btn" href="?demo">Ver con datos de prueba</a>
  </div>`;
}

// ------------------------------------------------------------------ pantalla: inicio de sesión
function vistaLogin(error = "", correo = "") {
  app.innerHTML = `
  <div class="login">
    <div class="login-top">
      <div class="logo">${ICO.bolsa}</div>
      <h1>La compra</h1>
      <p class="mute">La lista de casa, siempre al día.</p>
    </div>
    <form class="clave" id="fLogin" autocomplete="on">
      <input id="correo" type="email" name="username" placeholder="Correo" autocomplete="username" inputmode="email"
             autocapitalize="off" spellcheck="false" value="${esc(correo)}" required>
      <input id="clave" type="password" name="password" placeholder="Contraseña" autocomplete="current-password" required>
      <button class="btn primario" type="submit">Entrar</button>
      <p class="error">${esc(error)}</p>
    </form>
  </div>`;
  setTimeout(() => (correo ? $("#clave") : $("#correo"))?.focus(), 50);
  $("#fLogin").onsubmit = async (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector("button"); btn.disabled = true; btn.textContent = "Entrando…";
    const c = $("#correo").value.trim();
    try { await D.entrar(c, $("#clave").value); }
    catch (e) { vistaLogin(mensajeError(e), c); }
  };
}
function mensajeError(e) {
  const c = e?.code || "";
  if (/wrong-password|invalid-credential|invalid-login/.test(c)) return "Contraseña incorrecta.";
  if (/user-not-found/.test(c)) return "Ese usuario no existe en Firebase todavía.";
  if (/invalid-email/.test(c)) return "Ese correo no es válido.";
  if (/too-many-requests/.test(c)) return "Demasiados intentos. Espera un poco.";
  if (/network/.test(c)) return "Sin conexión.";
  if (/permission/.test(c)) return "Sin permiso: revisa las reglas de Firestore.";
  return e?.message || "No se pudo entrar.";
}

// ------------------------------------------------------------------ armazón de la app
function montar() {
  app.innerHTML = `
  <div class="shell">
    <header class="cab">
      <div class="cab-fila">
        <div>
          <h1 class="titulo">La compra</h1>
          <p class="resumen" id="resumen"></p>
        </div>
        <div class="cab-der">
          <span class="estado-red" id="red" title="Sin conexión: los cambios se guardarán al volver">${ICO.nube}</span>
          <button class="yo" id="yo" aria-label="Cuenta">${avatar(S.usuario.nombre, S.usuario.color)}</button>
        </div>
      </div>
      <div class="segmento" role="tablist">
        <button role="tab" data-vista="lista">${ICO.lista}<span>Lista</span></button>
        <button role="tab" data-vista="historial">${ICO.reloj}<span>Historial</span></button>
        <i class="seg-marca"></i>
      </div>
    </header>
    <main id="contenido" class="contenido"></main>
    ${S.pantalla ? `<aside id="lateral" class="lateral"></aside>` : ""}
    <form class="compositor" id="compositor" autocomplete="off">
      <div id="carro"></div>
      <div class="sugerencias" id="sugs"></div>
      <div class="caja">
        <button type="button" class="cat-chip" id="catChip" aria-label="Categoría"></button>
        <input id="entrada" enterkeyhint="done" autocapitalize="sentences" autocorrect="on" spellcheck="false"
               placeholder="Añadir… (ej. 2 leche)" aria-label="Añadir a la lista">
        <button type="submit" class="enviar" id="enviar" aria-label="Añadir">${ICO.enviar}</button>
      </div>
    </form>
  </div>`;
  app.querySelectorAll("[data-vista]").forEach((b) => b.onclick = () => { S.vista = b.dataset.vista; pintar(); app.querySelector(".contenido").scrollTo({ top: 0 }); });
  $("#yo").onclick = hojaCuenta;
  montarCompositor();
}

// ------------------------------------------------------------------ compositor (añadir)
let catManual = null;
function montarCompositor() {
  const inp = $("#entrada"), form = $("#compositor"), chip = $("#catChip");
  const refrescar = () => {
    const t = inp.value.trim();
    form.classList.toggle("escribiendo", !!t);
    const { nombre } = interpretar(t);
    const cat = CAT[catManual || detectarCategoria(nombre, aprendido().cats)];
    chip.innerHTML = t ? `<span>${cat.icono}</span>` : ICO.plus;
    chip.classList.toggle("activo", !!t);
    pintarSugerencias();
  };
  inp.addEventListener("input", () => { if (!inp.value.trim()) catManual = null; refrescar(); });
  inp.addEventListener("focus", () => { form.classList.add("foco"); pintarSugerencias(); });
  inp.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== inp) { form.classList.remove("foco"); pintarSugerencias(); } }, 150));
  chip.onclick = () => {
    if (!inp.value.trim()) { inp.focus(); return; }
    elegirCategoria(catManual || detectarCategoria(interpretar(inp.value).nombre, aprendido().cats), (c) => { catManual = c; refrescar(); inp.focus(); });
  };
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const t = inp.value.trim();
    if (!t) return;
    anadirTexto(t, catManual);
    inp.value = ""; catManual = null; refrescar();
    inp.focus();                               // el teclado sigue abierto para añadir otra
  };
  refrescar();
}

function anadirTexto(texto, categoria = null, cantidadFija = null) {
  const { nombre, cantidad } = interpretar(texto);
  if (!nombre) return;
  const n = normalizar(nombre);
  const ya = S.articulos.find((a) => normalizar(a.nombre) === n);
  if (ya && ya.estado !== "comprado") {
    S.resaltar = ya.id; pintar();
    toast(`<b>${esc(ya.nombre)}</b> ya está en la lista`);
    return;
  }
  if (ya && ya.estado === "comprado") { D.alternar(ya); toast(`<b>${esc(ya.nombre)}</b> vuelve a la lista`); return; }
  const cat = categoria || detectarCategoria(nombre, aprendido().cats);
  D.anadir({ nombre, cantidad: cantidadFija ?? cantidad, categoria: cat });
  if (S.vista !== "lista") { S.vista = "lista"; pintar(); }
}

function pintarSugerencias() {
  const cont = $("#sugs"); if (!cont) return;
  const inp = $("#entrada"); const t = inp.value.trim();
  const foco = document.activeElement === inp || $("#compositor").classList.contains("foco");
  let items = [], titulo = "";
  if (t) items = sugerencias(t);
  else if (foco) { items = frecuentes(); titulo = items.length ? "Lo de siempre" : ""; }
  cont.innerHTML = items.length ? `${titulo ? `<span class="sug-tit">${titulo}</span>` : ""}${items.map((s, i) => `
    <button type="button" class="sug ${s.yaEsta ? "ya" : ""}" data-i="${i}">
      <span class="sug-ico">${CAT[s.categoria || "otros"]?.icono || "🛒"}</span>${esc(s.nombre)}${s.cantidad ? `<small>${esc(s.cantidad)}</small>` : ""}
    </button>`).join("")}` : "";
  cont.classList.toggle("visible", items.length > 0);
  cont.querySelectorAll(".sug").forEach((b) => {
    b.onpointerdown = (e) => e.preventDefault();          // no cerrar el teclado
    b.onclick = () => {
      const s = items[+b.dataset.i];
      const { cantidad } = interpretar(t);
      anadirTexto(s.nombre, s.categoria, cantidad || s.cantidad || "");
      inp.value = ""; catManual = null; inp.dispatchEvent(new Event("input"));
      inp.focus();
    };
  });
}

// ------------------------------------------------------------------ pintar
function pintar() {
  if (!$(".shell")) return;
  const pend = S.articulos.filter((a) => a.estado !== "comprado");
  const comp = S.articulos.filter((a) => a.estado === "comprado");
  $("#resumen").innerHTML = !S.cargado ? "Cargando…" : pend.length
    ? `<b>${pend.length}</b> por comprar${comp.length ? ` · <b>${comp.length}</b> en el carro` : ""}`
    : comp.length ? `Todo en el carro` : "Nada pendiente";
  $("#red").classList.toggle("on", S.sinConexion);
  app.querySelectorAll("[data-vista]").forEach((b) => b.setAttribute("aria-selected", b.dataset.vista === S.vista));
  $(".segmento").dataset.sel = S.vista;
  $(".shell").dataset.vista = S.vista;
  const cont = $("#contenido");
  if (S.vista === "lista" || S.pantalla) cont.innerHTML = htmlLista(pend, comp);
  else cont.innerHTML = htmlHistorial();
  if (S.pantalla) $("#lateral").innerHTML = htmlLateral(pend, htmlBarraCarro(comp, S.articulos.length));
  else $("#carro").innerHTML = S.vista === "lista" ? htmlBarraCarro(comp, S.articulos.length) : "";
  $(".shell").classList.toggle("con-carro", !!comp.length && S.vista === "lista");
  enlazar(cont);
  enlazar(S.pantalla ? $("#lateral") : $("#carro"));
  if (S.resaltar) {
    const el = cont.querySelector(`[data-id="${S.resaltar}"]`);
    if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.add("resaltado"); }
    S.resaltar = null;
  }
  for (const a of S.articulos) S.vistos.add(a.id);
}

function htmlFila(a) {
  const c = CAT[a.categoria] || CAT.otros;
  const nuevo = S.cargado && S.vistos.size && !S.vistos.has(a.id);
  const autor = a.creadoPor ? { color: colorNombre(a.creadoPor) } : null;
  const meta = a.estado === "comprado"
    ? `${esc(a.compradoPor || "")} lo cogió · ${hace(a.compradoEn)}`
    : `${esc(a.creadoPor || "")} · ${hace(a.creadoEn)}`;
  return `
  <li class="fila ${a.estado === "comprado" ? "hecha" : ""} ${nuevo ? "nueva" : ""}" data-id="${a.id}" style="--tono:${c.tono}">
    <div class="fila-fondo"><span>${ICO.basura} Eliminar</span></div>
    <div class="fila-cont">
      <button class="marca" data-alternar aria-label="${a.estado === "comprado" ? "Desmarcar" : "Marcar como comprado"}">${ICO.check}</button>
      <div class="fila-txt" data-editar>
        <div class="fila-l1"><span class="nombre">${esc(a.nombre)}</span>${a.cantidad ? `<span class="cant">${esc(a.cantidad)}</span>` : ""}</div>
        ${a.nota ? `<div class="nota">${esc(a.nota)}</div>` : ""}
        <div class="autor"${autor ? ` style="--c:${autor.color}"` : ""}>${meta}</div>
      </div>
    </div>
  </li>`;
}

function htmlLista(pend, comp) {
  if (!S.cargado) return `<div class="vacio"><div class="girando"></div></div>`;
  // Lo marcado se queda en su sitio (tachado, al final de su grupo) hasta «Finalizar compra»
  const grupos = {};
  for (const a of S.articulos) (grupos[a.categoria in CAT ? a.categoria : "otros"] ||= []).push(a);
  const orden = Object.keys(grupos).sort((a, b) => CAT[a].orden - CAT[b].orden);
  let h = "";
  const bloques = [];                       // [html, peso] para repartir en columnas (modo pantalla)
  if (!S.articulos.length) {
    h += `<div class="vacio">
      <div class="vacio-ico">${ICO.bolsa}</div>
      <h2>La lista está vacía</h2>
      <p class="mute">Escribe abajo lo que falte en casa.</p>
    </div>`;
  } else if (!pend.length && !S.pantalla) {
    h += `<div class="todo-listo">${ICO.check}<div><b>¡Lo tenéis todo!</b><span>Pulsa «Finalizar compra» cuando acabéis.</span></div></div>`;
  }
  for (const k of orden) {
    const c = CAT[k];
    const items = grupos[k].sort((a, b) => ((a.estado === "comprado") - (b.estado === "comprado")) || (a.creadoEn || 0) - (b.creadoEn || 0));
    const quedan = items.filter((a) => a.estado !== "comprado").length;
    bloques.push([`<section class="grupo ${quedan ? "" : "completo"}" style="--tono:${c.tono}">
      <h3 class="grupo-tit"><span class="grupo-ico">${c.icono}</span>${c.nombre}
        <span class="grupo-n">${quedan ? quedan : ICO.check}</span></h3>
      <ul class="filas">${items.map(htmlFila).join("")}</ul>
    </section>`, items.length + 1.2 + items.filter((x) => x.nota).length * 0.4]);
  }
  if (S.pantalla && bloques.length) {
    // reparte las categorías en columnas equilibradas (como un tablón)
    const n = Math.max(1, Math.min(bloques.length, Math.floor(($("#contenido")?.clientWidth || 600) / 250)));
    const cols = Array.from({ length: n }, () => ({ h: "", p: 0 }));
    for (const [html, peso] of bloques) { const c = cols.reduce((a, b) => (b.p < a.p ? b : a)); c.h += html; c.p += peso; }
    return h + cols.map((c) => `<div class="columna">${c.h}<div class="relleno"></div></div>`).join("");
  }
  return h + bloques.map((b) => b[0]).join("") + `<div class="relleno"></div>`;
}

// Barra «en el carro» con el botón de finalizar (aparece al marcar algo)
function htmlBarraCarro(comp, total) {
  if (!comp.length) return "";
  const pct = Math.round((comp.length / Math.max(1, total)) * 100);
  return `<div class="barra-carro">
    <div class="bc-info">
      <span class="bc-ico">${ICO.carro}</span>
      <div><b>${comp.length} de ${total}</b><span>en el carro</span></div>
    </div>
    <div class="bc-progreso"><i style="width:${pct}%"></i></div>
    <button class="bc-fin" data-terminar>Finalizar compra</button>
  </div>`;
}

const TIPOS = {
  "añadido":    { verbo: "añadió",      clase: "t-add",  ico: ICO.plus },
  "comprado":   { verbo: "compró",      clase: "t-ok",   ico: ICO.check },
  "desmarcado": { verbo: "devolvió a la lista", clase: "t-undo", ico: ICO.deshacer },
  "eliminado":  { verbo: "quitó",       clase: "t-del",  ico: ICO.basura },
  "editado":    { verbo: "cambió",      clase: "t-edit", ico: ICO.lapiz },
  "restaurado": { verbo: "recuperó",    clase: "t-undo", ico: ICO.deshacer },
  "compra":     { verbo: "finalizó la compra:", clase: "t-buy", ico: ICO.bolsa },
};
const FILTROS = [["todo", "Todo"], ["añadido", "Añadidos"], ["comprado", "Comprados"], ["eliminado", "Quitados"]];

function htmlHistorial() {
  if (!S.cargado) return `<div class="vacio"><div class="girando"></div></div>`;
  const personas = [...new Set(S.historial.map((e) => e.quien).filter(Boolean))];
  const f = S.filtroHist;
  const lista = S.historial.filter((e) => f === "todo" ? true
    : f.startsWith("@") ? e.quien === f.slice(1)
    : f === "comprado" ? (e.tipo === "comprado" || e.tipo === "compra")
    : e.tipo === f);
  let h = `<div class="filtros">${FILTROS.map(([k, t]) => `<button class="filtro ${f === k ? "on" : ""}" data-filtro="${k}">${t}</button>`).join("")}
    ${personas.map((p) => `<button class="filtro ${f === "@" + p ? "on" : ""}" data-filtro="@${esc(p)}">${avatar(p, colorNombre(p), "xs")}${esc(p)}</button>`).join("")}
  </div>`;
  if (!lista.length) return h + `<div class="vacio"><div class="vacio-ico">${ICO.reloj}</div><h2>Sin movimientos</h2><p class="mute">Aquí verás quién añade, compra o quita cosas.</p></div>`;
  let dia = "";
  h += `<ol class="hist">`;
  for (const e of lista) {
    const d = etiquetaDia(e.cuando || Date.now());
    if (d !== dia) { dia = d; h += `<li class="hist-dia">${d}</li>`; }
    const t = TIPOS[e.tipo] || { verbo: e.tipo, clase: "", ico: ICO.reloj };
    const u = { color: colorNombre(e.quien) };
    const c = CAT[e.categoria] || null;
    const reAnadir = (e.tipo === "eliminado" || e.tipo === "comprado") && !S.articulos.some((a) => normalizar(a.nombre) === normalizar(e.articulo));
    h += `<li class="ev ${t.clase}">
      <span class="ev-ico">${t.ico}</span>
      <div class="ev-txt">
        <p><span class="ev-quien" style="--c:${u?.color || "#8a8f98"}">${esc(e.quien || "?")}</span> ${t.verbo}
          ${e.tipo === "compra" ? `<b>${esc(e.articulo)}</b>` : `<b>${c ? `<span class="ev-cat">${c.icono}</span>` : ""}${esc(e.articulo)}</b>${e.cantidad ? ` <span class="cant">${esc(e.cantidad)}</span>` : ""}`}</p>
        ${e.detalle ? `<p class="ev-det">${esc(e.detalle)}</p>` : ""}
        ${e.articulos?.length ? `<p class="ev-det">${e.articulos.map(esc).join(" · ")}</p>` : ""}
      </div>
      <div class="ev-der">
        <time>${fmtHora(e.cuando || Date.now())}</time>
        ${reAnadir ? `<button class="ev-mas" data-readd="${esc(e.articulo)}" data-cat="${esc(e.categoria || "")}" data-cant="${esc(e.cantidad || "")}" aria-label="Añadir otra vez">${ICO.plus}</button>` : ""}
      </div>
    </li>`;
  }
  return h + `</ol><div class="relleno"></div>`;
}

function htmlLateral(pend, barra = "") {
  const ult = S.historial.slice(0, 9);
  const ahora = new Date();
  return `
    <div class="lat-reloj">${ahora.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}
      <small>${(t => t[0].toUpperCase() + t.slice(1))(ahora.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }))}</small></div>
    <div class="lat-num"><b>${pend.length}</b><span>${pend.length === 1 ? "cosa por comprar" : "cosas por comprar"}</span></div>
    ${barra}
    <h3 class="lat-tit">Últimos movimientos</h3>
    <ol class="lat-ev">${ult.map((e) => {
      const t = TIPOS[e.tipo] || { verbo: e.tipo, clase: "" };
      const u = { color: colorNombre(e.quien) };
      return `<li class="${t.clase}"><span class="ev-ico">${t.ico || ""}</span><p><span class="ev-quien" style="--c:${u?.color || "#8a8f98"}">${esc(e.quien)}</span> ${t.verbo} <b>${esc(e.articulo)}</b><time>${hace(e.cuando)}</time></p></li>`;
    }).join("")}</ol>`;
}

// ------------------------------------------------------------------ interacción
function articulo(id) { return S.articulos.find((a) => a.id === id); }

function enlazar(cont) {
  if (!cont) return;
  cont.querySelectorAll(".fila").forEach((li) => {
    const a = articulo(li.dataset.id); if (!a) return;
    li.querySelector("[data-alternar]").onclick = () => {
      const marcar = a.estado !== "comprado";
      li.classList.add(marcar ? "marcando" : "desmarcando");
      setTimeout(() => {
        D.alternar(a);
        if (marcar) toast(`<b>${esc(a.nombre)}</b> al carro`, "Deshacer", () => {
          const ahora = articulo(a.id); if (ahora && ahora.estado === "comprado") D.alternar(ahora);
        });
      }, marcar ? 280 : 60);
    };
    li.querySelector("[data-editar]").onclick = () => hojaEditar(a);
    deslizar(li, () => borrarConDeshacer(a));
  });
  cont.querySelector("[data-terminar]")?.addEventListener("click", terminar);
  cont.querySelectorAll("[data-filtro]").forEach((b) => b.onclick = () => { S.filtroHist = b.dataset.filtro; pintar(); });
  cont.querySelectorAll("[data-readd]").forEach((b) => b.onclick = () => {
    anadirTexto(b.dataset.readd, b.dataset.cat || null, b.dataset.cant || "");
    toast(`<b>${esc(b.dataset.readd)}</b> añadido otra vez`);
  });
}

// deslizar a la izquierda para eliminar
function deslizar(li, alBorrar) {
  const c = li.querySelector(".fila-cont");
  let x0 = 0, y0 = 0, dx = 0, modo = null, id = null;
  c.addEventListener("pointerdown", (e) => {
    if (e.target.closest("[data-alternar]")) return;
    x0 = e.clientX; y0 = e.clientY; dx = 0; modo = null; id = e.pointerId;
  });
  c.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!modo) { if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my) * 1.2) { modo = "h"; c.setPointerCapture(id); li.classList.add("arrastrando"); } else if (Math.abs(my) > 8) modo = "v"; }
    if (modo === "h") { dx = Math.min(0, mx); c.style.transform = `translateX(${dx}px)`; li.classList.toggle("listo", dx < -li.offsetWidth * 0.35); }
  });
  const fin = (e) => {
    if (e.pointerId !== id) return; id = null;
    li.classList.remove("arrastrando");
    if (modo === "h") {
      const quitar = dx < -li.offsetWidth * 0.35;
      c.style.transition = "transform .22s ease";
      c.style.transform = quitar ? "translateX(-110%)" : "";
      setTimeout(() => { c.style.transition = ""; if (quitar) { li.classList.add("colapsar"); setTimeout(alBorrar, 180); } }, 220);
      const bloquear = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      c.addEventListener("click", bloquear, { capture: true, once: true });
      setTimeout(() => c.removeEventListener("click", bloquear, { capture: true }), 50);
    }
    modo = null;
  };
  c.addEventListener("pointerup", fin);
  c.addEventListener("pointercancel", fin);
}

function borrarConDeshacer(a) {
  const copia = { ...a };
  D.eliminar(a);
  toast(`<b>${esc(a.nombre)}</b> quitado`, "Deshacer", () => D.restaurar(copia));
}

function terminar() {
  const comp = S.articulos.filter((a) => a.estado === "comprado");
  const pend = S.articulos.filter((a) => a.estado !== "comprado");
  hoja(`
    <div class="hoja-ico verde">${ICO.bolsa}</div>
    <h2>¿Finalizar la compra?</h2>
    <p class="mute">Se quitarán de la lista las <b>${comp.length}</b> cosas marcadas y quedará guardado en el historial.
      ${pend.length ? `<br>Las <b>${pend.length}</b> sin marcar se quedan en la lista para la próxima.` : ""}</p>
    <div class="hoja-botones">
      <button class="btn" data-cerrar>Ahora no</button>
      <button class="btn primario" id="ok">Finalizar</button>
    </div>`, (h) => {
    $("#ok", h).onclick = () => { D.terminarCompra(comp); cerrarHoja(); S.carroAbierto = false; toast("Compra finalizada 🎉"); };
  });
}

// ------------------------------------------------------------------ hojas (ventanas desde abajo)
function hoja(html, alAbrir) {
  const r = $("#sheet");
  r.innerHTML = `<div class="velo" data-cerrar></div><div class="hoja" role="dialog" aria-modal="true"><div class="asa"></div>${html}</div>`;
  requestAnimationFrame(() => r.classList.add("abierta"));
  r.querySelectorAll("[data-cerrar]").forEach((b) => b.onclick = cerrarHoja);
  alAbrir?.(r);
}
function cerrarHoja() { const r = $("#sheet"); r.classList.remove("abierta"); setTimeout(() => { if (!r.classList.contains("abierta")) r.innerHTML = ""; }, 260); }

function selectorCategorias(actual) {
  return `<div class="cats">${CATEGORIAS.map((c) => `
    <button type="button" class="cat ${c.id === actual ? "on" : ""}" data-cat="${c.id}" style="--tono:${c.tono}">
      <span>${c.icono}</span>${c.nombre}</button>`).join("")}</div>`;
}
function elegirCategoria(actual, alElegir) {
  hoja(`<h2>Categoría</h2>${selectorCategorias(actual)}`, (h) => {
    h.querySelectorAll("[data-cat]").forEach((b) => b.onclick = () => { cerrarHoja(); alElegir(b.dataset.cat); });
  });
}

function hojaEditar(a) {
  let cat = a.categoria in CAT ? a.categoria : "otros";
  const evs = S.historial.filter((e) => e.articuloId === a.id).slice(0, 6);
  hoja(`
    <form class="editar" id="fEd">
      <input class="ed-nombre" id="edNombre" value="${esc(a.nombre)}" aria-label="Nombre" required>
      <div class="ed-fila">
        <label>Cantidad<input id="edCant" value="${esc(a.cantidad || "")}" placeholder="—"></label>
        <label>Nota<input id="edNota" value="${esc(a.nota || "")}" placeholder="marca, tamaño…"></label>
      </div>
      <p class="eyebrow">Categoría</p>
      ${selectorCategorias(cat)}
      ${evs.length ? `<p class="eyebrow">Movimientos</p><ul class="ed-hist">${evs.map((e) => `<li><span>${esc(e.quien)} ${(TIPOS[e.tipo] || {}).verbo || e.tipo}</span><time>${hace(e.cuando)}</time></li>`).join("")}</ul>` : ""}
      <div class="hoja-botones">
        <button type="button" class="btn peligro" id="edBorrar">${ICO.basura} Quitar</button>
        <button type="submit" class="btn primario">Guardar</button>
      </div>
    </form>`, (h) => {
    h.querySelectorAll("[data-cat]").forEach((b) => b.onclick = () => { cat = b.dataset.cat; h.querySelectorAll("[data-cat]").forEach((x) => x.classList.toggle("on", x === b)); });
    $("#edBorrar", h).onclick = () => { cerrarHoja(); borrarConDeshacer(a); };
    $("#fEd", h).onsubmit = (ev) => {
      ev.preventDefault();
      const cambios = {};
      const n = $("#edNombre", h).value.trim(), q = $("#edCant", h).value.trim(), no = $("#edNota", h).value.trim();
      if (n && n !== a.nombre) cambios.nombre = n;
      if (q !== (a.cantidad || "")) cambios.cantidad = q;
      if (no !== (a.nota || "")) cambios.nota = no;
      if (cat !== a.categoria) cambios.categoria = cat;
      if (Object.keys(cambios).length) D.editar(a, cambios);
      cerrarHoja();
    };
  });
}

function hojaCuenta() {
  const u = S.usuario;
  hoja(`
    <div class="cuenta">${avatar(u.nombre, u.color, "xl")}<div><h2>${esc(u.nombre)}</h2><p class="mute">Lo que añadas llevará tu nombre.</p></div></div>
    <div class="menu">
      ${S.pantalla
        ? `<a class="menu-item" href="${location.pathname}${location.search}#">${ICO.lista}<span>Vista de móvil</span>${ICO.flecha}</a>`
        : `<a class="menu-item" href="${location.pathname}${location.search}#pantalla">${ICO.pantalla}<span>Modo pantalla (tablet / kiosko)</span>${ICO.flecha}</a>`}
      <button class="menu-item peligro" id="salir">${ICO.salir}<span>Cerrar sesión</span></button>
    </div>
    ${D.DEMO ? `<p class="mute pequeno">Modo de prueba: los datos solo están en este navegador.</p>` : ""}`, (h) => {
    $("#salir", h).onclick = async () => { cerrarHoja(); await D.salir(); };
    h.querySelectorAll("a.menu-item").forEach((x) => x.addEventListener("click", () => setTimeout(() => location.reload(), 30)));
  });
}

// ------------------------------------------------------------------ avisos
let tToast;
function toast(html, accion, alPulsar) {
  const t = $("#toast");
  t.innerHTML = `<span>${html}</span>${accion ? `<button>${ICO.deshacer}${accion}</button>` : ""}`;
  t.classList.add("on");
  if (accion) t.querySelector("button").onclick = () => { alPulsar(); t.classList.remove("on"); };
  clearTimeout(tToast); tToast = setTimeout(() => t.classList.remove("on"), accion ? 5000 : 2400);
}
addEventListener("error-datos", (e) => {
  const c = e.detail?.code || "";
  toast(/permission/.test(c) ? "Sin permiso para guardar (reglas de Firestore)" : "No se pudo guardar el cambio");
  console.error(e.detail);
});
// iPhone: el teclado tapa lo que está pegado abajo (la app instalada no se encoge al abrirlo).
// Con visualViewport sabemos cuánto ocupa el teclado y subimos la barra de escribir justo encima.
function ajustarTeclado() {
  const vv = window.visualViewport;
  if (!vv) return;
  const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
  document.documentElement.style.setProperty("--kb", kb + "px");
  document.documentElement.classList.toggle("teclado", kb > 80);
}
if (window.visualViewport) {
  visualViewport.addEventListener("resize", ajustarTeclado);
  visualViewport.addEventListener("scroll", ajustarTeclado);
}
document.addEventListener("focusin", () => setTimeout(ajustarTeclado, 60));
document.addEventListener("focusout", () => setTimeout(ajustarTeclado, 120));

addEventListener("online", () => { S.sinConexion = false; pintar(); });
addEventListener("offline", () => { S.sinConexion = true; pintar(); });

// ------------------------------------------------------------------ arranque
async function arrancar() {
  const params = leerRuta();
  addEventListener("hashchange", () => location.reload());
  if (!D.configurado()) { vistaSinConfig(); return; }
  await D.iniciar();
  let intentoAuto = !!(params.u && params.k);
  D.alCambiarSesion(async (u) => {
    desuscribir.forEach((f) => f()); desuscribir = [];
    S.usuario = u;
    if (!u) {
      if (intentoAuto) {                      // autologin del kiosko: #pantalla;u=servidor;k=clave
        intentoAuto = false;
        history.replaceState(null, "", location.pathname + location.search + "#pantalla" + (params.z ? ";z=" + params.z : ""));
        try { await D.entrar(params.u, params.k); return; } catch (e) { vistaLogin(mensajeError(e), params.u); return; }
      }
      vistaLogin(); return;
    }
    if (params.k) history.replaceState(null, "", location.pathname + location.search + (S.pantalla ? "#pantalla" + (params.z ? ";z=" + params.z : "") : ""));
    S.cargado = false; S.vistos = new Set();
    montar(); pintar();
    const alError = (e) => { console.error(e); toast(/permission/.test(e?.code || "") ? "Sin permiso para leer: revisa las reglas de Firestore" : "Error al leer la lista"); };
    desuscribir.push(D.suscribirArticulos((lista) => { S.articulos = lista; S.cargado = true; pintar(); }, alError));
    desuscribir.push(D.suscribirHistorial((lista) => { S.historial = lista; pintar(); }, alError));
  });
  setInterval(() => { if (S.usuario && !$("#sheet").classList.contains("abierta") && !document.querySelector(".arrastrando")) pintar(); }, 30000);
}
arrancar();

// Service worker (funciona sin conexión y como app instalada)
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
