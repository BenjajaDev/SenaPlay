#!/usr/bin/env node
// @ts-check
// Genera el video del logo animado de SeñaPlay a partir de los SVG oficiales.
//
//   node logoAnimado.mjs [--variante oscuro|claro] [--formato story,post,cuadrado]
//                        [--perfil corto,completo] [--transparente]
//                        [--salida <dir>] [--logos <dir>] [--fps 30]
//
// Escribe en <salida>, por cada formato y perfil:
//   senaplay_logo_animado_<variante>_<formato>_<perfil>.mp4 y su fotograma final en PNG.
// Con --transparente no hay fondo y se escribe, en su lugar, <nombre>_sin_fondo.webm
// (VP9 con alfa, liviano) y <nombre>_sin_fondo.mov (ProRes 4444, para editores de
// video), más el fotograma final en PNG transparente.
// «corto» (4,2 s) abre una publicación; «completo» (7 s) la cierra. Requiere
// Node, Playwright y ffmpeg. El guion del movimiento está en animacionLogo.mjs.
// Códigos de salida: 0 bien · 1 error · 2 uso incorrecto · 3 faltan los logos.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { ANGULO_SALUDO, FPS, PERFILES, PRESION, esPerfil, estadoEn, totalDeFotogramas } from './animacionLogo.mjs';
import { CONTENEDORES_CON_ALFA, argumentosFfmpeg } from './codificacion.mjs';
import { buscarArchivo, carpetasDeLogos, mensajePedirArchivos } from './recursos.mjs';
import { FORMATOS, esFormato, zonaUtil } from './reglas.mjs';

/** @typedef {import('./reglas.mjs').Formato} Formato */
/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Caja */
/** @typedef {Window & { aplicarEstado: (e: import('./animacionLogo.mjs').EstadoLogo) => void, cajaVisible: () => Caja | null }} VentanaLogo */

const LADO_LOGO = 1024;
/** Dónde queda el centro de la mano de arriba mientras saluda de pie, antes de girar a su lugar en el logo. */
const POSICION_SALUDO = { x: 512, y: 430 };
/** Muñeca: el extremo de las manos del que sale el antebrazo (donde se apoya el saludo y pivota la presión). */
const MUNECA = { x: 660, y: 480 };
/** Centro vertical del dibujo completo (manos + texto) dentro del SVG. */
const CENTRO_DIBUJO_Y = 524;

/** Fracción de píxeles que puede diferir del logo oficial: solo el antialiasing del borde entre las dos manos. */
const TOLERANCIA_FIDELIDAD = 0.0001;

class ErrorLogo extends Error {}

/** @param {string[]} args @param {string} nombre */
function opcion(args, nombre) {
  const i = args.indexOf(nombre);
  return i >= 0 ? args[i + 1] : undefined;
}

/**
 * Separa el SVG oficial en sus 8 trazados.
 * @param {string} svg
 */
function leerLogo(svg) {
  const defs = /<defs>([\s\S]*?)<\/defs>/.exec(svg)?.[1] ?? '';
  const fondo = /<rect[^>]*fill="(#[0-9A-Fa-f]{6})"/.exec(svg)?.[1];
  const trazados = [...svg.matchAll(/<path\b([^>]*?)\/>/g)].map((m) => ({
    fill: /\sfill="([^"]+)"/.exec(m[1])?.[1] ?? '',
    d: /\sd="([^"]+)"/.exec(m[1])?.[1] ?? '',
  }));
  if (!fondo || trazados.length !== 8 || trazados.some((t) => !t.d || !t.fill)) {
    throw new ErrorLogo(
      'el SVG del logotipo no tiene la estructura esperada (fondo + 8 trazados: contorno, relleno, play, 4 arcos y texto); usa los SVG oficiales sin editar',
    );
  }
  const [contorno, rellenos, play, ...resto] = trazados;
  return { defs, fondo, contorno, rellenos, play, arcos: resto.slice(0, 4), palabra: resto[4] };
}

/**
 * Medidas del dibujo oficial (unidades del SVG de 1024), tomadas del propio archivo:
 * el contorno amarillo mide 8,5 hacia afuera de cada relleno (de 7,8 a 9,4) y el
 * relleno de una mano queda a 8,06 del de la otra.
 */
