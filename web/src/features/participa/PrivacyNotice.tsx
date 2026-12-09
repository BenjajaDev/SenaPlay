import { CONSERVACION } from './schema';

/**
 * Aviso de privacidad de la inscripción. Si cambias el texto, cambia
 * AVISO_VERSION en schema.ts: esa versión se guarda con cada inscripción.
 */
export function PrivacyNotice({ contact }: Readonly<{ contact: string }>) {
  return (
    <section className="participa__aviso stack-sm" aria-labelledby="participa-aviso-title">
      <h3 id="participa-aviso-title">Cómo cuidamos tus datos</h3>
      <ul>
        <li>
          <strong>Qué guardamos:</strong> tu nombre, correo (y teléfono si lo escribes), tu rango de edad y tu relación con la LSCh. Nada más.
        </li>
        <li>
          <strong>Qué no hacemos hoy:</strong> no grabamos video, no sacamos fotos ni guardamos datos de tu cuerpo o tus manos.
        </li>
        <li>
          <strong>Para qué:</strong> solo para invitarte a la futura sesión de grabación, si el comité de ética la aprueba. No los usamos para
          publicidad ni los compartimos.
        </li>
        <li>
          <strong>Cuánto tiempo:</strong> {CONSERVACION}.
        </li>
        <li>
          <strong>Borrarlos:</strong> escribe a{' '}
          {contact ? <a href={`mailto:${contact}?subject=Borrar%20mis%20datos%20de%20SeñaPlay`}>{contact}</a> : 'el contacto del proyecto'} y los
          eliminamos.
        </li>
        <li>Solo pueden inscribirse personas de 18 años o más.</li>
      </ul>
    </section>
  );
}
