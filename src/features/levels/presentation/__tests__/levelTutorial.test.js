import { act, fireEvent, screen } from '@testing-library/react-native';
import { makeServices, renderWithTutorial } from '../../../tutorial/presentation/__tests__/tutorialHarness';
import LevelBuilder from '../../domain/LevelBuilder';
import LevelSessionScreen from '../LevelSessionScreen';

const level = new LevelBuilder(1)
  .title('Letras de prueba')
  .addExercise({ type: 'multiple-choice', title: '¿Qué letra es?', sign: 'b', options: ['A', 'B'], correct: 'B', hint: 'Dedos juntos' })
  .build();

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mount(options) {
  const setup = makeServices({ initial: { 'senaplay.tutorial.v1': { completed: { onboarding: 1 } } }, ...options });
  await renderWithTutorial(<LevelSessionScreen level={level} startingLives={3} onBack={jest.fn()} onComplete={jest.fn()} />, {
    services: setup.services,
  });
  await flush();
  return setup;
}

describe('Sesión de nivel · tutorial', () => {
  test('recorre respuesta → vidas → pista con «Siguiente» y queda como visto', async () => {
    const { storage } = await mount();
    expect(screen.getByText('Responde para avanzar, vamos juntos')).toBeTruthy();
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(screen.getByText('Los corazones son tus vidas')).toBeTruthy();
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(screen.getByText('Yo también me confundo, ¡mira la pista!')).toBeTruthy();
    await fireEvent.press(screen.getByText('¡Listo!'));
    await flush();
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    expect(storage.data.get('senaplay.tutorial.v1').completed['level.session']).toBe(1);
  });

  test('con tutorial.enabled apagado la sesión se juega igual', async () => {
    await mount({ flagRows: [{ key: 'tutorial.enabled', enabled: false }] });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await fireEvent.press(screen.getByText('B'));
    await fireEvent.press(screen.getByText('Verificar'));
    expect(await screen.findByText('Continuar')).toBeTruthy();
  });
});

describe('Sesión de nivel · botón «?»', () => {
  const HELP = 'Ver la guía de esta pantalla';
  const WATCHED = { 'senaplay.tutorial.v1': { completed: { onboarding: 1, 'level.session': 1 } } };

  test('repite la guía ya vista', async () => {
    await mount({ initial: WATCHED });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await fireEvent.press(screen.getByLabelText(HELP));
    expect(screen.getByText('Responde para avanzar, vamos juntos')).toBeTruthy();
  });

  test('con tutorial.enabled apagado no se ve', async () => {
    await mount({ initial: WATCHED, flagRows: [{ key: 'tutorial.enabled', enabled: false }] });
    expect(screen.queryByLabelText(HELP)).toBeNull();
  });
});
