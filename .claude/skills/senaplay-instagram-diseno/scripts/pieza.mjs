#!/usr/bin/env node
// @ts-check
// Verifica y exporta piezas de Instagram de SeñaPlay.
//
//   node pieza.mjs verificar <pieza.svg> [...]   revisa la checklist
//   node pieza.mjs exportar  <pieza.svg> [...]   revisa y, si pasa, escribe
//                                                salida/<nombre>.svg (autocontenido) y .png
//
// Opciones: --fuentes <dir>  carpeta de @expo-google-fonts/poppins (por defecto
//           node_modules/@expo-google-fonts/poppins o $SENAPLAY_FUENTES).
// Sale con código 1 si alguna pieza tiene errores.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FORMATOS,
  PALABRAS_MAX,
  TEXTO_MIN_PX,
  anchoLogoValido,
  cajaDentro,
  cajasSeCruzan,
  colorPermitido,
  contarPalabras,
  contrasteRequerido,
  esFormato,
  esquinaDelLogo,
  hexARgb,
  normalizarColor,
  numeroDeLamina,
  peorContraste,
  proporcionLogoValida,
  revisarFicha,
  revisarVocabulario,
  rgbAHex,
  varianteRequerida,
  zonaUtil,
} from './reglas.mjs';

/** @typedef {import('./reglas.mjs').Hallazgo} Hallazgo */
/** @typedef {import('./reglas.mjs').Caja} Caja */
/** @typedef {import('./reglas.mjs').Formato} Formato */
/** @typedef {import('./reglas.mjs').VarianteLogo} VarianteLogo */

const RAIZ_REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const CARPETA_LOGOS = join(RAIZ_REPO, 'docs/marca/logos');
const PESOS_POPPINS = /** @type {const} */ ({
  400: '400Regular',
  500: '500Medium',
  600: '600SemiBold',
  700: '700Bold',
  800: '800ExtraBold',
  900: '900Black',
});

const CHECKS = /** @type {const} */ ([
  'formato',
  'logo en esquina',
  'versión del logo',
  'paleta',
  'zona segura',
  'contraste',
  'tamaño de texto',
  'palabras',
  'vocabulario',
  'ficha',
]);
/** @typedef {typeof CHECKS[number]} Check */

class ErrorPieza extends Error {}

/**
 * @typedef {object} Medicion
 * @property {{ ancho: number, alto: number, viewBox: string, formato: string, muestraSena: string | null }} raiz
 * @property {{ contenido: string, caja: Caja, colores: string[], tamano: number, peso: number, familia: string, fuenteCargada: boolean }[]} textos
 * @property {Caja[]} logos
 * @property {Caja[]} rostros
 * @property {{ valor: string, uso: 'texto' | 'grafico', etiqueta: string }[]} colores
 */

// ─── Preparación del SVG ────────────────────────────────────────────────────

/** @param {string} ruta */
function aDataUri(ruta) {
  const tipos = /** @type {Record<string, string>} */ ({
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  });
  const tipo = tipos[extname(ruta).toLowerCase()];
  if (!tipo) throw new ErrorPieza(`formato de imagen no soportado: ${ruta}`);
  return `data:${tipo};base64,${readFileSync(ruta).toString('base64')}`;
}

/**
 * Resuelve la ruta de una imagen: relativa al SVG o, para logos, en docs/marca/logos.
 * @param {string} href
 * @param {string} carpetaPieza
 */
function resolverImagen(href, carpetaPieza) {
  const candidatas = [resolve(carpetaPieza, href), join(CARPETA_LOGOS, basename(href))];
  const encontrada = candidatas.find((r) => existsSync(r));
  if (!encontrada) {
    throw new ErrorPieza(`no se encuentra «${href}». Los logos oficiales van en ${relative(process.cwd(), CARPETA_LOGOS)}/`);
  }
  return encontrada;
}

/**
 * Inserta las imágenes como data URI y devuelve la variante del logo.
 * @param {string} svg
 * @param {string} carpetaPieza
 * @returns {{ svg: string, variante: VarianteLogo | null, proporcionLogo: number | null, hallazgosLogo: Hallazgo[] }}
 */
