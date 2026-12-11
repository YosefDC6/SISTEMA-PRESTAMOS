// Lector del formato impreso "Solicitud de material" (10 por hoja carta).
//
// Todo corre en el navegador, sin internet ni librerías:
//   1. detectCorners: encuentra la hoja (o la solicitud recortada) en la foto.
//   2. homography + warpRGBA: endereza la foto (corrige perspectiva).
//   3. analyze: alinea cada solicitud con las líneas de su tabla y mide si hay
//      tinta en cada casilla de CANT., en los renglones de "OTRO(S)" y en el nombre.
// No intenta leer la letra: marca qué se llenó para que el personal confirme.
//
// Las medidas salen del PDF original (puntos tipográficos, 1 pt = 1/72").

// ── Plantilla ───────────────────────────────────────────────────────
export const PAGE = { w: 612, h: 792 };
export const SLIP = { w: 277.2, h: 142.38 };
const SLIP_X = [29.1, 306.3];
const SLIP_Y0 = 29.0;

// Relativo a la esquina superior izquierda de cada solicitud
const TABLE_X = [4.7, 95.9, 138.8, 229.9, 272.9];                         // bordes de columnas
const TABLE_Y = [45.5, 55.5, 64.4, 73.1, 82.0, 90.8, 99.5, 109.5, 118.4, 127.1]; // bordes de renglones
const ITEM_ROWS = [1, 2, 3, 4, 5];   // índices en TABLE_Y donde empieza cada renglón de material
const OTHER_ROWS = [7, 8];           // renglones de "OTRO(S)"

/** Los 10 materiales impresos, en el orden de sus casillas (izq. arriba→abajo, luego der.) */
export const FORM_MATERIALS = [
  'Cable directo', 'Cable cruzado', 'Cable consola', 'Cable HDMI', 'Cable VGA',
  'Rack Cisco', 'Bocinas', 'Access point', 'Pinza para ponchar', 'Multímetro',
];

// Zonas donde se escribe a mano (encima de cada línea impresa)
const FIELDS = {
  date:    { x0: 27.5, x1: 149, y0: 3.5, y1: 13.3 },
  room:    { x0: 171.5, x1: 272.5, y0: 3.5, y1: 13.3 },
  name:    { x0: 64, x1: 272.5, y0: 14.8, y1: 23.2 },
  career:  { x0: 32, x1: 149, y0: 25.6, y1: 34.8 },
  time:    { x0: 172, x1: 272.5, y0: 25.6, y1: 34.8 },
  sign:    { x0: 27, x1: 272.5, y0: 128.6, y1: 136.3 },
};

/** Origen de cada solicitud en la hoja (en puntos) */
export const sheetSlips = () => {
  const out = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 2; c++) {
    out.push({ index: r * 2 + c, x: SLIP_X[c], y: SLIP_Y0 + r * SLIP.h });
  }
  return out;
};

// ── Imágenes en gris ────────────────────────────────────────────────
/** RGBA → gris (0-255) */
export function toGray({ width, height, data }) {
  const g = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  return { width, height, data: g };
}

function downscale(gray, maxSide) {
  const k = Math.max(1, Math.ceil(Math.max(gray.width, gray.height) / maxSide));
  const w = Math.floor(gray.width / k), h = Math.floor(gray.height / k);
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) s += gray.data[(y * k + dy) * gray.width + x * k + dx];
    out[y * w + x] = s / (k * k);
  }
  return { width: w, height: h, data: out, k };
}

function otsu(data) {
  const hist = new Array(256).fill(0);
  for (const v of data) hist[v]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = data.length - wB; if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = t; }
  }
  return thr;
}

/**
 * Esquinas del papel en la foto: [arriba-izq, arriba-der, abajo-der, abajo-izq].
 * Busca la región clara más grande (el papel sobre una mesa más oscura).
 * Si el papel ocupa toda la imagen (escáner) regresa las esquinas de la imagen.
 */
