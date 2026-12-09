// Compone los 8 SVG de Gesti (4 poses × {normal, parpadeo}) a partir de partes
// compartidas (defs con degradés, cuerpo, cabeza, ojos, cejas, pico, alas por
// pose y efectos por pose) y los escribe en assets/mascota/src/.
//
// Así el parpadeo queda alineado al píxel con su pose (solo cambia el grupo de
// ojos) y no se repite SVG a mano.
//
// Uso:    node scripts/mascota/componer.mjs
// Luego:  NODE_PATH=$(npm root -g) node scripts/mascota/rasterizar.mjs
//
// Los colores salen de `mascotColors` (src/shared/theme/tokens/colors.js): se
// lee ese archivo como texto y se extraen los pares `nombre: '#RRGGBB'` (sin
// evaluar código), así no hay una segunda tabla que mantener.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const destino = join(raiz, 'assets', 'mascota', 'src');

function cargarPaleta() {
  const fuente = readFileSync(join(raiz, 'src', 'shared', 'theme', 'tokens', 'colors.js'), 'utf8');
  const m = fuente.match(/export const mascotColors = (\{[\s\S]*?\n\});/);
  if (!m) throw new Error('No se encontró mascotColors en tokens/colors.js');
  const pares = [...m[1].matchAll(/^[ \t]*(\w+):[ \t]*'(#[0-9A-Fa-f]{6})'/gm)];
  if (pares.length === 0) throw new Error('mascotColors no tiene colores #RRGGBB');
  return Object.freeze(Object.fromEntries(pares.map(([, nombre, hex]) => [nombre, hex])));
}
const C = cargarPaleta();

// ---------------------------------------------------------------- defs
const stop = (o, c, a) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`;
const radial = (id, cx, cy, rad, stops) =>
  `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${rad}">${stops.map((s) => stop(...s)).join('')}</radialGradient>`;
const lineal = (id, x1, y1, x2, y2, stops) =>
  `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map((s) => stop(...s)).join('')}</linearGradient>`;

// Torso en pera: hombros estrechos, base ancha.
const CUERPO = 'M256,236 C334,236 366,296 382,360 C392,416 340,452 256,452 C172,452 120,416 130,360 C146,296 178,236 256,236 Z';

function defs() {
  return `<defs>
    ${radial('gCuerpo', 0.32, 0.22, 0.95, [[0, C.oliveLight], [0.5, C.olive], [1, C.oliveDark]])}
    ${radial('gCabeza', 0.3, 0.2, 0.95, [[0, C.oliveLight], [0.5, C.olive], [1, C.oliveDark]])}
    ${radial('gVientre', 0.35, 0.25, 0.9, [[0, C.yellowLight], [0.55, C.yellow], [1, C.yellowDark]])}
    ${radial('gRojo', 0.35, 0.3, 0.85, [[0, C.redLight], [0.6, C.red], [1, C.redDark]])}
    ${lineal('gAla', 0, 0, 1, 1, [[0, C.blueLight], [0.5, C.blue], [1, C.blueDark]])}
    ${lineal('gDedo', 0, 1, 0.3, 0, [[0, C.blue], [0.55, C.blue], [1, C.blueLight]])}
    ${lineal('gPico', 0.1, 0, 0.9, 1, [[0, C.beakLight], [0.5, C.beak], [1, C.beakShade]])}
    ${lineal('gBufanda', 0, 0, 0, 1, [[0, C.scarfLight], [0.5, C.scarf], [1, C.scarfShade]])}
    ${radial('gAnillo', 0.5, 0.5, 0.5, [[0.75, C.eyeRing, 0.6], [1, C.eyeRing, 0.25]])}
    ${radial('gEsclera', 0.4, 0.35, 0.8, [[0, C.sclera], [0.7, C.sclera], [1, C.scleraShade]])}
    ${radial('gIris', 0.5, 0.78, 0.8, [[0, C.irisLight], [0.55, C.iris], [1, C.pupil]])}
    ${lineal('gPalpebra', 0, 0, 0, 1, [[0, C.oliveDeep, 0.45], [1, C.oliveDeep, 0]])}
    ${radial('gMejilla', 0.5, 0.5, 0.5, [[0, C.cheek, 0.85], [0.6, C.cheek, 0.4], [1, C.cheek, 0]])}
    ${radial('gSuelo', 0.5, 0.5, 0.5, [[0, C.shadow, 0.34], [1, C.shadow, 0]])}
    ${radial('gOclusion', 0.5, 0.5, 0.5, [[0, C.oliveDeep, 0.5], [1, C.oliveDeep, 0]])}
    <clipPath id="cuerpo"><path d="${CUERPO}"/></clipPath>
    <!-- Halo blanco de 4 px (estilo sticker) para que se lea sobre fondos oscuros -->
    <filter id="halo" x="-5%" y="-5%" width="110%" height="110%">
      <feMorphology in="SourceAlpha" operator="dilate" radius="4" result="grueso"/>
      <feFlood flood-color="${C.white}"/>
      <feComposite in2="grueso" operator="in" result="blanco"/>
      <feMerge><feMergeNode in="blanco"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>`;
}

