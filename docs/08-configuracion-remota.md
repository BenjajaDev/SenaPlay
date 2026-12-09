# 8. Configuración remota y feature flags

Permite **cambiar el comportamiento de la app sin recompilar**. Se edita desde el panel web (`/admin/config` y `/admin/flags`, solo administradores).

## 8.1 Cómo llega a la app

```mermaid
sequenceDiagram
  autonumber
  participant ADM as Admin (web)
  participant DB as Supabase
  participant APP as App móvil
  participant C as Caché local

  ADM->>DB: upsert app_config / feature_flags (RLS: is_admin)
  DB->>DB: trigger → config_audit
  Note over APP: al abrir, al volver a primer plano (≥ 5 s), al reconectar Realtime<br/>y al instante por Realtime (migración 008) · cada 30 s solo sin Realtime
  APP->>C: getCached() → aplica al instante
  APP->>DB: select app_config, feature_flags
  DB-->>APP: filas
  APP->>APP: mergeRemoteConfig + evaluateFlags + evaluateRemoteState
  APP->>C: guarda instantánea
  APP-->>APP: EventBus REMOTE_CONFIG_UPDATED
```

`app_config` y `feature_flags` están en la publicación `supabase_realtime`: un cambio en el panel llega a las apps abiertas en segundos. Mientras el canal de Realtime está caído (o no existe), un sondeo cada 30 s en primer plano lo cubre; con el canal conectado no se sondea. Al reconectar se consulta una vez para recuperar lo que haya cambiado mientras tanto. Cada lectura tiene un tope de 8 s. Si el panel apaga el juego o la pestaña que el usuario tiene abierta, la app lo cierra y avisa.

Si Supabase no responde se usa la última configuración guardada. Si no existe ninguna, se usan los **defaults**, que reproducen exactamente el comportamiento original.

## 8.2 Claves de `app_config`

| Clave | Estructura | Efecto en la app |
|---|---|---|
| `maintenance` | `{ enabled, title, message }` | `AppGateScreen` bloquea la app (excepto a administradores) |
| `announcements` | `[{ id, title, message, tone, startsAt, endsAt, dismissible }]` | `AnnouncementBanner` sobre el contenido, dentro de su ventana de fechas |
| `lives` | `{ mode: 'session' \| 'pool', maxLives, refillMinutes }` | `session`: cada nivel empieza con `maxLives`. `pool`: vidas globales con recarga; sin vidas no se puede iniciar un nivel. |
| `scoring` | `{ hitPoints, failPenalty, lifeBonus, hintPenalty, starThresholds }` | puntaje y estrellas al completar |
| `difficulty` | `{ quizSecondsPerQuestion, aiConfidenceThreshold, spellingConfidenceThreshold, hintsEnabled }` | tiempo del quiz, exigencia de la IA y ampolleta de pistas |
| `appVersion` | `{ minimum, recommended, storeUrl }` | menor que `minimum`: bloqueo «Actualiza SeñaPlay». Menor que `recommended`: aviso. |

## 8.3 Feature flags

| Flag | Controla |
|---|---|
| `games.memory`, `games.quiz`, `games.practice`, `games.spelling`, `games.cameraTranslation`, `games.dynamicMonitor` | juegos visibles en la pestaña Juegos |
| `videos.enabled` | pestaña Videos |
| `feedback.haptics` | vibración global (se combina con la preferencia del usuario) |
| `levels.celebration` | confeti al completar un nivel |
| `signs.clips` | señas en video; apagado, la app vuelve a las fotos fijas (ver [10](10-senas-en-video.md)) |
| `tutorial.enabled` | tutorial guiado con Gesti (bienvenida al entrar, guías de pantallas y ayudas en los juegos) |
| `tutorial.screenTours` | solo las guías de las pantallas principales (Niveles, Diccionario, Videos, reproductor, Juegos, Progreso, Perfil) arrancan solas; apagado, se ven con el botón «?» |
| `fair.kiosk` | modo feria, apagado por defecto: Perfil muestra «Nuevo participante», que deja la app como recién instalada para la siguiente persona |
| `camera.onDeviceLandmarksShadow` | apagado por defecto. Prueba en sombra de la extracción de landmarks en el celular: la persona sigue viendo el resultado del camino JPEG y, en paralelo, se compara con `POST /clasificar_landmarks`. Los resultados quedan en el panel «Diagnóstico de extracción» de Perfil (ver [12](12-extraccion-en-el-celular.md)) |
| `camera.onDeviceLandmarks` | apagado por defecto. El reconocimiento de señas con movimiento usa los landmarks extraídos en el celular; ante cualquier problema vuelve solo al camino JPEG. Si está junto con el anterior, gana este |
| `events.*` | eventos temporales: se crean desde el panel con fechas de inicio y fin |

