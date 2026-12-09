import meta from '../../../../assets/mascota/gesti_meta.json';

// `gesti_meta.json` lo escribe scripts/mascota/procesar_ilustrada.py junto con
// los PNG. Todo va en 0..1 sobre el lienzo cuadrado de la imagen.
export const DEFAULT_FLOOR = 0.94;

const isUnit = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
const isEye = (e) => e && isUnit(e.cx) && isUnit(e.cy) && isUnit(e.rx) && isUnit(e.ry) && e.rx > 0 && e.ry > 0;
const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

/** y (0..1) de los pies: ancla de la respiración y del balanceo. */
export function getFloor() {
  return isUnit(meta?.suelo) ? meta.suelo : DEFAULT_FLOOR;
}

/**
 * Ojos y colores de párpado de una pose, o `null` si no hay datos válidos
 * (sin meta, pose sin ojos como `celebra`, o meta corrupta): en ese caso la
 * mascota simplemente no parpadea.
 */
export function getEyelids(pose) {
  const entry = meta?.poses?.[pose];
  if (!entry || !Array.isArray(entry.ojos)) return null;
  const eyes = entry.ojos.filter(isEye);
  if (eyes.length === 0 || !isColor(entry.parpado)) return null;
  return { eyes, color: entry.parpado, edge: isColor(entry.parpadoBorde) ? entry.parpadoBorde : entry.parpado };
}