export function detectCorners(gray) {
  const full = [[0, 0], [gray.width - 1, 0], [gray.width - 1, gray.height - 1], [0, gray.height - 1]];
  const small = downscale(gray, 320);
  const { width: w, height: h, data, k } = small;
  const thr = otsu(data);
  const bright = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) bright[i] = data[i] > thr ? 1 : 0;

  // Componente clara más grande (relleno por pila)
  const label = new Int32Array(w * h);
  let bestLabel = 0, bestSize = 0, cur = 0;
  const stack = [];
  for (let s = 0; s < w * h; s++) {
    if (!bright[s] || label[s]) continue;
    cur++; let size = 0;
    stack.push(s); label[s] = cur;
    while (stack.length) {
      const p = stack.pop(); size++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && bright[p - 1] && !label[p - 1]) { label[p - 1] = cur; stack.push(p - 1); }
      if (x < w - 1 && bright[p + 1] && !label[p + 1]) { label[p + 1] = cur; stack.push(p + 1); }
      if (y > 0 && bright[p - w] && !label[p - w]) { label[p - w] = cur; stack.push(p - w); }
      if (y < h - 1 && bright[p + w] && !label[p + w]) { label[p + w] = cur; stack.push(p + w); }
    }
    if (size > bestSize) { bestSize = size; bestLabel = cur; }
  }
  if (bestSize < w * h * 0.15) return full;

  // ¿El papel toca casi todos los bordes? Entonces es un escaneo: imagen completa
  let edge = 0, edgeTotal = 0;
  for (let x = 0; x < w; x++) { edgeTotal += 2; edge += (label[x] === bestLabel) + (label[(h - 1) * w + x] === bestLabel); }
  for (let y = 0; y < h; y++) { edgeTotal += 2; edge += (label[y * w] === bestLabel) + (label[y * w + w - 1] === bestLabel); }
  if (edge / edgeTotal > 0.85) return full;

  let tl, tr, br, bl;
  let mTL = Infinity, mTR = -Infinity, mBR = -Infinity, mBL = -Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (label[y * w + x] !== bestLabel) continue;
    if (x + y < mTL) { mTL = x + y; tl = [x, y]; }
    if (x - y > mTR) { mTR = x - y; tr = [x, y]; }
    if (x + y > mBR) { mBR = x + y; br = [x, y]; }
    if (y - x > mBL) { mBL = y - x; bl = [x, y]; }
  }
  const up = ([x, y]) => [Math.min(gray.width - 1, (x + 0.5) * k), Math.min(gray.height - 1, (y + 0.5) * k)];
  return [tl, tr, br, bl].map(up);
}

// ── Perspectiva ─────────────────────────────────────────────────────
function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) throw new Error('Esquinas inválidas');
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** Matriz que lleva puntos de `from` a `to` (4 pares). */
export function homography(from, to) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solve(A, b);
  return [...h, 1];
}

export function applyH(H, x, y) {
  const d = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d];
}

/**
 * Endereza: genera una imagen RGBA de w×h cuyo rectángulo completo
 * corresponde al cuadrilátero `corners` de la foto.
 */
export function warpRGBA(src, corners, w, h) {
  const H = homography([[0, 0], [w, 0], [w, h], [0, h]], corners);
  const out = new Uint8ClampedArray(w * h * 4);
  const sw = src.width, sh = src.height, sd = src.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [fx, fy] = applyH(H, x + 0.5, y + 0.5);
      const o = (y * w + x) * 4;
      const x0 = Math.floor(fx - 0.5), y0 = Math.floor(fy - 0.5);
      if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) { out[o] = out[o + 1] = out[o + 2] = 255; out[o + 3] = 255; continue; }
      const ax = fx - 0.5 - x0, ay = fy - 0.5 - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
      for (let c = 0; c < 3; c++) {
        const top = sd[i00 + c] * (1 - ax) + sd[i10 + c] * ax;
        const bot = sd[i01 + c] * (1 - ax) + sd[i11 + c] * ax;
        out[o + c] = top * (1 - ay) + bot * ay;
      }
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

