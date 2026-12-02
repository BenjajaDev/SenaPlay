// @ts-check
// node --test .claude/skills/senaplay-instagram-diseno/scripts/*.test.mjs
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ANGULO_SALUDO, FPS, PERFILES, esPerfil, estadoEn, totalDeFotogramas } from './animacionLogo.mjs';

const casiCero = (/** @type {number} */ n) => assert.ok(Math.abs(n) < 1e-9, `${n} ≠ 0`);
const perfiles = /** @type {const} */ (['completo', 'corto']);

for (const perfil of perfiles) {
  const p = PERFILES[perfil];
  describe(`línea de tiempo «${perfil}»`, () => {
    it('empieza con fondo vacío y solo la mano de arriba, de pie', () => {
      const e = estadoEn(0, perfil);
      assert.equal(e.superiorOpacidad, 0);
      assert.equal(e.inferiorOpacidad, 0);
      assert.equal(e.giro, ANGULO_SALUDO);
      assert.deepEqual(e.arcos, [0, 0, 0, 0]);
      assert.equal(e.palabraOpacidad, 0);
    });

    it('termina idéntico al logo estático y se queda quieto al menos 0,7 s', () => {
      assert.ok(p.duracion - p.palabra[1] >= 0.7, 'queda en reposo');
      for (const t of [p.palabra[1] + 0.1, p.duracion - 0.2, p.duracion]) {
        const e = estadoEn(t, perfil);
        assert.equal(e.superiorOpacidad, 1);
        assert.equal(e.superiorEscala, 1);
        casiCero(e.superiorSubida);
        assert.equal(e.inferiorOpacidad, 1);
        casiCero(e.inferiorDesplazamiento);
        casiCero(e.giro);
        casiCero(e.onda);
        casiCero(e.presion);
        casiCero(e.arcosIzquierdaDy);
        casiCero(e.arcosDerechaDy);
        assert.deepEqual(e.arcos, [1, 1, 1, 1]);
        assert.equal(e.palabraOpacidad, 1);
        casiCero(e.palabraSubida);
      }
    });

    it('saluda con una sola mano, de pie, sin presión ni arcos', () => {
      const e = estadoEn(p.saludo[0] + p.periodoOnda / 4, perfil);
      assert.equal(e.giro, ANGULO_SALUDO);
      assert.ok(e.superiorOpacidad > 0.9, 'la mano de arriba ya se ve');
      assert.equal(e.inferiorOpacidad, 0);
      assert.ok(Math.abs(e.onda) > 1, 'las manos se balancean');
      casiCero(e.presion);
      assert.deepEqual(e.arcos, [0, 0, 0, 0]);
    });

    it('en el vaivén las manos solo se presionan: nunca se separan más que en el logo', () => {
      let maxima = 0;
      for (let t = p.vaiven[0]; t <= p.vaiven[1]; t += 1 / FPS) {
        const e = estadoEn(t, perfil);
        assert.equal(e.giro, 0);
        assert.ok(e.presion >= -1e-9 && e.presion <= 1 + 1e-9, `presión ${e.presion}`);
        maxima = Math.max(maxima, e.presion);
      }
      assert.ok(maxima > 0.9, 'llega casi al máximo');
    });

    it('la mano de abajo aparece cuando la de arriba ya casi está horizontal, y siempre asoma hacia arriba', () => {
      const casiHorizontal = estadoEn(p.inferior[0], perfil);
      assert.ok(casiHorizontal.giro < 5, `giro ${casiHorizontal.giro}`);
      assert.equal(estadoEn(p.giro[0], perfil).inferiorOpacidad, 0);
      for (let t = p.inferior[0]; t <= p.inferior[1]; t += 1 / FPS) {
        const e = estadoEn(t, perfil);
        assert.ok(e.inferiorDesplazamiento >= -1e-9, 'nunca se desplaza hacia abajo, donde destaparía su parte oculta');
      }
      assert.equal(estadoEn(p.vaiven[0], perfil).inferiorOpacidad, 1);
    });

    it('la palabra entra después del vaivén', () => {
      assert.equal(estadoEn(p.vaiven[1] - 0.01, perfil).palabraOpacidad, 0);
      assert.ok(estadoEn(p.palabra[0] + 0.2, perfil).palabraOpacidad > 0);
    });
  });
}

describe('perfiles', () => {
  it('cuenta los fotogramas', () => {
    assert.equal(totalDeFotogramas('completo'), 210);
    assert.equal(totalDeFotogramas('corto'), 126);
  });

  it('el saludo dura un número entero de vaivenes', () => {
    for (const p of Object.values(PERFILES)) {
      const vaivenes = (p.saludo[1] - p.saludo[0]) / p.periodoOnda;
      assert.ok(Math.abs(vaivenes - Math.round(vaivenes)) < 1e-9);
    }
  });

  it('reconoce los nombres', () => {
    assert.equal(esPerfil('corto'), true);
    assert.equal(esPerfil('largo'), false);
  });
});
