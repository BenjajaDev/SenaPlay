import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { InterestError } from '@/data/repositories';
import { useRepositories } from '@/data/RepositoriesProvider';
import { brandIcon } from '@/lib/brand';
import { env } from '@/lib/env';
import { useThemeMode } from '@/lib/useThemeMode';
import { Button, Card, SelectField, TextField, useFeedback } from '@/ui';
import { PrivacyNotice } from './PrivacyNotice';
import {
  AVISO_VERSION,
  EMPTY_FORM,
  MENOR,
  MENOR_MENSAJE,
  ORIGEN_FERIA,
  RANGO_LABEL,
  RANGOS_EDAD,
  RELACION_LABEL,
  RELACIONES_LSCH,
  validateInterest,
  type InterestErrors,
  type InterestFormValues,
} from './schema';

type Status = 'editing' | 'sending' | 'done' | 'duplicate';

const FIELD_ORDER: (keyof InterestFormValues)[] = ['nombre', 'contacto', 'telefono', 'rango_edad', 'relacion_lsch', 'consentimiento_contacto'];
const FIELD_ID: Record<keyof InterestFormValues, string> = {
  nombre: 'participa-nombre',
  contacto: 'participa-contacto',
  telefono: 'participa-telefono',
  rango_edad: 'participa-edad',
  relacion_lsch: 'participa-relacion',
  consentimiento_contacto: 'participa-consentimiento',
};

const RANGO_OPTIONS = [
  { value: '', label: 'Elige una opción' },
  ...RANGOS_EDAD.map((value) => ({ value, label: RANGO_LABEL[value] })),
  { value: MENOR, label: 'Tengo menos de 18 años' },
];
const RELACION_OPTIONS = [{ value: '', label: 'Elige una opción' }, ...RELACIONES_LSCH.map((value) => ({ value, label: RELACION_LABEL[value] }))];

/**
 * Inscripción pública (QR de la feria). Solo pide un contacto para invitar a
 * una sesión de grabación futura, sujeta a aprobación ética: no graba ni
 * guarda nada biométrico.
 */
