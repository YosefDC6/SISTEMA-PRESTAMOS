// Comparar nombres escritos a mano (y luego tecleados por el personal) con los
// de la base: sin importar acentos, mayúsculas, el orden de nombres y apellidos,
// si falta un apellido o si hay una letra de más o de menos.

const STOP = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'van', 'von']);

/** «José María  de la Peña» → ['jose', 'maria', 'pena'] */
export function nameTokens(text) {
  return String(text || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-zñ\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP.has(t));
}

/** Distancia de edición (cuántas letras cambiar, quitar o poner) con tope */
export function editDistance(a, b, max = 3) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Qué tan parecida es una palabra escrita a una del nombre guardado (0-1) */
function tokenScore(q, c) {
  if (q === c) return 1;
  if (q.length >= 3 && c.startsWith(q)) return 0.85;          // «Fer» → «Fernando»
  const d = editDistance(q, c, 2);
  if (d === 1 && Math.min(q.length, c.length) >= 4) return 0.8;  // una letra mal leída
  if (d === 2 && Math.min(q.length, c.length) >= 7) return 0.6;
  return 0;
}

/**
 * Parecido entre lo escrito y un nombre guardado (0-1).
 * Cuenta sobre todo que cada palabra escrita esté en el nombre (en cualquier
 * orden); que el nombre guardado tenga apellidos de más resta poco.
 */
export function nameScore(query, candidate) {
  const qs = Array.isArray(query) ? query : nameTokens(query);
  const cs = Array.isArray(candidate) ? candidate : nameTokens(candidate);
  if (!qs.length || !cs.length) return 0;
  const used = new Set();
  let sum = 0;
  for (const q of qs) {
    let best = 0, bestJ = -1;
    cs.forEach((c, j) => {
      if (used.has(j)) return;
      const s = tokenScore(q, c);
      if (s > best) { best = s; bestJ = j; }
    });
    if (bestJ >= 0) used.add(bestJ);
    sum += best;
  }
  return 0.8 * (sum / qs.length) + 0.2 * (sum / Math.max(qs.length, cs.length));
}

/**
 * Mejores coincidencias. people: [{ full_name, ... }]. Regresa las que pasan
 * el mínimo, de la más parecida a la menos, con `score`.
 */
export function bestNameMatches(query, people, { limit = 6, min = 0.55 } = {}) {
  const qs = nameTokens(query);
  if (!qs.length) return [];
  return people
    .map((p) => ({ ...p, score: Math.round(nameScore(qs, nameTokens(p.full_name)) * 100) / 100 }))
    .filter((p) => p.score >= min)
    .sort((a, b) => b.score - a.score || a.full_name.localeCompare(b.full_name))
    .slice(0, limit);
}
