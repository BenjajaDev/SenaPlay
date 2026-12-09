// Modelos de datos del portal (espejo de las tablas de Supabase).

/** Fila que se inserta en recording_session_interest (el resto lo pone la base). */
export type InterestInsert = {
  nombre: string;
  contacto: string;
  telefono?: string;
  rango_edad: '18-29' | '30-44' | '45-59' | '60+';
  relacion_lsch: 'oyente' | 'sorda' | 'coda' | 'interprete' | 'otra';
  consentimiento_contacto: true;
  version_aviso: string;
  origen: string;
};

export type Level = {
  id: number;
  title: string;
  description: string | null;
  category: string;
  available: boolean;
  sort_order: number;
  updated_at?: string;
  exercise_count?: number;
};

export type ExerciseDraft = {
  type: string;
  title: string;
  hint: string;
  payload: Record<string, unknown>;
};

export type LevelWithExercises = Level & { exercises: ExerciseDraft[] };

export type DictionaryEntry = {
  id?: number;
  letter: string;
  sign: string;
  description: string | null;
  category: string;
  difficulty: string | null;
  sort_order: number;
};

export type VocabularySign = {
  id?: number;
  word: string;
  type: string | null;
  meaning: string | null;
  how_to: string | null;
  theme: string | null;
  page: number | null;
};

export type MediaKind = 'video' | 'image' | 'document';

export type MediaItem = {
  id: string;
  kind: MediaKind;
  title: string;
  description: string | null;
  category: string;
  tags: string[];
  storage_path: string;
  public_url: string;
  thumbnail_url: string | null;
  captions_url: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  duration_seconds: number | null;
  sign_key: string | null;
  published: boolean;
  sort_order: number;
  created_at: string;
};

export type SignClipStatus = 'draft' | 'in_review' | 'validated' | 'rejected';
export type SignClipLicense = 'propia' | 'cedida';

