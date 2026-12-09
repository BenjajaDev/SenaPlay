import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import TutorialHelpButton from '../TutorialHelpButton';
import { useTutorial, useTutorialContext } from '../TutorialProvider';
import { makeServices, renderWithTutorial } from './tutorialHarness';

const SEEN = { 'senaplay.tutorial.v1': { completed: { onboarding: 1 } } };

function Probe() {
  const { state } = useTutorialContext();
  return <Text testID="probe">{`${state.status}:${state.scriptId || '-'}`}</Text>;
}

function GameScreen() {
  useTutorial('game.memory', { autoStart: true });
  return <Text>juego</Text>;
}

function TabScreen() {
  useTutorial('tab.dictionary', { autoStart: true });
  return <Text>pestaña</Text>;
}

/** Simula la navegación por estado de MainAppScreen: un juego abierto o la pestaña. */
function App({ withHelp = false }) {
  const [screenName, setScreen] = useState('game');
  const [help, setHelp] = useState(withHelp);
  return (
    <>
      {screenName === 'game' ? <GameScreen /> : <TabScreen />}
      {help ? <TutorialHelpButton scriptId="game.memory" /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="salir" onPress={() => setScreen('tab')} />
      <Pressable accessibilityRole="button" accessibilityLabel="ocultar ayuda" onPress={() => setHelp(false)} />
      <Probe />
    </>
  );
}

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

const probe = () => screen.getByTestId('probe', { includeHiddenElements: true }).props.children;

describe('tutorial · la pantalla dueña del guion', () => {
  test('salir del juego a mitad de su guía la corta sin marcarla vista y deja pasar la guía de la pestaña', async () => {
    const { storage, services } = makeServices({ initial: SEEN });
    await renderWithTutorial(<App />, { services });
    await flush();
    expect(probe()).toBe('running:game.memory');

    await fireEvent.press(screen.getByLabelText('salir', { includeHiddenElements: true }));
    await flush();
    expect(probe()).toBe('running:tab.dictionary');
    expect(storage.data.get('senaplay.tutorial.v1')?.completed?.['game.memory']).toBeUndefined();
  });

  test('el botón «?» solo repite: quitarlo no corta la guía en curso', async () => {
    const { services } = makeServices({ initial: SEEN });
    await renderWithTutorial(<App withHelp />, { services });
    await flush();
    expect(probe()).toBe('running:game.memory');

    await fireEvent.press(screen.getByLabelText('ocultar ayuda', { includeHiddenElements: true }));
    await flush();
    expect(probe()).toBe('running:game.memory');
  });
});
