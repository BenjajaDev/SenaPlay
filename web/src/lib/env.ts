import { z } from 'zod';

// Configuración pública del portal (Vite inyecta VITE_* en build).
// Si faltan, se usan los del proyecto actual de Supabase (valores públicos).
// Se valida con zod al iniciar: un valor mal escrito falla fuerte y temprano
// en vez de dejar una página con un contacto roto.
const envSchema = z.object({
  supabaseUrl: z.string().min(1),
  supabaseAnonKey: z.string().min(1),
  androidUrl: z.string(),
  iosUrl: z.string(),
  /** Correo del proyecto para pedir el borrado de datos (aviso de /participa). Opcional, pero si viene debe ser un correo. */
  contactoPrivacidad: z.union([z.literal(''), z.email()]),
});

export type Env = z.infer<typeof envSchema>;

/** Valida un objeto de variables VITE_*; se exporta para poder probarlo. */
export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse({
    supabaseUrl: raw.VITE_SUPABASE_URL || 'https://zjpsvtufseqbpfavepap.supabase.co',
    supabaseAnonKey: raw.VITE_SUPABASE_ANON_KEY || 'sb_publishable_XU2l9g-EZf9qNN3AI_gBQQ_FGVJu2n_',
    androidUrl: raw.VITE_ANDROID_URL || '',
    iosUrl: raw.VITE_IOS_URL || '',
    contactoPrivacidad: (raw.VITE_CONTACTO_PRIVACIDAD || '').trim(),
  });
  if (!result.success) {
    const detail = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Variables de entorno inválidas (${detail}). Revisa web/.env.example.`);
  }
  return result.data;
}

export const env = parseEnv(import.meta.env as Record<string, string | undefined>);