// ── Alineación fina con las líneas de la tabla ──────────────────────
function darknessProfile(gray, x0, x1, y0, y1, horizontal) {
  // horizontal=true: un valor por renglón (para líneas horizontales)
  const W = gray.width;
  const xa = Math.max(0, Math.round(x0)), xb = Math.min(gray.width - 1, Math.round(x1));
  const ya = Math.max(0, Math.round(y0)), yb = Math.min(gray.height - 1, Math.round(y1));
  const len = horizontal ? yb - ya + 1 : xb - xa + 1;
  const prof = new Float32Array(Math.max(0, len));
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const d = 255 - gray.data[y * W + x];
    prof[horizontal ? y - ya : x - xa] += d;
  }
  const n = horizontal ? xb - xa + 1 : yb - ya + 1;
  for (let i = 0; i < prof.length; i++) prof[i] /= n;
  return { prof, start: horizontal ? ya : xa };
}

/** Busca desplazamiento y escala que mejor ponen las líneas esperadas sobre líneas oscuras */
function fitLines(profile, expected, origin, scale, maxShift) {
  const { prof, start } = profile;
  const at = (p) => {
    const i = Math.round(p) - start;
    if (i < 1 || i >= prof.length - 1) return 0;
    return Math.max(prof[i - 1], prof[i], prof[i + 1]);
  };
  let best = { score: -1, shift: 0, k: 1 };
  for (let k = 0.95; k <= 1.0501; k += 0.005) {
    for (let s = -maxShift; s <= maxShift; s += 1) {
      let score = 0;
      for (const e of expected) score += at(origin + s + e * scale * k);
      if (score > best.score) best = { score, shift: s, k };
    }
  }
  // Calidad: contraste de las líneas contra el promedio del perfil
  let mean = 0; for (const v of prof) mean += v; mean /= prof.length || 1;
  best.contrast = best.score / expected.length - mean;
  return best;
}

// ── Tinta en una zona ───────────────────────────────────────────────
function percentile(values, p) {
  const hist = new Uint32Array(256);
  for (const v of values) hist[v]++;
  let target = values.length * p, acc = 0;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= target) return i; }
  return 255;
}

/**
 * Fracción de pixeles con tinta en el rectángulo (px), sin contar las líneas
 * impresas: renglones casi oscuros cerca de arriba/abajo (bordes, línea para
 * escribir) y columnas oscuras pegadas a los lados (bordes de la tabla).
 * band: [desde, hasta] fracción de la altura que se cuenta (ignora trazos
 * del renglón vecino que se salen hacia esta casilla).
 */
export function inkRatio(gray, box, inset = 2, band = [0, 1], anyLine = false) {
  const x0 = Math.max(0, Math.round(box.x0 + inset)), x1 = Math.min(gray.width - 1, Math.round(box.x1 - inset));
  const y0 = Math.max(0, Math.round(box.y0 + inset)), y1 = Math.min(gray.height - 1, Math.round(box.y1 - inset));
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  if (w < 3 || h < 3) return 0;
  const vals = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) vals[y * w + x] = gray.data[(y0 + y) * gray.width + x0 + x];
  const paper = percentile(vals, 0.85);
  if (paper < 60) return 0; // zona negra: fuera del papel
  const thr = paper * 0.62;
  const dark = new Uint8Array(w * h);
  for (let i = 0; i < vals.length; i++) dark[i] = vals[i] < thr ? 1 : 0;
  const skipRow = new Uint8Array(h), skipCol = new Uint8Array(w);
  const edgeY = Math.max(2, Math.round(h * 0.3)), edgeX = Math.max(2, Math.round(w * 0.12));
  const rowSum = new Uint32Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rowSum[y] += dark[y * w + x];
  for (let y = 0; y < h; y++) {
    const nearEdge = y < edgeY || y >= h - edgeY;
    if (nearEdge && rowSum[y] > w * 0.3) {
      for (let d = -1; d <= 1; d++) if (y + d >= 0 && y + d < h) skipRow[y + d] = 1;
      continue;
    }
    if (!anyLine) continue;
    // Línea impresa que cruza a la mitad (p. ej. la de arriba de «Firma»). En la
    // foto puede salir tenue, entrecortada e inclinada: se miran 5 renglones
    // juntos, y solo cuenta si arriba y abajo casi no hay tinta (la letra a mano
    // ocupa varios renglones de alto; una línea, no).
    let cover = 0;
    for (let x = 0; x < w; x++) {
      let hit = 0;
      for (let d = -2; d <= 2 && !hit; d++) if (y + d >= 0 && y + d < h) hit = dark[(y + d) * w + x];
      cover += hit;
    }
    if (cover < w * 0.4) continue;
    let around = 0;
    for (const d of [-5, -4, 4, 5]) if (y + d >= 0 && y + d < h) around = Math.max(around, rowSum[y + d]);
    if (around > w * 0.12) continue;
    for (let d = -2; d <= 2; d++) if (y + d >= 0 && y + d < h) skipRow[y + d] = 1;
  }
  for (let x = 0; x < w; x++) {
    if (x >= edgeX && x < w - edgeX) continue;
    let s = 0; for (let y = 0; y < h; y++) s += dark[y * w + x];
    if (s > h * 0.7) for (let d = -1; d <= 1; d++) if (x + d >= 0 && x + d < w) skipCol[x + d] = 1;
  }
  const ya = Math.floor(h * band[0]), yb = Math.ceil(h * band[1]);
  let ink = 0, area = 0;
  for (let y = ya; y < yb; y++) {
    if (skipRow[y]) continue;
    for (let x = 0; x < w; x++) {
      if (skipCol[x]) continue;
      area++; ink += dark[y * w + x];
    }
  }
  return area ? ink / area : 0;
}

