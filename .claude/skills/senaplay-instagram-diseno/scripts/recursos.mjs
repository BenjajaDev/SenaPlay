// @ts-check
// Dónde buscar los logos, las imágenes y las fuentes de una pieza. La skill
// se instala en varios lugares (el repo de SeñaPlay, ~/.claude/skills,
// claude.ai), así que nada depende de una ruta fija: se recorre una lista de
// carpetas en orden y, si un logo o una imagen no aparece, se pide.

import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CARPETA_SKILL = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * El SVG oficial del logotipo es un cuadrado de 1024 con el dibujo en el centro y márgenes
 * vacíos. Las reglas de tamaño y de esquina hablan del dibujo, así que las piezas usan su
 * caja ajustada: solo cambia el `viewBox` del SVG, las formas no se tocan.
 */
export const CAJA_LOGOTIPO = Object.freeze({ x: 153.75, y: 219, ancho: 716, alto: 610 });

/**
 * Devuelve el SVG del logotipo con su caja ajustada al dibujo. Si el archivo no es el
 * logotipo oficial (otro `viewBox`), lo deja igual.
 * @param {string} svg
 */
export function ajustarCajaLogotipo(svg) {
  const { x, y, ancho, alto } = CAJA_LOGOTIPO;
  const raiz = /<svg\b[^>]*>/.exec(svg)?.[0];
  if (!raiz || !/viewBox="0 0 1024 1024"/.test(raiz)) return svg;
  const nueva = raiz
    .replace('viewBox="0 0 1024 1024"', `viewBox="${x} ${y} ${ancho} ${alto}"`)
    .replace(/\swidth="1024"/, ` width="${ancho}"`)
    .replace(/\sheight="1024"/, ` height="${alto}"`);
  return svg.replace(raiz, nueva);
}

/**
 * El SVG oficial del logotipo trae un rectángulo de fondo (oscuro o blanco) del tamaño
 * completo. En una pieza el fondo lo pone la pieza, así que se quita ese rectángulo:
 * el dibujo no cambia.
 * @param {string} svg
 */
export function quitarFondoLogotipo(svg) {
  return svg.replace(/<rect\b[^>]*\bwidth="1024"[^>]*\bheight="1024"[^>]*\/>/, '');
}

/**
 * El logotipo como se usa en una pieza: caja ajustada al dibujo y sin fondo.
 * @param {string} svg
 */
export function prepararLogotipo(svg) {
  return quitarFondoLogotipo(ajustarCajaLogotipo(svg));
}

/** Logotipos que toda pieza necesita (uno de los dos va en la esquina). */
export const LOGOTIPOS = Object.freeze(['senaplay_logotipo_oscuro.svg', 'senaplay_logotipo_claro.svg']);
/** Íconos: opcionales, solo para usos de ícono. */
export const ICONOS = Object.freeze(['senaplay_icono_oscuro.svg', 'senaplay_icono_claro.svg']);

/** @typedef {(ruta: string) => boolean} Existe */

/**
 * Carpetas donde pueden estar los logos, en orden de prioridad.
 * @param {{ opcion?: string, entorno?: string, cwd: string, carpetaSkill?: string }} origen
 */
export function carpetasDeLogos({ opcion, entorno, cwd, carpetaSkill = CARPETA_SKILL }) {
  return [opcion, entorno, join(cwd, 'docs/marca/logos'), join(carpetaSkill, 'logos')]
    .filter((c) => typeof c === 'string' && c.length > 0)
    .map((c) => resolve(/** @type {string} */ (c)));
}

/**
 * @param {string} nombre
 * @param {string[]} carpetas
 * @param {Existe} [existe]
 * @returns {string | null}
 */
export function buscarArchivo(nombre, carpetas, existe = existsSync) {
  for (const carpeta of carpetas) {
    const ruta = join(carpeta, nombre);
    if (existe(ruta)) return ruta;
  }
  return null;
}

/**
 * Resuelve una imagen de la pieza: primero relativa al SVG, después (por su
 * nombre) en las carpetas de logos.
 * @param {string} href
 * @param {string} carpetaPieza
 * @param {string[]} carpetasLogos
 * @param {Existe} [existe]
 */
export function resolverImagen(href, carpetaPieza, carpetasLogos, existe = existsSync) {
  const relativa = resolve(carpetaPieza, href);
  if (existe(relativa)) return relativa;
  return buscarArchivo(basename(href), carpetasLogos, existe);
}

/**
 * Estado de los logos oficiales.
 * @param {string[]} carpetas
 * @param {Existe} [existe]
 */
export function estadoDeLogos(carpetas, existe = existsSync) {
  const revisar = (/** @type {readonly string[]} */ nombres) =>
    nombres.map((nombre) => ({ nombre, ruta: buscarArchivo(nombre, carpetas, existe) }));
  return { logotipos: revisar(LOGOTIPOS), iconos: revisar(ICONOS) };
}

/**
 * Mensaje para la persona cuando falta un logo o una imagen. Lo lee el
 * agente: debe detenerse y pedir los archivos, nunca aproximarlos.
 * @param {string[]} faltantes
 * @param {string[]} carpetas
 */
export function mensajePedirArchivos(faltantes, carpetas) {
  const sonLogos = faltantes.every((f) => /^senaplay_(logotipo|icono)_/.test(f));
  return [
    `FALTAN ARCHIVOS: ${faltantes.join(', ')}`,
    `Busqué en: ${carpetas.join(' · ')}`,
    sonLogos
      ? 'Detente y pide a la persona los SVG oficiales del logo de SeñaPlay (carpeta logos/ de la documentación del proyecto). No los redibujes, no uses los PNG de la app ni un marcador provisorio.'
      : 'Detente y pide a la persona esos archivos. No los reemplaces por imágenes generadas, de stock ni aproximadas.',
    sonLogos
      ? 'Cuando los entregue, guárdalos en docs/marca/logos/ del proyecto o en la carpeta logos/ de la skill, o indica su carpeta con --logos <dir> o $SENAPLAY_LOGOS.'
      : 'Cuando los entregue, guárdalos en la ruta que indica el href, relativa al SVG de la pieza.',
  ].join('\n');
}

const PESOS = /** @type {const} */ ({
  400: '400Regular',
  500: '500Medium',
  600: '600SemiBold',
  700: '700Bold',
  800: '800ExtraBold',
  900: '900Black',
});

/** @param {number} peso @returns {peso is keyof typeof PESOS} */
export function esPesoPoppins(peso) {
  return Object.prototype.hasOwnProperty.call(PESOS, peso);
}

/**
 * Ruta del TTF de Poppins para un peso. Acepta carpetas planas (la de la
 * skill) y la estructura del paquete @expo-google-fonts/poppins.
 * @param {keyof typeof PESOS} peso
 * @param {{ opcion?: string, entorno?: string, cwd: string, carpetaSkill?: string }} origen
 * @param {Existe} [existe]
 */
export function rutaPoppins(peso, { opcion, entorno, cwd, carpetaSkill = CARPETA_SKILL }, existe = existsSync) {
  const nombre = PESOS[peso];
  const archivo = `Poppins_${nombre}.ttf`;
  const carpetas = [opcion, entorno, join(carpetaSkill, 'fuentes'), join(cwd, 'node_modules/@expo-google-fonts/poppins')]
    .filter((c) => typeof c === 'string' && c.length > 0)
    .map((c) => resolve(/** @type {string} */ (c)));
  for (const carpeta of carpetas) {
    for (const ruta of [join(carpeta, archivo), join(carpeta, nombre, archivo)]) {
      if (existe(ruta)) return ruta;
    }
  }
  return null;
}
