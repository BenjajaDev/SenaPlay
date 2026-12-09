-- ============================================================
-- 20261209000200 · Interesados en la futura sesión de grabación de señas
-- ------------------------------------------------------------
-- Inscripción pública (QR de la feria de innovación, /participa). SOLO guarda
-- un contacto para invitar a una sesión que se hará únicamente si el comité de
-- ética la aprueba. NO guarda nada biométrico (ni video, ni fotos, ni
-- landmarks) ni datos de menores: el rango de edad empieza en 18 años.
--
-- Seguridad:
--  · RLS activado. anon/authenticated solo pueden INSERTAR; el `with check`
--    repite las reglas de longitud y exige el consentimiento.
--  · Leer y borrar (para exportar o atender solicitudes de eliminación) es
--    solo del staff (`public.is_staff()`). Nadie actualiza filas.
--  · Anti-spam: una inscripción por correo (sin distinguir mayúsculas) y origen.
-- Conservación: hasta 12 meses o hasta realizar la sesión (ver docs/feria).
-- Idempotente: se puede aplicar más de una vez.
-- ============================================================

create table if not exists public.recording_session_interest (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  nombre text not null,
  contacto text not null,
  telefono text,
  rango_edad text not null,
  relacion_lsch text not null,
  consentimiento_contacto boolean not null,
  version_aviso text not null,
  origen text not null default 'feria-2026-12-09',
  constraint rsi_nombre_len check (char_length(btrim(nombre)) between 1 and 80),
  constraint rsi_contacto_email check (
    char_length(contacto) <= 254 and contacto ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  constraint rsi_telefono_fmt check (telefono is null or telefono ~ '^[0-9+() -]{6,20}$'),
  constraint rsi_rango_edad check (rango_edad in ('18-29', '30-44', '45-59', '60+')),
  constraint rsi_relacion_lsch check (relacion_lsch in ('oyente', 'sorda', 'coda', 'interprete', 'otra')),
  constraint rsi_consentimiento check (consentimiento_contacto = true),
  constraint rsi_version_aviso_len check (char_length(version_aviso) between 1 and 40),
  constraint rsi_origen_len check (char_length(origen) between 1 and 60)
);

create unique index if not exists rsi_contacto_origen_uniq
  on public.recording_session_interest (lower(contacto), origen);

alter table public.recording_session_interest enable row level security;

revoke all on public.recording_session_interest from anon, authenticated;
grant insert on public.recording_session_interest to anon, authenticated;
grant select, delete on public.recording_session_interest to authenticated;

drop policy if exists "rsi_insert_public" on public.recording_session_interest;
create policy "rsi_insert_public" on public.recording_session_interest
  for insert to anon, authenticated
  with check (
    consentimiento_contacto = true
    and char_length(btrim(nombre)) between 1 and 80
    and char_length(contacto) <= 254
    and rango_edad in ('18-29', '30-44', '45-59', '60+')
    and relacion_lsch in ('oyente', 'sorda', 'coda', 'interprete', 'otra')
    and char_length(version_aviso) between 1 and 40
  );

drop policy if exists "rsi_staff_select" on public.recording_session_interest;
create policy "rsi_staff_select" on public.recording_session_interest
  for select to authenticated using (public.is_staff());

drop policy if exists "rsi_staff_delete" on public.recording_session_interest;
create policy "rsi_staff_delete" on public.recording_session_interest
  for delete to authenticated using (public.is_staff());

comment on table public.recording_session_interest is
  'Contactos de personas mayores de 18 que quieren ser invitadas a una futura sesión de grabación (sujeta a aprobación ética). Sin datos biométricos. Conservar hasta 12 meses o hasta la sesión.';
