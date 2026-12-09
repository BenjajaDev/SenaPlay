// Compone los 8 SVG de Gesti (4 poses × {normal, parpadeo}) a partir de partes
// compartidas (defs con degradés, cuerpo, cabeza, ojos, cejas, boca, alas y
// efectos por pose) y los escribe en assets/mascota/src/.
//
// Así el parpadeo queda alineado al píxel con su pose (solo cambia el grupo de
// ojos) y no se repite SVG a mano.
//
// Uso:    node scripts/mascota/componer.mjs
// Luego:  NODE_PATH=$(npm root -g) node scripts/mascota/rasterizar.mjs
//
// Los colores salen de `mascotColors` (src/shared/theme/tokens/colors.js): se
// lee ese archivo como texto y se evalúa el objeto, así no hay una segunda
// tabla que mantener.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const destino = join(raiz, 'assets', 'mascota', 'src');

function cargarPaleta() {
  const fuente = readFileSync(join(raiz, 'src', 'shared', 'theme', 'tokens', 'colors.js'), 'utf8');
  const m = fuente.match(/export const mascotColors = (\{[\s\S]*?\n\});/);
  if (!m) throw new Error('No se encontró mascotColors en tokens/colors.js');
  return new Function(`return (${m[1]})`)();
}
const C = cargarPaleta();

// ---------------------------------------------------------------- defs
const stop = (o, c, a) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`;
const radial = (id, cx, cy, rad, stops) =>
  `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${rad}">${stops.map((s) => stop(...s)).join('')}</radialGradient>`;
const lineal = (id, x1, y1, x2, y2, stops) =>
  `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map((s) => stop(...s)).join('')}</linearGradient>`;

const CUERPO = 'M256,240 C346,240 382,300 385,365 C387,420 340,452 256,452 C172,452 125,420 127,365 C130,300 166,240 256,240 Z';

