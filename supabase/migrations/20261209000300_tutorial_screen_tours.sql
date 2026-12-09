-- Flag de las guías de Gesti por pantalla (idempotente).
insert into public.feature_flags (key, enabled, description) values
  ('tutorial.screenTours', true, 'Guías de Gesti al abrir por primera vez cada pantalla principal')
on conflict (key) do nothing;