/** Hasta dónde llega el contorno de una mano; con holgura sobre el máximo medido. */
const GROSOR_CONTORNO = 10.5;
/** Franja junto al relleno de la mano de abajo donde el contorno lo pone la mano de abajo (evita una costura). */
const FRANJA_COSTURA = 0.8;

/** Código que corre en el navegador: arma las capas y define cómo se aplica cada estado. */
function prepararEnPagina(
  /** @type {{ logo: ReturnType<typeof leerLogo>, saludo: {x: number, y: number}, muneca: {x: number, y: number}, anguloSaludo: number, medidas: {contorno: number, costura: number, desplazamiento: number, giro: number} }} */ datos,
) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = /** @type {SVGSVGElement} */ (/** @type {unknown} */ (document.getElementById('logo')));
  const { logo, medidas } = datos;

  const medir = (/** @type {string} */ d) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
    const b = p.getBBox();
    p.remove();
    return { d, x0: b.x, x1: b.x + b.width, cx: b.x + b.width / 2, cy: b.y + b.height / 2, area: b.width * b.height };
  };
  const partes = logo.rellenos.d.split(/(?=M)/).filter(Boolean).map(medir);
  if (partes.length !== 3) throw new Error('el relleno debería tener 3 subtrazados (mano de arriba, mano de abajo y play)');
  const porArea = [...partes].sort((a, b) => b.area - a.area);
  const hueco = porArea[2];
  const [manoA, manoB] = [porArea[0], porArea[1]].sort((a, b) => a.cy - b.cy);
  const arcos = logo.arcos.map((a) => ({ ...a, ...medir(a.d) })).sort((a, b) => a.x0 - b.x0);

  const rel = logo.rellenos.fill;
  const cont = logo.contorno.fill;
  const arco = (/** @type {{ fill: string, d: string }} */ a) => `<path class="arco" fill="${a.fill}" d="${a.d}"/>`;

  svg.innerHTML = `
    <defs>${logo.defs}
      <path id="pContorno" fill-rule="evenodd" d="${logo.contorno.d}"/>
      <path id="pArriba" d="${manoA.d}"/>
      <path id="pAbajo" d="${manoB.d}"/>
      <mask id="mContornoArriba" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
        <use href="#pArriba" fill="#fff" stroke="#fff" stroke-width="${2 * medidas.contorno}" stroke-linejoin="round"/>
        <use href="#pAbajo" fill="#000" stroke="#000" stroke-width="${2 * medidas.costura}" stroke-linejoin="round"/></mask>
      <mask id="mContornoAbajo" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
        <use href="#pAbajo" fill="#fff" stroke="#fff" stroke-width="${2 * medidas.contorno}" stroke-linejoin="round"/></mask>
    </defs>
    <g id="arcosIzq">${arcos.slice(0, 2).map(arco).join('')}</g>
    <g id="arcosDer">${arcos.slice(2).map(arco).join('')}</g>
    <g id="manos">
      <g id="manoAbajo">
        <g mask="url(#mContornoAbajo)"><use href="#pContorno" fill="${cont}"/></g>
        <use href="#pAbajo" fill="${rel}"/>
      </g>
      <g id="manoArriba">
        <g mask="url(#mContornoArriba)"><use href="#pContorno" fill="${cont}"/></g>
        <path fill="${rel}" fill-rule="evenodd" d="${manoA.d} ${hueco.d}"/>
        <path fill="${logo.play.fill}" d="${logo.play.d}"/>
      </g>
    </g>
    <g id="palabra"><path fill="${logo.palabra.fill}" fill-rule="evenodd" d="${logo.palabra.d}"/></g>`;

  const { saludo: g, muneca: w, anguloSaludo } = datos;
  /** Centro de la mano de arriba: gira sobre él del saludo a la posición del logo. */
  const c = { x: manoA.cx, y: manoA.cy };
  const porId = (/** @type {string} */ id) => /** @type {SVGGraphicsElement} */ (/** @type {unknown} */ (document.getElementById(id)));
  const manoArriba = porId('manoArriba');
  const manoAbajo = porId('manoAbajo');
  const arcosIzq = porId('arcosIzq');
  const arcosDer = porId('arcosDer');
  const palabra = porId('palabra');
  const trazosArco = [...svg.querySelectorAll('.arco')];

  /** Muñeca después de girar `grados` alrededor del centro de la mano de arriba. */
  const munecaGirada = (/** @type {number} */ grados) => {
    const r = (grados * Math.PI) / 180;
    const dx = w.x - c.x;
    const dy = w.y - c.y;
    return { x: c.x + dx * Math.cos(r) - dy * Math.sin(r), y: c.y + dx * Math.sin(r) + dy * Math.cos(r) };
  };

  /** @param {import('./animacionLogo.mjs').EstadoLogo} e */
  /** @type {VentanaLogo} */ (/** @type {unknown} */ (window)).aplicarEstado = (e) => {
    const m = munecaGirada(e.giro);
    const avance = e.giro / anguloSaludo;
    const [tx, ty] = [(g.x - c.x) * avance, (g.y - c.y) * avance];
    const presion = e.presion * medidas.desplazamiento;
    const giroPresion = e.presion * medidas.giro;
    // La mano de arriba saluda de pie, gira sobre su centro hasta el logo y, ya ahí, se presiona hacia la de abajo.
    manoArriba.setAttribute(
      'transform',
      `translate(${tx} ${ty + e.superiorSubida}) translate(${c.x} ${c.y}) scale(${e.superiorEscala}) translate(${-c.x} ${-c.y}) ` +
        `rotate(${e.onda} ${m.x} ${m.y}) rotate(${e.giro} ${c.x} ${c.y}) translate(0 ${presion}) rotate(${-giroPresion} ${w.x} ${w.y})`,
    );
    manoArriba.setAttribute('opacity', String(e.superiorOpacidad));
    // La de abajo asoma desde detrás de la otra (siempre hacia ella, nunca hacia donde su parte tapada quedaría a la vista).
    manoAbajo.setAttribute('transform', `translate(0 ${-e.inferiorDesplazamiento - presion}) rotate(${giroPresion} ${w.x} ${w.y})`);
    manoAbajo.setAttribute('opacity', String(e.inferiorOpacidad));
    arcosIzq.setAttribute('transform', `translate(0 ${e.arcosIzquierdaDy})`);
    arcosDer.setAttribute('transform', `translate(0 ${e.arcosDerechaDy})`);
    trazosArco.forEach((t, i) => t.setAttribute('opacity', String(e.arcos[i] ?? 0)));
    palabra.setAttribute('opacity', String(e.palabraOpacidad));
    palabra.setAttribute('transform', `translate(0 ${e.palabraSubida})`);
  };

  /** Caja ocupada ahora por el dibujo visible, en píxeles de la página. */
  /** @type {VentanaLogo} */ (/** @type {unknown} */ (window)).cajaVisible = () => {
    /** @type {{ x0: number, y0: number, x1: number, y1: number } | null} */
    let caja = null;
    for (const el of [manoArriba, manoAbajo, palabra, ...arcosIzq.children, ...arcosDer.children]) {
      if (Number(el.getAttribute('opacity') ?? 1) === 0) continue;
      const r = el.getBoundingClientRect();
      caja = caja
        ? { x0: Math.min(caja.x0, r.left), y0: Math.min(caja.y0, r.top), x1: Math.max(caja.x1, r.right), y1: Math.max(caja.y1, r.bottom) }
        : { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
    }
    return caja;
  };
}