// ---------------------------------------------------------------- cuerpo
function cola() {
  const p = (cx, rot, ry) => `<ellipse cx="${cx}" cy="452" rx="19" ry="${ry}" transform="rotate(${rot} ${cx} 452)"/>`;
  return `<g id="cola" fill="url(#gAla)" stroke="${C.blueDark}" stroke-width="4">${p(224, 15, 29)}${p(288, -15, 29)}${p(256, 0, 33)}</g>`;
}

function cuerpo() {
  // Chevrones suaves de plumas en el vientre.
  const plumas = [[220, 366], [256, 360], [292, 366], [238, 392], [274, 392]]
    .map(([x, y]) => `<path d="M${x - 11},${y} Q${x},${y + 9} ${x + 11},${y}"/>`)
    .join('');
  return `<g id="cuerpo">
    <path d="${CUERPO}" fill="url(#gCuerpo)"/>
    <g clip-path="url(#cuerpo)">
      <ellipse cx="256" cy="394" rx="84" ry="62" fill="url(#gVientre)"/>
      <ellipse cx="256" cy="422" rx="44" ry="28" fill="url(#gRojo)"/>
      <g fill="none" stroke="${C.yellowDark}" stroke-width="3" stroke-linecap="round" opacity="0.4">${plumas}</g>
      <ellipse cx="164" cy="340" rx="16" ry="48" fill="${C.oliveLight}" opacity="0.4" transform="rotate(8 164 340)"/>
      <!-- Sombra de oclusión: la cabeza da sombra sobre el cuerpo -->
      <ellipse cx="256" cy="284" rx="120" ry="32" fill="url(#gOclusion)"/>
      <!-- Luz de borde (rim light) abajo a la derecha -->
      <path d="M368,336 C380,384 352,430 298,447" fill="none" stroke="${C.oliveLight}" stroke-width="6" stroke-linecap="round" opacity="0.55"/>
    </g>
    <path d="${CUERPO}" fill="none" stroke="${C.oliveDeep}" stroke-width="4.5" stroke-linejoin="round"/>
  </g>`;
}

// Garras de loro: tarso corto y dos dedos hacia adelante con uñita.
function patas() {
  const dedo = (cx, dx) => {
    const x1 = cx + dx * 0.4;
    const x2 = cx + dx;
    return `<path d="M${x1},446 L${x2},460" stroke="${C.feetDark}" stroke-width="17"/>
      <path d="M${x1},446 L${x2},460" stroke="${C.beakShade}" stroke-width="11"/>
      <ellipse cx="${x2 + dx * 0.1}" cy="464" rx="3.5" ry="5" fill="${C.pupil}" stroke="none"/>`;
  };
  const pata = (cx) =>
    `<g>${dedo(cx, -20)}${dedo(cx, 20)}<ellipse cx="${cx}" cy="445" rx="15" ry="10" fill="${C.beakShade}" stroke="${C.feetDark}" stroke-width="3"/></g>`;
  return `<g id="patas" stroke-linecap="round" fill="none">${pata(210)}${pata(302)}</g>`;
}

// Bufanda más chica: cinta alrededor del cuello, justo bajo el mentón.
function bufanda() {
  return `<g id="bufanda" stroke="${C.scarfDeep}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M160,272 Q256,314 352,272 L358,300 Q256,346 154,300 Z" fill="url(#gBufanda)"/>
    <path d="M178,290 Q256,330 336,290" fill="none" stroke="${C.scarfLight}" stroke-width="4" opacity="0.7"/>
    <path d="M204,306 Q256,328 308,306" fill="none" stroke="${C.scarfDeep}" stroke-width="3" opacity="0.45"/>
  </g>`;
}

