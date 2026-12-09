import { act, render, screen, within } from '@testing-library/react-native';
import { Animated, StyleSheet } from 'react-native';
import meta from '../../../../assets/mascota/gesti_meta.json';
import useReducedMotion from '../../../core/a11y/useReducedMotion';
import { AppThemeProvider } from '../../theme/ThemeProvider';
import { Mascot } from '..';

jest.mock('../../../core/a11y/useReducedMotion', () => ({
  __esModule: true,
  default: jest.fn(),
  primeReducedMotion: jest.fn(),
}));

// Meta de prueba, mutable: cada test arma las poses que necesita.
jest.mock('../../../../assets/mascota/gesti_meta.json', () => ({ version: 1, suelo: 0.94, poses: {} }));

const POSES = ['saluda', 'senala', 'celebra', 'piensa'];
const EYES = [
  { cx: 0.4, cy: 0.4, rx: 0.05, ry: 0.05 },
  { cx: 0.62, cy: 0.42, rx: 0.05, ry: 0.05 },
];
const withEyes = () => ({ ojos: EYES, parpado: '#8DB82B', parpadoBorde: '#6D9020' });

const wrap = (ui) => <AppThemeProvider>{ui}</AppThemeProvider>;
// Temporizadores del parpadeo: los únicos con espera de 3 a 6 s.
const blinkTimers = (spy) => spy.mock.calls.filter(([, ms]) => ms >= 3000 && ms <= 6000);
const lidTimings = (spy) => spy.mock.calls.filter(([, config]) => config.duration === 70);

