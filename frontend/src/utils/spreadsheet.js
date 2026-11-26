// Lector de hojas de cálculo SIN dependencias externas (todo corre en el
// navegador; el archivo no sale de la computadora hasta que se confirma).
//   • .csv / .tsv / .txt  → separador automático (coma, punto y coma o tabulador),
//                            UTF-8 o ANSI (Excel en español guarda CSV en Windows-1252)
//   • .xlsx / .xlsm / .xltx → se descomprime con DecompressionStream del navegador
//   • .xls (Excel 97-2003) / .ods → se pide guardarlo como .xlsx o .csv
//
// readSpreadsheet(file) → { sheets: [{ name, rows: string[][] }] }

export const ACCEPTED_EXTENSIONS = '.csv,.tsv,.txt,.xlsx,.xlsm,.xltx,.xls,.ods';
const MAX_BYTES = 10 * 1024 * 1024;

export class SpreadsheetError extends Error {}

// ── Texto ───────────────────────────────────────────────────────────
export function decodeText(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    // No es UTF-8 válido: CSV guardado por Excel en Windows (acentos en ANSI)
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function detectDelimiter(text) {
  let line = '', inQuotes = false;
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    else if ((ch === '\n' || ch === '\r') && !inQuotes) { if (line.trim()) break; line = ''; continue; }
    line += inQuotes ? '' : ch;
  }
  const counts = { ',': 0, ';': 0, '\t': 0 };
  for (const ch of line) if (ch in counts) counts[ch]++;
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : ',';
}

/** CSV con comillas, saltos de línea dentro de comillas y "" escapadas. */
export function parseCsv(input) {
  let text = input.replace(/^﻿/, '');
  let delimiter;
  const sep = text.match(/^sep=(.)\r?\n/i); // pista que agrega Excel
  if (sep) { delimiter = sep[1]; text = text.slice(sep[0].length); }
  else delimiter = detectDelimiter(text);

  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.map((r) => r.map((v) => v.trim()));
}

// ── ZIP (contenedor de .xlsx) ──────────────────────────────────────
async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined')
    throw new SpreadsheetError('Tu navegador es muy antiguo para leer .xlsx. Actualízalo o guarda el archivo como .csv.');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new SpreadsheetError('El archivo no es un Excel válido (.xlsx).');
  const count = view.getUint16(eocd + 10, true);
  let pos = view.getUint32(eocd + 16, true);
  const files = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(pos, true) !== 0x02014b50) throw new SpreadsheetError('Archivo .xlsx dañado.');
    const method = view.getUint16(pos + 10, true);
    const size = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const local = view.getUint32(pos + 42, true);
    const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    files.set(name, { method, size, local });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const start = f.local + 30 + view.getUint16(f.local + 26, true) + view.getUint16(f.local + 28, true);
    const data = bytes.subarray(start, start + f.size);
    if (f.method === 0) return dec.decode(data);
    if (f.method === 8) return dec.decode(await inflateRaw(data));
    throw new SpreadsheetError('El .xlsx usa una compresión no soportada. Guárdalo de nuevo desde Excel.');
  };
}