// Umbrales (fracción de pixeles con tinta)
const CELL_INK = 0.013;
const FIELD_INK = 0.012;
// «Otro(s)»: renglones anchos sin casillas, donde un pedazo de la línea impresa
// (inclinada en la foto) deja ~0.016; un número o palabra a mano deja 0.03 o más.
const OTHER_INK = 0.022;

/**
 * Analiza una imagen ya enderezada.
 *  mode 'sheet': hoja completa (10 solicitudes); 'slip': una sola solicitud.
 *  scale: pixeles por punto de la imagen enderezada.
 * Regresa una lista de solicitudes con cajas (en px) y lo que tiene tinta.
 */
export function analyze(gray, mode, scale) {
  const origins = mode === 'sheet' ? sheetSlips() : [{ index: 0, x: 0, y: 0 }];
  return origins.map(({ index, x, y }) => {
    const ox = x * scale, oy = y * scale;
    const maxShift = Math.round((mode === 'sheet' ? 10 : 14) * scale);

    // Ajuste vertical con las 10 líneas horizontales de la tabla
    const hp = darknessProfile(gray, ox + TABLE_X[0] * scale + 4, ox + TABLE_X[4] * scale - 4,
      oy + TABLE_Y[0] * scale - maxShift - 4, oy + TABLE_Y[9] * scale * 1.06 + maxShift + 4, true);
    const fy = fitLines(hp, TABLE_Y, oy, scale, maxShift);
    // Ajuste horizontal con las 5 líneas verticales
    const vp = darknessProfile(gray, ox + TABLE_X[0] * scale * 0.9 - maxShift - 4, ox + TABLE_X[4] * scale * 1.06 + maxShift + 4,
      oy + TABLE_Y[1] * scale + 3, oy + TABLE_Y[6] * scale - 3, false);
    const fx = fitLines(vp, TABLE_X, ox, scale, maxShift);
    const aligned = fy.contrast > 25 && fx.contrast > 25;

    const sx = scale * fx.k, sy = scale * fy.k;
    const px = (rx) => ox + fx.shift + rx * sx;
    const py = (ry) => oy + fy.shift + ry * sy;
    const box = (x0, x1, y0, y1) => ({ x0: px(x0), x1: px(x1), y0: py(y0), y1: py(y1) });

    const cells = [];
    for (let col = 0; col < 2; col++) {
      ITEM_ROWS.forEach((r, i) => {
        const b = box(TABLE_X[col * 2 + 1], TABLE_X[col * 2 + 2], TABLE_Y[r], TABLE_Y[r + 1]);
        const ink = inkRatio(gray, b, 2, [0.25, 0.9]);
        cells.push({ position: col * 5 + i, label: FORM_MATERIALS[col * 5 + i], box: b, ink, filled: ink > CELL_INK });
      });
    }
    const others = [];
    for (const r of OTHER_ROWS) for (let col = 0; col < 2; col++) {
      const nameBox = box(TABLE_X[col * 2], TABLE_X[col * 2 + 1], TABLE_Y[r], TABLE_Y[r + 1]);
      const qtyBox = box(TABLE_X[col * 2 + 1], TABLE_X[col * 2 + 2], TABLE_Y[r], TABLE_Y[r + 1]);
      const ink = Math.max(inkRatio(gray, nameBox, 2, [0.2, 0.8], true), inkRatio(gray, qtyBox, 2, [0.2, 0.8], true));
      others.push({ box: box(TABLE_X[col * 2], TABLE_X[col * 2 + 2], TABLE_Y[r], TABLE_Y[r + 1]), ink, filled: ink > OTHER_INK });
    }
    const fields = {};
    for (const [k, f] of Object.entries(FIELDS)) {
      const b = box(f.x0, f.x1, f.y0, f.y1);
      const ink = inkRatio(gray, b, 1);
      fields[k] = { box: b, ink, filled: ink > FIELD_INK };
    }
    const used = cells.some((c) => c.filled) || others.some((o) => o.filled) || fields.name.filled;
    return {
      index,
      box: { x0: px(0), y0: py(0), x1: px(SLIP.w), y1: py(SLIP.h) },
      aligned, fit: Math.min(fx.contrast, fy.contrast), cells, others, fields, used,
    };
  });
}