export function ParticipaPage({ privacyContact = env.contactoPrivacidad }: Readonly<{ privacyContact?: string }>) {
  const { interest } = useRepositories();
  const { notify } = useFeedback();
  const { mode } = useThemeMode();
  const [values, setValues] = useState<InterestFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<InterestErrors>({});
  const [status, setStatus] = useState<Status>('editing');
  const [serverError, setServerError] = useState<string | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);

  const formEnabled = Boolean(privacyContact);
  const isMinor = values.rango_edad === MENOR;
  const sending = status === 'sending';

  useEffect(() => {
    if (status === 'done' || status === 'duplicate') resultRef.current?.focus();
  }, [status]);

  const set = <K extends keyof InterestFormValues>(key: K, value: InterestFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
    setServerError(null);
  };

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (sending || !formEnabled) return;
    setServerError(null);
    const result = validateInterest(values);
    if (!result.ok) {
      setErrors(result.errors);
      // El resumen se anuncia (role=alert) y lleva el foco; cada enlace salta al campo.
      requestAnimationFrame(() => summaryRef.current?.focus());
      notify({ tone: 'warning', message: 'Revisa los campos marcados.' });
      return;
    }
    setErrors({});
    setStatus('sending');
    try {
      await interest.register({
        ...result.data,
        consentimiento_contacto: true,
        version_aviso: AVISO_VERSION,
        origen: ORIGEN_FERIA,
      });
      setStatus('done');
      notify({ tone: 'success', message: '¡Listo! Quedaste inscrito/a.' });
    } catch (error) {
      if (error instanceof InterestError && error.kind === 'duplicate') {
        setStatus('duplicate');
        return;
      }
      setStatus('editing');
      setServerError(error instanceof InterestError ? error.message : 'No pudimos guardar tu inscripción. Inténtalo de nuevo.');
      notify({ tone: 'danger', message: 'No se pudo enviar. Tus datos siguen aquí para reintentar.' });
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  }

  const errorEntries = FIELD_ORDER.filter((key) => errors[key]).map((key) => ({ key, message: errors[key] as string }));
  const finished = status === 'done' || status === 'duplicate';

  return (
    <>
      <header className="landing-nav">
        <Link to="/" className="brand-link" aria-label="SeñaPlay, inicio">
          <img src={brandIcon(mode)} alt="" width={40} height={40} />
          <span>SeñaPlay</span>
        </Link>
        <Link to="/" className="btn btn--ghost btn--sm">
          <ArrowLeft size={16} aria-hidden /> Inicio
        </Link>
      </header>
      <main id="contenido" className="participa">
        <section className="participa__intro stack" aria-labelledby="participa-title">
          <h1 id="participa-title">¿Quieres ayudar a que más personas practiquen Lengua de Señas Chilena?</h1>
          <p>
            <strong>SeñaPlay</strong> es una app gratuita para practicar Lengua de Señas Chilena (LSCh) jugando. Para que sea mejor, más adelante
            nos gustaría hacer una sesión de grabación de señas con personas voluntarias.
          </p>
          <div className="participa__callout" role="note">
            <ShieldCheck size={22} aria-hidden />
            <p>
              <strong>Hoy no grabamos nada.</strong> Solo te pedimos un contacto para invitarte. La sesión se hará <strong>solo si el comité de ética de
              la universidad la aprueba</strong>, y entonces tú decides si participas.
            </p>
          </div>
        </section>

        {finished ? (
          <Card className="participa__result" variant="raised">
            <div role="status" className="stack">
              <CheckCircle2 size={40} aria-hidden className="participa__result-icon" />
              <h2 ref={resultRef} tabIndex={-1}>
                {status === 'done' ? '¡Gracias! Quedaste inscrito/a' : 'Ya estabas inscrito/a'}
              </h2>
              <p>
                {status === 'done'
                  ? 'Guardamos tu contacto. Te escribiremos solo si la sesión se aprueba. No se grabó nada hoy.'
                  : 'Ese correo ya estaba en nuestra lista, no hace falta que hagas nada más. ¡Gracias por tu interés!'}
              </p>
              <Link to="/" className="btn btn--secondary">
                Conocer SeñaPlay
              </Link>
            </div>
          </Card>
        ) : (
          <Card className="participa__form-card" variant="raised">
            <form className="stack" onSubmit={handleSubmit} noValidate aria-labelledby="participa-form-title" aria-busy={sending || undefined}>
              <h2 id="participa-form-title">Déjanos tu contacto</h2>

              {formEnabled ? null : (
                <p className="participa__notice" role="alert">
                  La inscripción aún no está disponible: falta configurar el contacto de privacidad del proyecto.
                </p>
              )}

              {errorEntries.length > 0 || serverError ? (
                <div ref={summaryRef} tabIndex={-1} className="participa__summary" role="alert">
                  {serverError ? (
                    <p>{serverError}</p>
                  ) : (
                    <>
                      <p>
                        <strong>Hay {errorEntries.length === 1 ? '1 campo' : `${errorEntries.length} campos`} por revisar:</strong>
                      </p>
                      <ul>
                        {errorEntries.map(({ key, message }) => (
                          <li key={key}>
                            <a href={`#${FIELD_ID[key]}`}>{message}</a>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              ) : null}

              <TextField
                id={FIELD_ID.nombre}
                label="Nombre"
                autoComplete="name"
                maxLength={80}
                value={values.nombre}
                error={errors.nombre}
                onChange={(event) => set('nombre', event.target.value)}
                required
              />
              <TextField
                id={FIELD_ID.contacto}
                label="Correo electrónico"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                maxLength={254}
                hint="Por aquí te escribiremos."
                value={values.contacto}
                error={errors.contacto}
                onChange={(event) => set('contacto', event.target.value)}
                required
              />
              <TextField
                id={FIELD_ID.telefono}
                label="Teléfono (opcional)"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={20}
                value={values.telefono}
                error={errors.telefono}
                onChange={(event) => set('telefono', event.target.value)}
              />
              <SelectField
                id={FIELD_ID.rango_edad}
                label="Rango de edad"
                options={RANGO_OPTIONS}
                value={values.rango_edad}
                error={errors.rango_edad}
                onChange={(event) => set('rango_edad', event.target.value)}
                required
              />
              {isMinor ? (
                <p className="participa__notice" role="status">
                  {MENOR_MENSAJE}
                </p>
              ) : null}
              <SelectField
                id={FIELD_ID.relacion_lsch}
                label="Tu relación con la LSCh"
                options={RELACION_OPTIONS}
                value={values.relacion_lsch}
                error={errors.relacion_lsch}
                onChange={(event) => set('relacion_lsch', event.target.value)}
                required
              />

              <PrivacyNotice contact={privacyContact} />

              <div className="field">
                <label className="participa__check" htmlFor={FIELD_ID.consentimiento_contacto}>
                  <input
                    id={FIELD_ID.consentimiento_contacto}
                    type="checkbox"
                    checked={values.consentimiento_contacto}
                    aria-invalid={Boolean(errors.consentimiento_contacto) || undefined}
                    aria-describedby={errors.consentimiento_contacto ? `${FIELD_ID.consentimiento_contacto}-error` : undefined}
                    onChange={(event) => set('consentimiento_contacto', event.target.checked)}
                    required
                  />
                  <span>
                    Acepto que SeñaPlay guarde mi nombre y contacto para invitarme a la sesión de grabación si el comité de ética la aprueba. Entiendo
                    que hoy no se graba nada y que puedo pedir que borren mis datos cuando quiera.
                  </span>
                </label>
                {errors.consentimiento_contacto ? (
                  <span className="field__error" id={`${FIELD_ID.consentimiento_contacto}-error`}>
                    {errors.consentimiento_contacto}
                  </span>
                ) : null}
              </div>

              <Button type="submit" size="lg" block loading={sending} disabled={isMinor || !formEnabled}>
                {sending ? 'Enviando…' : 'Quiero que me inviten'}
              </Button>
            </form>
          </Card>
        )}
      </main>
    </>
  );
}
