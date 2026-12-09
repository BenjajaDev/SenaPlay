-- Flags del tutorial guiado y del modo feria (idempotente).
insert into public.feature_flags (key, enabled, description) values
  ('tutorial.enabled', true, 'Tutorial guiado con Gesti'),
  ('fair.kiosk', false, 'Modo feria: botón «Nuevo visitante» en Perfil')
on conflict (key) do nothing;
