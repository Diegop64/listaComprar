// Categorías (en el orden típico de un recorrido por el súper) y detección automática por palabras.

export const CATEGORIAS = [
  { id: "fruta",     nombre: "Fruta y verdura",   icono: "🥬", tono: "#5bbf6a" },
  { id: "panaderia", nombre: "Panadería",          icono: "🥖", tono: "#d9a05b" },
  { id: "carne",     nombre: "Carne y pescado",    icono: "🥩", tono: "#e06c5a" },
  { id: "lacteos",   nombre: "Lácteos y huevos",   icono: "🥛", tono: "#8fb8e8" },
  { id: "despensa",  nombre: "Despensa",           icono: "🥫", tono: "#d98c4a" },
  { id: "desayuno",  nombre: "Desayuno y dulces",  icono: "🍪", tono: "#c58a63" },
  { id: "congelados",nombre: "Congelados",         icono: "🧊", tono: "#6fc4d6" },
  { id: "bebidas",   nombre: "Bebidas",            icono: "🧃", tono: "#e3b341" },
  { id: "limpieza",  nombre: "Limpieza y hogar",   icono: "🧽", tono: "#8f8ce0" },
  { id: "higiene",   nombre: "Higiene",            icono: "🧴", tono: "#c98fd6" },
  { id: "otros",     nombre: "Otros",              icono: "🛒", tono: "#9aa0a6" },
];

export const CAT = Object.fromEntries(CATEGORIAS.map((c, i) => [c.id, { ...c, orden: i }]));

const PALABRAS = {
  fruta: "manzana pera platano banana naranja mandarina limon lima uva fresa fresas melon sandia kiwi pina mango aguacate tomate tomates lechuga cebolla cebolleta ajo ajos patata patatas zanahoria pimiento pepino calabacin berenjena brocoli coliflor espinaca espinacas champinon champinones setas puerro apio rucula canonigos fruta verdura perejil cilantro albahaca jengibre melocoton nectarina ciruela cereza cerezas arandanos frambuesa granada higos boniato calabaza judias alcachofa esparrago esparragos remolacha maiz ensalada hierbabuena",
  panaderia: "pan baguette barra chapata pan de molde molde tostadas picos colines regañas croissant croissants bolleria magdalenas tortillas wraps pita",
  carne: "pollo pechuga pechugas muslos alitas ternera cerdo lomo solomillo costillas chuleta chuletas carne picada hamburguesa hamburguesas salchichas chorizo jamon york pavo bacon panceta fiambre embutido salami fuet lomo pescado salmon merluza bacalao atun fresco gambas langostinos mejillones calamar calamares sepia dorada lubina boquerones sardinas pulpo sushi",
  lacteos: "leche yogur yogures queso quesos mantequilla nata huevos huevo kefir requeson mozzarella burrata parmesano batido cuajada natillas flan margarina",
  despensa: "arroz pasta macarrones espaguetis spaghetti fideos lentejas garbanzos alubias harina azucar sal aceite vinagre tomate frito atun lata latas conserva conservas especias pimienta oregano comino caldo pastillas salsa mayonesa ketchup mostaza soja legumbres quinoa cuscus pan rallado levadura maicena aceitunas pepinillos tomate triturado pure",
  desayuno: "cafe capsulas te infusion cola cao colacao cacao cereales avena galletas mermelada miel chocolate nutella crema cacahuete magdalenas bizcocho turron golosinas chuches snacks patatas fritas frutos secos almendras nueces pipas palomitas barritas",
  congelados: "helado helados congelado congelados pizza croquetas nuggets guisantes hielo varitas empanadillas lasana",
  bebidas: "agua cerveza cervezas vino refresco refrescos coca-cola cocacola fanta zumo zumos tonica gaseosa aquarius nestea red bull bebida isotonica sidra cava ron ginebra whisky leche de avena bebida vegetal",
  limpieza: "lejia detergente suavizante friegasuelos lavavajillas pastillas lavavajillas fairy estropajo bayetas bayeta papel de cocina rollo cocina servilletas bolsas basura papel aluminio film papel horno limpiacristales amoniaco desengrasante ambientador pilas bombilla velas insecticida guantes",
  higiene: "papel higienico champu gel jabon desodorante pasta de dientes dentifrico cepillo cepillo de dientes enjuague colutorio compresas tampones cuchillas espuma afeitar crema hidratante protector solar algodon bastoncillos toallitas panales maquinillas colonia cortaunas tiritas ibuprofeno paracetamol",
};

export function normalizar(t) {
  return (t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

// Índice: frase normalizada -> categoría. Las frases de varias palabras ganan a las sueltas.
const INDICE = [];
for (const [cat, txt] of Object.entries(PALABRAS)) {
  // separa por espacios pero mantiene frases conocidas de 2-3 palabras
  const frases = txt.match(/(papel de cocina|papel higienico|pasta de dientes|cepillo de dientes|bolsas basura|papel aluminio|papel horno|pan de molde|pan rallado|carne picada|tomate frito|tomate triturado|frutos secos|leche de avena|bebida vegetal|crema cacahuete|espuma afeitar|protector solar|pastillas lavavajillas|rollo cocina|patatas fritas|red bull|jamon york)|[^\s]+/g);
  for (const f of frases) INDICE.push([f, cat]);
}
INDICE.sort((a, b) => b[0].length - a[0].length);

export function detectarCategoria(nombre, aprendidas = {}) {
  const n = normalizar(nombre);
  if (!n) return "otros";
  if (aprendidas[n]) return aprendidas[n];          // lo que ya usasteis otras veces manda
  for (const [frase, cat] of INDICE) {
    const re = new RegExp(`(^|\\s)${frase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(es|s)?(\\s|$)`);
    if (re.test(n)) return cat;
  }
  return "otros";
}

// "2 leches", "leche x2", "500 g de carne", "3kg patatas" -> { nombre, cantidad }
export function interpretar(texto) {
  let t = (texto || "").trim().replace(/\s+/g, " ");
  let cantidad = "";
  let m = t.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|gr|l|ml|cl|uds?|unidades|paquetes?|latas?|botes?|bolsas?|docenas?)?\s+(?:de\s+)?(.+)$/i);
  if (m) {
    cantidad = m[2] ? `${m[1]} ${m[2].toLowerCase()}` : m[1];
    t = m[3];
  } else if ((m = t.match(/^(.+?)\s*[x×]\s*(\d+)$/i))) {
    cantidad = m[2]; t = m[1];
  } else if ((m = t.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(kg|g|gr|l|ml|uds?)$/i))) {
    cantidad = `${m[2]} ${m[3].toLowerCase()}`; t = m[1];
  }
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return { nombre: t, cantidad };
}
