// @ts-check
// node --test .claude/skills/senaplay-instagram-diseno/scripts/*.test.mjs
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PALETA,
  anchoLogoValido,
  cajaDentro,
  cajasSeCruzan,
  colorPermitido,
  contarPalabras,
  contraste,
  contrasteRequerido,
  esquinaDelLogo,
  proporcionLogoValida,
  hexARgb,
  normalizarColor,
  numeroDeLamina,
  peorContraste,
  revisarFicha,
  revisarVocabulario,
  varianteRequerida,
  zonaSegura,
  zonaUtil,
} from './reglas.mjs';

const cerca = (/** @type {number} */ a, /** @type {number} */ b) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≠ ${b}`);

describe('zonas', () => {
  it('post 4:5: la grilla 3:4 recorta 33,75 px por lado', () => {
    const z = zonaSegura('post');
    cerca(z.x0, 33.75);
    cerca(z.x1, 1046.25);
    cerca(z.y0, 0);
    cerca(z.y1, 1350);
  });

  it('cuadrado: la grilla 3:4 recorta 135 px por lado', () => {
    const z = zonaSegura('cuadrado');
    cerca(z.x0, 135);
    cerca(z.x1, 945);
  });

  it('story: manda la franja de interfaz del 14 % sobre el recorte de grilla', () => {
    const z = zonaSegura('story');
    cerca(z.x0, 0);
    cerca(z.y0, 268.8);
    cerca(z.y1, 1651.2);
  });

  it('la zona útil resta el margen de 6 % del ancho', () => {
    const u = zonaUtil('post');
    cerca(u.x0, 98.55);
    cerca(u.y0, 64.8);
    cerca(u.y1, 1285.2);
    cerca(zonaUtil('story').y0, 333.6);
  });
});

describe('logo', () => {
  it('reconoce cada esquina con tolerancia de 2 px', () => {
    assert.equal(esquinaDelLogo({ x0: 98, y0: 65, x1: 249, y1: 216 }, 'post'), 'superior-izquierda');
    assert.equal(esquinaDelLogo({ x0: 830, y0: 1134, x1: 981.45, y1: 1285.2 }, 'post'), 'inferior-derecha');
    assert.equal(esquinaDelLogo({ x0: 500, y0: 65, x1: 650, y1: 216 }, 'post'), null);
  });

  it('acepta anchos entre 12 % y 16 %', () => {
    assert.equal(anchoLogoValido(129.6, 'post'), true);
    assert.equal(anchoLogoValido(172.8, 'story'), true);
    assert.equal(anchoLogoValido(120, 'post'), false);
    assert.equal(anchoLogoValido(180, 'post'), false);
  });

  it('exige la proporción del SVG oficial (±2 %)', () => {
    assert.equal(proporcionLogoValida({ x0: 0, y0: 0, x1: 151.2, y1: 128.8 }, 610 / 716), true);
    assert.equal(proporcionLogoValida({ x0: 0, y0: 0, x1: 151.2, y1: 151.2 }, 610 / 716), false);
  });

  it('elige la versión según el fondo', () => {
    assert.equal(varianteRequerida(hexARgb(PALETA.oscuro)), 'oscuro');
    assert.equal(varianteRequerida(hexARgb(PALETA.moradoFin)), 'oscuro');
    assert.equal(varianteRequerida(hexARgb(PALETA.blanco)), 'claro');
    assert.equal(varianteRequerida(hexARgb(PALETA.amarilloInicio)), 'claro');
  });
});

describe('cajas', () => {
  it('detecta cruces y contención', () => {
    assert.equal(cajasSeCruzan({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 9, y0: 9, x1: 20, y1: 20 }), true);
    assert.equal(cajasSeCruzan({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 10, y0: 0, x1: 20, y1: 10 }), false);
    assert.equal(cajaDentro({ x0: 5, y0: 5, x1: 9, y1: 9 }, { x0: 0, y0: 0, x1: 10, y1: 10 }), true);
    assert.equal(cajaDentro({ x0: 5, y0: 5, x1: 15, y1: 9 }, { x0: 0, y0: 0, x1: 10, y1: 10 }), false);
  });
});

describe('color', () => {
  it('normaliza formatos CSS', () => {
    assert.equal(normalizarColor('#fff'), '#FFFFFF');
    assert.equal(normalizarColor('rgb(143, 30, 174)'), '#8F1EAE');
    assert.equal(normalizarColor('rgba(0, 0, 0, 0)'), null);
    assert.equal(normalizarColor('none'), null);
    assert.equal(normalizarColor('url("#degradado")'), null);
    assert.equal(normalizarColor('hsl(10 20% 30%)'), undefined);
  });

  it('limita los neutros al texto', () => {
    assert.equal(colorPermitido('#8F1EAE', 'grafico'), true);
    assert.equal(colorPermitido('#2B1733', 'texto'), true);
    assert.equal(colorPermitido('#2B1733', 'grafico'), false);
    assert.equal(colorPermitido('#000000', 'texto'), false);
    assert.equal(colorPermitido('#D333FF', 'grafico'), false);
  });

  it('calcula el contraste WCAG', () => {
    cerca(contraste(hexARgb('#FFFFFF'), hexARgb('#000000')), 21);
    cerca(Number(contraste(hexARgb('#FFFFFF'), hexARgb(PALETA.moradoInicio)).toFixed(2)), 7.08);
  });

  it('usa el peor píxel del fondo', () => {
    const fondo = [hexARgb(PALETA.moradoInicio), hexARgb(PALETA.moradoFin)];
    assert.ok(peorContraste(['#FFFFFF'], fondo) < 4.5);
    assert.ok(peorContraste(['#FFFFFF'], fondo) >= 3);
  });

  it('exige 3:1 solo a texto grande', () => {
    assert.equal(contrasteRequerido(52, 700), 3);
    assert.equal(contrasteRequerido(52, 400), 4.5);
    assert.equal(contrasteRequerido(67, 400), 3);
    assert.equal(contrasteRequerido(44, 700), 4.5);
  });
});

describe('texto', () => {
  it('cuenta palabras ignorando signos sueltos', () => {
    assert.equal(contarPalabras('¡Practica LSCh — todos los días! 🙌'), 5);
  });

  it('prohíbe «aprender» y avisa promesas', () => {
    const hallazgos = revisarVocabulario('Aprende señas y traduce al instante', 'imagen');
    assert.deepEqual(
      hallazgos.map((h) => h.nivel),
      ['error', 'aviso'],
    );
    assert.deepEqual(revisarVocabulario('Practica señas a tu ritmo', 'imagen'), []);
    assert.equal(revisarVocabulario('niños sordomudos', 'copy')[0]?.nivel, 'error');
    assert.equal(revisarVocabulario('el lenguaje de señas', 'copy')[0]?.nivel, 'aviso');
    assert.equal(revisarVocabulario('Nuestra IA actúa como intérprete', 'copy')[0]?.nivel, 'aviso');
  });

  it('acepta el aviso de alcance, que nombra a los intérpretes para decir que no los reemplaza', () => {
    const aviso = 'SeñaPlay no reemplaza a ninguna institución ni a intérpretes de lengua de señas. Solo busca cerrar la brecha.';
    assert.deepEqual(revisarVocabulario(aviso, 'copy'), []);
    assert.equal(revisarVocabulario(`${aviso} Aprende con nosotros.`, 'copy')[0]?.nivel, 'error');
  });
});

describe('ficha', () => {
  const ficha = (/** @type {string} */ notas) =>
    `# Pieza\n\n## Texto alternativo\nFondo morado con el texto «Practica a tu ritmo».\n\n## Copy\nPractica LSCh cada día. Síguenos para más.\n\n## Notas\n${notas}\n`;

  it('pasa una ficha completa', () => {
    assert.deepEqual(revisarFicha(ficha('Sin señas.'), { muestraSena: false }), []);
  });

  it('exige la nota de validación cuando hay una seña', () => {
    const errores = revisarFicha(ficha('Sin señas.'), { muestraSena: true });
    assert.equal(errores[0]?.regla, 'seña');
    const ok = revisarFicha(ficha('La seña debe validarla la comunidad sorda de Talca.'), { muestraSena: true });
    assert.deepEqual(ok, []);
  });

  it('en un carrusel solo la lámina 01 lleva copy', () => {
    const soloAlt = '## Texto alternativo\nLámina 2: «Juega a la memoria».\n';
    assert.deepEqual(revisarFicha(soloAlt, { muestraSena: false, exigeCopy: false }), []);
    assert.equal(revisarFicha(soloAlt, { muestraSena: false })[0]?.regla, 'copy');
    assert.equal(numeroDeLamina('03-juegos'), 3);
    assert.equal(numeroDeLamina('post-mensaje'), null);
  });

  it('exige invitación a seguir y límite de 150 palabras', () => {
    const sinInvitacion = '## Texto alternativo\nTexto.\n\n## Copy\nPractica LSCh.\n';
    assert.equal(revisarFicha(sinInvitacion, { muestraSena: false })[0]?.detalle, 'falta la invitación a seguir el proyecto');
    const largo = `## Texto alternativo\nTexto.\n\n## Copy\n${'palabra '.repeat(151)}síguenos\n`;
    assert.ok(revisarFicha(largo, { muestraSena: false }).some((h) => h.detalle.startsWith('152 palabras')));
  });
});
