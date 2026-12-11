// Lo que manda un lector de códigos de barras (Code 39 trae * al inicio y al final).
export const cleanScan = (raw) => String(raw ?? '').trim().replace(/^\*+|\*+$/g, '').trim();

/** ¿El código escaneado es de este artículo? (código, código general o número de inventario) */
export function codeMatches(scan, ...codes) {
  const s = cleanScan(scan).toUpperCase();
  if (!s) return false;
  return codes.flat().some((c) => c != null && String(c).trim().toUpperCase() === s);
}