function incrustarImagenes(svg, carpetaPieza) {
  /** @type {Hallazgo[]} */
  const hallazgosLogo = [];
  /** @type {VarianteLogo | null} */
  let variante = null;
  /** @type {number | null} */
  let proporcionLogo = null;
  const salida = svg.replace(/<image\b[^>]*>/g, (etiqueta) => {
    const href = /\s(?:xlink:)?href\s*=\s*"([^"]+)"/.exec(etiqueta)?.[1];
    if (!href || href.startsWith('data:')) return etiqueta;
    if (/\sid\s*=\s*"logo"/.test(etiqueta)) {
      const nombre = basename(href).toLowerCase();
      if (extname(nombre) !== '.svg') {
        hallazgosLogo.push({ nivel: 'error', regla: 'logo', detalle: `usa el SVG oficial, no «${nombre}»` });
      }
      if (!nombre.includes('logotipo')) {
        hallazgosLogo.push({ nivel: 'error', regla: 'logo', detalle: 'la esquina lleva el logotipo (manos + «SeñaPlay»), no el ícono' });
      }
      variante = nombre.includes('oscuro') ? 'oscuro' : nombre.includes('claro') ? 'claro' : null;
      if (!variante) {
        hallazgosLogo.push({ nivel: 'error', regla: 'logo', detalle: `no se reconoce la versión (claro/oscuro) de «${nombre}»` });
      }
    }
    const ruta = resolverImagen(href, carpetaPieza);
    if (/\sid\s*=\s*"logo"/.test(etiqueta) && extname(ruta) === '.svg') {
      const caja = /viewBox\s*=\s*"\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/.exec(readFileSync(ruta, 'utf8'));
      if (caja) proporcionLogo = Number(caja[2]) / Number(caja[1]);
    }
    return etiqueta.replace(href, aDataUri(ruta));
  });
  return { svg: salida, variante, proporcionLogo, hallazgosLogo };
}

/** @param {string[]} opciones */
function carpetaFuentes(opciones) {
  const i = opciones.indexOf('--fuentes');
  const candidatas = [
    i >= 0 ? opciones[i + 1] : undefined,
    process.env.SENAPLAY_FUENTES,
    join(RAIZ_REPO, 'node_modules/@expo-google-fonts/poppins'),
  ].filter((c) => typeof c === 'string' && c.length > 0);
  const carpeta = candidatas.find((c) => existsSync(join(/** @type {string} */ (c), '700Bold')));
  if (!carpeta) {
    throw new ErrorPieza('no encuentro Poppins: ejecuta `pnpm install` en la raíz o pasa --fuentes <dir de @expo-google-fonts/poppins>');
  }
  return /** @type {string} */ (carpeta);
}

/**
 * Incrusta Poppins (los pesos usados más 400 y 700) para que el SVG se vea igual en cualquier parte.
 * @param {string} svg
 * @param {string} carpeta
 */
