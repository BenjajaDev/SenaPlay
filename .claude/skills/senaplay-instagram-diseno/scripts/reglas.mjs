// @ts-check
// Reglas de diseño de las piezas de Instagram de SeñaPlay como funciones puras.
// pieza.mjs mide la pieza en el navegador y delega aquí todas las decisiones,
// así las reglas se prueban sin navegador (reglas.test.mjs).

/** @typedef {'post' | 'cuadrado' | 'story'} Formato */
/** @typedef {'claro' | 'oscuro'} VarianteLogo */
/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Caja */
/** @typedef {{ r: number, g: number, b: number }} Rgb */
/** @typedef {{ nivel: 'error' | 'aviso', regla: string, detalle: string }} Hallazgo */

export const PALETA = Object.freeze({
  moradoInicio: '#8F1EAE',
  moradoFin: '#D032FC',
  amarilloInicio: '#FFBC10',
  amarilloFin: '#FFCF55',
  oscuro: '#140A1A',
  blanco: '#FFFFFF',
});

// Neutros permitidos solo para texto. Salen de los tokens de la app
// (textPrimary/textSecondary del tema oscuro y textPrimary del claro).
export const NEUTROS_TEXTO = Object.freeze({
  tintaClara: '#F4F0FF',
  tintaSuave: '#D2C9E4',
  tintaOscura: '#2B1733',
});

/** @type {ReadonlySet<string>} */
const COLORES_PERMITIDOS = new Set([...Object.values(PALETA), ...Object.values(NEUTROS_TEXTO)]);
/** @type {ReadonlySet<string>} */
const COLORES_SOLO_TEXTO = new Set(Object.values(NEUTROS_TEXTO));

// Fondos sobre los que va el logo con texto amarillo; en el resto, el morado.
const FONDOS_LOGO_OSCURO = [PALETA.oscuro, PALETA.moradoInicio, PALETA.moradoFin];
const FONDOS_LOGO_CLARO = [PALETA.blanco, PALETA.amarilloInicio, PALETA.amarilloFin];

export const FORMATOS = Object.freeze({
  post: { ancho: 1080, alto: 1350, franjaInterfaz: 0 },
  cuadrado: { ancho: 1080, alto: 1080, franjaInterfaz: 0 },
  story: { ancho: 1080, alto: 1920, franjaInterfaz: 0.14 },
});

export const MARGEN_RELATIVO = 0.06;
export const LOGO_ANCHO_MIN = 0.12;
export const LOGO_ANCHO_MAX = 0.16;
export const TEXTO_MIN_PX = 40;
export const PALABRAS_MAX = 20;
export const COPY_PALABRAS_MAX = 150;
export const TOLERANCIA_PX = 2;

// En un lienzo de 1080 px que el teléfono muestra a ~390 px CSS (factor 0,36),
// el «texto grande» de WCAG (24 px, o 18,66 px en negrita) equivale a 67 px y
// 52 px en negrita.
const GRANDE_NEGRITA_PX = 52;
const GRANDE_REGULAR_PX = 67;

/** @param {string} valor @returns {valor is Formato} */
export function esFormato(valor) {
  return Object.prototype.hasOwnProperty.call(FORMATOS, valor);
}

/**
 * Zona que se ve siempre: recorte central 3:4 de la grilla del perfil y, en
 * stories, fuera de la franja de interfaz (14 % arriba y abajo).
 * @param {Formato} formato
 * @returns {Caja}
 */
export function zonaSegura(formato) {
  const { ancho, alto, franjaInterfaz } = FORMATOS[formato];
  const anchoGrilla = Math.min(ancho, (alto * 3) / 4);
  const altoGrilla = Math.min(alto, (ancho * 4) / 3);
  const insetX = (ancho - anchoGrilla) / 2;
  const insetY = Math.max((alto - altoGrilla) / 2, alto * franjaInterfaz);
  return { x0: insetX, y0: insetY, x1: ancho - insetX, y1: alto - insetY };
}

