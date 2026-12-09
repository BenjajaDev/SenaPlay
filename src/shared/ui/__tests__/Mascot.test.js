import { act, render, screen } from '@testing-library/react-native';
import { Animated, StyleSheet } from 'react-native';
import useReducedMotion from '../../../core/a11y/useReducedMotion';
import { AppThemeProvider } from '../../theme/ThemeProvider';
import { Mascot } from '..';

jest.mock('../../../core/a11y/useReducedMotion', () => ({
  __esModule: true,
  default: jest.fn(),
  primeReducedMotion: jest.fn(),
}));

const POSES = ['saluda', 'senala', 'celebra', 'piensa'];

const wrap = (ui) => <AppThemeProvider>{ui}</AppThemeProvider>;
// Temporizadores del parpadeo: los únicos con espera de 3 a 5 s.
const blinkTimers = (spy) => spy.mock.calls.filter(([, ms]) => ms >= 3000 && ms <= 5000);
const opacityOf = (id) => StyleSheet.flatten(screen.getByTestId(id).props.style).opacity;

beforeEach(() => {
  jest.useFakeTimers();
  useReducedMotion.mockReturnValue(false);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Mascot', () => {
  test.each(POSES)('renderiza la pose %s con su etiqueta', async (pose) => {
    await render(wrap(<Mascot pose={pose} />));
    expect(screen.getByLabelText('Gesti, el loro tricahue de SeñaPlay')).toBeTruthy();
    expect(screen.getByTestId('mascot-open')).toBeTruthy();
    expect(screen.getByTestId('mascot-blink')).toBeTruthy();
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

  test('mirrored aplica scaleX -1 y sin él no se espeja', async () => {
    const { rerender } = await render(wrap(<Mascot pose="senala" mirrored />));
    expect(StyleSheet.flatten(screen.getByTestId('mascot').props.style).transform).toEqual([{ scaleX: -1 }]);
    await rerender(wrap(<Mascot pose="senala" />));
    expect(StyleSheet.flatten(screen.getByTestId('mascot').props.style).transform).toBeUndefined();
  });

  test('parpadea: cambia a ojos cerrados ~120 ms y vuelve', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0); // el primer parpadeo cae a los 3 s
    await render(wrap(<Mascot />));
    expect(opacityOf('mascot-blink')).toBe(0);
    await act(async () => {
      jest.advanceTimersByTime(3001);
    });
    expect(opacityOf('mascot-blink')).toBe(1);
    expect(opacityOf('mascot-open')).toBe(0);
    await act(async () => {
      jest.advanceTimersByTime(130);
    });
    expect(opacityOf('mascot-blink')).toBe(0);
    expect(opacityOf('mascot-open')).toBe(1);
  });

  test('con reducir movimiento no inicia animaciones ni parpadea', async () => {
    useReducedMotion.mockReturnValue(true);
    const setTimer = jest.spyOn(global, 'setTimeout');
    const loop = jest.spyOn(Animated, 'loop');
    const timing = jest.spyOn(Animated, 'timing');
    const { rerender } = await render(wrap(<Mascot pose="saluda" />));
    await rerender(wrap(<Mascot pose="celebra" />));
    await act(async () => {
      jest.advanceTimersByTime(20000);
    });
    expect(loop).not.toHaveBeenCalled();
    expect(timing).not.toHaveBeenCalled();
    expect(blinkTimers(setTimer)).toHaveLength(0);
    expect(opacityOf('mascot-blink')).toBe(0);
  });

  test('animated={false} también deja la imagen quieta', async () => {
    const setTimer = jest.spyOn(global, 'setTimeout');
    const loop = jest.spyOn(Animated, 'loop');
    await render(wrap(<Mascot animated={false} />));
    expect(loop).not.toHaveBeenCalled();
    expect(blinkTimers(setTimer)).toHaveLength(0);
  });

  test('con movimiento inicia la flotación y hace pop al cambiar de pose', async () => {
    const loop = jest.spyOn(Animated, 'loop');
    const timing = jest.spyOn(Animated, 'timing');
    const { rerender } = await render(wrap(<Mascot pose="saluda" />));
    expect(loop).toHaveBeenCalledTimes(1);
    const before = timing.mock.calls.length;
    await rerender(wrap(<Mascot pose="piensa" />));
    expect(timing.mock.calls.length).toBe(before + 1);
    expect(timing.mock.calls[before][1]).toMatchObject({ toValue: 1, useNativeDriver: true });
  });

  test('al desmontar limpia los temporizadores y detiene la flotación', async () => {
    const setTimer = jest.spyOn(global, 'setTimeout');
    const clearTimer = jest.spyOn(global, 'clearTimeout');
    const { unmount } = await render(wrap(<Mascot />));
    expect(blinkTimers(setTimer)).toHaveLength(1);
    const index = setTimer.mock.calls.findIndex(([, ms]) => ms >= 3000 && ms <= 5000);
    const blinkId = setTimer.mock.results[index].value;
    await unmount();
    expect(clearTimer).toHaveBeenCalledWith(blinkId);
  });
});