beforeEach(() => {
  jest.useFakeTimers();
  useReducedMotion.mockReturnValue(false);
  meta.poses = { saluda: withEyes(), senala: withEyes(), piensa: withEyes(), celebra: { ojos: [] } };
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Mascot', () => {
  test.each(POSES)('renderiza la pose %s con su etiqueta', async (pose) => {
    await render(wrap(<Mascot pose={pose} />));
    expect(screen.getByLabelText('Gesti, el loro tricahue de SeñaPlay')).toBeTruthy();
    expect(screen.getByTestId('mascot-image')).toBeTruthy();
  });

  test('por defecto es la pose saluda de 120 px, anunciada como imagen', async () => {
    await render(wrap(<Mascot />));
    const root = screen.getByTestId('mascot');
    expect(root.props.accessibilityRole).toBe('image');
    expect(StyleSheet.flatten(root.props.style)).toMatchObject({ width: 120, height: 120 });
  });

  test('decorative la oculta al lector de pantalla', async () => {
    await render(wrap(<Mascot decorative />));
    expect(screen.getByTestId('mascot', { includeHiddenElements: true }).props.accessible).toBe(false);
    expect(screen.queryByLabelText('Gesti, el loro tricahue de SeñaPlay')).toBeNull();
  });

  test('anima desde los pies: el origen de transformación sale del meta', async () => {
    await render(wrap(<Mascot size={100} />));
    expect(StyleSheet.flatten(screen.getByTestId('mascot-breath').props.style).transformOrigin).toBe('50% 94.0%');
  });

  describe('espejo', () => {
    test('mirrored aplica scaleX -1 y sin él no se espeja', async () => {
      const { rerender } = await render(wrap(<Mascot pose="senala" mirrored />));
      expect(StyleSheet.flatten(screen.getByTestId('mascot').props.style).transform).toEqual([{ scaleX: -1 }]);
      await rerender(wrap(<Mascot pose="senala" />));
      expect(StyleSheet.flatten(screen.getByTestId('mascot').props.style).transform).toBeUndefined();
    });

    test('los párpados viven dentro del contenedor espejado: se invierten con la imagen', async () => {
      await render(wrap(<Mascot pose="senala" size={100} mirrored />));
      const root = screen.getByTestId('mascot');
      const first = within(root).getByTestId('mascot-lid-0');
      // Misma posición en % del lienzo que sin espejo; el scaleX -1 del padre los lleva al otro lado.
      expect(StyleSheet.flatten(first.props.style).left).toBe('34.30%');
      expect(within(root).getByTestId('mascot-image')).toBeTruthy();
      expect(StyleSheet.flatten(root.props.style).transform).toEqual([{ scaleX: -1 }]);
    });
  });

  describe('párpados', () => {
    test('dibuja un párpado por ojo del meta, con su color y posición en %', async () => {
      await render(wrap(<Mascot pose="saluda" size={100} />));
      const lids = [screen.getByTestId('mascot-lid-0'), screen.getByTestId('mascot-lid-1')];
      expect(screen.queryByTestId('mascot-lid-2')).toBeNull();
      const style = StyleSheet.flatten(lids[0].props.style);
      expect(style).toMatchObject({
        position: 'absolute',
        left: '34.30%',
        top: '34.30%',
        backgroundColor: '#8DB82B',
        borderBottomColor: '#6D9020',
        transformOrigin: '50% 0%',
      });
      expect(style.width).toBeCloseTo(11.4);
      expect(StyleSheet.flatten(lids[1].props.style).left).toBe('56.30%');
    });

    test('sin meta para la pose no hay párpados ni temporizador de parpadeo', async () => {
      meta.poses = {};
      const setTimer = jest.spyOn(global, 'setTimeout');
      await render(wrap(<Mascot pose="saluda" />));
      expect(screen.queryByTestId('mascot-lid-0')).toBeNull();
      expect(blinkTimers(setTimer)).toHaveLength(0);
    });

    test('una pose con ojos cerrados en el meta (celebra) no parpadea', async () => {
      const setTimer = jest.spyOn(global, 'setTimeout');
      await render(wrap(<Mascot pose="celebra" />));
      expect(screen.queryByTestId('mascot-lid-0')).toBeNull();
      expect(blinkTimers(setTimer)).toHaveLength(0);
    });

    test('un meta con datos inválidos se ignora', async () => {
      meta.poses = { saluda: { ojos: [{ cx: 4, cy: 'x', rx: 0, ry: 0 }], parpado: 'verde' } };
      await render(wrap(<Mascot pose="saluda" />));
      expect(screen.queryByTestId('mascot-lid-0')).toBeNull();
    });

    test('parpadea: baja el párpado en ~70 ms y lo sube, cada 3 a 6 s', async () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.5); // espera de 4,5 s, parpadeo simple
      const setTimer = jest.spyOn(global, 'setTimeout');
      const timing = jest.spyOn(Animated, 'timing');
      await render(wrap(<Mascot />));
      expect(blinkTimers(setTimer)).toHaveLength(1);
      expect(lidTimings(timing)).toHaveLength(0);
      await act(async () => {
        jest.advanceTimersByTime(4600);
      });
      const calls = lidTimings(timing);
      expect(calls.map(([, config]) => config.toValue)).toEqual([1, 0]);
      expect(calls.every(([, config]) => config.useNativeDriver === true)).toBe(true);
    });

    test('a veces parpadea doble', async () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.05); // < 0.2: doble; espera ~3,1 s
      const timing = jest.spyOn(Animated, 'timing');
      await render(wrap(<Mascot />));
      await act(async () => {
        jest.advanceTimersByTime(3200);
      });
      expect(lidTimings(timing).map(([, config]) => config.toValue)).toEqual([1, 0, 1, 0]);
    });
  });

  describe('movimiento', () => {
    test('con reducir movimiento no inicia animaciones, no parpadea y no dibuja párpados', async () => {
      useReducedMotion.mockReturnValue(true);
      const setTimer = jest.spyOn(global, 'setTimeout');
      const loop = jest.spyOn(Animated, 'loop');
      const timing = jest.spyOn(Animated, 'timing');
      const { rerender } = await render(wrap(<Mascot pose="saluda" />));
      await rerender(wrap(<Mascot pose="celebra" />));
      await rerender(wrap(<Mascot pose="piensa" />));
      await act(async () => {
        jest.advanceTimersByTime(20000);
      });
      expect(loop).not.toHaveBeenCalled();
      expect(timing).not.toHaveBeenCalled();
      expect(blinkTimers(setTimer)).toHaveLength(0);
      expect(screen.queryByTestId('mascot-lid-0')).toBeNull();
      expect(screen.getByTestId('mascot-image')).toBeTruthy();
    });

    test('animated={false} también deja la imagen quieta', async () => {
      const setTimer = jest.spyOn(global, 'setTimeout');
      const loop = jest.spyOn(Animated, 'loop');
      await render(wrap(<Mascot animated={false} />));
      expect(loop).not.toHaveBeenCalled();
      expect(blinkTimers(setTimer)).toHaveLength(0);
      expect(screen.queryByTestId('mascot-lid-0')).toBeNull();
    });

    test.each(POSES)('con movimiento arranca flotación, respiración y el loop de la pose %s', async (pose) => {
      const loop = jest.spyOn(Animated, 'loop');
      await render(wrap(<Mascot pose={pose} />));
      expect(loop).toHaveBeenCalledTimes(3);
    });

    test('hace pop al cambiar de pose y reinicia el movimiento de la pose', async () => {
      const loop = jest.spyOn(Animated, 'loop');
      const timing = jest.spyOn(Animated, 'timing');
      const { rerender } = await render(wrap(<Mascot pose="saluda" />));
      expect(timing.mock.calls.filter(([, config]) => config.duration === 220)).toHaveLength(0);
      await rerender(wrap(<Mascot pose="piensa" />));
      const pops = timing.mock.calls.filter(([, config]) => config.duration === 220);
      expect(pops).toHaveLength(1);
      expect(pops[0][1]).toMatchObject({ toValue: 1, useNativeDriver: true });
      expect(loop).toHaveBeenCalledTimes(4); // flotación + respiración + saluda, y luego piensa
    });

    test('al desmontar limpia el temporizador del parpadeo y detiene los loops', async () => {
      const setTimer = jest.spyOn(global, 'setTimeout');
      const clearTimer = jest.spyOn(global, 'clearTimeout');
      const stop = jest.spyOn(Animated.Value.prototype, 'setValue');
      const { unmount } = await render(wrap(<Mascot />));
      expect(blinkTimers(setTimer)).toHaveLength(1);
      const index = setTimer.mock.calls.findIndex(([, ms]) => ms >= 3000 && ms <= 6000);
      const blinkId = setTimer.mock.results[index].value;
      stop.mockClear();
      await unmount();
      expect(clearTimer).toHaveBeenCalledWith(blinkId);
      expect(stop).toHaveBeenCalled(); // los valores vuelven a reposo
    });
  });
});