function defs() {
  return `<defs>
    ${radial('gCuerpo', 0.32, 0.22, 0.95, [[0, C.oliveLight], [0.5, C.olive], [1, C.oliveDark]])}
    ${radial('gCabeza', 0.3, 0.2, 0.95, [[0, C.oliveLight], [0.5, C.olive], [1, C.oliveDark]])}
    ${radial('gVientre', 0.35, 0.25, 0.9, [[0, C.yellowLight], [0.55, C.yellow], [1, C.yellowDark]])}
    ${radial('gRojo', 0.35, 0.3, 0.85, [[0, C.redLight], [0.6, C.red], [1, C.redDark]])}
    ${lineal('gAla', 0, 0, 1, 1, [[0, C.blueLight], [0.5, C.blue], [1, C.blueDark]])}
    ${lineal('gDedo', 0, 1, 0.3, 0, [[0, C.blue], [0.6, C.blue], [1, C.blueLight]])}
    ${lineal('gPico', 0.1, 0, 0.9, 1, [[0, C.beakLight], [0.55, C.beak], [1, C.beakShade]])}
    ${lineal('gPata', 0, 0, 0, 1, [[0, C.beakShade], [1, C.feetDark]])}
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
  const plumas = [[218, 366], [256, 360], [294, 366], [236, 392], [276, 392]]
    .map(([x, y]) => `<path d="M${x - 11},${y} Q${x},${y + 9} ${x + 11},${y}"/>`)
    .join('');
  return `<g id="cuerpo">
    <path d="${CUERPO}" fill="url(#gCuerpo)"/>
    <g clip-path="url(#cuerpo)">
      <ellipse cx="256" cy="392" rx="84" ry="62" fill="url(#gVientre)"/>
      <ellipse cx="256" cy="420" rx="44" ry="28" fill="url(#gRojo)"/>
      <g fill="none" stroke="${C.yellowDark}" stroke-width="3" stroke-linecap="round" opacity="0.4">${plumas}</g>
      <ellipse cx="170" cy="330" rx="16" ry="48" fill="${C.oliveLight}" opacity="0.4" transform="rotate(6 170 330)"/>
      <!-- Sombra de oclusión: la cabeza da sombra sobre el cuerpo -->
      <ellipse cx="256" cy="290" rx="130" ry="34" fill="url(#gOclusion)"/>
      <!-- Luz de borde (rim light) abajo a la derecha -->
      <path d="M366,330 C376,380 350,428 296,447" fill="none" stroke="${C.oliveLight}" stroke-width="6" stroke-linecap="round" opacity="0.55"/>
    </g>
    <path d="${CUERPO}" fill="none" stroke="${C.oliveDeep}" stroke-width="4.5" stroke-linejoin="round"/>
  </g>`;
}

function patas() {
  const pata = (cx) =>
    `<g><ellipse cx="${cx}" cy="446" rx="30" ry="11"/>${[-20, 0, 20]
      .map((d) => `<circle cx="${cx + d}" cy="${d === 0 ? 456 : 453}" r="9"/>`)
      .join('')}</g>`;
  return `<g id="patas" fill="url(#gPata)" stroke="${C.feetDark}" stroke-width="3">${pata(206)}${pata(306)}</g>`;
}

function bufanda() {
  return `<g id="bufanda" stroke="${C.scarfDeep}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M148,282 Q256,330 364,282 L368,312 Q256,362 144,312 Z" fill="url(#gBufanda)"/>
    <path d="M168,300 Q256,344 346,300" fill="none" stroke="${C.scarfLight}" stroke-width="4" opacity="0.7"/>
    <path d="M196,318 Q256,342 316,318" fill="none" stroke="${C.scarfDeep}" stroke-width="3" opacity="0.45"/>
  </g>`;
}

function nudo() {
  return `<g id="nudo" stroke="${C.scarfDeep}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M314,326 L303,384 Q319,393 332,381 L338,334 Z" fill="url(#gBufanda)"/>
    <path d="M334,330 L352,382 Q367,386 373,372 L357,322 Z" fill="url(#gBufanda)"/>
    <circle cx="334" cy="322" r="20" fill="url(#gBufanda)"/>
    <path d="M324,314 Q334,308 344,314" fill="none" stroke="${C.scarfLight}" stroke-width="4" opacity="0.8"/>
    <path d="M318,334 Q334,342 350,334" fill="none" stroke="${C.scarfDeep}" stroke-width="3" opacity="0.5"/>
  </g>`;
}

// ---------------------------------------------------------------- cabeza
const OJO_L = { x: 190, y: 178 };
const OJO_R = { x: 322, y: 178 };

function ojoAbierto(o, [lx, ly], id) {
  const ix = o.x + lx;
  const iy = o.y + ly;
  return `<g class="ojo-abierto">
    <clipPath id="${id}"><ellipse cx="${o.x}" cy="${o.y}" rx="38" ry="44"/></clipPath>
    <ellipse cx="${o.x}" cy="${o.y}" rx="38" ry="44" fill="url(#gEsclera)"/>
    <g clip-path="url(#${id})">
      <circle cx="${ix}" cy="${iy}" r="27" fill="url(#gIris)"/>
      <circle cx="${ix}" cy="${iy}" r="13" fill="${C.pupil}"/>
      <ellipse cx="${o.x}" cy="${o.y - 30}" rx="40" ry="18" fill="url(#gPalpebra)"/>
      <circle cx="${ix - 8}" cy="${iy - 10}" r="8.5" fill="${C.white}"/>
      <circle cx="${ix + 10}" cy="${iy + 11}" r="4" fill="${C.white}" opacity="0.92"/>
    </g>
    <ellipse cx="${o.x}" cy="${o.y}" rx="38" ry="44" fill="none" stroke="${C.oliveDeep}" stroke-width="3" opacity="0.85"/>
  </g>`;
}

function ojoCerrado(o, dir) {
  // Arco feliz con pestañita hacia afuera.
  return `<g class="ojo-cerrado" fill="none" stroke="${C.oliveDeep}" stroke-linecap="round" stroke-linejoin="round">
    <path d="M${o.x - 28},${o.y + 8} Q${o.x},${o.y - 26} ${o.x + 28},${o.y + 8}" stroke-width="8"/>
    <path d="M${o.x + dir * 28},${o.y + 8} L${o.x + dir * 38},${o.y + 1}" stroke-width="5"/>
  </g>`;
}

function ojos(pose, cerrados) {
  const anillos = [OJO_L, OJO_R]
    .map((o) => `<ellipse cx="${o.x}" cy="${o.y}" rx="43" ry="49" fill="url(#gAnillo)"/>`)
    .join('');
  const interior = cerrados
    ? ojoCerrado(OJO_L, -1) + ojoCerrado(OJO_R, 1)
    : ojoAbierto(OJO_L, pose.mirada, 'recorteOjoL') + ojoAbierto(OJO_R, pose.mirada, 'recorteOjoR');
  return `<g id="ojos">${anillos}${interior}</g>`;
}

function cejas(pose) {
  // [desplazamiento vertical, giro en grados, altura del arco]
  const ceja = (o, [dy, rot, arco]) => {
    const y = o.y - 62 + dy;
    return `<path d="M${o.x - 22},${y + 5} Q${o.x},${y - arco} ${o.x + 22},${y + 3}" transform="rotate(${rot} ${o.x} ${y})"/>`;
  };
  return `<g id="cejas" fill="none" stroke="${C.oliveDeep}" stroke-width="6" stroke-linecap="round">${ceja(OJO_L, pose.cejas[0])}${ceja(OJO_R, pose.cejas[1])}</g>`;
}

function mejillas() {
  return `<g id="mejillas"><ellipse cx="168" cy="238" rx="25" ry="16" fill="url(#gMejilla)"/><ellipse cx="344" cy="238" rx="25" ry="16" fill="url(#gMejilla)"/></g>`;
}

function pico(abierto) {
  const sup = 'M232,202 Q256,180 280,202 Q290,226 274,242 Q256,252 238,242 Q222,226 232,202 Z';
  const supCerrado = 'M232,200 Q256,178 280,200 Q292,224 277,246 Q268,262 256,272 Q246,260 235,246 Q220,224 232,200 Z';
  const brillo = '<path d="M238,198 Q256,188 274,198" fill="none" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round" opacity="0.85"/>';
  const trazo = `stroke="${C.beakOutline}" stroke-width="4.5" stroke-linejoin="round"`;
  if (!abierto) {
    return `<g id="pico"><path d="${supCerrado}" fill="url(#gPico)" ${trazo}/>
      <path d="M236,244 Q256,252 276,244" fill="none" stroke="${C.beakOutline}" stroke-width="3" stroke-linecap="round" opacity="0.7"/>${brillo}</g>`;
  }
  return `<g id="pico">
    <path d="M228,238 Q256,230 284,238 Q292,282 256,290 Q220,282 228,238 Z" fill="url(#gPico)" ${trazo}/>
    <path d="M238,242 Q256,235 274,242 Q277,274 256,280 Q235,274 238,242 Z" fill="${C.mouth}"/>
    <ellipse cx="256" cy="270" rx="13" ry="7.5" fill="${C.tongue}"/>
    <path d="${sup}" fill="url(#gPico)" ${trazo}/>${brillo}
  </g>`;
}

function cabeza(pose, cerrados) {
  return `<g id="cabeza" transform="rotate(${pose.inclinacion} 256 282)">
    <!-- Penacho de tres plumas -->
    <g fill="url(#gCuerpo)" stroke="${C.oliveDeep}" stroke-width="3.5">
      <path d="M262,66 Q236,36 252,18 Q272,34 276,68 Z"/>
      <path d="M278,64 Q272,30 296,20 Q304,42 292,68 Z"/>
      <path d="M244,68 Q214,48 218,28 Q240,36 254,68 Z"/>
    </g>
    <ellipse cx="256" cy="168" rx="134" ry="116" fill="url(#gCabeza)"/>
    <!-- Luz de borde sutil abajo a la derecha -->
    <path d="M372,214 A134,116 0 0 1 306,272" fill="none" stroke="${C.oliveLight}" stroke-width="5" stroke-linecap="round" opacity="0.55"/>
    <ellipse cx="256" cy="168" rx="134" ry="116" fill="none" stroke="${C.oliveDeep}" stroke-width="4.5"/>
    <!-- Brillo especular en la coronilla -->
    <ellipse cx="204" cy="86" rx="42" ry="13" transform="rotate(-20 204 86)" fill="#FFFFFF" opacity="0.38"/>
    <circle cx="254" cy="73" r="5" fill="#FFFFFF" opacity="0.5"/>
    ${mejillas()}
    ${ojos(pose, cerrados)}
    ${cejas(pose)}
    ${pico(pose.picoAbierto)}
  </g>`;
}

// ---------------------------------------------------------------- alas
// El ala apunta hacia arriba en coordenadas locales (hombro en 0,0); `rot` la
// gira. Termina en 4 plumas primarias redondeadas que se leen como dedos.
const ABIERTA = [{ x: -21, a: -28, l: 34 }, { x: -7, a: -9, l: 41 }, { x: 7, a: 9, l: 41 }, { x: 21, a: 28, l: 34 }];
const INDICE = [{ x: -22, a: -12, l: 20 }, { x: -4, a: 0, l: 64 }, { x: 12, a: 9, l: 22 }, { x: 25, a: 17, l: 18 }];
const RELAJADA = [{ x: -21, a: -7, l: 20 }, { x: -7, a: -2, l: 25 }, { x: 7, a: 2, l: 25 }, { x: 21, a: 7, l: 20 }];
const PUNO = [{ x: -21, a: -10, l: 20 }, { x: -7, a: -3, l: 24 }, { x: 7, a: 3, l: 24 }, { x: 21, a: 10, l: 20 }];

function ala({ x, y, rot, esc = 1, dedos }) {
  const w = 9.5;
  const trazo = `stroke="${C.blueDark}" stroke-width="3.5" stroke-linejoin="round"`;
  const base = (d) => `translate(${d.x} -86) rotate(${d.a})`;
  const plumas = dedos
    .map((d) => `<rect x="${-w}" y="${-d.l}" width="${2 * w}" height="${d.l + 14}" rx="${w}" fill="url(#gDedo)" ${trazo} transform="${base(d)}"/>`)
    .join('');
  const brillos = dedos
    .map((d) => `<path d="M-4,${-d.l + 8} L-4,${-d.l + 16}" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.5" transform="${base(d)}"/>`)
    .join('');
  return `<g class="ala" transform="translate(${x} ${y}) rotate(${rot}) scale(${esc})">
    ${plumas}
    <path d="M-26,4 C-37,-22 -33,-62 -25,-88 Q0,-99 25,-88 C33,-62 37,-22 26,4 Q0,16 -26,4 Z" fill="url(#gAla)" ${trazo}/>
    <path d="M-14,-10 C-18,-34 -16,-58 -12,-76" fill="none" stroke="${C.blueDark}" stroke-width="3" stroke-linecap="round" opacity="0.35"/>
    <path d="M10,-6 C14,-30 14,-54 11,-72" fill="none" stroke="${C.blueDark}" stroke-width="3" stroke-linecap="round" opacity="0.3"/>
    <ellipse cx="-17" cy="-48" rx="4.5" ry="22" fill="#FFFFFF" opacity="0.28" transform="rotate(3 -17 -48)"/>
    ${brillos}
  </g>`;
}

