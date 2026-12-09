import { jsonStorage, storageKey } from '../../../core/storage/jsonStorage';
import { SHADOW_LOG_AREA, SHADOW_LOG_MAX, SHADOW_LOG_VERSION } from '../domain/extractionConfig';
import { appendRecord } from '../domain/shadowLog';

/**
 * Registro local (por dispositivo) de la prueba de extracción en el celular.
 * Clave `senaplay.extraccionSombra.v1`, máx. SHADOW_LOG_MAX registros. Nunca lanza:
 * un registro que no se pudo guardar no puede afectar el reconocimiento.
 * Las escrituras se encadenan para que dos intentos seguidos no se pisen.
 */
export function createShadowLogRepository({
  storage = jsonStorage,
  key = storageKey(SHADOW_LOG_AREA, SHADOW_LOG_VERSION),
  max = SHADOW_LOG_MAX,
} = {}) {
  let queue = Promise.resolve();
  const enqueue = (task) => {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  };

  return {
    key,
    async load() {
      const stored = await storage.get(key, []);
      return Array.isArray(stored) ? stored : [];
    },
    append(record) {
      return enqueue(async () => {
        const stored = await storage.get(key, []);
        return storage.set(key, appendRecord(stored, record, max));
      });
    },
    clear() {
      return enqueue(() => storage.remove(key));
    },
  };
}

export const shadowLog = createShadowLogRepository();
