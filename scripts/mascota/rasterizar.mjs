// Rasteriza los SVG de Gesti (assets/mascota/src) a PNG transparentes en
// 1x/2x/3x (160/320/480 px) y arma la hoja de personaje en docs/mascota.
//
// Uso:  node scripts/mascota/rasterizar.mjs
// Requiere Playwright con Chromium instalado globalmente (NO es dependencia
// del proyecto). Si no lo encuentra, define NODE_PATH a la carpeta global:
//   NODE_PATH=$(npm root -g) node scripts/mascota/rasterizar.mjs

import { createRequire } from 'node:module';
import { deflateSync, inflateSync, crc32 } from 'node:zlib';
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
    throw new Error(
      'No se encontró Playwright. Ejecuta: NODE_PATH=$(npm root -g) node scripts/mascota/rasterizar.mjs',
    );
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


// Recomprime el PNG sin pérdida (zlib nivel 9): Chromium guarda con compresión
// rápida y los degradés pesan ~25 % de más. No cambia ni un píxel.
function recomprimir(buf) {
  const idat = [];
  const otros = [];
  let p = 8;
  while (p < buf.length) {
    const largo = buf.readUInt32BE(p);
    const tipo = buf.toString('latin1', p + 4, p + 8);
    const datos = buf.subarray(p + 8, p + 8 + largo);
    if (tipo === 'IDAT') idat.push(datos);
    else otros.push([tipo, datos]);
    p += 12 + largo;
  }
  const comprimido = deflateSync(inflateSync(Buffer.concat(idat)), { level: 9, memLevel: 9 });
  const chunk = (tipo, datos) => {
    const cab = Buffer.alloc(8);
    cab.writeUInt32BE(datos.length, 0);
    cab.write(tipo, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([cab.subarray(4), datos])) >>> 0);
    return Buffer.concat([cab, datos, crc]);
  };
  const partes = [buf.subarray(0, 8)];
  for (const [tipo, datos] of otros) {
    if (tipo === 'IEND') partes.push(chunk('IDAT', comprimido));
    partes.push(chunk(tipo, datos));
  }
  return Buffer.concat(partes);
}
mkdirSync(destino, { recursive: true });
mkdirSync(docs, { recursive: true });

const archivos = readdirSync(origen).filter((f) => f.endsWith('.svg'));
for (const archivo of archivos) {
  const svg = readFileSync(join(origen, archivo), 'utf8');
  const base = archivo.replace('.svg', '');
  for (const [sufijo, ancho] of DENSIDADES) {
    writeFileSync(join(destino, `${base}${sufijo}.png`), recomprimir(await png(svg, ancho)));
  }
}

// Hoja de personaje: cada pose sobre blanco y sobre el fondo oscuro, con su
// versión parpadeo al lado.
const celda = (pose, fondo, parpadeo) => {
  const sufijoId = `${pose}${parpadeo ? 'p' : ''}${fondo.replace('#', '')}`;
  const svg = readFileSync(join(origen, `gesti_${pose}${parpadeo ? '_parpadeo' : ''}.svg`), 'utf8')
    .replace(/<\?xml[^>]*\?>/, '')
    .replace(/<!--[\s\S]*?-->/, '')
    // Ids únicos por celda: varios SVG en la misma página compartirían degradés, clips y filtro.
    .replace(/id="([^"]+)"/g, `id="$1-${sufijoId}"`)
    .replace(/url\(#([^)]+)\)/g, `url(#$1-${sufijoId})`);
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

// Póster de presentación: fondo azul marino, círculo amarillo y Gesti saludando.
const svgSaluda = readFileSync(join(origen, 'gesti_saluda.svg'), 'utf8')
  .replace(/<\?xml[^>]*\?>/, '')
  .replace(/<!--[\s\S]*?-->/, '')
  .replace('width="512" height="512"', 'width="880" height="880"');
await pagina.setViewportSize({ width: 1080, height: 1350 });
await pagina.setContent(`<html><body style="margin:0;width:1080px;height:1350px;background:#16224A;position:relative;overflow:hidden;font-family:Poppins,'Helvetica Neue',Arial,sans-serif;text-align:center">
  <div style="position:absolute;left:110px;top:250px;width:860px;height:860px;border-radius:50%;background:#F2C230"></div>
  <div style="position:absolute;left:100px;top:200px;width:880px;height:880px">${svgSaluda}</div>
  <div style="position:absolute;top:70px;width:100%;font-size:92px;font-weight:800;color:#fff;letter-spacing:-1px">¡Hola, soy Gesti!</div>
  <div style="position:absolute;top:1130px;width:100%;font-size:46px;font-weight:600;color:#F2C230">Practica Lengua de Señas Chilena conmigo</div>
  <div style="position:absolute;top:1210px;width:100%;font-size:34px;color:#C9D1F0">SeñaPlay · junto a la comunidad Sorda de Talca</div>
</body></html>`);
writeFileSync(join(docs, 'gesti_poster.png'), await pagina.screenshot({ type: 'png' }));

await navegador.close();
console.log(`Listo: ${archivos.length} SVG → ${archivos.length * DENSIDADES.length} PNG y hoja en docs/mascota/gesti_hoja.png`);
