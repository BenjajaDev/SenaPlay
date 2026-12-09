import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import haptics from '../../../../core/feedback/haptics';
import OnboardingScreen from '../OnboardingScreen';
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

async function mount(options) {
  const setup = makeServices(options);
  const onChoose = jest.fn();
  await renderWithTutorial(<Host onChoose={onChoose} />, { services: setup.services });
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
    expect(screen.getByText('¡Hola! Soy Gesti. ¡Aprendamos Lengua de Señas Chilena!')).toBeTruthy();
    expect(screen.getByText('Paso 1 de 5')).toBeTruthy();
    await fireEvent.press(screen.getByText('¡Vamos!'));
    expect(screen.getByText('Las señas usan manos, cara y cuerpo.')).toBeTruthy();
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
    await fireEvent.press(screen.getByText('¡Vamos!'));
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(screen.getByText('Toca la seña de la letra A')).toBeTruthy();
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
    expect(screen.getByText('La cámara mira tus manos para ayudarte.')).toBeTruthy();
  });

  test('recorrido completo: elegir destino navega y deja el onboarding como visto', async () => {
    const { storage, onChoose } = await mount();
    await fireEvent.press(screen.getByText('¡Vamos!'));
    await fireEvent.press(screen.getByText('Siguiente'));
    await fireEvent.press(screen.getByTestId('onboarding-choice-A'));
    await fireEvent.press(screen.getByText('Siguiente'));
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(screen.getByText('¿Por dónde empiezas?')).toBeTruthy();
    expect(screen.getByText('Paso 5 de 5')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Juegos' }));
    await flush();
    expect(onChoose).toHaveBeenCalledWith('games');
    expect(screen.getByText('cerrado')).toBeTruthy();
    expect(storage.data.get('senaplay.tutorial.v1')).toEqual({ completed: { onboarding: 1 } });
  });
});
