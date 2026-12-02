// @ts-check
// Argumentos de ffmpeg para convertir los fotogramas PNG del logo animado en video.

/** @typedef {'mp4' | 'webm' | 'mov'} Contenedor */

/** Los dos primeros conservan la transparencia de los fotogramas. */
export const CONTENEDORES_CON_ALFA = /** @type {const} */ (['webm', 'mov']);

/** @param {string} nombre @returns {nombre is Contenedor} */
export function esContenedor(nombre) {
  return nombre === 'mp4' || nombre === 'webm' || nombre === 'mov';
}

/** @param {Contenedor} contenedor */
export function tieneAlfa(contenedor) {
  return contenedor !== 'mp4';
}

const COLOR_BT709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
const CONVERSION_BT709 = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv'];

/**
 * @param {{ entrada: string, salida: string, fps: number, contenedor: Contenedor }} o
 * @returns {string[]}
 */
export function argumentosFfmpeg({ entrada, salida, fps, contenedor }) {
  const base = ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', entrada, ...CONVERSION_BT709];
  switch (contenedor) {
    case 'mp4':
      return [...base, '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', ...COLOR_BT709, '-movflags', '+faststart', salida];
    case 'webm':
      // El alfa de VP9 exige desactivar auto-alt-ref.
      return [...base, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '22', '-auto-alt-ref', '0', '-row-mt', '1', ...COLOR_BT709, salida];
    case 'mov':
      return [...base, '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', ...COLOR_BT709, salida];
  }
}
