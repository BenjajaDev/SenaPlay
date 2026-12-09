# Feria de innovación: inscripción por QR a la futura sesión de grabación

Los visitantes escanean un QR, abren `/participa` en el teléfono y, si quieren, dejan su contacto para que los invitemos a una **futura** sesión de grabación de señas. **Hoy no se graba ni se guarda nada biométrico** (ni video, ni fotos, ni landmarks).

## Flujo

1. La persona escanea el QR de `qr_participa_lamina.png` (A5 vertical, lista para imprimir).
2. Abre `/participa` (sin login): lee qué es SeñaPlay, que la sesión se hará solo si el comité de ética de la universidad la aprueba, qué datos se guardan y cómo pedir el borrado.
3. Completa nombre, correo, rango de edad (solo 18+), relación con la LSCh y marca el consentimiento. Teléfono es opcional. Quien elige «menos de 18» recibe un mensaje amable y no se inscribe.
4. El portal inserta una fila en `public.recording_session_interest` con la versión del aviso (`version_aviso`) y el origen (`feria-2026-12-09`). Un correo repetido muestra «Ya estabas inscrito/a».

Código: `web/src/features/participa/` (página, aviso, esquema zod), repositorio en `web/src/data/repositories.ts` (`createInterestRepository`).

## Aviso de privacidad (texto que ve la persona)

- **Qué guardamos:** nombre, correo (y teléfono si lo escribe), rango de edad y relación con la LSCh.
- **Qué no hacemos hoy:** no se graba video, no se sacan fotos ni se guardan datos del cuerpo o las manos.
- **Para qué:** solo para invitar a la futura sesión de grabación, si el comité de ética la aprueba. Sin publicidad ni cesión a terceros.
- **Cuánto tiempo:** hasta 12 meses o hasta que se realice la sesión, lo que ocurra primero.
- **Borrado:** escribiendo al correo de privacidad del proyecto (`VITE_CONTACTO_PRIVACIDAD`).
- Solo mayores de 18 años.

Si cambias este texto (`PrivacyNotice.tsx` o la casilla de consentimiento), actualiza `AVISO_VERSION` en `web/src/features/participa/schema.ts`.

## Puesta en marcha (dueño del proyecto)

1. **Migración:** aplicar `supabase/migrations/20261209000200_interesados_sesion_grabacion.sql` en el proyecto de Supabase (SQL Editor, o `supabase db push`). Es idempotente. Antes se puede probar en local con `scripts/testMigrations.sh`.
2. **Variable de entorno:** definir `VITE_CONTACTO_PRIVACIDAD` (un buzón del proyecto, no un correo personal) en Cloudflare Pages → Settings → Variables and Secrets, para Preview y Production, y volver a desplegar (Vite la incorpora al compilar). Sin ella el formulario aparece deshabilitado a propósito: no se puede recoger datos sin ofrecer cómo borrarlos.
3. **Regenerar el QR** si cambia la URL (ver más abajo).

## Generar el QR y la lámina

Requiere Python 3 con `qrcode` y `pillow` (solo para este script). Para verificar la lectura, opcionalmente `opencv-python-headless`. La tipografía Poppins sale de `node_modules/@expo-google-fonts/poppins` (instala las dependencias de la app antes).

```bash
pip install qrcode pillow opencv-python-headless

# Vista previa de la rama (por defecto)
python3 scripts/feria/generar_qr.py

# Producción: pasa la URL final
python3 scripts/feria/generar_qr.py --url https://TU-DOMINIO/participa
```

Genera `docs/feria/qr_participa.png` y `docs/feria/qr_participa_lamina.png` y, si hay OpenCV, decodifica ambos para comprobar que leen la URL. Imprime la lámina al 100 % (A5, sin «ajustar a página») y prueba el QR con un teléfono antes de la feria.

## Exportar y borrar inscritos (solo staff)

La tabla no es legible con la clave pública: solo `public.is_staff()` (o el rol de servicio) puede leer y borrar. Ejecutar en el SQL Editor de Supabase:

```sql
-- Exportar (copiar el resultado a CSV desde el editor)
select created_at, nombre, contacto, telefono, rango_edad, relacion_lsch, version_aviso, origen
from public.recording_session_interest
order by created_at;

-- Borrar a una persona que lo pidió
delete from public.recording_session_interest where lower(contacto) = lower('persona@correo.cl');

-- Purga por vencimiento de los 12 meses
delete from public.recording_session_interest where created_at < now() - interval '12 months';

-- Borrar todo tras realizar la sesión
delete from public.recording_session_interest where origen = 'feria-2026-12-09';
```

Registrar fecha y motivo de cada borrado fuera de esta tabla si el comité lo exige. Nadie puede actualizar filas.

## Alcance y advertencia ética

Esto **no** es la sesión de grabación. Hoy solo se capta interés. La sesión real requiere, antes de grabar a nadie:

- aprobación del comité de ética de la universidad;
- consentimiento informado **firmado** por cada participante;
- tratamiento de datos biométricos (video de manos, rostro y cuerpo, landmarks) conforme a la **Ley 21.719** de protección de datos personales, con base de licitud, finalidad, conservación y medidas de seguridad definidas por el comité y el delegado de datos.

Nada de eso está resuelto por esta página ni por esta tabla; está fuera del alcance de la feria de hoy.