/** @param {string} fondo @param {string} svgInterior @param {number} ancho @param {number} alto @param {number} lado @param {number} x @param {number} y */
function paginaHtml(fondo, svgInterior, ancho, alto, lado, x, y) {
  return `<!doctype html><html><body style="margin:0;width:${ancho}px;height:${alto}px;background:${fondo};overflow:hidden">
<svg id="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LADO_LOGO} ${LADO_LOGO}" width="${lado}" height="${lado}" style="position:absolute;left:${x}px;top:${y}px;overflow:visible">${svgInterior}</svg></body></html>`;
}

function cargarPlaywright() {
  try {
    return /** @type {typeof import('playwright')} */ (createRequire(import.meta.url)('playwright'));
  } catch {
    throw new ErrorLogo('falta Playwright: instálalo (npm i -g playwright && npx playwright install chromium)');
  }
}

/**
 * Compara dos PNG en el navegador. Devuelve cuántos píxeles difieren más de `umbral` por canal.
 * Con `fondo`, los dos se componen antes sobre ese color (para comparar PNG transparentes).
 * @param {import('playwright').Page} pagina
 * @param {string} rutaA
 * @param {string} rutaB
 * @param {string | undefined} fondo
 */
async function compararPng(pagina, rutaA, rutaB, fondo, umbral = 6) {
  const [a, b] = [rutaA, rutaB].map((r) => readFileSync(r).toString('base64'));
  return pagina.evaluate(
    async (/** @type {{ a: string, b: string, fondo: string | undefined, umbral: number }} */ { a, b, fondo, umbral }) => {
      const leer = async (/** @type {string} */ b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
        if (fondo) {
          ctx.fillStyle = fondo;
          ctx.fillRect(0, 0, c.width, c.height);
        }
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, img.width, img.height).data;
      };
      const [da, db] = await Promise.all([leer(a), leer(b)]);
      let distintos = 0;
      let maximo = 0;
      for (let i = 0; i < da.length; i += 4) {
        const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
        maximo = Math.max(maximo, d);
        if (d > umbral) distintos++;
      }
      return { distintos, maximo, total: da.length / 4 };
    },
    { a, b, fondo, umbral },
  );
}