// ── XML mínimo de Office Open XML ──────────────────────────────────
const unescapeXml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&amp;/g, '&')
  .replace(/_x([0-9a-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

const attr = (attrs, name) => {
  const m = attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`));
  return m ? unescapeXml(m[1]) : null;
};

const textRuns = (xml) => {
  let out = '';
  const re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g;
  let m;
  while ((m = re.exec(xml))) out += unescapeXml(m[1]);
  return out;
};

function parseSharedStrings(xml) {
  if (!xml) return [];
  const list = [];
  const re = /<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\/>/g;
  let m;
  while ((m = re.exec(xml))) list.push(m[1] ? textRuns(m[1].replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '')) : '');
  return list;
}

// Formatos de fecha integrados de Excel + los personalizados que tengan d/m/a
const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
function parseDateStyles(xml) {
  if (!xml) return [];
  const custom = new Map();
  const reFmt = /<(?:\w+:)?numFmt\b([^>]*)\/?>/g;
  let m;
  while ((m = reFmt.exec(xml))) {
    const code = (attr(m[1], 'formatCode') || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').toLowerCase();
    custom.set(Number(attr(m[1], 'numFmtId')), /[dmy]/.test(code) && !/^[#0.,\s%]*$/.test(code));
  }
  const xfs = xml.match(/<(?:\w+:)?cellXfs\b[\s\S]*?<\/(?:\w+:)?cellXfs>/);
  if (!xfs) return [];
  const isDate = [];
  const reXf = /<(?:\w+:)?xf\b([^>]*)\/?>/g;
  while ((m = reXf.exec(xfs[0]))) {
    const id = Number(attr(m[1], 'numFmtId') || 0);
    isDate.push(BUILTIN_DATE_FORMATS.has(id) || custom.get(id) === true);
  }
  return isDate;
}

/** Número de serie de Excel → AAAA-MM-DD */
export function excelSerialToDate(serial) {
  const n = Number(serial);
  if (!Number.isFinite(n) || n < 1 || n > 2958465) return null;
  const ms = Math.round((n - 25569) * 86400000); // 25569 = 1970-01-01 en Excel
  return new Date(ms).toISOString().slice(0, 10);
}

const colIndex = (ref) => {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.toUpperCase().charCodeAt(0) - 64);
  return n - 1;
};

function parseSheet(xml, shared, dateStyles) {
  const rows = [];
  const reRow = /<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g;
  const reCell = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
  let m, auto = 0;
  while ((m = reRow.exec(xml))) {
    const rIdx = Number(attr(m[1], 'r')) - 1;
    const r = Number.isInteger(rIdx) && rIdx >= 0 ? rIdx : auto;
    auto = r + 1;
    const cells = [];
    if (m[2]) {
      let c, cAuto = 0;
      reCell.lastIndex = 0;
      while ((c = reCell.exec(m[2]))) {
        const ref = attr(c[1], 'r');
        const ci = ref ? colIndex(ref) : cAuto;
        cAuto = ci + 1;
        const type = attr(c[1], 't');
        const body = c[2] || '';
        const v = body.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/);
        let value = '';
        if (type === 's') value = v ? (shared[Number(v[1])] ?? '') : '';
        else if (type === 'inlineStr') value = textRuns(body);
        else if (type === 'b') value = v && v[1] === '1' ? 'Sí' : 'No';
        else if (type === 'e') value = '';
        else if (v) {
          value = unescapeXml(v[1]);
          const style = Number(attr(c[1], 's') || 0);
          if (type !== 'str' && dateStyles[style]) value = excelSerialToDate(value) || value;
        }
        cells[ci] = String(value).trim();
      }
    }
    rows[r] = Array.from(cells, (x) => x ?? '');
  }
  return Array.from(rows, (x) => x ?? []);
}

async function readXlsx(buffer) {
  const read = await unzip(buffer);
  const workbook = await read('xl/workbook.xml');
  if (!workbook) throw new SpreadsheetError('El archivo no es un libro de Excel válido.');
  const rels = (await read('xl/_rels/workbook.xml.rels')) || '';
  const targets = new Map();
  const reRel = /<(?:\w+:)?Relationship\b([^>]*)\/?>/g;
  let m;
  while ((m = reRel.exec(rels))) {
    const t = attr(m[1], 'Target') || '';
    targets.set(attr(m[1], 'Id'), t.startsWith('/') ? t.slice(1) : `xl/${t}`.replace(/\/\.\//g, '/'));
  }
  const shared = parseSharedStrings(await read('xl/sharedStrings.xml'));
  const dateStyles = parseDateStyles(await read('xl/styles.xml'));
  const sheets = [];
  const reSheet = /<(?:\w+:)?sheet\b([^>]*)\/?>/g;
  while ((m = reSheet.exec(workbook))) {
    const rid = (m[1].match(/\s\w+:id="([^"]+)"/) || [])[1];
    const path = targets.get(rid);
    const xml = path ? await read(path) : null;
    if (xml) sheets.push({ name: attr(m[1], 'name') || `Hoja ${sheets.length + 1}`, rows: parseSheet(xml, shared, dateStyles) });
  }
  if (!sheets.length) throw new SpreadsheetError('El libro no tiene hojas con datos.');
  return sheets;
}

/** Lee un File/Blob y regresa sus hojas como filas de texto. */
export async function readSpreadsheet(file) {
  if (file.size > MAX_BYTES) throw new SpreadsheetError('El archivo es muy grande (máximo 10 MB).');
  const name = (file.name || '').toLowerCase();
  const buffer = await file.arrayBuffer();
  const head = new Uint8Array(buffer.slice(0, 4));
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  const isOle = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;

  if (isOle || name.endsWith('.xls'))
    throw new SpreadsheetError('El formato .xls (Excel 97-2003) no se puede leer aquí. En Excel usa "Guardar como" → Libro de Excel (.xlsx) o CSV.');
  if (name.endsWith('.ods'))
    throw new SpreadsheetError('Los archivos .ods no se pueden leer aquí. Guárdalo como .xlsx o .csv.');
  if (isZip) return { sheets: await readXlsx(buffer) };
  if (/\.(csv|tsv|txt)$/.test(name) || !name.includes('.')) {
    return { sheets: [{ name: file.name || 'CSV', rows: parseCsv(decodeText(new Uint8Array(buffer))) }] };
  }
  throw new SpreadsheetError('Formato no soportado. Usa .xlsx, .xlsm o .csv.');
}

// ── Ayudas para mapear columnas ─────────────────────────────────────
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Fecha escrita a mano o número de Excel → AAAA-MM-DD ('' si viene vacía, null si no se entiende). */
export function toIsoDate(value) {
  const v = String(value ?? '').trim();
  if (!v) return '';
  let m = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/); // DD/MM/AAAA (formato de México)
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if (/^\d+(\.\d+)?$/.test(v)) return excelSerialToDate(v);
  return null;
}

/** Texto CSV (con BOM para que Excel respete los acentos). */
export function toCsvText(rows) {
  const cell = (v) => {
    const s = String(v ?? '');
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