function incrustarFuentes(svg, carpeta) {
  const pesos = new Set([400, 700]);
  for (const m of svg.matchAll(/font-weight\s*[:=]\s*"?\s*(\d{3}|bold|normal)/g)) {
    pesos.add(m[1] === 'bold' ? 700 : m[1] === 'normal' ? 400 : Number(m[1]));
  }
  const reglas = [...pesos]
    .filter((p) => p in PESOS_POPPINS)
    .map((p) => {
      const nombre = PESOS_POPPINS[/** @type {keyof typeof PESOS_POPPINS} */ (p)];
      const ttf = readFileSync(join(carpeta, nombre, `Poppins_${nombre}.ttf`)).toString('base64');
      return `@font-face{font-family:'Poppins';font-weight:${p};font-style:normal;src:url(data:font/ttf;base64,${ttf}) format('truetype');}`;
    })
    .join('');
  return svg.replace(/<svg\b[^>]*>/, (apertura) => `${apertura}<style data-fuentes="poppins">${reglas}</style>`);
}

// ─── Medición en Chromium ───────────────────────────────────────────────────

function cargarPlaywright() {
  try {
    const requerir = createRequire(import.meta.url);
    return /** @type {typeof import('playwright')} */ (requerir('playwright'));
  } catch {
    throw new ErrorPieza('falta Playwright: instala `playwright` (o usa una sesión de Claude Code en la nube, que ya lo trae)');
  }
}

/**
 * @param {import('playwright').Page} pagina
 * @returns {Promise<Medicion>}
 */
function medir(pagina) {
  return pagina.evaluate(async () => {
    const svg = /** @type {SVGSVGElement} */ (document.querySelector('svg'));
    await Promise.all(
      [...svg.querySelectorAll('image')].map((img) => {
        const i = new Image();
        i.src = img.getAttribute('href') ?? img.getAttribute('xlink:href') ?? '';
        return i.decode().catch(() => undefined);
      }),
    );
    await document.fonts.ready;
    const caja = (/** @type {Element} */ el) => {
      const r = el.getBoundingClientRect();
      return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
    };
    const coloresDePintura = (/** @type {string} */ valor) => {
      const ref = /url\("?#([^")]+)"?\)/.exec(valor);
      if (!ref) return [valor];
      const degradado = document.getElementById(ref[1]);
      return degradado ? [...degradado.querySelectorAll('stop')].map((s) => getComputedStyle(s).stopColor) : [];
    };
    const logo = svg.querySelector('#logo');
    const dibujables = 'rect,circle,ellipse,path,polygon,polyline,line,text,tspan';
    const colores = [];
    for (const el of svg.querySelectorAll(`${dibujables},stop`)) {
      if (logo && logo.contains(el)) continue;
      if (el.closest('[data-zona="rostro"]')) continue;
      const estilo = getComputedStyle(el);
      const uso = el.tagName === 'text' || el.tagName === 'tspan' ? 'texto' : 'grafico';
      const valores = el.tagName === 'stop' ? [estilo.stopColor] : [estilo.fill, estilo.stroke];
      for (const valor of valores) colores.push({ valor, uso, etiqueta: el.tagName });
    }
    const textos = [...svg.querySelectorAll('text')].map((t) => {
      const partes = [t, ...t.querySelectorAll('tspan')];
      const estilos = partes.map((p) => getComputedStyle(p));
      return {
        contenido: (t.textContent ?? '').replace(/\s+/g, ' ').trim(),
        caja: caja(t),
        colores: estilos.flatMap((e) => coloresDePintura(e.fill)),
        tamano: Math.min(...estilos.map((e) => parseFloat(e.fontSize))),
        peso: Math.min(...estilos.map((e) => Number(e.fontWeight))),
        familia: estilos[0].fontFamily,
        fuenteCargada: estilos.every((e) => document.fonts.check(`${e.fontWeight} ${e.fontSize} ${e.fontFamily}`)),
      };
    });
    return {
      raiz: {
        ancho: Number(svg.getAttribute('width')),
        alto: Number(svg.getAttribute('height')),
        viewBox: svg.getAttribute('viewBox') ?? '',
        formato: svg.getAttribute('data-formato') ?? '',
        muestraSena: svg.getAttribute('data-muestra-sena'),
      },
      textos,
      logos: [...svg.querySelectorAll('#logo')].map(caja),
      rostros: [...svg.querySelectorAll('[data-zona="rostro"]')].map(caja),
      colores,
    };
  });
}

/**
 * Colores del fondo (sin textos ni logo) dentro de cada caja.
 * @param {import('playwright').Page} pagina
 * @param {Caja[]} cajas
 * @returns {Promise<string[][]>}
 */
async function fondosBajo(pagina, cajas) {
  await pagina.evaluate(() => {
    for (const el of document.querySelectorAll('svg text, svg #logo')) {
      /** @type {SVGElement} */ (el).style.visibility = 'hidden';
    }
  });
  const captura = (await pagina.screenshot({ type: 'png', omitBackground: false })).toString('base64');
  const colores = await pagina.evaluate(
    async ({ captura, cajas }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${captura}`;
      await img.decode();
      const lienzo = document.createElement('canvas');
      lienzo.width = img.width;
      lienzo.height = img.height;
      const ctx = /** @type {CanvasRenderingContext2D} */ (lienzo.getContext('2d'));
      ctx.drawImage(img, 0, 0);
      return cajas.map((c) => {
        const x0 = Math.max(0, Math.floor(c.x0));
        const y0 = Math.max(0, Math.floor(c.y0));
        const ancho = Math.max(1, Math.min(img.width, Math.ceil(c.x1)) - x0);
        const alto = Math.max(1, Math.min(img.height, Math.ceil(c.y1)) - y0);
        const datos = ctx.getImageData(x0, y0, ancho, alto).data;
        const unicos = new Set();
        for (let i = 0; i < datos.length; i += 4) {
          unicos.add(((datos[i] << 16) | (datos[i + 1] << 8) | datos[i + 2]).toString(16).padStart(6, '0'));
        }
        return [...unicos].map((h) => `#${h.toUpperCase()}`);
      });
    },
    { captura, cajas },
  );
  await pagina.evaluate(() => {
    for (const el of document.querySelectorAll('svg text, svg #logo')) {
      /** @type {SVGElement} */ (el).style.visibility = '';
    }
  });
  return colores;
}