function nudo() {
  return `<g id="nudo" transform="translate(-26 -16)" stroke="${C.scarfDeep}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M314,326 L303,380 Q319,389 332,377 L338,334 Z" fill="url(#gBufanda)"/>
    <path d="M334,330 L352,378 Q367,382 373,368 L357,322 Z" fill="url(#gBufanda)"/>
    <circle cx="334" cy="322" r="19" fill="url(#gBufanda)"/>
    <path d="M325,314 Q334,309 343,314" fill="none" stroke="${C.scarfLight}" stroke-width="4" opacity="0.8"/>
    <path d="M319,333 Q334,341 349,333" fill="none" stroke="${C.scarfDeep}" stroke-width="3" opacity="0.5"/>
  </g>`;
}

// ---------------------------------------------------------------- cabeza
const OJO_L = { x: 192, y: 176 };
const OJO_R = { x: 320, y: 176 };

function ojoAbierto(o, [lx, ly], id) {
  const ix = o.x + lx;
  const iy = o.y + ly;
  return `<g class="ojo-abierto">
    <clipPath id="${id}"><ellipse cx="${o.x}" cy="${o.y}" rx="37" ry="43"/></clipPath>
    <ellipse cx="${o.x}" cy="${o.y}" rx="37" ry="43" fill="url(#gEsclera)"/>
    <g clip-path="url(#${id})">
      <circle cx="${ix}" cy="${iy}" r="26" fill="url(#gIris)"/>
      <circle cx="${ix}" cy="${iy}" r="13" fill="${C.pupil}"/>
      <ellipse cx="${o.x}" cy="${o.y - 30}" rx="40" ry="18" fill="url(#gPalpebra)"/>
      <circle cx="${ix - 8}" cy="${iy - 10}" r="8.5" fill="${C.white}"/>
      <circle cx="${ix + 10}" cy="${iy + 11}" r="4" fill="${C.white}" opacity="0.92"/>
    </g>
    <ellipse cx="${o.x}" cy="${o.y}" rx="37" ry="43" fill="none" stroke="${C.oliveDeep}" stroke-width="3" opacity="0.85"/>
  </g>`;
}

// Arco feliz oscuro con pestañita hacia afuera. `grueso` lo engorda (celebra).
function ojoCerrado(o, dir, grueso) {
  const w = grueso ? 12 : 9;
  return `<g class="ojo-cerrado" fill="none" stroke="${C.pupil}" stroke-linecap="round" stroke-linejoin="round">
    <path d="M${o.x - 28},${o.y + 8} Q${o.x},${o.y - 28} ${o.x + 28},${o.y + 8}" stroke-width="${w}"/>
    <path d="M${o.x + dir * 29},${o.y + 7} L${o.x + dir * 40},${o.y - 1}" stroke-width="${w - 3}"/>
  </g>`;
}

function ojos(pose, cerrados) {
  const anillos = [OJO_L, OJO_R]
    .map((o) => `<ellipse cx="${o.x}" cy="${o.y}" rx="42" ry="48" fill="url(#gAnillo)"/>`)
    .join('');
  const interior = cerrados
    ? ojoCerrado(OJO_L, -1, pose.arcoGrueso) + ojoCerrado(OJO_R, 1, pose.arcoGrueso)
    : ojoAbierto(OJO_L, pose.mirada, 'recorteOjoL') + ojoAbierto(OJO_R, pose.mirada, 'recorteOjoR');
  return `<g id="ojos">${anillos}${interior}</g>`;
}

function cejas(pose) {
  // [desplazamiento vertical, giro en grados, altura del arco]
  const ceja = (o, [dy, rot, arco]) => {
    const y = o.y - 60 + dy;
    return `<path d="M${o.x - 22},${y + 5} Q${o.x},${y - arco} ${o.x + 22},${y + 3}" transform="rotate(${rot} ${o.x} ${y})"/>`;
  };
  return `<g id="cejas" fill="none" stroke="${C.oliveDeep}" stroke-width="6" stroke-linecap="round">${ceja(OJO_L, pose.cejas[0])}${ceja(OJO_R, pose.cejas[1])}</g>`;
}

