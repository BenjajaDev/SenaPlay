// @ts-check
// Línea de tiempo del logo animado de SeñaPlay, como función pura: dado un
// instante devuelve el estado de cada pieza. logoAnimado.mjs lo aplica al SVG
// oficial y toma una captura por fotograma; aquí no hay nada del navegador.
//
// Guion, igual en los dos perfiles (los tiempos están en PERFILES):
//   entrada  aparece la mano de arriba (la del play), de pie y de frente
//   saludo   la mano saluda con vaivenes laterales desde la muñeca
//   giro     la mano gira hasta quedar horizontal, como en el logo
//   inferior aparece la otra mano, ya horizontal, desde detrás de la primera
//   vaivén   las manos se presionan una contra otra, en sentidos opuestos: la seña
//   palabra  aparece «SeñaPlay» debajo
//   reposo   logo estático, idéntico al SVG oficial

export const FPS = 30;

/** Ángulo (grados, sentido horario) que deja los dedos del logo apuntando hacia arriba. */
export const ANGULO_SALUDO = 78;
const AMPLITUD_ONDA = 10;
/**
 * Cuánto se mueve cada mano al presionarse (ver logoAnimado.mjs). El movimiento
 * siempre va hacia la otra mano, nunca se separan más que en el logo: así no se
 * destapa la parte de la mano de abajo que el dibujo oficial deja oculta.
 */
export const PRESION = Object.freeze({ desplazamiento: 16, giro: 5 });
/** Cuánto asoma la mano de abajo, hacia arriba, antes de ocupar su lugar: siempre queda tapada por la de arriba. */
const ENTRADA_INFERIOR = 70;
const ARCOS_SIGUEN_A_LAS_MANOS = 0.5;

/**
 * @typedef {object} Perfil
 * @property {number} duracion
 * @property {readonly [number, number]} entrada
 * @property {readonly [number, number]} saludo
 * @property {number} periodoOnda      el saludo dura un número entero de periodos
 * @property {readonly [number, number]} giro
 * @property {readonly [number, number]} inferior  aparición de la mano de abajo
 * @property {readonly [number, number]} vaiven
 * @property {number} ciclosVaiven
 * @property {number} arcos            instante en que salen los arcos
 * @property {readonly [number, number]} palabra
 */

/** @type {Readonly<Record<'completo' | 'corto', Perfil>>} */
export const PERFILES = Object.freeze({
  /** Para cerrar una publicación: 7 s, con el logo quieto al final. */
  completo: {
    duracion: 7,
    entrada: [0, 0.55],
    saludo: [0.35, 2.15],
    periodoOnda: 0.45,
    giro: [2.15, 3],
    inferior: [2.9, 3.5],
    vaiven: [3.5, 5.1],
    ciclosVaiven: 3,
    arcos: 3.5,
    palabra: [5.1, 5.7],
  },
  /** Para abrir una publicación: 4,2 s. */
  corto: {
    duracion: 4.2,
    entrada: [0, 0.4],
    saludo: [0.25, 1.25],
    periodoOnda: 1 / 3,
    giro: [1.25, 1.8],
    inferior: [1.7, 2.15],
    vaiven: [2.15, 3.05],
    ciclosVaiven: 2,
    arcos: 2.15,
    palabra: [3.05, 3.5],
  },
});

/** @param {string} nombre @returns {nombre is keyof typeof PERFILES} */
export function esPerfil(nombre) {
  return Object.prototype.hasOwnProperty.call(PERFILES, nombre);
}

/** @param {number} x */
const entre0y1 = (x) => Math.min(1, Math.max(0, x));
/** @param {number} t @param {readonly number[]} ventana */
const progreso = (t, [inicio, fin]) => entre0y1((t - inicio) / (fin - inicio));
/** @param {number} u */
const salida = (u) => 1 - (1 - u) ** 3;
/** @param {number} u */
const entradaYSalida = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);
/** @param {number} u */
const suave = (u) => u * u * (3 - 2 * u);
/**
 * Sube y baja suavemente: 0 en los extremos de la ventana, 1 en el centro.
 * @param {number} u @param {number} borde
 */
const sobre = (u, borde) => suave(entre0y1(u / borde)) * suave(entre0y1((1 - u) / borde));

/**
 * @typedef {object} EstadoLogo
 * @property {number} superiorOpacidad    mano de arriba (la del play)
 * @property {number} superiorEscala      alrededor del centro de la mano
 * @property {number} superiorSubida      unidades del logo (1024); positivo = hacia abajo
 * @property {number} giro                grados que le faltan a la mano de arriba para quedar horizontal
 * @property {number} onda                grados de saludo
 * @property {number} inferiorOpacidad    mano de abajo
 * @property {number} inferiorDesplazamiento unidades que le faltan para ocupar su lugar; positivo = hacia arriba
 * @property {number} presion             0 = posición del logo, 1 = manos lo más presionadas una contra otra
 * @property {readonly [number, number, number, number]} arcos opacidad de cada arco: dos a la izquierda y dos a la derecha
 * @property {number} arcosIzquierdaDy
 * @property {number} arcosDerechaDy
 * @property {number} palabraOpacidad
 * @property {number} palabraSubida
 */

/**
 * @param {number} t segundos desde el inicio
 * @param {keyof typeof PERFILES} [perfil]
 * @returns {EstadoLogo}
 */
export function estadoEn(t, perfil = 'completo') {
  const p = PERFILES[perfil];
  const entrada = salida(progreso(t, p.entrada));
  const inferior = progreso(t, p.inferior);

  const envolventeSaludo = sobre(progreso(t, p.saludo), 0.15);
  const onda = AMPLITUD_ONDA * envolventeSaludo * Math.sin((2 * Math.PI * (t - p.saludo[0])) / p.periodoOnda);

  const ventanaVaiven = progreso(t, p.vaiven);
  const presion = sobre(ventanaVaiven, 0.12) * ((1 - Math.cos(2 * Math.PI * p.ciclosVaiven * ventanaVaiven)) / 2);

  const arco = (/** @type {number} */ i) => salida(entre0y1((t - p.arcos - 0.07 * i) / 0.3));

  return {
    superiorOpacidad: entrada,
    superiorEscala: 0.86 + 0.14 * entrada,
    superiorSubida: 36 * (1 - entrada),
    giro: ANGULO_SALUDO * (1 - entradaYSalida(progreso(t, p.giro))),
    onda,
    inferiorOpacidad: suave(entre0y1(inferior / 0.6)),
    inferiorDesplazamiento: ENTRADA_INFERIOR * (1 - salida(inferior)),
    presion,
    arcos: [arco(0), arco(1), arco(2), arco(3)],
    arcosIzquierdaDy: -presion * PRESION.desplazamiento * ARCOS_SIGUEN_A_LAS_MANOS,
    arcosDerechaDy: presion * PRESION.desplazamiento * ARCOS_SIGUEN_A_LAS_MANOS,
    palabraOpacidad: salida(progreso(t, p.palabra)),
    palabraSubida: 26 * (1 - salida(progreso(t, p.palabra))),
  };
}

/** @param {keyof typeof PERFILES} perfil @param {number} [fps] */
export function totalDeFotogramas(perfil, fps = FPS) {
  return Math.round(fps * PERFILES[perfil].duracion);
}