/** @param {Caja} caja @param {Caja} zona */
const fuera = (caja, zona) => Math.max(zona.x0 - caja.x0, zona.y0 - caja.y0, caja.x1 - zona.x1, caja.y1 - zona.y1);

/**
 * @param {import('playwright').Browser} navegador
 * @param {ReturnType<typeof leerLogo>} logo
 * @param {string} svgOriginal
 * @param {{ variante: string, formato: Formato, perfil: keyof typeof PERFILES, salida: string, fps: number, transparente: boolean }} o
 */
async function generar(navegador, logo, svgOriginal, { variante, formato, perfil, salida, fps, transparente }) {
  const { ancho, alto } = FORMATOS[formato];
  const lado = ancho; // el dibujo de 1024 ocupa todo el ancho del lienzo
  const escala = lado / LADO_LOGO;
  const x = 0;
  const y = alto / 2 - CENTRO_DIBUJO_Y * escala;
  const nombre = `senaplay_logo_animado_${variante}_${formato}_${perfil}${transparente ? '_sin_fondo' : ''}`;
  const carpetaFotogramas = join(salida, `.fotogramas_${nombre}`);
  mkdirSync(carpetaFotogramas, { recursive: true });

  const pagina = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1 });
  try {
    await pagina.setContent(paginaHtml(transparente ? 'transparent' : logo.fondo, '', ancho, alto, lado, x, y));
    await pagina.evaluate(prepararEnPagina, { logo, saludo: POSICION_SALUDO, muneca: MUNECA, anguloSaludo: ANGULO_SALUDO, medidas: { contorno: GROSOR_CONTORNO, costura: FRANJA_COSTURA, ...PRESION } });

    const zona = zonaUtil(formato);
    let peorExceso = -Infinity;
    const total = totalDeFotogramas(perfil, fps);
    for (let i = 0; i < total; i++) {
      await pagina.evaluate((/** @type {import('./animacionLogo.mjs').EstadoLogo} */ e) => /** @type {VentanaLogo} */ (/** @type {unknown} */ (window)).aplicarEstado(e), estadoEn(i / fps, perfil));
      const caja = await pagina.evaluate(() => /** @type {VentanaLogo} */ (/** @type {unknown} */ (window)).cajaVisible());
      if (caja) peorExceso = Math.max(peorExceso, fuera(caja, zona));
      await pagina.screenshot({ path: join(carpetaFotogramas, `f${String(i).padStart(4, '0')}.png`), type: 'png', omitBackground: transparente });
    }

    /** @type {string[]} */
    const videos = [];
    for (const contenedor of transparente ? CONTENEDORES_CON_ALFA : /** @type {const} */ (['mp4'])) {
      const video = join(salida, `${nombre}.${contenedor}`);
      const ffmpeg = spawnSync(
        'ffmpeg',
        argumentosFfmpeg({ entrada: join(carpetaFotogramas, 'f%04d.png'), salida: video, fps, contenedor }),
        { encoding: 'utf8' },
      );
      if (ffmpeg.status !== 0) throw new ErrorLogo(`ffmpeg falló: ${ffmpeg.stderr || ffmpeg.error?.message}`);
      videos.push(`${relative(process.cwd(), video)} (${(statSync(video).size / 1e6).toFixed(1)} MB)`);
    }

    const final = join(salida, `${nombre}_final.png`);
    copyFileSync(join(carpetaFotogramas, `f${String(total - 1).padStart(4, '0')}.png`), final);

    // El último fotograma debe ser el logo oficial, píxel por píxel.
    const referencia = join(carpetaFotogramas, 'referencia.png');
    await pagina.setContent(paginaHtml(logo.fondo, svgOriginal.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>[\s\S]*$/g, ''), ancho, alto, lado, x, y));
    await pagina.screenshot({ path: referencia, type: 'png' });
    const diferencia = await compararPng(pagina, final, referencia, transparente ? logo.fondo : undefined);

    return { videos, final: relative(process.cwd(), final), fotogramas: total, peorExceso, diferencia, zona };
  } finally {
    await pagina.close();
    rmSync(carpetaFotogramas, { recursive: true, force: true });
  }
}

