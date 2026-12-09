// Rasteriza los SVG de Gesti (assets/mascota/src) a PNG transparentes en
// 1x/2x/3x (160/320/480 px) y arma la hoja de personaje en docs/mascota.
//
// Uso:  node scripts/mascota/rasterizar.mjs
// Requiere Playwright con Chromium instalado globalmente (NO es dependencia
// del proyecto). Si no lo encuentra, define NODE_PATH a la carpeta global:
//   NODE_PATH=$(npm root -g) node scripts/mascota/rasterizar.mjs

import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const origen = join(raiz, 'assets', 'mascota', 'src');
const destino = join(raiz, 'assets', 'mascota');
const docs = join(raiz, 'docs', 'mascota');

// Fondo del tema oscuro (token `background` de darkColors).
const FONDO_OSCURO = '#120F1D';
const POSES = ['saluda', 'senala', 'celebra', 'piensa'];
// Densidades de React Native: sufijo → ancho en px.
const DENSIDADES = [
  ['', 160],
  ['@2x', 320],
  ['@3x', 480],
];

function cargarPlaywright() {
  try {
    return require('playwright');
  } catch {
    const global = require('node:child_process').execSync('npm root -g').toString().trim();
    return require(join(global, 'playwright'));
  }
}

const { chromium } = cargarPlaywright();
const navegador = await chromium.launch();
const pagina = await navegador.newPage({ deviceScaleFactor: 1 });

async function png(svg, ancho) {
  await pagina.setViewportSize({ width: ancho, height: ancho });
  await pagina.setContent(
    `<html><body style="margin:0;background:transparent">` +
      `<div style="width:${ancho}px;height:${ancho}px">${svg.replace(/<\?xml[^>]*\?>/, '').replace(/<!--[\s\S]*?-->/, '')}</div>` +
      `</body></html>`,
  );
  await pagina.evaluate((w) => {
    const el = document.querySelector('svg');
    el.setAttribute('width', w);
    el.setAttribute('height', w);
  }, ancho);
  return pagina.screenshot({ omitBackground: true, type: 'png' });
}

mkdirSync(destino, { recursive: true });
mkdirSync(docs, { recursive: true });

const archivos = readdirSync(origen).filter((f) => f.endsWith('.svg'));
for (const archivo of archivos) {
  const svg = readFileSync(join(origen, archivo), 'utf8');
  const base = archivo.replace('.svg', '');
  for (const [sufijo, ancho] of DENSIDADES) {
    writeFileSync(join(destino, `${base}${sufijo}.png`), await png(svg, ancho));
  }
}

// Hoja de personaje: cada pose sobre blanco y sobre el fondo oscuro, con su
// versión parpadeo al lado.
const celda = (pose, fondo, parpadeo) => {
  const svg = readFileSync(join(origen, `gesti_${pose}${parpadeo ? '_parpadeo' : ''}.svg`), 'utf8')
    .replace(/<\?xml[^>]*\?>/, '')
    .replace(/<!--[\s\S]*?-->/, '')
    // Ids únicos por celda: varios SVG en la misma página compartirían el clip y el filtro.
    .replace(/id="(cuerpo|halo)"/g, `id="$1-${pose}${parpadeo ? 'p' : ''}${fondo.replace('#', '')}"`)
    .replace(/url\(#(cuerpo|halo)\)/g, `url(#$1-${pose}${parpadeo ? 'p' : ''}${fondo.replace('#', '')})`);
  return `<div class="c">${svg.replace('width="512" height="512"', 'width="200" height="200"')}</div>`;
};
const fila = (fondo, color) =>
  `<section style="background:${fondo};color:${color}">` +
  POSES.map(
    (p) =>
      `<figure>${celda(p, fondo, false)}${celda(p, fondo, true)}<figcaption>${p}</figcaption></figure>`,
  ).join('') +
  `</section>`;
const html = `<html><head><style>
  body{margin:0;font-family:sans-serif;width:1760px}
  section{display:flex;justify-content:center;gap:24px;padding:24px 0}
  figure{margin:0;text-align:center}
  .c{display:inline-block;width:200px;height:200px}
  figcaption{font-size:20px;font-weight:600;margin-top:4px}
</style></head><body>${fila('#FFFFFF', '#2B1733')}${fila(FONDO_OSCURO, '#F4F0FF')}</body></html>`;
await pagina.setViewportSize({ width: 1760, height: 600 });
await pagina.setContent(html);
const alto = await pagina.evaluate(() => Math.ceil([...document.querySelectorAll('section')].pop().getBoundingClientRect().bottom));
const hoja = await pagina.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1760, height: alto } });
writeFileSync(join(docs, 'gesti_hoja.png'), hoja);

await navegador.close();
console.log(`Listo: ${archivos.length} SVG → ${archivos.length * DENSIDADES.length} PNG y hoja en docs/mascota/gesti_hoja.png`);
