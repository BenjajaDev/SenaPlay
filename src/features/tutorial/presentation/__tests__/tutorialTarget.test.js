import { act, screen } from '@testing-library/react-native';
import { useLayoutEffect } from 'react';
import { Text, View } from 'react-native';
import { useTutorial, useTutorialTarget } from '../TutorialProvider';
import { makeServices, renderWithTutorial } from './tutorialHarness';

// Guion de prueba con blanco (los reales aún no declaran targetId).
jest.mock('../../domain/tutorialScripts', () => {
  const actual = jest.requireActual('../../domain/tutorialScripts');
  const script = {
    id: 'test.target',
    version: 1,
    steps: [{ id: 'uno', targetId: 'board', pose: 'senala', text: 'Mira el tablero', completeOn: 'test.done' }],
  };
  return { ...actual, getScript: (id) => (id === 'test.target' ? script : actual.getScript(id)) };
});

const rect = { x: 10, y: 200, width: 300, height: 100 };

function Screen() {
  const { active } = useTutorial('test.target', { autoStart: true });
  const target = useTutorialTarget('board');
  useLayoutEffect(() => {
    target.ref.current = { measureInWindow: (cb) => cb(rect.x, rect.y, rect.width, rect.height) };
  });
  return (
    <View ref={target.ref} onLayout={target.onLayout}>
      <Text>{active ? 'activo' : 'inactivo'}</Text>
    </View>
  );
}

describe('useTutorialTarget', () => {
  test('el paso con blanco dibuja el aro en el rectángulo medido', async () => {
    const { services } = makeServices({ initial: { 'senaplay.tutorial.v1': { completed: { onboarding: 1 } } } });
    await renderWithTutorial(<Screen />, { services });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByText('activo')).toBeTruthy();
    const ring = screen.getByTestId('coach-mark-ring');
    const style = [ring.props.style].flat().reduce((all, item) => ({ ...all, ...item }), {});
    // 6 px de aire alrededor del elemento
    expect(style).toMatchObject({ left: 4, top: 194, width: 312, height: 112 });
    // paso de evento: los toques llegan al blanco (el recorte no bloquea)
    expect(screen.getByText('Hazlo para seguir')).toBeTruthy();
  });
});
