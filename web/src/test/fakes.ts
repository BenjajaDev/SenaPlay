import { vi } from 'vitest';
import { DEFAULT_SECTIONS, type Repositories } from '@/data/repositories';
import type { AboutContent, FeatureFlag, Level, MediaItem, Publication, SignClip, TeamMember } from '@/data/types';

// Repositorios en memoria para probar pantallas sin Supabase.
export function fakeRepositories(overrides: Partial<Repositories> = {}): Repositories {
  const levels: Level[] = [
    { id: 1, title: 'Letras A-E', description: 'Inicio', category: 'alfabeto', available: true, sort_order: 0, exercise_count: 2 },
  ];
  const flags: FeatureFlag[] = [
    { key: 'games.quiz', enabled: true, rollout_percentage: 100, starts_at: null, ends_at: null, description: 'Quiz' },
  ];
  const media: MediaItem[] = [];
  const clip = (overrides: Partial<SignClip>): SignClip => ({
    id: 'clip-dolor',
    sign_key: 'dolor',
    gloss: 'DOLOR',
    variant: 1,
    region: 'general',
    video_path: 'dolor/1-a.mp4',
    poster_path: 'dolor/1-a.webp',
    video_url: 'https://cdn.test/sign-clips/dolor/1-a.mp4',
    poster_url: 'https://cdn.test/sign-clips/dolor/1-a.webp',
    duration_ms: 2800,
    width: 480,
    height: 480,
    size_bytes: 420000,
    signer_alias: 'Señante A',
    consent_ref: 'CONS-001',
    license: 'propia',
    edit_params: {},
    validation_status: 'in_review',
    validated_at: null,
    validation_notes: null,
    published: false,
    sort_order: 0,
    created_at: '2026-11-11',
    updated_at: '2026-11-11',
    ...overrides,
  });
  const signClips: SignClip[] = [
    clip({}),
    clip({ id: 'clip-fiebre', sign_key: 'fiebre', gloss: 'FIEBRE', validation_status: 'validated', published: true }),
  ];
  const about: AboutContent = {
    title: 'Quiénes somos',
    intro: 'Un equipo que fomenta la LSCh.',
    mission: 'Fomentar la práctica diaria de la LSCh.',
    vision: 'Una sociedad donde comunicarse en señas sea cotidiano.',
  };
  const team: TeamMember[] = [
    {
      id: 't1',
      full_name: 'Ana Pérez',
      role: 'Diseño',
      bio: 'Diseña la experiencia de SeñaPlay.',
      photo_url: null,
      photo_path: null,
      sort_order: 0,
      published: true,
      socials: [{ network: 'linkedin', url: 'https://www.linkedin.com/in/ana', animation: 'bounce' }],
    },
    { id: 't2', full_name: 'Luis Soto', role: 'Desarrollo', bio: null, photo_url: null, photo_path: null, sort_order: 1, published: false },
  ];
  const publications: Publication[] = [
    {
      id: 'p1',
      title: 'Congreso de Lengua de Señas',
      summary: 'Presentamos SeñaPlay ante la comunidad Sorda.',
      body: 'Compartimos la app y recibimos comentarios.',
      category: 'congreso',
      event_date: '2026-09-01',
      location: 'Santiago',
      link_url: 'https://ejemplo.cl/congreso',
      cover_url: null,
      cover_path: null,
      published: true,
    },
    {
      id: 'p2',
      title: 'Prueba con estudiantes',
      summary: 'Borrador interno.',
      body: null,
      category: 'prueba',
      event_date: null,
      location: null,
      link_url: null,
      cover_url: null,
      cover_path: null,
      published: false,
    },
  ];
  return {
    interest: { register: vi.fn(async () => {}) } as unknown as Repositories['interest'],
    content: {
      listLevels: vi.fn(async () => levels),
      getLevel: vi.fn(async () => ({ ...levels[0], exercises: [{ type: 'typing', title: 'Escribe', hint: '', payload: { sign: 'a', answer: 'A' } }] })),
      validateExercises: vi.fn((exercises: { payload: Record<string, unknown>; type: string }[]) =>
        exercises.map((exercise, index) => ({ index, valid: Boolean(exercise.payload.sign), error: exercise.payload.sign ? null : 'falta el campo "sign"' })),
      ),
      saveLevel: vi.fn(async () => 1),
      deleteLevel: vi.fn(async () => {}),
      listDictionary: vi.fn(async () => []),
      saveDictionaryEntry: vi.fn(async () => {}),
      deleteDictionaryEntry: vi.fn(async () => {}),
      listVocabulary: vi.fn(async () => []),
      saveVocabulary: vi.fn(async () => {}),
      deleteVocabulary: vi.fn(async () => {}),
    } as unknown as Repositories['content'],
    media: { list: vi.fn(async () => media), upload: vi.fn(), update: vi.fn(async () => {}), remove: vi.fn(async () => {}) } as unknown as Repositories['media'],
    signClips: {
      list: vi.fn(async () => signClips),
      create: vi.fn(async () => {}),
      replaceMedia: vi.fn(async () => {}),
      setStatus: vi.fn(async () => {}),
      setPublished: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
    },
    config: {
      getConfig: vi.fn(async () => [{ key: 'maintenance', value: { enabled: false }, description: null, updated_at: '' }]),
      setConfig: vi.fn(async () => {}),
      listFlags: vi.fn(async () => flags),
      saveFlag: vi.fn(async () => {}),
      deleteFlag: vi.fn(async () => {}),
      listAudit: vi.fn(async () => []),
    },
    users: { list: vi.fn(async () => []), setRole: vi.fn(async () => {}), getRole: vi.fn(async () => 'admin' as const) },
    account: {
      getProfile: vi.fn(async (id: string) => ({ id, email: 'admin@senaplay.cl', full_name: 'Admin SeñaPlay', role: 'admin' as const, created_at: '2026-01-01' })),
      updateProfile: vi.fn(async () => ({ emailPending: false })),
      changePassword: vi.fn(async () => {}),
    },
    stats: {
      publicStats: vi.fn(async () => ({ levels: 12, exercises: 90, dictionary: 47, vocabulary: 7, videos: 3, learners: 150 })),
      mistakeStats: vi.fn(async () => [
        {
          level_id: 1,
          exercise_key: 'multiple-choice:b',
          exercise_type: 'multiple-choice',
          exercise_title: '¿Qué letra representa esta SEÑA?',
          sign: 'b',
          mistakes: 42,
          people: 17,
          game_overs: 5,
          top_answer: 'D',
        },
      ]),
    },
    site: {
      getAbout: vi.fn(async () => about),
      saveAbout: vi.fn(async () => {}),
      getSections: vi.fn(async () => structuredClone(DEFAULT_SECTIONS)),
      saveSection: vi.fn(async () => {}),
      uploadLandingImage: vi.fn(async (file: File) => ({ url: `https://cdn.test/landing/${file.name}`, path: `landing/${file.name}` })),
      removeLandingImages: vi.fn(async () => {}),
      listTeam: vi.fn(async () => team),
      listPublishedTeam: vi.fn(async () => team.filter((member) => member.published)),
      saveTeamMember: vi.fn(async () => {}),
      setTeamMemberPublished: vi.fn(async () => {}),
      deleteTeamMember: vi.fn(async () => {}),
    },
    publications: {
      list: vi.fn(async () => publications),
      listPublished: vi.fn(async () => publications.filter((item) => item.published)),
      save: vi.fn(async () => {}),
      setPublished: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
    },
    ...overrides,
  };
}
