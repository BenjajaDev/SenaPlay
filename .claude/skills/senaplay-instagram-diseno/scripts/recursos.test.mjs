// @ts-check
// node --test .claude/skills/senaplay-instagram-diseno/scripts/*.test.mjs
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  CAJA_LOGOTIPO,
  CARPETA_SKILL,
  ajustarCajaLogotipo,
  prepararLogotipo,
  quitarFondoLogotipo,
  buscarArchivo,
  carpetasDeLogos,
  estadoDeLogos,
  mensajePedirArchivos,
  resolverImagen,
  rutaPoppins,
} from './recursos.mjs';

const existeEn = (/** @type {string[]} */ rutas) => (/** @type {string} */ ruta) => rutas.includes(ruta);

describe('carpetas de logos', () => {
  it('prioriza --logos, luego $SENAPLAY_LOGOS, el proyecto y la skill', () => {
    const carpetas = carpetasDeLogos({ opcion: '/a', entorno: '/b', cwd: '/proyecto', carpetaSkill: '/skill' });
    assert.deepEqual(carpetas, ['/a', '/b', '/proyecto/docs/marca/logos', '/skill/logos']);
  });

  it('omite las opciones vacías', () => {
    assert.deepEqual(carpetasDeLogos({ entorno: '', cwd: '/p', carpetaSkill: '/s' }), ['/p/docs/marca/logos', '/s/logos']);
  });
});

describe('búsqueda', () => {
  const carpetas = ['/a', '/b'];

  it('devuelve la primera coincidencia', () => {
    assert.equal(buscarArchivo('x.svg', carpetas, existeEn(['/b/x.svg', '/a/x.svg'])), '/a/x.svg');
    assert.equal(buscarArchivo('x.svg', carpetas, existeEn([])), null);
  });

  it('resuelve imágenes relativas a la pieza antes que por nombre', () => {
    const relativa = resolve('/piezas', 'fotos/club.jpg');
    assert.equal(resolverImagen('fotos/club.jpg', '/piezas', carpetas, existeEn([relativa])), relativa);
    assert.equal(resolverImagen('../x/logo.svg', '/piezas', carpetas, existeEn(['/b/logo.svg'])), '/b/logo.svg');
    assert.equal(resolverImagen('falta.png', '/piezas', carpetas, existeEn([])), null);
  });

  it('informa qué logos faltan', () => {
    const { logotipos, iconos } = estadoDeLogos(['/l'], existeEn(['/l/senaplay_logotipo_oscuro.svg']));
    assert.deepEqual(
      logotipos.map((l) => l.ruta),
      ['/l/senaplay_logotipo_oscuro.svg', null],
    );
    assert.ok(iconos.every((i) => i.ruta === null));
  });
});

describe('mensaje para pedir archivos', () => {
  it('pide los SVG oficiales cuando faltan logos', () => {
    const texto = mensajePedirArchivos(['senaplay_logotipo_claro.svg'], ['/l']);
    assert.match(texto, /pide a la persona los SVG oficiales/);
    assert.match(texto, /No los redibujes/);
  });

  it('pide el archivo, sin sustitutos, cuando falta otra imagen', () => {
    assert.match(mensajePedirArchivos(['club.jpg'], ['/l']), /No los reemplaces por imágenes generadas/);
  });
});

describe('Poppins', () => {
  it('encuentra las fuentes empaquetadas en la skill', () => {
    const ruta = rutaPoppins(900, { cwd: '/nada' });
    assert.equal(ruta, join(CARPETA_SKILL, 'fuentes', 'Poppins_900Black.ttf'));
  });

  it('acepta la estructura del paquete npm', () => {
    const ruta = '/np/700Bold/Poppins_700Bold.ttf';
    assert.equal(rutaPoppins(700, { cwd: '/x', opcion: '/np', carpetaSkill: '/s' }, existeEn([ruta])), ruta);
  });
});

describe('caja ajustada del logotipo', () => {
  const oficial = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><path d="M0 0"/></svg>';

  it('solo cambia el viewBox y el tamaño de la raíz', () => {
    const ajustado = ajustarCajaLogotipo(oficial);
    assert.match(ajustado, /viewBox="153.75 219 716 610" width="716" height="610"/);
    assert.ok(ajustado.endsWith('<path d="M0 0"/></svg>'), 'las formas quedan igual');
  });

  it('deja igual un SVG que no es el logotipo oficial', () => {
    const otro = '<svg viewBox="0 0 100 100" width="100" height="100"></svg>';
    assert.equal(ajustarCajaLogotipo(otro), otro);
    assert.equal(ajustarCajaLogotipo(ajustarCajaLogotipo(oficial)), ajustarCajaLogotipo(oficial));
  });

  it('la proporción coincide con la que usan las plantillas (≈ 0,852)', () => {
    assert.ok(Math.abs(CAJA_LOGOTIPO.alto / CAJA_LOGOTIPO.ancho - 0.852) < 0.001);
  });
});

describe('logotipo sin fondo', () => {
  const conFondo = '<svg viewBox="0 0 1024 1024" width="1024" height="1024"><rect width="1024" height="1024" fill="#140A1A"/><path fill="#FFBC10" d="M0 0"/></svg>';

  it('quita solo el rectángulo de fondo', () => {
    assert.equal(quitarFondoLogotipo(conFondo), '<svg viewBox="0 0 1024 1024" width="1024" height="1024"><path fill="#FFBC10" d="M0 0"/></svg>');
    assert.equal(quitarFondoLogotipo('<svg><rect width="10" height="10"/></svg>'), '<svg><rect width="10" height="10"/></svg>');
  });

  it('prepara el logotipo: caja ajustada y sin fondo', () => {
    const listo = prepararLogotipo(conFondo);
    assert.match(listo, /viewBox="153.75 219 716 610"/);
    assert.doesNotMatch(listo, /<rect/);
    assert.match(listo, /<path fill="#FFBC10" d="M0 0"\/>/);
  });
});
