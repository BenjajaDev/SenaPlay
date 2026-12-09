/**
 * PUNTO DE INTEGRACIÓN DE LA MASCOTA (Gesti).
 *
 * El tutorial no depende de la mascota: pide su dibujo a esta función, que hoy
 * no devuelve nada (la tarjeta se ve igual, solo sin el loro). Para conectarla
 * basta reemplazar el cuerpo por una línea:
 *
 *   import Mascot from '../../../shared/ui/mascot/Mascot';
 *   export default function renderMascot({ pose, mirrored, size }) {
 *     return <Mascot pose={pose} mirrored={mirrored} size={size} animated />;
 *   }
 *
 * Contrato: `({ pose, mirrored, size }) => ReactNode`, con pose en
 * 'saluda' | 'senala' | 'celebra' | 'piensa'. También se puede inyectar otra
 * función con la prop `renderMascot` de <TutorialProvider> (útil en tests).
 */
// eslint-disable-next-line no-unused-vars
export default function renderMascot({ pose, mirrored, size }) {
  return null;
}
