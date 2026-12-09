import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { APP_EVENTS } from '../../../../core/events/EventBus';
import ProfileTabScreen from '../../../profile/presentation/ProfileTabScreen';
import { useTutorialContext } from '../TutorialProvider';
import { makeServices, renderWithTutorial } from './tutorialHarness';

const USER = { id: 'u1', email: 'a@b.cl', user_metadata: { full_name: 'Ana' } };

function Probe() {
  const { state } = useTutorialContext();
  return <Text testID="probe">{`${state.status}:${state.scriptId || '-'}`}</Text>;
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mount(options) {
  const setup = makeServices({ ...options, extra: { profile: {} } });
  await renderWithTutorial(
    <>
      <ProfileTabScreen user={USER} onLogout={() => {}} onRefreshUser={() => {}} editTrigger={0} />
      <Probe />
    </>,
    { services: setup.services },
  );
  await flush();
  return setup;
}

const SEEN = { 'senaplay.tutorial.v1': { completed: { onboarding: 1, 'tab.profile': 1, 'game.quiz': 1 } } };

describe('Perfil · tutorial', () => {
  test('«Ver las guías de Gesti de nuevo» pide confirmar, borra lo visto, avisa y vuelve a la bienvenida', async () => {
    const { storage } = await mount({ initial: SEEN });
    expect(screen.queryByText('Nuevo participante')).toBeNull(); // fair.kiosk apagado
    await fireEvent.press(screen.getByRole('button', { name: 'Ver las guías de Gesti de nuevo' }));

    // Nada cambia hasta confirmar.
    expect(await screen.findByText('¿Ver las guías de nuevo?')).toBeTruthy();
    expect(storage.data.has('senaplay.tutorial.v1')).toBe(true);
    expect(screen.getByTestId('probe').props.children).toBe('idle:-');

    await fireEvent.press(screen.getByText('Ver guías'));
    await flush();
    expect(screen.getByText('Guías reiniciadas')).toBeTruthy();
    expect(storage.data.has('senaplay.tutorial.v1')).toBe(false);
    expect(screen.getByTestId('probe').props.children).toBe('running:onboarding');
  });

  test('cancelar la confirmación de las guías no borra nada', async () => {
    const { storage } = await mount({ initial: SEEN });
    await fireEvent.press(screen.getByRole('button', { name: 'Ver las guías de Gesti de nuevo' }));
    await fireEvent.press(await screen.findByText('Cancelar'));
    await flush();
    expect(storage.data.get('senaplay.tutorial.v1').completed).toEqual({ onboarding: 1, 'tab.profile': 1, 'game.quiz': 1 });
    expect(screen.queryByText('Guías reiniciadas')).toBeNull();
    expect(screen.getByTestId('probe').props.children).toBe('idle:-');
  });

  test('modo feria: «Nuevo participante» pide confirmar, borra lo visto y avisa a la app para volver al inicio', async () => {
    const { storage, services } = await mount({ initial: SEEN, flagRows: [{ key: 'fair.kiosk', enabled: true }] });
    const started = jest.fn();
    services.events.on(APP_EVENTS.PARTICIPANT_STARTED, started);
    await fireEvent.press(screen.getByRole('button', { name: 'Nuevo participante' }));

    // Nada cambia hasta confirmar.
    expect(await screen.findByText('¿Nuevo participante?')).toBeTruthy();
    expect(storage.data.has('senaplay.tutorial.v1')).toBe(true);
    expect(started).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Empezar'));
    await flush();
    expect(storage.data.has('senaplay.tutorial.v1')).toBe(false);
    expect(started).toHaveBeenCalledTimes(1);
  });

  test('cancelar la confirmación no borra nada', async () => {
    const { storage, services } = await mount({ initial: SEEN, flagRows: [{ key: 'fair.kiosk', enabled: true }] });
    const started = jest.fn();
    services.events.on(APP_EVENTS.PARTICIPANT_STARTED, started);
    await fireEvent.press(screen.getByRole('button', { name: 'Nuevo participante' }));
    await fireEvent.press(await screen.findByText('Cancelar'));
    await flush();
    expect(storage.data.get('senaplay.tutorial.v1').completed).toEqual({ onboarding: 1, 'tab.profile': 1, 'game.quiz': 1 });
    expect(screen.getByTestId('probe').props.children).toBe('idle:-');
    expect(started).not.toHaveBeenCalled();
  });
});