**Evaluación** (`evaluateFlags`): `enabled` **y** dentro de la ventana `[starts_at, ends_at]` **y** `rolloutBucket(key, userId) < rollout_percentage`. El bucket es un hash FNV‑1a estable, así que el mismo usuario siempre cae en el mismo grupo.

## 8.4 Guía operativa

| Situación | Acción |
|---|---|
| Mantenimiento de la base de datos | Activar `maintenance` → ejecutar → desactivar. Los usuarios ven «Reintentar». |
| Evento temático (ej. Semana de la Inclusión) | Crear `events.inclusion` con fechas y un aviso en `announcements` con las mismas fechas. |
| Probar un juego nuevo con pocos usuarios | Flag con `rollout_percentage` en 10–20 % y subir de a poco. |
| Una versión vieja tiene un bug grave | Subir `appVersion.minimum` y poner `storeUrl`. |
| Revertir un cambio | `/admin/audit` muestra el valor anterior de cada cambio. |

## 8.5 Modo feria (`fair.kiosk`) y tutorial

El tutorial guiado (`tutorial.enabled`, encendido por defecto) muestra la bienvenida con Gesti la primera vez que se entra y una ayuda breve la primera vez que se abre cada juego. `fair.kiosk` está **apagado por defecto** y agrega el botón **Nuevo participante** en Perfil: pide confirmación, borra lo visto (bienvenida, guías de pantallas y de juegos), cierra lo que estuviera abierto, vuelve a Niveles y arranca la bienvenida para la siguiente persona (el progreso de la cuenta no se toca). «Ver las guías de Gesti de nuevo» (Perfil, para cualquier persona) también reinicia todo, pide confirmación y avisa con un toast. Además de los juegos, cada pantalla principal tiene una guía corta de 2 o 3 pasos (`tab.levels`, `tab.dictionary`, `tab.videos`, `video.player`, `tab.games`, `tab.progress`, `tab.profile`; datos en `src/features/tutorial/domain/tutorialScripts.js`). Arrancan solas la primera vez, después de la bienvenida y nunca mientras otra guía está en curso; si la persona sale de un juego o nivel a mitad de su guía, esa guía se corta sin quedar como vista (se mostrará completa la próxima vez) y no bloquea a las demás; el flag `tutorial.screenTours` (encendido por defecto) controla solo ese arranque automático. Todas las pantallas con guía (esas siete, los seis juegos y la sesión de nivel) traen en la cabecera un botón «?» («Ver la guía de esta pantalla») que la repite mientras `tutorial.enabled` esté activo. Los pasos que piden una acción (mostrar la mano, grabar, responder) avanzan con el intento de la persona, no con el acierto de la IA, y a los 6 segundos ofrecen un botón «Seguir» por si la cámara, el servidor o la seña no cooperan; un paso cuyo elemento no existe en la pantalla (la pista desactivada, «Verificar» en ejercicios que se envían solos) se omite solo (`optional` en el guion). Los juegos nunca esperan al tutorial: con `tutorial.enabled` apagado o al tocar «Saltar tutorial» funcionan igual que siempre.

**Antes de la feria (una sola vez):** aplicar la migración `supabase/migrations/20261115000100_tutorial_flags.sql` en Supabase (`supabase db push` o pegarla en el SQL Editor). Es idempotente y crea las filas `tutorial.enabled = true` y `fair.kiosk = false` en `feature_flags`. Para el flag `tutorial.screenTours` aplicar también `supabase/migrations/20261209000300_tutorial_screen_tours.sql` (misma forma; sin ella la app usa el default encendido). Sin esa migración las filas no existen y el panel no las lista (la app igual usa los defaults); como alternativa de último minuto, crear `fair.kiosk` con «Nuevo flag» en `/admin/flags`.

### Opción A: desde el panel (necesita Supabase)

1. Entrar a `/admin/flags` con una cuenta de administrador.
2. Activar `fair.kiosk` (`enabled` = sí, `rollout_percentage` = 100, sin fechas).
3. Los teléfonos con la app abierta lo reciben en segundos (Realtime). Quedan además en la caché local: si después falla el Wi-Fi del recinto, el botón sigue disponible.
4. Terminada la feria, apagarlo de la misma forma.

### Opción B: local, sin Supabase (Expo Go o build de desarrollo)

Para un teléfono de demostración sin red a la base, definir en `.env` (no se versiona):

```
EXPO_PUBLIC_FLAG_OVERRIDES=fair.kiosk=true
```

y reiniciar Metro con caché limpia: `npx expo start -c`. Acepta varios flags separados por coma (`fair.kiosk=true,tutorial.enabled=true`); solo flags conocidos y valores `true`/`false`, lo demás se ignora. Un override local **manda sobre** lo que diga el panel en ese dispositivo. Los defaults del código no cambian: sin la variable, `fair.kiosk` sigue apagado.

> Los valores `EXPO_PUBLIC_*` quedan dentro del paquete de la app: no uses esta variable en builds de tienda.
