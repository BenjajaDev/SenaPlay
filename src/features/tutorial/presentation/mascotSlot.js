import Mascot from '../../../shared/ui/mascot/Mascot';

/**
 * Punto de integración de la mascota (Gesti) en el tutorial.
 *
 * El tutorial no depende de la mascota: pide su dibujo a esta función. Es
 * `decorative` porque el texto del globo ya lo lee el lector de pantalla;
 * anunciar además "Gesti, el loro" en cada paso sería ruido.
 *
 * Contrato: `({ pose, mirrored, size, animated }) => ReactNode`, con pose en
 * 'saluda' | 'senala' | 'celebra' | 'piensa'. También se puede inyectar otra
 * función con la prop `renderMascot` de <TutorialProvider> (útil en tests).
 */
export default function renderMascot({ pose, mirrored, size, animated = true }) {
  return <Mascot pose={pose} mirrored={mirrored} size={size} animated={animated} decorative />;
}
