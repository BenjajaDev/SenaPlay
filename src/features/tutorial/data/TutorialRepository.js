import { storageKey } from '../../../core/storage/jsonStorage';

const DEFAULTS = Object.freeze({ completed: {} });

/** Normaliza lo leído: cualquier forma inesperada vuelve a los valores por defecto. */
function normalize(raw) {
  const source = raw && typeof raw === 'object' && raw.completed && typeof raw.completed === 'object' ? raw.completed : {};
  const completed = {};
  Object.entries(source).forEach(([scriptId, version]) => {
    if (Number.isInteger(version) && version > 0) completed[scriptId] = version;
  });
  return { completed };
}

/**
 * Progreso del tutorial (patrón Repository), guardado POR DISPOSITIVO y no por
 * usuario: en una feria varias personas usan el mismo teléfono y el tutorial
 * se reinicia con «Nuevo participante». Clave: `senaplay.tutorial.v1`.
 *
 *   getCompleted()                    → { [scriptId]: version }
 *   isCompleted(scriptId, version)    → ¿visto en esa versión o una posterior?
 *   markCompleted(scriptId, version)  guarda sin bajar una versión ya guardada
 *   resetAll()                        borra todo (kiosco / «ver de nuevo»)
 *
 * Nunca lanza: un JSON corrupto o un fallo de disco devuelven los defaults.
 */
export function createTutorialRepository({ storage }) {
  const key = storageKey('tutorial', 'v1');
  // Escrituras encadenadas para que dos guiones terminados a la vez no se pisen.
  let chain = Promise.resolve();
  const serial = (task) => {
    chain = chain.then(task, task);
    return chain;
  };

  const read = async () => {
    try {
      return normalize(await storage.get(key, DEFAULTS));
    } catch {
      return { completed: {} };
    }
  };

  return {
    async getCompleted() {
      return (await read()).completed;
    },

    async isCompleted(scriptId, version = 1) {
      const { completed } = await read();
      return (completed[scriptId] ?? 0) >= version;
    },

    markCompleted(scriptId, version = 1) {
      return serial(async () => {
        const current = await read();
        const next = { completed: { ...current.completed, [scriptId]: Math.max(version, current.completed[scriptId] ?? 0) } };
        await storage.set(key, next);
        return next.completed;
      });
    },

    resetAll() {
      return serial(async () => {
        await storage.remove(key);
        return {};
      });
    },
  };
}
