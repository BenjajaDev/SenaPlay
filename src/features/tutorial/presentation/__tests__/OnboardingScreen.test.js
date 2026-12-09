import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import haptics from '../../../../core/feedback/haptics';
import OnboardingScreen, { mascotSizeFor } from '../OnboardingScreen';
import { useTutorial } from '../TutorialProvider';
import { makeServices, renderWithTutorial } from './tutorialHarness';

function Host({ onChoose }) {
  const { active } = useTutorial('onboarding', { autoStart: true });
  return active ? <OnboardingScreen onChooseDestination={onChoose} /> : <Text>cerrado</Text>;
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mount({ renderMascot, ...options } = {}) {
  const setup = makeServices(options);
  const onChoose = jest.fn();
  await renderWithTutorial(<Host onChoose={onChoose} />, { services: setup.services, renderMascot });
  await flush();
  return { ...setup, onChoose };
}

describe('OnboardingScreen', () => {
  beforeEach(() => {
    jest.spyOn(haptics, 'error').mockImplementation(() => {});
    jest.spyOn(haptics, 'success').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  test('arranca solo la primera vez, con progreso en texto y se puede saltar en cada paso', async () => {
    const { storage } = await mount();
    expect(screen.getByText('¡Hola! Soy Gesti. Yo también estoy practicando señas')).toBeTruthy();
    expect(screen.getByText('Paso 1 de 5')).toBeTruthy();
    await fireEvent.press(screen.getByText('¿Practicamos juntos?'));
    expect(screen.getByText('Las señas usan manos, cara y cuerpo. ¡Fíjate en todo!')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Saltar tutorial' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Saltar tutorial' }));
    await flush();
    expect(screen.getByText('cerrado')).toBeTruthy();
    expect(storage.data.get('senaplay.tutorial.v1')).toEqual({ completed: { onboarding: 1 } });
  });

  test('no aparece si ya se vio', async () => {
    await mount({ initial: { 'senaplay.tutorial.v1': { completed: { onboarding: 1 } } } });
    expect(screen.getByText('cerrado')).toBeTruthy();
  });

  test('paso interactivo: error amable con icono + texto + vibración, luego acierto', async () => {
    await mount();
    await fireEvent.press(screen.getByText('¿Practicamos juntos?'));
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(screen.getByText('Probemos: toca la seña de la letra A')).toBeTruthy();
    expect(screen.queryByText('Siguiente')).toBeNull(); // no se avanza sin acertar

    await fireEvent.press(screen.getByTestId('onboarding-choice-L'));
    expect(screen.getByText('Casi, ¡prueba otra vez!')).toBeTruthy();
    expect(screen.getByTestId('onboarding-feedback-wrong')).toBeTruthy();
    expect(haptics.error).toHaveBeenCalled();
    expect(screen.queryByText('Siguiente')).toBeNull();

    await fireEvent.press(screen.getByTestId('onboarding-choice-A'));
    expect(screen.getByText('¡Muy bien! Esa es la A.')).toBeTruthy();
    expect(haptics.success).toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(screen.getByText('La cámara mira tus manos mientras practicas.')).toBeTruthy();
  });

  test('recorrido completo: elegir destino navega y deja el onboarding como visto', async () => {
    const { storage, onChoose } = await mount();
    await fireEvent.press(screen.getByText('¿Practicamos juntos?'));
    await fireEvent.press(screen.getByText('Siguiente'));
    await fireEvent.press(screen.getByTestId('onboarding-choice-A'));
    await fireEvent.press(screen.getByText('Siguiente'));
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(screen.getByText('¡Lo logramos! ¿Por dónde empezamos?')).toBeTruthy();
    expect(screen.getByText('Paso 5 de 5')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Juegos' }));
    await flush();
    expect(onChoose).toHaveBeenCalledWith('games');
    expect(screen.getByText('cerrado')).toBeTruthy();
    expect(storage.data.get('senaplay.tutorial.v1')).toEqual({ completed: { onboarding: 1 } });
  });

  test('muestra a Gesti (decorativa) con la pose de cada paso del guion', async () => {
    await mount();
    const mascot = screen.getByTestId('mascot', { includeHiddenElements: true });
    expect(mascot.props.accessibilityElementsHidden).toBe(true);
    const { width, height } = mascot.props.style[0];
    expect(width).toBe(height);
    expect(width).toBeGreaterThanOrEqual(72);
    expect(width).toBeLessThanOrEqual(180);
  });

  test('pide la pose del guion en cada paso', async () => {
    const renderMascot = jest.fn(() => <Text>loro</Text>);
    await mount({ renderMascot });
    expect(renderMascot).toHaveBeenLastCalledWith(expect.objectContaining({ pose: 'saluda' }));
    await fireEvent.press(screen.getByText('¿Practicamos juntos?'));
    expect(renderMascot).toHaveBeenLastCalledWith(expect.objectContaining({ pose: 'senala' }));
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(renderMascot).toHaveBeenLastCalledWith(expect.objectContaining({ pose: 'piensa' }));
  });

  test('Gesti se achica en pantallas bajas y con letra grande, sin pasar de 180 ni bajar de 72', () => {
    expect(mascotSizeFor({ height: 844, fontScale: 1, interactive: false })).toBe(180);
    expect(mascotSizeFor({ height: 640, fontScale: 1, interactive: false })).toBe(112);
    expect(mascotSizeFor({ height: 640, fontScale: 2, interactive: true })).toBeGreaterThanOrEqual(72);
    expect(mascotSizeFor({ height: 500, fontScale: 2, interactive: true })).toBe(72);
    expect(mascotSizeFor({ height: 844, fontScale: 1, interactive: true })).toBe(120);
  });
});
