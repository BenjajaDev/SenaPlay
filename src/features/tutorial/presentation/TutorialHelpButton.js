import { IconButton } from '../../../shared/ui';
import { useTutorialContext } from './TutorialProvider';

const HELP_LABEL = 'Ver la guía de esta pantalla';

/**
 * Botón «?» para ver otra vez la guía de Gesti de la pantalla. Va en la cabecera
 * (nunca sobre la seña, el video o la cámara). Se oculta con `tutorial.enabled`
 * apagado o con `visible={false}` (ej. cámara sin permiso: aún no hay nada que guiar).
 * `component` cambia el botón (el escenario de cámara usa el suyo, con borde sobre el video):
 * recibe { icon, label, onPress, testID }.
 */
export default function TutorialHelpButton({ scriptId, visible = true, component: Button }) {
  // Solo repite: no es dueño del guion (no lo corta al desmontarse, ver `useTutorial`).
  const { enabled, start } = useTutorialContext();
  const replay = () => start(scriptId);
  if (!enabled || !visible) return null;
  const testID = `tutorial-help-${scriptId}`;
  if (Button) return <Button icon="help-circle-outline" label={HELP_LABEL} onPress={replay} testID={testID} />;
  return <IconButton icon="help-circle-outline" label={HELP_LABEL} variant="soft" iconSize={26} haptic onPress={replay} testID={testID} />;
}