// ---------------------------------------------------------------- efectos
// Arcos de movimiento: la trayectoria de la seña. Rasgo de marca, en dorado.
const arco = (d, w = 7) => `<path d="${d}" fill="none" stroke="${C.yellow}" stroke-width="${w}" stroke-linecap="round"/>`;
function destello(x, y, s) {
  const k = s * 0.14;
  return `<path d="M${x},${y - s} Q${x + k},${y - k} ${x + s},${y} Q${x + k},${y + k} ${x},${y + s} Q${x - k},${y + k} ${x - s},${y} Q${x - k},${y - k} ${x},${y - s} Z" fill="${C.yellow}" stroke="${C.yellowDark}" stroke-width="2.5" stroke-linejoin="round"/>`;
}

// ---------------------------------------------------------------- poses
const ALA_RELAJADA_IZQ = () => ala({ x: 154, y: 322, rot: 198, esc: 0.82, dedos: RELAJADA });

const POSES = {
  saluda: {
    inclinacion: 6,
    mirada: [5, -3],
    cejas: [[-2, -8, 7], [-6, 8, 9]],
    picoAbierto: true,
    alas: () => ALA_RELAJADA_IZQ() + ala({ x: 372, y: 322, rot: 20, esc: 0.98, dedos: ABIERTA }),
    efectos: () => arco('M452,178 Q474,214 456,252') + arco('M470,160 Q502,214 474,268', 6) + arco('M436,150 Q446,134 462,130', 6),
  },
  senala: {
    inclinacion: 5,
    mirada: [9, 1],
    cejas: [[0, 4, 6], [-4, 4, 7]],
    picoAbierto: false,
    alas: () => ALA_RELAJADA_IZQ() + ala({ x: 358, y: 322, rot: 88, esc: 0.9, dedos: INDICE }),
    efectos: () => arco('M478,268 Q492,286 478,304', 6) + arco('M490,262 Q506,288 490,314', 6),
  },
  celebra: {
    inclinacion: -3,
    mirada: [0, -3],
    cejas: [[-8, -10, 8], [-8, 10, 8]],
    picoAbierto: true,
    alas: () => ala({ x: 140, y: 322, rot: -26, dedos: ABIERTA }) + ala({ x: 372, y: 322, rot: 26, dedos: ABIERTA }),
    efectos: () =>
      arco('M52,196 Q34,230 52,264') + arco('M30,214 Q20,232 30,252', 6) +
      arco('M460,196 Q478,230 460,264') + arco('M482,214 Q492,232 482,252', 6) +
      destello(70, 120, 24) + destello(446, 104, 28) + destello(356, 34, 16) +
      destello(40, 330, 14) + destello(474, 340, 16),
  },
  piensa: {
    inclinacion: -7,
    mirada: [8, -9],
    cejas: [[-14, -12, 9], [4, 10, 5]],
    picoAbierto: false,
    alas: () => ALA_RELAJADA_IZQ() + ala({ x: 370, y: 326, rot: -52, esc: 0.98, dedos: PUNO }),
    efectos: () =>
      `<circle cx="408" cy="150" r="7" fill="${C.yellow}"/><circle cx="436" cy="118" r="9" fill="${C.yellow}"/>` +
      `<text x="452" y="96" font-family="Poppins, Arial, sans-serif" font-weight="700" font-size="64" fill="${C.yellow}" stroke="${C.yellowDark}" stroke-width="2" text-anchor="middle">?</text>`,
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