// ─── Reglas sobre la medición ───────────────────────────────────────────────

/** @param {Caja} c */
const fmtCaja = (c) => `(${Math.round(c.x0)},${Math.round(c.y0)})–(${Math.round(c.x1)},${Math.round(c.y1)})`;
/** @param {number} n */
const fmt = (n) => n.toFixed(1).replace('.', ',');

/**
 * @param {Medicion} m
 * @param {{ variante: VarianteLogo | null, proporcionLogo: number | null, fondoLogo: string[], fondosTexto: string[][], ficha: string | null, exigeCopy: boolean }} extra
 * @returns {{ formato: Formato | null, resultado: Map<Check, { hallazgos: Hallazgo[], resumen: string }> }}
 */
function evaluar(m, { variante, proporcionLogo, fondoLogo, fondosTexto, ficha, exigeCopy }) {
  /** @type {Map<Check, { hallazgos: Hallazgo[], resumen: string }>} */
  const r = new Map(CHECKS.map((c) => [c, { hallazgos: [], resumen: '' }]));
  const agregar = (/** @type {Check} */ c, /** @type {Hallazgo['nivel']} */ nivel, /** @type {string} */ detalle) =>
    r.get(c)?.hallazgos.push({ nivel, regla: c, detalle });
  const resumir = (/** @type {Check} */ c, /** @type {string} */ texto) => {
    const entrada = r.get(c);
    if (entrada) entrada.resumen = texto;
  };

  const { raiz } = m;
  if (!esFormato(raiz.formato)) {
    agregar('formato', 'error', `data-formato="${raiz.formato}" debe ser post, cuadrado o story`);
    return { formato: null, resultado: r };
  }
  const formato = raiz.formato;
  const { ancho, alto } = FORMATOS[formato];
  if (raiz.ancho !== ancho || raiz.alto !== alto || raiz.viewBox.trim() !== `0 0 ${ancho} ${alto}`) {
    agregar('formato', 'error', `${formato} exige width=${ancho} height=${alto} viewBox="0 0 ${ancho} ${alto}"`);
  }
  if (raiz.muestraSena !== 'si' && raiz.muestraSena !== 'no') {
    agregar('formato', 'error', 'declara data-muestra-sena="si" o "no" en la raíz');
  }
  resumir('formato', `${formato} ${ancho}×${alto}`);

  // Logo
  if (m.logos.length !== 1) {
    agregar('logo en esquina', 'error', `debe haber exactamente un <image id="logo"> (hay ${m.logos.length})`);
  }
  const logo = m.logos[0];
  if (logo) {
    const anchoLogo = logo.x1 - logo.x0;
    const esquina = esquinaDelLogo(logo, formato);
    if (!esquina) {
      const util = zonaUtil(formato);
      agregar('logo en esquina', 'error', `logo en ${fmtCaja(logo)}; las esquinas válidas tocan ${fmtCaja(util)}`);
    }
    if (!anchoLogoValido(anchoLogo, formato)) {
      agregar('logo en esquina', 'error', `ancho ${Math.round(anchoLogo)} px (${fmt((anchoLogo / ancho) * 100)} %); debe ir entre 12 % y 16 %`);
    }
    if (proporcionLogo !== null && !proporcionLogoValida(logo, proporcionLogo)) {
      agregar('logo en esquina', 'error', `alto = ancho × ${proporcionLogo.toFixed(3).replace('.', ',')} (proporción del SVG oficial); no lo deformes ni lo dejes flotando en su caja`);
    }
    for (const t of m.textos) {
      if (cajasSeCruzan(logo, t.caja)) agregar('logo en esquina', 'error', `el logo tapa el texto «${t.contenido}»`);
    }
    for (const rostro of m.rostros) {
      if (cajasSeCruzan(logo, rostro)) agregar('logo en esquina', 'error', `el logo tapa un rostro en ${fmtCaja(rostro)}`);
    }
    resumir('logo en esquina', `${esquina ?? 'fuera de esquina'}, ${Math.round(anchoLogo)} px (${fmt((anchoLogo / ancho) * 100)} %)`);

    if (fondoLogo.length > 0) {
      const rgb = fondoLogo.map(hexARgb);
      const medio = {
        r: Math.round(rgb.reduce((s, c) => s + c.r, 0) / rgb.length),
        g: Math.round(rgb.reduce((s, c) => s + c.g, 0) / rgb.length),
        b: Math.round(rgb.reduce((s, c) => s + c.b, 0) / rgb.length),
      };
      const requerida = varianteRequerida(medio);
      if (variante && variante !== requerida) {
        agregar('versión del logo', 'error', `fondo ${rgbAHex(medio)} pide el logotipo ${requerida}, no el ${variante}`);
      }
      resumir('versión del logo', `${variante ?? '¿?'} sobre ${rgbAHex(medio)}`);
    }
  }

  // Paleta
  const fuera = new Set();
  for (const { valor, uso, etiqueta } of m.colores) {
    const hex = normalizarColor(valor);
    if (hex === null) continue;
    if (hex === undefined || !colorPermitido(hex, uso)) fuera.add(`${hex ?? valor} en <${etiqueta}>`);
  }
  for (const f of fuera) {
    const pista = f.startsWith('#000000') ? ' (¿falta un fill explícito?)' : '';
    agregar('paleta', 'error', `${f} no es de la paleta${pista}`);
  }

  // Textos
  const util = zonaUtil(formato);
  let peorRelacion = Infinity;
  let menorTamano = Infinity;
  let palabras = 0;
  m.textos.forEach((t, i) => {
    palabras += contarPalabras(t.contenido);
    menorTamano = Math.min(menorTamano, t.tamano);
    if (!cajaDentro(t.caja, util)) {
      agregar('zona segura', 'error', `«${t.contenido}» en ${fmtCaja(t.caja)} sale de ${fmtCaja(util)}`);
    }
    if (t.tamano < TEXTO_MIN_PX) agregar('tamaño de texto', 'error', `«${t.contenido}» mide ${t.tamano} px (mínimo ${TEXTO_MIN_PX})`);
    if (!/poppins/i.test(t.familia)) agregar('tamaño de texto', 'error', `«${t.contenido}» no usa Poppins (${t.familia})`);
    else if (!t.fuenteCargada) agregar('tamaño de texto', 'error', `«${t.contenido}»: Poppins ${t.peso} no cargó`);
    const colores = t.colores.map((c) => normalizarColor(c)).filter((c) => typeof c === 'string');
    const fondo = (fondosTexto[i] ?? []).map(hexARgb);
    if (colores.length > 0 && fondo.length > 0) {
      const relacion = peorContraste(/** @type {string[]} */ (colores), fondo);
      const requerido = contrasteRequerido(t.tamano, t.peso);
      peorRelacion = Math.min(peorRelacion, relacion / requerido);
      if (relacion < requerido) {
        agregar('contraste', 'error', `«${t.contenido}» ${fmt(relacion)}:1 (requiere ${fmt(requerido)}:1 a ${t.tamano} px/${t.peso})`);
      }
    }
    r.get('vocabulario')?.hallazgos.push(...revisarVocabulario(t.contenido, 'imagen'));
  });
  if (palabras > PALABRAS_MAX) agregar('palabras', 'error', `${palabras} palabras en la imagen (máximo ${PALABRAS_MAX}): un mensaje por pieza`);
  if (m.textos.length === 0) agregar('palabras', 'aviso', 'la pieza no tiene texto: confirma que el mensaje se entiende igual');
  resumir('palabras', `${palabras}/${PALABRAS_MAX}`);
  resumir('tamaño de texto', Number.isFinite(menorTamano) ? `mínimo ${menorTamano} px` : '');
  resumir('contraste', Number.isFinite(peorRelacion) ? `peor margen ×${fmt(peorRelacion)} sobre lo exigido` : '');

  // Ficha
  if (ficha === null) {
    agregar('ficha', 'error', 'falta la ficha .md con el mismo nombre (alt, copy, notas)');
  } else {
    r.get('ficha')?.hallazgos.push(...revisarFicha(ficha, { muestraSena: raiz.muestraSena === 'si', exigeCopy }));
  }
  return { formato, resultado: r };
}

