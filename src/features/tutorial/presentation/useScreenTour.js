import { useFeatureFlag } from '../../remoteConfig/presentation/RemoteConfigProvider';
import { useTutorial } from './TutorialProvider';

/**
 * Guía de una pantalla principal (pestañas, reproductor de video). Arranca sola
 * la primera vez, salvo que el flag `tutorial.screenTours` esté apagado; en ese
 * caso solo se ve al pedirla con <TutorialHelpButton /> (que usa `tutorial.enabled`).
 * `when` permite esperar a que la pantalla esté lista (ej. no arrancar bajo otra guía).
 */
export default function useScreenTour(scriptId, { when = true } = {}) {
  const screenTours = useFeatureFlag('tutorial.screenTours');
  return useTutorial(scriptId, { autoStart: screenTours && when });
}
