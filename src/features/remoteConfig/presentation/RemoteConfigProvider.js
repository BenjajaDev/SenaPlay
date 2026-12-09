import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import env from '../../../core/config/env';
import { useServices } from '../../../core/di/ServicesProvider';
import { APP_EVENTS } from '../../../core/events/EventBus';
import { setHapticsEnabled } from '../../../core/feedback/haptics';
import {
  DEFAULT_FLAGS,
  DEFAULT_REMOTE_CONFIG,
  evaluateFlags,
  evaluateRemoteState,
  mergeRemoteConfig,
  parseFlagOverrides,
  nextScheduleChange,
} from '../domain/remoteConfig';

// Los cambios del panel llegan al instante por Realtime. Solo mientras el
// canal está caído (o Realtime no existe) se consulta cada POLL_INTERVAL_MS
// con la app abierta; además se refresca al volver a primer plano y al
// reconectar el canal, sin repetir antes de FOREGROUND_THROTTLE_MS.
const POLL_INTERVAL_MS = 30 * 1000;
const FOREGROUND_THROTTLE_MS = 5 * 1000;
const REALTIME_DEBOUNCE_MS = 400;
const MAX_SCHEDULE_WAIT_MS = 60 * 60 * 1000;

const LOCAL_FLAG_OVERRIDES = parseFlagOverrides(env.flagOverrides);

const RemoteConfigContext = createContext({
  status: 'ready',
  config: DEFAULT_REMOTE_CONFIG,
  flags: DEFAULT_FLAGS,
  remoteState: { gate: null, maintenanceBypassed: false, updateAvailable: false, announcements: [] },
  isEnabled: (key) => DEFAULT_FLAGS[key] ?? false,
  refresh: async () => {},
});

/**
 * Expone la configuración remota a toda la app.
 *
 * Estrategia "stale-while-revalidate": arranca con la última configuración
 * guardada (o los defaults) sin esperar a la red, y refresca en segundo
 * plano al montar y al volver a primer plano. Cada cambio se publica en el
 * bus como REMOTE_CONFIG_UPDATED (Observer) para servicios no-React.
 */
export function RemoteConfigProvider({ userId, isAdmin = false, children }) {
  const { remoteConfig: repository, events } = useServices();
  const [snapshot, setSnapshot] = useState(null);
  const [status, setStatus] = useState('loading');
  const lastFetchRef = useRef(0);
  const realtimeConnectedRef = useRef(false);

  const refresh = useCallback(async () => {
    lastFetchRef.current = Date.now();
    const next = await repository.fetch();
    // Con el sondeo periódico casi siempre llega lo mismo: solo se actualiza
    // (y se re-renderiza la app) si de verdad cambió algo.
    setSnapshot((prev) => {
      const same =
        prev &&
        JSON.stringify(prev.configRows) === JSON.stringify(next.configRows) &&
        JSON.stringify(prev.flagRows) === JSON.stringify(next.flagRows);
      return same ? prev : next;
    });
    setStatus('ready');
  }, [repository]);

  useEffect(() => {
    let mounted = true;
    repository.getCached().then((cached) => {
      if (!mounted) return;
      if (cached) {
        // Si la red respondió antes que el almacenamiento, gana lo fresco.
        setSnapshot((prev) => prev ?? cached);
        setStatus('ready');
      }
    });
    refresh().catch(() => setStatus('ready'));

    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active' && Date.now() - lastFetchRef.current > FOREGROUND_THROTTLE_MS) {
        refresh().catch(() => {});
      }
    });

    // Solo con la app en primer plano y sin Realtime: con el canal conectado
    // los cambios ya llegan solos y sondear sería gastar red y cuota.
    const poll = setInterval(() => {
      if (AppState.currentState === 'active' && !realtimeConnectedRef.current) refresh().catch(() => {});
    }, POLL_INTERVAL_MS);

    // Un cambio en el panel suele tocar varias filas seguidas: se agrupan.
    // Al conectar por primera vez ya se acaba de consultar: no se repite.
    let debounce = null;
    const unsubscribe = repository.subscribe?.(
      (reason) => {
        if (reason === 'reconnected' && Date.now() - lastFetchRef.current < FOREGROUND_THROTTLE_MS) return;
        clearTimeout(debounce);
        debounce = setTimeout(() => refresh().catch(() => {}), REALTIME_DEBOUNCE_MS);
      },
      (connected) => {
        realtimeConnectedRef.current = connected;
      },
    );

    return () => {
      mounted = false;
      subscription.remove();
      clearInterval(poll);
      clearTimeout(debounce);
      unsubscribe?.();
    };
  }, [repository, refresh]);

  // «Ahora» con el que se evalúan ventanas de fechas (avisos y flags). Avanza
  // justo cuando algo programado empieza o termina, y al volver a primer plano.
  const [clock, setClock] = useState(() => Date.now());
  const config = useMemo(() => mergeRemoteConfig(snapshot?.configRows), [snapshot]);

  useEffect(() => {
    const next = nextScheduleChange(config, snapshot?.flagRows, clock);
    if (!next) return undefined;
    // +250 ms para caer después del límite; tope de 1 h por los límites de setTimeout
    // y por si el reloj del teléfono cambia mientras tanto.
    const delay = Math.min(Math.max(next - Date.now() + 250, 250), MAX_SCHEDULE_WAIT_MS);
    const timer = setTimeout(() => setClock(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [config, snapshot, clock]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') setClock(Date.now());
    });
    return () => subscription.remove();
  }, []);

  const value = useMemo(() => {
    // Los overrides locales (EXPO_PUBLIC_FLAG_OVERRIDES) mandan sobre lo remoto.
    const flags = { ...evaluateFlags(snapshot?.flagRows, { userId, now: clock }), ...LOCAL_FLAG_OVERRIDES };
    const remoteState = evaluateRemoteState(config, { appVersion: env.appVersion, isAdmin, now: clock });
    return {
      status,
      config,
      flags,
      remoteState,
      isEnabled: (key) => Boolean(flags[key]),
      refresh,
    };
  }, [config, snapshot, status, userId, isAdmin, refresh, clock]);

  useEffect(() => {
    setHapticsEnabled(value.flags['feedback.haptics'] !== false);
    events.emit(APP_EVENTS.REMOTE_CONFIG_UPDATED, { config: value.config, flags: value.flags });
  }, [value.config, value.flags, events]);

  return <RemoteConfigContext.Provider value={value}>{children}</RemoteConfigContext.Provider>;
}

export function useRemoteConfig() {
  return useContext(RemoteConfigContext);
}

export function useFeatureFlag(key) {
  return useContext(RemoteConfigContext).isEnabled(key);
}