/** Tamaño de la imagen enderezada para cada modo (≈ 2 px/pt hoja, 3.2 px/pt solicitud) */
export const canonicalSize = (mode) => (mode === 'sheet'
  ? { width: Math.round(PAGE.w * 2), height: Math.round(PAGE.h * 2), scale: 2 }
  : { width: Math.round(SLIP.w * 3.2), height: Math.round(SLIP.h * 3.2), scale: 3.2 });

// ── Orientación ─────────────────────────────────────────────────────
/**
 * ¿La foto viene girada y es hoja completa o solicitud suelta?
 * Prueba las 4 orientaciones (qué esquina detectada es la de arriba a la
 * izquierda del formato) con los tipos cuya forma cuadra con el papel, y se
 * queda con la que mejor encaja con las líneas impresas de la tabla. La tabla
 * no es simétrica, así que al revés o de lado no encaja.
 *  rgba: ImageData de la foto; corners: las de detectCorners.
 * Regresa { kind, turns }: turns = cuartos de vuelta a la derecha para enderezarla.
 */
export function detectOrientation(rgba, corners) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let best = null;
  for (const kind of ['slip', 'sheet']) {
    const expected = kind === 'sheet' ? PAGE.h / PAGE.w : SLIP.h / SLIP.w;
    for (let r = 0; r < 4; r++) {
      const c = [0, 1, 2, 3].map((i) => corners[(i + r) % 4]);
      const w = (d(c[0], c[1]) + d(c[3], c[2])) / 2;
      const h = (d(c[0], c[3]) + d(c[1], c[2])) / 2;
      // Hoja (1.29) y solicitud de lado (1.95) difieren 0.41: con 0.3 no se confunden
      if (!w || !h || Math.abs(Math.log((h / w) / expected)) > 0.3) continue;
      // Versión chica: basta para ver si las líneas encajan
      const scale = kind === 'sheet' ? 1.2 : 2;
      const page = kind === 'sheet' ? PAGE : SLIP;
      const warped = warpRGBA(rgba, c, Math.round(page.w * scale), Math.round(page.h * scale));
      const slips = analyze(toGray(warped), kind, scale);
      const fits = slips.map((x) => x.fit).sort((a, b) => b - a);
      // Hoja: cuentan las mejores 6 (alguna puede salir borrosa o tapada)
      const top = kind === 'sheet' ? fits.slice(0, 6) : fits;
      const score = top.reduce((a, b) => a + b, 0) / top.length;
      if (!best || score > best.score) best = { kind, r, score };
    }
  }
  if (!best) return null;
  return { kind: best.kind, turns: (4 - best.r) % 4, score: best.score };
}