/**
 * Zona útil para texto y logo: la zona segura menos el margen de 6 % del ancho.
 * @param {Formato} formato
 * @returns {Caja}
 */
export function zonaUtil(formato) {
  const margen = FORMATOS[formato].ancho * MARGEN_RELATIVO;
  const zona = zonaSegura(formato);
  return { x0: zona.x0 + margen, y0: zona.y0 + margen, x1: zona.x1 - margen, y1: zona.y1 - margen };
}

/**
 * @param {Caja} interior
 * @param {Caja} exterior
 */
export function cajaDentro(interior, exterior, tolerancia = TOLERANCIA_PX) {
  return (
    interior.x0 >= exterior.x0 - tolerancia &&
    interior.y0 >= exterior.y0 - tolerancia &&
    interior.x1 <= exterior.x1 + tolerancia &&
    interior.y1 <= exterior.y1 + tolerancia
  );
}

/** @param {Caja} a @param {Caja} b */
export function cajasSeCruzan(a, b) {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/**
 * Esquina que ocupa el logo dentro de la zona útil, o null si no está en una.
 * @param {Caja} logo
 * @param {Formato} formato
 * @returns {'superior-izquierda' | 'superior-derecha' | 'inferior-izquierda' | 'inferior-derecha' | null}
 */
export function esquinaDelLogo(logo, formato) {
  const util = zonaUtil(formato);
  const cerca = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) <= TOLERANCIA_PX;
  const izquierda = cerca(logo.x0, util.x0);
  const derecha = cerca(logo.x1, util.x1);
  const arriba = cerca(logo.y0, util.y0);
  const abajo = cerca(logo.y1, util.y1);
  if (arriba && izquierda) return 'superior-izquierda';
  if (arriba && derecha) return 'superior-derecha';
  if (abajo && izquierda) return 'inferior-izquierda';
  if (abajo && derecha) return 'inferior-derecha';
  return null;
}

/**
 * La caja del logo debe tener la proporción del SVG oficial; si no, el logo
 * queda más chico que su caja y despegado de la esquina.
 * @param {Caja} logo
 * @param {number} proporcionOficial alto / ancho del viewBox del SVG oficial
 */
export function proporcionLogoValida(logo, proporcionOficial) {
  const proporcion = (logo.y1 - logo.y0) / (logo.x1 - logo.x0);
  return Math.abs(proporcion - proporcionOficial) / proporcionOficial <= 0.02;
}

/** @param {number} anchoLogo @param {Formato} formato */
export function anchoLogoValido(anchoLogo, formato) {
  const proporcion = anchoLogo / FORMATOS[formato].ancho;
  return proporcion >= LOGO_ANCHO_MIN - 0.001 && proporcion <= LOGO_ANCHO_MAX + 0.001;
}

/**
 * Normaliza un color CSS a #RRGGBB. Devuelve null para «sin color»
 * (none, transparent, url(...)) y undefined si no se reconoce.
 * @param {string} valor
 * @returns {string | null | undefined}
 */
export function normalizarColor(valor) {
  const v = valor.trim().toLowerCase();
  if (v === '' || v === 'none' || v === 'transparent' || v.startsWith('url(')) return null;
  if (v === 'white') return '#FFFFFF';
  if (v === 'black') return '#000000';
  const corto = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (corto) return `#${corto[1]}${corto[1]}${corto[2]}${corto[2]}${corto[3]}${corto[3]}`.toUpperCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v.toUpperCase();
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(v);
  if (rgb) {
    if (rgb[4] !== undefined && parseFloat(rgb[4]) === 0) return null;
    return rgbAHex({ r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) });
  }
  return undefined;
}