/** Fila de public.sign_clips (ver supabase/migrations/…_sign_clips.sql). */
export type SignClipRow = {
  id: string;
  sign_key: string;
  gloss: string;
  variant: number;
  region: string;
  video_path: string;
  poster_path: string;
  duration_ms: number;
  width: number;
  height: number;
  size_bytes: number;
  signer_alias: string;
  consent_ref: string;
  license: SignClipLicense;
  edit_params: Record<string, unknown>;
  validation_status: SignClipStatus;
  validated_at: string | null;
  validation_notes: string | null;
  published: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

/** Clip con sus URL públicas, listo para la UI del panel. */
export type SignClip = SignClipRow & { video_url: string; poster_url: string };

export type ConfigRow = { key: string; value: unknown; description: string | null; updated_at: string };

export type FeatureFlag = {
  key: string;
  enabled: boolean;
  rollout_percentage: number;
  starts_at: string | null;
  ends_at: string | null;
  description: string | null;
  updated_at?: string;
};

export type AuditEntry = {
  id: number;
  table_name: string;
  record_key: string;
  action: string;
  old_value: unknown;
  new_value: unknown;
  changed_by: string | null;
  changed_at: string;
};

export type Role = 'user' | 'editor' | 'admin';

export type Profile = { id: string; email: string | null; full_name: string | null; role: Role; created_at: string };

/** Datos personales que cada persona del panel edita en «Mi perfil». */
export type ProfileDraft = { full_name: string; email: string };

/** Textos de la sección «Nosotros» (site_content, clave `about`). */
export type AboutContent = {
  title: string;
  intro: string;
  mission: string;
  vision: string;
};

/** Íconos de redes que el panel ofrece para cada integrante (ver lib/social.tsx). */
export type SocialNetworkKey = 'github' | 'linkedin' | 'instagram' | 'facebook' | 'x' | 'youtube' | 'tiktok' | 'website' | 'email';

/** Animación del ícono al pasar el mouse o enfocarlo en la landing. */
export type SocialAnimationKey = 'pop' | 'bounce' | 'wiggle' | 'spin' | 'pulse' | 'float';

export type SocialLink = { network: SocialNetworkKey; url: string; animation: SocialAnimationKey };

export type TeamMember = {
  id?: string;
  full_name: string;
  role: string;
  bio: string | null;
  photo_url: string | null;
  photo_path: string | null;
  sort_order: number;
  published: boolean;
  /** Redes sociales (columna jsonb `socials`); vacío si no tiene. */
  socials?: SocialLink[];
};

// ── Secciones de la landing (site_content, una clave por sección) ──────

/** Íconos que el panel ofrece para las tarjetas de la landing (ver lib/siteIcons.ts). */
export type SiteIconKey =
  | 'layers'
  | 'camera'
  | 'book'
  | 'gamepad'
  | 'video'
  | 'sparkles'
  | 'vibrate'
  | 'accessibility'
  | 'hand'
  | 'heart'
  | 'users'
  | 'star'
  | 'smartphone'
  | 'megaphone'
  | 'graduation'
  | 'landmark'
  | 'scale'
  | 'mapPin'
  | 'shield'
  | 'database'
  | 'target'
  | 'userCheck';

export type SectionItem = { icon: SiteIconKey; title: string; text: string };

/** Tarjeta de «La solución»: las destacadas van grandes; el resto, como chips. */
export type FeatureItem = SectionItem & { highlight: boolean };

/** Tarjeta con etiquetas cortas debajo del texto (privacidad). */
export type TaggedItem = SectionItem & { tags: string[] };

/**
 * Cifra destacada de «El problema». `value` es el texto tal cual se muestra
 * («488.511», «24/7»); con `total` (población de referencia) la landing
 * calcula «≈ 1 de cada N».
 */
export type Highlight = { value: string; label: string; note: string; source: string; total: number | null };

/** Tarjeta de territorio o de beneficiarios: etiqueta, título, texto y grupos. */
export type AudienceCard = { label: string; title: string; text: string; tags: string[] };

/**
 * Imagen de un carrusel de la landing. `image_path` es la ruta en el bucket
 * `media` si se subió desde el panel; null si es una seña incluida en el
 * sitio (/signs/*.webp), que no se borra nunca.
 */
export type SlideImage = { image_url: string; image_path: string | null };

/** Diapositiva de una tarjeta de seña del hero (la etiqueta es la letra o palabra). */
export type SignSlide = SlideImage & { label: string };

/** Captura de la app que muestra el teléfono de la landing. */
export type PhoneScreen = SlideImage & { caption: string };

export type FooterLink = { label: string; url: string };

/** Institución que financia o patrocina. `image_url` vacío = sin logo (se muestran sus iniciales). */
export type Sponsor = SlideImage & { name: string; url: string };

export type LandingSections = {
  hero: {
    badge: string;
    title: string;
    text: string;
    primaryLabel: string;
    secondaryLabel: string;
    /** Segundos entre cambios de cada tarjeta de seña. */
    signsInterval: number;
    /** Tres tarjetas, cada una con su propio carrusel de señas. */
    signDecks: SignSlide[][];
  };
  metrics: { visible: boolean; title: string };
  problem: {
    visible: boolean;
    badge: string;
    title: string;
    paragraphs: string[];
    citation: string;
    /** La primera va grande; las demás, como tarjetas pequeñas junto al texto. */
    highlights: Highlight[];
    questions: SectionItem[];
  };
  features: { visible: boolean; badge: string; title: string; intro: string; items: FeatureItem[] };
  accessibility: { visible: boolean; title: string; items: SectionItem[] };
  showcase: { visible: boolean; title: string; text: string; interval: number; screens: PhoneScreen[] };
  territory: { visible: boolean; badge: string; title: string; place: AudienceCard; direct: AudienceCard; indirect: AudienceCard; bridge: string };
  publications: { visible: boolean; title: string; intro: string };
  /** Club de Sordos de Talca, dentro de «Nosotros» (bloque «Colaboran con nosotros»). El logo es fijo. */
  club: {
    visible: boolean;
    name: string;
    motto: string;
    paragraphs: string[];
    facts: SectionItem[];
    roleTitle: string;
    roleText: string;
    roles: string[];
  };
  funding: { visible: boolean; title: string; lead: string; text: string; sponsors: Sponsor[] };
  download: { visible: boolean; title: string; text: string };
  /** Siempre visible: Google Play exige una política de privacidad pública. `body` es la versión completa de /privacidad. */
  privacy: { badge: string; title: string; intro: string; laws: string[]; items: TaggedItem[]; body: string };
  footer: { text: string; email: string; location: string; note: string; socials: SocialLink[]; links: FooterLink[] };
};

export type SectionKey = keyof LandingSections;

// ── Publicaciones ──────────────────────────────────────────────────────

export type PublicationCategory = 'congreso' | 'actividad' | 'prueba' | 'noticia' | 'otro';

export type Publication = {
  id?: string;
  title: string;
  summary: string;
  body: string | null;
  category: PublicationCategory;
  /** Fecha del evento en formato AAAA-MM-DD. */
  event_date: string | null;
  location: string | null;
  link_url: string | null;
  cover_url: string | null;
  cover_path: string | null;
  published: boolean;
  created_at?: string;
};

/** Fila de mistake_stats(): ejercicios con más errores en la app (solo staff). */
export type MistakeStat = {
  level_id: number;
  exercise_key: string;
  exercise_type: string;
  exercise_title: string | null;
  sign: string | null;
  mistakes: number;
  people: number;
  game_overs: number;
  top_answer: string | null;
};

export type PublicStats = {
  levels: number;
  exercises: number;
  dictionary: number;
  vocabulary: number;
  videos: number;
  learners: number;
};
