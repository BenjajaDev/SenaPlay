import { act, fireEvent, screen } from '@testing-library/react-native';
import { EVENT_FALLBACK_MS, TARGET_GRACE_MS } from '../../../tutorial/domain/tutorialMachine';
import { makeServices, renderWithTutorial } from '../../../tutorial/presentation/__tests__/tutorialHarness';
import LevelBuilder from '../../domain/LevelBuilder';
import LevelSessionScreen from '../LevelSessionScreen';

const level = new LevelBuilder(1)
  .title('Letras de prueba')
  .addExercise({ type: 'multiple-choice', title: '¿Qué letra es?', sign: 'b', options: ['A', 'B'], correct: 'B', hint: 'Dedos juntos' })
  .build();

const matchingLevel = new LevelBuilder(1)
  .title('Parejas de prueba')
  .addExercise({ type: 'matching', letters: ['a', 'b'] })
  .build();

const STORED = 'senaplay.tutorial.v1';
const NO_HINTS = [{ key: 'difficulty', value: { hintsEnabled: false } }];

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mount(options, sessionLevel = level) {
  const setup = makeServices({ initial: { [STORED]: { completed: { onboarding: 1 } } }, ...options });
  await renderWithTutorial(<LevelSessionScreen level={sessionLevel} startingLives={3} onBack={jest.fn()} onComplete={jest.fn()} />, {
    services: setup.services,
  });
  await flush();
  return setup;
}

describe('Sesión de nivel · tutorial', () => {
  test('arranca con el primer ejercicio ya respondible y avanza con lo que la persona hace', async () => {
    const { storage } = await mount();
    expect(screen.getByText('Los corazones son tus vidas: un error resta uno')).toBeTruthy();
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(screen.getByText('La ampolleta da una pista, pero resta puntos')).toBeTruthy();
    await fireEvent.press(screen.getByText('Siguiente'));

    // «Elige tu respuesta»: el paso espera la acción real, no un «Siguiente».
    expect(screen.getByText('Elige tu respuesta. ¡Vamos juntos!')).toBeTruthy();
    expect(screen.queryByTestId('coach-mark-next')).toBeNull();
    await fireEvent.press(screen.getByText('B'));
    expect(screen.getByText('Ahora toca Verificar para ver cómo te fue')).toBeTruthy();
    await fireEvent.press(screen.getByText('Verificar'));
    expect(screen.getByText('Toca Continuar para seguir practicando')).toBeTruthy();
    await fireEvent.press(await screen.findByText('Continuar'));
    await flush();

    expect(screen.queryByTestId('coach-mark')).toBeNull();
    expect(storage.data.get(STORED).completed['level.session']).toBe(2);
  });

  test('verificar sin haber elegido nada solo avisa: el tutorial sigue esperando la respuesta', async () => {
    await mount();
    await fireEvent.press(screen.getByText('Siguiente'));
    await fireEvent.press(screen.getByText('Siguiente'));
    await fireEvent.press(screen.getByText('Verificar'));
    expect(screen.getByText('Elige tu respuesta. ¡Vamos juntos!')).toBeTruthy();
    await fireEvent.press(screen.getByText('B'));
    expect(screen.getByText('Ahora toca Verificar para ver cómo te fue')).toBeTruthy();
  });

  describe('con el reloj controlado', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const advance = (ms) =>
      act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
      });

    async function mountFake(options, sessionLevel = level) {
      const setup = makeServices({ initial: { [STORED]: { completed: { onboarding: 1 } } }, ...options });
      await renderWithTutorial(<LevelSessionScreen level={sessionLevel} startingLives={3} onBack={jest.fn()} onComplete={jest.fn()} />, {
        services: setup.services,
      });
      await advance(0);
      return setup;
    }

    test('se puede terminar solo con «Seguir», sin responder', async () => {
      const { storage } = await mountFake();
      await fireEvent.press(screen.getByTestId('coach-mark-next'));
      await fireEvent.press(screen.getByTestId('coach-mark-next'));
      await advance(EVENT_FALLBACK_MS); // responde
      await fireEvent.press(screen.getByTestId('coach-mark-continue'));
      await advance(EVENT_FALLBACK_MS); // verifica
      await fireEvent.press(screen.getByTestId('coach-mark-continue'));
      // «Continuar» no existe (no se envió nada): el último paso se omite y el guion termina.
      await advance(TARGET_GRACE_MS);
      expect(screen.queryByTestId('coach-mark')).toBeNull();
      expect(storage.data.get(STORED).completed['level.session']).toBe(2);
    });

    test('con las pistas apagadas el paso de la ampolleta se omite solo', async () => {
      await mountFake({ configRows: NO_HINTS });
      await fireEvent.press(screen.getByTestId('coach-mark-next')); // vidas
      expect(screen.queryByText('La ampolleta da una pista, pero resta puntos')).toBeNull(); // espera su blanco
      await advance(TARGET_GRACE_MS);
      expect(screen.getByText('Elige tu respuesta. ¡Vamos juntos!')).toBeTruthy();
      expect(screen.getByText('Paso 3 de 5')).toBeTruthy(); // el paso omitido no se muestra
    });

    test('en ejercicios que se envían solos «Verificar» no existe y el paso se omite', async () => {
      await mountFake({}, matchingLevel);
      await fireEvent.press(screen.getByTestId('coach-mark-next'));
      await fireEvent.press(screen.getByTestId('coach-mark-next'));
      await advance(EVENT_FALLBACK_MS);
      await fireEvent.press(screen.getByTestId('coach-mark-continue')); // responde
      expect(screen.queryByText('Ahora toca Verificar para ver cómo te fue')).toBeNull();
      await advance(TARGET_GRACE_MS); // «verifica» se omite
      await advance(TARGET_GRACE_MS); // «sigue»: aún no hay «Continuar»
      expect(screen.queryByTestId('coach-mark')).toBeNull();
    });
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
  const WATCHED = { [STORED]: { completed: { onboarding: 1, 'level.session': 2 } } };

  test('repite la guía ya vista', async () => {
    await mount({ initial: WATCHED });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await fireEvent.press(screen.getByLabelText(HELP));
    expect(screen.getByText('Los corazones son tus vidas: un error resta uno')).toBeTruthy();
  });

  test('quien vio la versión anterior ve la nueva', async () => {
    await mount({ initial: { [STORED]: { completed: { onboarding: 1, 'level.session': 1 } } } });
    expect(screen.getByText('Los corazones son tus vidas: un error resta uno')).toBeTruthy();
  });

  test('con tutorial.enabled apagado no se ve', async () => {
    await mount({ initial: WATCHED, flagRows: [{ key: 'tutorial.enabled', enabled: false }] });
    expect(screen.queryByLabelText(HELP)).toBeNull();
  });
});