function mejillas() {
  return `<g id="mejillas"><ellipse cx="170" cy="234" rx="24" ry="15" fill="url(#gMejilla)"/><ellipse cx="342" cy="234" rx="24" ry="15" fill="url(#gMejilla)"/></g>`;
}

// Pico de loro: mandíbula superior ganchuda (escudo con punta hacia abajo) que
// cae sobre la inferior. Abierto: la mandíbula inferior baja y entre ambas se
// ve el interior con la lengua rosada.
function pico(abierto) {
  const trazo = `stroke="${C.beakOutline}" stroke-width="4.5" stroke-linejoin="round"`;
  const brillo = '<path d="M240,196 Q256,188 272,196" fill="none" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round" opacity="0.8"/>';
  const sombraGancho = `<path d="M238,236 Q256,250 274,236" fill="none" stroke="${C.beakOutline}" stroke-width="3" stroke-linecap="round" opacity="0.5"/>`;
  if (!abierto) {
    const sup = 'M226,204 C226,182 286,182 286,204 C290,230 276,254 256,278 C236,254 222,230 226,204 Z';
    return `<g id="pico" transform="translate(256 200) scale(0.9) translate(-256 -200)">
      <path d="M236,248 Q256,242 276,248 Q274,272 256,274 Q238,272 236,248 Z" fill="${C.beakShade}" ${trazo}/>
      <path d="${sup}" fill="url(#gPico)" ${trazo}/>${sombraGancho}${brillo}
    </g>`;
  }
  const sup = 'M226,204 C226,182 286,182 286,204 C290,224 278,240 256,252 C234,240 222,224 226,204 Z';
  return `<g id="pico" transform="translate(256 200) scale(0.9) translate(-256 -200)">
    <path d="M230,246 Q256,240 282,246 Q284,290 256,294 Q228,290 230,246 Z" fill="${C.beakShade}" ${trazo}/>
    <path d="M238,248 Q256,243 274,248 Q276,278 256,282 Q236,278 238,248 Z" fill="${C.mouth}"/>
    <ellipse cx="256" cy="272" rx="13" ry="8" fill="${C.tongue}"/>
    <path d="${sup}" fill="url(#gPico)" ${trazo}/>${brillo}
  </g>`;
}

function cabeza(pose, cerrados) {
  return `<g id="cabeza" transform="rotate(${pose.inclinacion} 256 276)">
    <!-- Penacho de tres plumas -->
    <g fill="url(#gCuerpo)" stroke="${C.oliveDeep}" stroke-width="3.5" transform="translate(0 6)">
      <path d="M262,66 Q236,36 252,18 Q272,34 276,68 Z"/>
      <path d="M278,64 Q272,30 296,20 Q304,42 292,68 Z"/>
      <path d="M244,68 Q214,48 218,28 Q240,36 254,68 Z"/>
    </g>
    <ellipse cx="256" cy="166" rx="126" ry="108" fill="url(#gCabeza)"/>
    <!-- Luz de borde sutil abajo a la derecha -->
    <path d="M364,212 A126,108 0 0 1 304,268" fill="none" stroke="${C.oliveLight}" stroke-width="5" stroke-linecap="round" opacity="0.55"/>
    <ellipse cx="256" cy="166" rx="126" ry="108" fill="none" stroke="${C.oliveDeep}" stroke-width="4.5"/>
    <!-- Brillo especular en la coronilla -->
    <ellipse cx="208" cy="88" rx="40" ry="12" transform="rotate(-20 208 88)" fill="#FFFFFF" opacity="0.38"/>
    <circle cx="254" cy="76" r="5" fill="#FFFFFF" opacity="0.5"/>
    ${mejillas()}
    ${ojos(pose, cerrados)}
    ${cejas(pose)}
    ${pico(pose.picoAbierto)}
  </g>`;
}

