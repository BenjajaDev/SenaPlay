import { z } from 'zod';

/** Versión del aviso de privacidad que se guarda con cada inscripción. Cambia al editar el texto de PrivacyNotice. */
export const AVISO_VERSION = '2026-12-09-v1';
export const ORIGEN_FERIA = 'feria-2026-12-09';
export const CONSERVACION = 'hasta 12 meses o hasta que se realice la sesión, lo que ocurra primero';

export const RANGOS_EDAD = ['18-29', '30-44', '45-59', '60+'] as const;
export const RELACIONES_LSCH = ['oyente', 'sorda', 'coda', 'interprete', 'otra'] as const;

export const RANGO_LABEL: Record<(typeof RANGOS_EDAD)[number], string> = {
  '18-29': '18 a 29 años',
  '30-44': '30 a 44 años',
  '45-59': '45 a 59 años',
  '60+': '60 años o más',
};
export const RELACION_LABEL: Record<(typeof RELACIONES_LSCH)[number], string> = {
  oyente: 'Persona oyente que practica o quiere practicar',
  sorda: 'Persona sorda o con hipoacusia',
  coda: 'Hijo/a de personas sordas (CODA)',
  interprete: 'Intérprete o docente de LSCh',
  otra: 'Otra relación',
};

/** Opción solo de interfaz: no existe en la base; sirve para responder con amabilidad y no inscribir. */
export const MENOR = 'menor';
export const MENOR_MENSAJE =
  'Gracias por tu interés. Por ahora solo podemos inscribir a personas de 18 años o más. ¡Sigue practicando con la app!';

// Mismas reglas que las restricciones de supabase/migrations/20261209000200.
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const TELEFONO_RE = /^[0-9+() -]{6,20}$/;

export const interestSchema = z.object({
  nombre: z.string().trim().min(1, 'Escribe tu nombre.').max(80, 'Usa como máximo 80 caracteres.'),
  contacto: z
    .string()
    .trim()
    .min(1, 'Escribe tu correo.')
    .max(254, 'El correo es demasiado largo.')
    .regex(EMAIL_RE, 'Revisa el correo: debe verse como nombre@dominio.cl.')
    .transform((value) => value.toLowerCase()),
  telefono: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .pipe(z.string().regex(TELEFONO_RE, 'Usa solo números, espacios, + o paréntesis (6 a 20 caracteres).').optional()),
  rango_edad: z
    .string()
    .refine((value) => value !== '', 'Elige tu rango de edad.')
    .refine((value) => value !== MENOR, MENOR_MENSAJE)
    .refine((value) => (RANGOS_EDAD as readonly string[]).includes(value), 'Elige tu rango de edad.')
    .transform((value) => value as (typeof RANGOS_EDAD)[number]),
  relacion_lsch: z
    .string()
    .refine((value) => (RELACIONES_LSCH as readonly string[]).includes(value), 'Elige cómo te relacionas con la LSCh.')
    .transform((value) => value as (typeof RELACIONES_LSCH)[number]),
  consentimiento_contacto: z.boolean().refine((value) => value === true, 'Necesitamos que aceptes para poder escribirte.'),
});

/** Lo que escribe la persona en el formulario (strings sin normalizar). */
export type InterestFormValues = {
  nombre: string;
  contacto: string;
  telefono: string;
  rango_edad: string;
  relacion_lsch: string;
  consentimiento_contacto: boolean;
};
/** Lo que se envía a la base, ya validado y normalizado. */
export type InterestInput = z.output<typeof interestSchema>;
export type InterestErrors = Partial<Record<keyof InterestFormValues, string>>;

export const EMPTY_FORM: InterestFormValues = {
  nombre: '',
  contacto: '',
  telefono: '',
  rango_edad: '',
  relacion_lsch: '',
  consentimiento_contacto: false,
};

export function validateInterest(values: InterestFormValues): { ok: true; data: InterestInput } | { ok: false; errors: InterestErrors } {
  const parsed = interestSchema.safeParse(values);
  if (parsed.success) return { ok: true, data: parsed.data };
  const errors: InterestErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] as keyof InterestFormValues;
    if (!errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}