// ─── CLI ────────────────────────────────────────────────────────────────────

/**
 * @param {import('playwright').Browser} navegador
 * @param {string} ruta
 * @param {{ exportar: boolean, fuentes: string }} opciones
 */
async function procesar(navegador, ruta, { exportar, fuentes }) {
  const carpeta = dirname(ruta);
  const nombre = basename(ruta, '.svg');
  const original = readFileSync(ruta, 'utf8');
  const { svg: conImagenes, variante, proporcionLogo, hallazgosLogo } = incrustarImagenes(original, carpeta);
  const svg = incrustarFuentes(conImagenes, fuentes);
  const rutaFicha = join(carpeta, `${nombre}.md`);
  const ficha = existsSync(rutaFicha) ? readFileSync(rutaFicha, 'utf8') : null;

  const formatoDeclarado = /data-formato\s*=\s*"([^"]+)"/.exec(original)?.[1] ?? '';
  const lienzo = esFormato(formatoDeclarado) ? FORMATOS[formatoDeclarado] : FORMATOS.post;
  const pagina = await navegador.newPage({ viewport: { width: lienzo.ancho, height: lienzo.alto }, deviceScaleFactor: 1 });
  try {
    await pagina.setContent(`<!doctype html><html><body style="margin:0;background:#000">${svg}</body></html>`);
    const medicion = await medir(pagina);
    const [fondoLogo = [], ...fondosTexto] = await fondosBajo(pagina, [
      medicion.logos[0] ?? { x0: 0, y0: 0, x1: 1, y1: 1 },
      ...medicion.textos.map((t) => t.caja),
    ]);
    const { formato, resultado } = evaluar(medicion, {
      variante,
      proporcionLogo,
      fondoLogo,
      fondosTexto,
      ficha,
      exigeCopy: (numeroDeLamina(nombre) ?? 1) === 1,
    });
    resultado.get('logo en esquina')?.hallazgos.unshift(...hallazgosLogo);

    const errores = [...resultado.values()].some((v) => v.hallazgos.some((h) => h.nivel === 'error'));
    console.log(`\n${relative(process.cwd(), ruta)}${formato ? ` (${formato})` : ''}`);
    for (const [check, { hallazgos, resumen }] of resultado) {
      const marca = hallazgos.some((h) => h.nivel === 'error') ? '✕' : hallazgos.length > 0 ? '!' : '✓';
      console.log(`  ${marca} ${check}${resumen ? `  ${resumen}` : ''}`);
      for (const h of hallazgos) console.log(`      ${h.nivel === 'error' ? 'error' : 'aviso'}: ${h.detalle}`);
    }

    if (exportar && !errores) {
      const salida = join(carpeta, 'salida');
      mkdirSync(salida, { recursive: true });
      writeFileSync(join(salida, `${nombre}.svg`), svg);
      await pagina.screenshot({ path: join(salida, `${nombre}.png`), type: 'png' });
      console.log(`  → ${relative(process.cwd(), join(salida, `${nombre}.svg`))} y .png`);
    } else if (exportar) {
      console.log('  → no se exporta: corrige los errores');
    }
    return !errores;
  } finally {
    await pagina.close();
  }
}

async function principal() {
  const [accion, ...resto] = process.argv.slice(2);
  const rutas = resto.filter((a, i) => !a.startsWith('--') && resto[i - 1] !== '--fuentes').map((r) => resolve(r));
  if ((accion !== 'verificar' && accion !== 'exportar') || rutas.length === 0) {
    console.error('uso: node pieza.mjs <verificar|exportar> <pieza.svg> [...] [--fuentes <dir>]');
    process.exit(2);
  }
  const fuentes = carpetaFuentes(resto);
  const { chromium } = cargarPlaywright();
  const navegador = await chromium.launch();
  let todoBien = true;
  try {
    for (const ruta of rutas) {
      try {
        todoBien = (await procesar(navegador, ruta, { exportar: accion === 'exportar', fuentes })) && todoBien;
      } catch (error) {
        if (!(error instanceof ErrorPieza)) throw error;
        console.error(`\n${relative(process.cwd(), ruta)}\n  ✕ ${error.message}`);
        todoBien = false;
      }
    }
  } finally {
    await navegador.close();
  }
  process.exit(todoBien ? 0 : 1);
}

principal().catch((error) => {
  console.error(error instanceof ErrorPieza ? error.message : error);
  process.exit(1);
});