/** @param {Rgb} c */
export function rgbAHex({ r, g, b }) {
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** @param {string} hex @returns {Rgb} */
export function hexARgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/**
 * @param {string} hex color #RRGGBB
 * @param {'texto' | 'grafico'} uso
 */
export function colorPermitido(hex, uso) {
  if (!COLORES_PERMITIDOS.has(hex)) return false;
  return uso === 'texto' || !COLORES_SOLO_TEXTO.has(hex);
}

/** @param {Rgb} c */
function luminancia({ r, g, b }) {
  const canal = (/** @type {number} */ v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

/** @param {Rgb} a @param {Rgb} b */
export function contraste(a, b) {
  const la = luminancia(a);
  const lb = luminancia(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** @param {number} tamanoPx @param {number} peso */
export function esTextoGrande(tamanoPx, peso) {
  return tamanoPx >= GRANDE_REGULAR_PX || (peso >= 700 && tamanoPx >= GRANDE_NEGRITA_PX);
}

/** @param {number} tamanoPx @param {number} peso */
export function contrasteRequerido(tamanoPx, peso) {
  return esTextoGrande(tamanoPx, peso) ? 3 : 4.5;
}

/**
 * Peor contraste entre los colores del texto y los píxeles de fondo bajo él.
 * @param {string[]} coloresTexto
 * @param {Rgb[]} fondo
 */
export function peorContraste(coloresTexto, fondo) {
  let peor = Infinity;
  for (const hex of coloresTexto) {
    const texto = hexARgb(hex);
    for (const pixel of fondo) peor = Math.min(peor, contraste(texto, pixel));
  }
  return peor;
}

/**
 * Versión de logo que contrasta con el color medio del fondo de su esquina.
 * @param {Rgb} fondoMedio
 * @returns {VarianteLogo}
 */
export function varianteRequerida(fondoMedio) {
  const distancia = (/** @type {string} */ hex) => {
    const c = hexARgb(hex);
    return (c.r - fondoMedio.r) ** 2 + (c.g - fondoMedio.g) ** 2 + (c.b - fondoMedio.b) ** 2;
  };
  const masCercano = (/** @type {string[]} */ grupo) => Math.min(...grupo.map(distancia));
  return masCercano(FONDOS_LOGO_OSCURO) <= masCercano(FONDOS_LOGO_CLARO) ? 'oscuro' : 'claro';
}

/** @param {string} texto */
export function contarPalabras(texto) {
  return texto.split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length;
}

const PROHIBIDAS = [
  { patron: /\baprend\p{L}*/giu, motivo: 'SeñaPlay es un espacio de práctica: nunca «aprender»' },
  { patron: /\bsordo-?mud\p{L}*/giu, motivo: 'término ofensivo: di «persona sorda»' },
];

const DESACONSEJADAS = [
  { patron: /\b(?:enseñ\p{L}*|curso\p{L}*|clases?|lecci[oó]n\p{L}*)/giu, motivo: 'suena a aprendizaje formal; usa practicar, ejercitar, jugar' },
  { patron: /\b(?:traduc\p{L}*|int[eé]rpret\p{L}*)/giu, motivo: 'la app no traduce ni interpreta LSCh; describe la práctica con cámara' },
  { patron: /\b(?:fluid\p{L}*|domina\p{L}*|100\s?%|garantiza\p{L}*)/giu, motivo: 'promesa que la app no cumple' },
  { patron: /\blenguaje de señas/giu, motivo: 'la LSCh es una lengua: «lengua de señas»' },
  { patron: /\b(?:discapacitad\p{L}*|hipoac[uú]sic\p{L}*|sufre\p{L}*)/giu, motivo: 'usa «persona sorda» o «persona con discapacidad auditiva»' },
];

/**
 * Quita las frases que niegan un reemplazo («no reemplaza a … intérpretes»): el aviso de
 * alcance del proyecto nombra a los intérpretes justamente para decir que no los sustituye.
 * @param {string} texto
 */
export function sinAvisoDeAlcance(texto) {
  return texto.replace(/[^.!?\n]*\bno\s+(?:reemplaza|sustituye)\b[^.!?\n]*[.!?]?/giu, ' ');
}

/**
 * @param {string} texto
 * @param {string} origen dónde está el texto (para el mensaje)
 * @returns {Hallazgo[]}
 */
export function revisarVocabulario(texto, origen) {
  /** @type {Hallazgo[]} */
  const hallazgos = [];
  texto = sinAvisoDeAlcance(texto);
  for (const { patron, motivo } of PROHIBIDAS) {
    for (const m of texto.matchAll(patron)) {
      hallazgos.push({ nivel: 'error', regla: 'vocabulario', detalle: `${origen}: «${m[0]}» (${motivo})` });
    }
  }
  for (const { patron, motivo } of DESACONSEJADAS) {
    for (const m of texto.matchAll(patron)) {
      hallazgos.push({ nivel: 'aviso', regla: 'vocabulario', detalle: `${origen}: «${m[0]}» (${motivo})` });
    }
  }
  return hallazgos;
}

/**
 * Número de lámina de un carrusel según el nombre «NN-algo.svg», o null.
 * @param {string} nombreArchivo
 */
export function numeroDeLamina(nombreArchivo) {
  const m = /^(\d{2})-/.exec(nombreArchivo);
  return m ? Number(m[1]) : null;
}

/**
 * Separa la ficha .md de la pieza en sus secciones «## Título».
 * @param {string} markdown
 * @returns {Map<string, string>}
 */
export function seccionesFicha(markdown) {
  /** @type {Map<string, string>} */
  const secciones = new Map();
  let actual = '';
  for (const linea of markdown.split(/\r?\n/)) {
    const titulo = /^##\s+(.+?)\s*$/.exec(linea);
    if (titulo) {
      actual = titulo[1].toLowerCase();
      secciones.set(actual, '');
    } else if (actual) {
      secciones.set(actual, `${secciones.get(actual)}${linea}\n`);
    }
  }
  for (const [clave, valor] of secciones) secciones.set(clave, valor.trim());
  return secciones;
}

/**
 * Revisa la ficha de entrega: texto alternativo, copy y nota de validación.
 * En un carrusel, solo la lámina 01 lleva el copy (exigeCopy).
 * @param {string} markdown
 * @param {{ muestraSena: boolean, exigeCopy?: boolean }} pieza
 * @returns {Hallazgo[]}
 */
export function revisarFicha(markdown, { muestraSena, exigeCopy = true }) {
  const secciones = seccionesFicha(markdown);
  /** @type {Hallazgo[]} */
  const hallazgos = [];
  const alt = secciones.get('texto alternativo') ?? '';
  const copy = secciones.get('copy') ?? '';
  const notas = secciones.get('notas') ?? '';

  if (!alt) {
    hallazgos.push({ nivel: 'error', regla: 'alt', detalle: 'falta la sección «## Texto alternativo»' });
  } else if (/^(imagen|foto|gráfica|grafica) (de|con)\b/i.test(alt)) {
    hallazgos.push({ nivel: 'aviso', regla: 'alt', detalle: 'no empieces con «Imagen de…»: describe directo' });
  }

  if (!copy) {
    if (exigeCopy) hallazgos.push({ nivel: 'error', regla: 'copy', detalle: 'falta la sección «## Copy»' });
  } else {
    const palabras = contarPalabras(copy);
    if (palabras > COPY_PALABRAS_MAX) {
      hallazgos.push({ nivel: 'error', regla: 'copy', detalle: `${palabras} palabras (máximo ${COPY_PALABRAS_MAX})` });
    }
    if (!/s[ií]gu\p{L}*|seguir/iu.test(copy)) {
      hallazgos.push({ nivel: 'error', regla: 'copy', detalle: 'falta la invitación a seguir el proyecto' });
    }
  }

  if (muestraSena && !(/valid/i.test(notas) && /talca/i.test(notas))) {
    hallazgos.push({
      nivel: 'error',
      regla: 'seña',
      detalle: 'la pieza muestra una seña: «## Notas» debe indicar que la valida la comunidad sorda de Talca',
    });
  }

  hallazgos.push(...revisarVocabulario(alt, 'texto alternativo'), ...revisarVocabulario(copy, 'copy'));
  return hallazgos;
}
