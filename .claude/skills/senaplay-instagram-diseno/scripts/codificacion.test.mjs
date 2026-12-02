// @ts-check
// node --test .claude/skills/senaplay-instagram-diseno/scripts/*.test.mjs
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONTENEDORES_CON_ALFA, argumentosFfmpeg, esContenedor, tieneAlfa } from './codificacion.mjs';

const entrada = 'f%04d.png';
const valorDe = (/** @type {string[]} */ args, /** @type {string} */ opcion) => args[args.indexOf(opcion) + 1];

describe('codificación', () => {
  it('el mp4 es opaco, H.264 y bt709', () => {
    const args = argumentosFfmpeg({ entrada, salida: 'a.mp4', fps: 30, contenedor: 'mp4' });
    assert.equal(valorDe(args, '-c:v'), 'libx264');
    assert.equal(valorDe(args, '-pix_fmt'), 'yuv420p');
    assert.equal(valorDe(args, '-colorspace'), 'bt709');
    assert.equal(valorDe(args, '-framerate'), '30');
    assert.equal(args.at(-1), 'a.mp4');
  });

  it('el webm conserva el canal alfa', () => {
    const args = argumentosFfmpeg({ entrada, salida: 'a.webm', fps: 30, contenedor: 'webm' });
    assert.equal(valorDe(args, '-c:v'), 'libvpx-vp9');
    assert.equal(valorDe(args, '-pix_fmt'), 'yuva420p');
    assert.equal(valorDe(args, '-auto-alt-ref'), '0');
  });

  it('el mov es ProRes 4444 con alfa de 16 bits', () => {
    const args = argumentosFfmpeg({ entrada, salida: 'a.mov', fps: 30, contenedor: 'mov' });
    assert.equal(valorDe(args, '-c:v'), 'prores_ks');
    assert.equal(valorDe(args, '-profile:v'), '4444');
    assert.equal(valorDe(args, '-pix_fmt'), 'yuva444p10le');
  });

  it('todos los contenedores con alfa usan un formato de píxel con alfa', () => {
    for (const contenedor of CONTENEDORES_CON_ALFA) {
      assert.equal(tieneAlfa(contenedor), true);
      const args = argumentosFfmpeg({ entrada, salida: `a.${contenedor}`, fps: 30, contenedor });
      assert.match(valorDe(args, '-pix_fmt'), /^yuva/);
    }
    assert.equal(tieneAlfa('mp4'), false);
  });

  it('reconoce los nombres', () => {
    assert.equal(esContenedor('webm'), true);
    assert.equal(esContenedor('gif'), false);
  });
});