// ---------------------------------------------------------------- alas
// El ala apunta hacia arriba en coordenadas locales (hombro en 0,0, muñeca en
// y=-60); `rot` la gira. Es UNA forma azul ahusada (redonda en el hombro, fina
// en la muñeca) con dos filas de festón sugeridas con líneas, y de la muñeca
// salen en abanico 4 plumas primarias (los "dedos"): ahusadas, de punta
// redonda, levemente curvas y con raquis claro.
const MUNECA = -66;
const ABIERTA = [{ x: -16, a: -28, l: 48 }, { x: -5.5, a: -10, l: 58 }, { x: 5.5, a: 10, l: 58 }, { x: 16, a: 28, l: 48 }];
const INDICE = [{ x: -16, a: -14, l: 26 }, { x: -5.5, a: 0, l: 62 }, { x: 5.5, a: 8, l: 28 }, { x: 16, a: 15, l: 24 }];
const PLEGADA = [{ x: -10, a: -4, l: 36 }, { x: -3.5, a: -1, l: 42 }, { x: 3.5, a: 1, l: 42 }, { x: 10, a: 4, l: 36 }];
const PUNO = [{ x: -13, a: -9, l: 30 }, { x: -4.5, a: -3, l: 34 }, { x: 4.5, a: 3, l: 34 }, { x: 13, a: 9, l: 30 }];

// Pluma primaria: base en (0,0), punta en (curva,-l).
function pluma(d, w) {
  const c = Math.sign(d.a) * 3;
  const l = d.l;
  const ancho = w;
  return `<g transform="translate(${d.x} ${MUNECA}) rotate(${d.a})">
    <path d="M${-ancho * 0.7},14 C${-ancho},${-l * 0.45} ${-ancho + c},${-l + 9} ${c},${-l} C${ancho + c},${-l + 9} ${ancho},${-l * 0.45} ${ancho * 0.7},14 Z" fill="url(#gDedo)" stroke="${C.blueDark}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M0,8 Q${c * 0.4},${-l * 0.5} ${c * 0.9},${-l + 10}" fill="none" stroke="${C.blueLight}" stroke-width="2.5" stroke-linecap="round" opacity="0.65"/>
  </g>`;
}

function ala({ x, y, rot, esc = 1, an = 1, dedos }) {
  const orden = [...dedos].sort((p, q) => Math.abs(q.a) - Math.abs(p.a));
  const primarias = orden.map((d) => pluma(d, 10)).join('');
  const linea = `fill="none" stroke="${C.blueDark}" stroke-linecap="round" stroke-linejoin="round"`;
  return `<g class="ala" transform="translate(${x} ${y}) rotate(${rot}) scale(${esc * an} ${esc})">
    ${primarias}
    <path d="M0,14 C-22,14 -30,-6 -27,-26 C-25,-44 -16,-56 -12,-70 L12,-70 C16,-56 25,-44 27,-26 C30,-6 22,14 0,14 Z" fill="url(#gAla)" stroke="${C.blueDark}" stroke-width="3.5" stroke-linejoin="round"/>
    <!-- Festón de plumas sugerido (dos filas) -->
    <path d="M-24,-14 Q-16,-3 -8,-14 Q0,-3 8,-14 Q16,-3 24,-14" ${linea} stroke-width="3" opacity="0.4"/>
    <path d="M-19,-36 Q-12,-26 -5,-36 Q2,-26 9,-36 Q15,-28 19,-34" ${linea} stroke-width="3" opacity="0.35"/>
    <path d="M-13,-54 Q-6,-46 0,-54 Q6,-46 13,-54" ${linea} stroke-width="2.5" opacity="0.3"/>
    <ellipse cx="-15" cy="-28" rx="5" ry="17" fill="#FFFFFF" opacity="0.26" transform="rotate(6 -17 -26)"/>
  </g>`;
}

