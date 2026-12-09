-- Flags de la extracción de landmarks en el celular (idempotente). Ambos nacen apagados:
--   camera.onDeviceLandmarksShadow  modo sombra (el resultado visible sigue siendo el JPEG)
--   camera.onDeviceLandmarks        camino principal, con respaldo automático al JPEG
insert into public.feature_flags (key, enabled, description) values
  ('camera.onDeviceLandmarksShadow', false, 'Prueba en sombra: extrae landmarks en el celular y los compara con el camino JPEG'),
  ('camera.onDeviceLandmarks', false, 'Reconocimiento de señas con movimiento con landmarks extraídos en el celular (respaldo JPEG)')
on conflict (key) do nothing;
