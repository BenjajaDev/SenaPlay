// Estado en vivo de la extracción en el celular (capacidad del servidor y estado del
// extractor del visor), para mostrarlo en el panel de diagnóstico. Vive en memoria: es del
// proceso, no se guarda.

const listeners = new Set();
let status = { server: null, capability: null, extractor: null };

export const extractionStatus = {
  get: () => status,
  set(partial) {
    status = { ...status, ...partial };
    listeners.forEach((listener) => listener(status));
  },
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