// ---------------------------------------------------------------- efectos
// Arcos de movimiento: la trayectoria de la seña. Rasgo de marca, en dorado.
const arco = (d, w = 7) => `<path d="${d}" fill="none" stroke="${C.yellow}" stroke-width="${w}" stroke-linecap="round"/>`;
function destello(x, y, s) {
  const k = s * 0.14;
  return `<path d="M${x},${y - s} Q${x + k},${y - k} ${x + s},${y} Q${x + k},${y + k} ${x},${y + s} Q${x - k},${y + k} ${x - s},${y} Q${x - k},${y - k} ${x},${y - s} Z" fill="${C.yellow}" stroke="${C.yellowDark}" stroke-width="2.5" stroke-linejoin="round"/>`;
}
// "?" dibujado como trazo (sin fuentes): contorno dorado oscuro + relleno dorado.
function interrogacion() {
  const d = 'M430,86 Q430,60 454,60 Q478,60 478,82 Q478,98 460,108 Q452,113 452,124';
  return (
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="${d}" stroke="${C.yellowDark}" stroke-width="17"/><path d="${d}" stroke="${C.yellow}" stroke-width="10"/></g>` +
    `<circle cx="452" cy="144" r="9" fill="${C.yellowDark}"/><circle cx="452" cy="144" r="6" fill="${C.yellow}"/>`
  );
}

// ---------------------------------------------------------------- poses
const ALA_RELAJADA_IZQ = () => ala({ x: 158, y: 322, rot: 187, esc: 0.9, an: 0.85, dedos: PLEGADA });

const POSES = {
  saluda: {
    inclinacion: 6,
    mirada: [5, -3],
    cejas: [[-2, -8, 7], [-6, 8, 9]],
    picoAbierto: true,
    alas: () => ALA_RELAJADA_IZQ() + ala({ x: 364, y: 324, rot: 14, esc: 0.95, dedos: ABIERTA }),
    efectos: () => arco('M456,176 Q478,214 460,254') + arco('M474,160 Q500,214 476,268', 6) + arco('M440,146 Q450,130 466,126', 6),
  },
  senala: {
    inclinacion: 5,
    mirada: [9, 1],
    cejas: [[0, 4, 6], [-4, 4, 7]],
    picoAbierto: false,
    alas: () => ALA_RELAJADA_IZQ() + ala({ x: 360, y: 322, rot: 88, esc: 0.88, dedos: INDICE }),
    efectos: () => arco('M486,288 Q498,318 486,348', 6) + arco('M496,298 Q502,318 496,338', 5),
  },
  celebra: {
    inclinacion: -3,
    mirada: [0, -3],
    cejas: [[-8, -10, 8], [-8, 10, 8]],
    picoAbierto: true,
    arcoGrueso: true,
    alas: () => ala({ x: 148, y: 324, rot: -20, esc: 0.95, dedos: ABIERTA }) + ala({ x: 364, y: 324, rot: 20, esc: 0.95, dedos: ABIERTA }),
    efectos: () =>
      arco('M40,190 Q22,226 40,262') + arco('M20,212 Q12,228 20,246', 6) +
      arco('M472,190 Q490,226 472,262') + arco('M492,212 Q500,228 492,246', 6) +
      destello(80, 112, 24) + destello(436, 100, 28) + destello(356, 34, 16) +
      destello(40, 334, 14) + destello(474, 344, 16),
  },
  piensa: {
    inclinacion: -7,
    mirada: [8, -9],
    cejas: [[-14, -12, 9], [4, 10, 5]],
    picoAbierto: false,
    alas: () => ALA_RELAJADA_IZQ() + ala({ x: 366, y: 326, rot: -52, esc: 0.98, dedos: PUNO }),
    efectos: () => `<circle cx="398" cy="168" r="5" fill="${C.yellow}"/><circle cx="416" cy="150" r="7" fill="${C.yellow}"/>` + interrogacion(),
  },
};

// ---------------------------------------------------------------- ensamblado
function componer(nombre, cerrados) {
  const pose = POSES[nombre];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Gesti, el loro tricahue de SeñaPlay. Pose: ${nombre}${cerrados ? ' (parpadeo)' : ''}.
     GENERADO por scripts/mascota/componer.mjs: no lo edites a mano.
     Lienzo 512x512, pies sobre y=460. Colores: mascotColors (docs/mascota/README.md). -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  ${defs()}
  <!-- Sombra de contacto (fuera del halo) -->
  <ellipse cx="256" cy="466" rx="128" ry="15" fill="url(#gSuelo)"/>
  <g id="gesti" filter="url(#halo)" stroke-linejoin="round" stroke-linecap="round">
    ${cola()}
    ${cuerpo()}
    ${patas()}
    ${bufanda()}
    ${cabeza(pose, cerrados)}
    ${nudo()}
    <g id="alas">${pose.alas()}</g>
    <g id="efectos">${pose.efectos()}</g>
  </g>
</svg>
`;
}

mkdirSync(destino, { recursive: true });
let n = 0;
for (const nombre of Object.keys(POSES)) {
  for (const cerrados of [false, true]) {
    writeFileSync(join(destino, `gesti_${nombre}${cerrados ? '_parpadeo' : ''}.svg`), componer(nombre, cerrados));
    n++;
  }
}
console.log(`Listo: ${n} SVG en assets/mascota/src`);