async function principal() {
  const args = process.argv.slice(2);
  const variante = opcion(args, '--variante') ?? 'oscuro';
  const formatos = (opcion(args, '--formato') ?? 'story,post').split(',').map((f) => f.trim());
  const perfiles = (opcion(args, '--perfil') ?? 'corto,completo').split(',').map((f) => f.trim());
  const fps = Number(opcion(args, '--fps') ?? FPS);
  const transparente = args.includes('--transparente');
  const salida = resolve(opcion(args, '--salida') ?? 'salida');
  if (!['oscuro', 'claro'].includes(variante) || !formatos.every(esFormato) || !perfiles.every(esPerfil) || !Number.isFinite(fps) || fps < 12) {
    console.error('uso: node logoAnimado.mjs [--variante oscuro|claro] [--formato story,post,cuadrado] [--perfil corto,completo] [--transparente] [--salida <dir>] [--logos <dir>] [--fps 30]');
    process.exit(2);
  }

  const carpetas = carpetasDeLogos({ opcion: opcion(args, '--logos'), entorno: process.env.SENAPLAY_LOGOS, cwd: process.cwd() });
  const archivo = `senaplay_logotipo_${variante}.svg`;
  const ruta = buscarArchivo(archivo, carpetas, existsSync);
  if (!ruta) {
    console.error(mensajePedirArchivos([archivo], carpetas));
    process.exit(3);
  }

  const svgOriginal = readFileSync(ruta, 'utf8');
  const logo = leerLogo(svgOriginal);
  mkdirSync(salida, { recursive: true });
  const navegador = await cargarPlaywright().chromium.launch();
  let codigo = 0;
  try {
    for (const [formato, perfil] of /** @type {Formato[]} */ (formatos).flatMap((f) => perfiles.map((p) => /** @type {const} */ ([f, p])))) {
      const r = await generar(navegador, logo, svgOriginal, { variante, formato, perfil: /** @type {keyof typeof PERFILES} */ (perfil), salida, fps, transparente });
      const iguales = r.diferencia.distintos <= r.diferencia.total * TOLERANCIA_FIDELIDAD;
      const dentro = r.peorExceso <= 2;
      console.log(`\n${formato} · ${perfil} · ${r.fotogramas} fotogramas a ${fps} fps`);
      for (const video of r.videos) console.log(`  → ${video}`);
      console.log(`  ${iguales ? '✓' : '✕'} último fotograma = logo oficial (${r.diferencia.distintos} px de borde distintos de ${r.diferencia.total}; máx. ${r.diferencia.maximo}/255)`);
      console.log(`  ${dentro ? '✓' : '✕'} todo el movimiento dentro de la zona segura (peor exceso ${r.peorExceso.toFixed(1)} px)`);
      if (!iguales || !dentro) codigo = 1;
    }
  } finally {
    await navegador.close();
  }
  process.exit(codigo);
}

principal().catch((error) => {
  console.error(error instanceof ErrorLogo ? error.message : error);
  process.exit(1);
});
