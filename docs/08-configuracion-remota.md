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
| `tutorial.enabled` | tutorial guiado con Gesti (bienvenida al entrar y ayudas en los juegos) |
| `fair.kiosk` | modo feria, apagado por defecto: Perfil muestra «Nuevo visitante», que reinicia el tutorial para la siguiente persona |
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
