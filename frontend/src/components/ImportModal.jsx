import { useState, useMemo, useRef, useEffect } from 'react';
import { Upload, FileSpreadsheet, Download, CheckCircle, AlertTriangle, ArrowLeft, ArrowRight, Info, Eye, EyeOff, CornerDownRight } from 'lucide-react';
import Modal from './ui/Modal';
import Button from './ui/Button';
import {
  readSpreadsheet, ACCEPTED_EXTENSIONS, normalizeText, toIsoDate, toCsvText,
} from '../utils/spreadsheet';
import FileViewer from './import/FileViewer';
import './ImportModal.css';
import { pl } from '../utils/plural';

const MAX_ROWS = 2000;
const PREVIEW_ROWS = 100;
const SKIP = 'skip';
const NONE = 'none';   // dejar sin categoría
const NEW = 'new';     // crear la categoría con el nombre que trae el archivo

// Variantes para reconocer la categoría aunque venga en plural/singular o sin acentos
const catKeys = (name) => {
  const n = normalizeText(name);
  return [n, n.replace(/es$/, ''), n.replace(/s$/, '')];
};

// Fila de títulos: entre las primeras 25, la que más se parece a nombres de
// columna conocidos (así se brinca títulos como "INVENTARIO LAB 2024").
function findHeaderRow(rows, fields = []) {
  const names = new Set(fields.flatMap((f) => [f.label, f.key, ...(f.aliases || [])]).map(normalizeText).filter(Boolean));
  let best = -1, bestScore = 1;
  rows.slice(0, 25).forEach((r, i) => {
    const score = r.reduce((n, c) => {
      const h = normalizeText(c);
      if (!h) return n;
      return n + ([...names].some((a) => h === a || (a.length >= 4 && (h.startsWith(a) || h.includes(` ${a}`)))) ? 1 : 0);
    }, 0);
    if (score > bestScore) { best = i; bestScore = score; }
  });
  if (best >= 0) return best;
  const idx = rows.findIndex((r) => r.filter((c) => String(c).trim()).length >= 2);
  return idx >= 0 ? idx : rows.findIndex((r) => r.some((c) => String(c).trim()));
}

// Número entero escrito "a mano": "5", "5 pzas", "1,200", "12.0" → "5"/"1200"/"12".
// '' = vacío (también "-", "N/A", "S/N"); null = no se entiende como número.
// Celdas que en realidad están vacías: "-", "N/A", "S/N", "sin dato"…
const BLANK_RE = /^(-+|—|n\/?a|s\/?n|sin dato|ninguno?|null)$/i;

function looseInt(v) {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t || BLANK_RE.test(t)) return '';
  const m = t.match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.0+)?(?![\d.,])/);
  return m ? m[1].replace(/,/g, '') : null;
}

// Sí / No escrito de muchas formas ("si", "x", "1", "verdadero"…). null = no se entiende.
const YES = ['si', 's', 'yes', 'y', 'x', '1', 'true', 'verdadero', 'visible', 'se presta'];
const NO = ['no', 'n', '0', 'false', 'falso', 'oculto', 'no se presta'];
function yesNo(v) {
  const t = normalizeText(v);
  if (!t) return '';
  if (YES.includes(t)) return 'Sí';
  if (NO.includes(t)) return 'No';
  return null;
}
// Opción de una lista (con sus sinónimos). null = no coincide.
function pickOption(f, v) {
  const t = normalizeText(v);
  if (!t) return '';
  for (const o of f.options || []) {
    const names = [o, ...((f.optionAliases || {})[o] || [])].map(normalizeText);
    if (names.includes(t)) return o;
  }
  return null;
}
const isPickType = (f) => f.type === 'yesno' || f.type === 'choice';
const pickOptions = (f) => (f.type === 'yesno' ? ['Sí', 'No'] : f.options || []);

function autoMap(fields, headers) {
  const norm = headers.map(normalizeText);
  const used = new Set();
  const map = {};
  const namesOf = (f) => [f.label, f.key, ...(f.aliases || [])].map(normalizeText);
  // 1ª pasada: nombres exactos (en orden de prioridad); 2ª: coincidencias parciales
  const passes = [
    (h, a) => h === a,
    (h, a) => a.length >= 4 && (h.startsWith(a) || h.includes(` ${a}`)),
  ];
  for (const test of passes) {
    for (const f of fields) {
      if (map[f.key]) continue;
      for (const a of namesOf(f)) {
        const idx = norm.findIndex((h, i) => !used.has(i) && h && test(h, a));
        if (idx >= 0) { map[f.key] = String(idx); used.add(idx); break; }
      }
    }
  }
  for (const f of fields) if (!map[f.key]) map[f.key] = '';
  return map;
}

/**
 * Importar desde CSV / Excel.
 *  fields: [{ key, label, required, type: 'text'|'number'|'date'|'category', aliases, example }]
 *  categories: categorías activas (solo esas se pueden usar)
 *  onImport({ rows, mode }) → { created, updated, reactivated, skipped, errors: [{ row, error }] }
 */
// Letra de columna como en Excel: 0 → A, 25 → Z, 26 → AA
const colLetter = (i) => { let n = i + 1, s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/**
 * noun: cómo se llama cada fila ("artículo", "registro"); nounPlural opcional.
 * updateNote: aclaración extra de la opción "Actualizar" (p. ej. sobre cantidades prestadas).
 */
export default function ImportModal({
  open, onClose, onDone, title, targetLabel, fields, categories, onImport, templateName, onCreateCategory,
  noun = 'registro', nounPlural, updateNote,
}) {
  const nouns = nounPlural || `${noun}s`;
  const [showFile, setShowFile] = useState(false);       // visor del archivo tal como viene
  const [headerOverride, setHeaderOverride] = useState(null); // fila de títulos elegida a mano
  const [useSections, setUseSections] = useState(true);      // filas sueltas = título de sección
  const [edits, setEdits] = useState({});                     // { filaExcel: { campo: valor } }
  const [fills, setFills] = useState({});                     // { campo: valor para las celdas vacías }
  const [fillDraft, setFillDraft] = useState({});
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [extraFill, setExtraFill] = useState([]);              // datos que no vienen y se quieren poner a todas
  const [step, setStep] = useState('file');
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [mapping, setMapping] = useState({});
  const [catMap, setCatMap] = useState({});
  const [excluded, setExcluded] = useState(new Set());
  const [mode, setMode] = useState('skip');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setStep('file'); setFileName(''); setSheets([]); setSheetIdx(0); setMapping({});
    setCatMap({}); setExcluded(new Set()); setMode('skip'); setError(''); setResult(null); setBusy(false); setShowFile(false);
    setHeaderOverride(null); setUseSections(true); setEdits({}); setFills({}); setFillDraft({}); setOnlyProblems(false); setExtraFill([]);
  }, [open]);

  const catField = fields.find((f) => f.type === 'category');
  const catIndex = useMemo(() => {
    const m = new Map();
    for (const c of categories) for (const k of catKeys(c.name)) if (k && !m.has(k)) m.set(k, c.id);
    return m;
  }, [categories]);
  const catName = (id) => categories.find((c) => c.id === Number(id))?.name || '';

  // ── Hoja elegida → encabezados y filas ──────────────────────────
  const sheet = sheets[sheetIdx];
  const detectedHeader = useMemo(() => (sheet ? findHeaderRow(sheet.rows, fields) : -1), [sheet, fields]);
  const headerIdx = headerOverride ?? detectedHeader;
  const { headers, dataRows, sections, ignored, roles } = useMemo(() => {
    if (!sheet || headerIdx < 0) return { headers: [], dataRows: [], sections: [], ignored: 0, roles: [] };
    const h = headerIdx;
    const hdr = sheet.rows[h].map((c, i) => String(c).trim() || `Columna ${i + 1}`);
    const hdrKey = sheet.rows[h].map(normalizeText).join('|');
    const data = [];
    const secs = [];
    let section = '';
    let skipped = 0;
    const roles = sheet.rows.map((_, i) => (i < h ? 'above' : i === h ? 'header' : 'empty'));
    sheet.rows.forEach((r, i) => {
      if (i <= h) return;
      const filled = r.map((c) => String(c ?? '').trim()).filter(Boolean);
      if (!filled.length) return;
      // Fila con un solo texto (p. ej. "CABLES"): título de sección
      if (useSections && filled.length === 1 && hdr.length >= 3 && filled[0].length <= 60 && looseInt(filled[0]) === null) {
        section = filled[0];
        secs.push(section);
        roles[i] = 'section';
        return;
      }
      // Totales y títulos repetidos no son datos
      if (/^(sub ?)?total(es)?\b/.test(normalizeText(filled[0])) || r.map(normalizeText).join('|') === hdrKey) { skipped++; roles[i] = 'ignored'; return; }
      roles[i] = 'data';
      data.push({ excelRow: i + 1, cells: r, section });
    });
    return { headers: hdr, dataRows: data, sections: [...new Set(secs)], ignored: skipped, roles };
  }, [sheet, headerIdx, useSections]);

  // Si la columna que parece "código" es solo la numeración de renglones (1, 2, 3…),
  // no se usa: crearía artículos con código "1", "2"…
  const [numberingCol, setNumberingCol] = useState(null);
  useEffect(() => {
    if (!headers.length) return;
    const m = autoMap(fields, headers);
    setNumberingCol(null);
    if (m.code !== undefined && m.code !== '') {
      const vals = dataRows.map((r) => String(r.cells[Number(m.code)] ?? '').trim()).filter(Boolean);
      const nums = vals.map((v) => looseInt(v)).filter((n) => n !== null && n !== '').map(Number);
      const consecutive = nums.length >= 2 && nums.length === vals.length
        && nums.filter((n, i) => i === 0 || n === nums[i - 1] + 1).length >= nums.length * 0.8;
      if (consecutive) { setNumberingCol(headers[Number(m.code)]); m.code = ''; }
    }
    setMapping(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headers, fields]);

  const fileCell = (r, key) => {
    const col = mapping[key];
    if (col === '' || col === undefined) return '';
    const v = String(r.cells[Number(col)] ?? '').trim();
    return BLANK_RE.test(v) ? '' : v;
  };
  const cell = (r, key) => {
    const e = edits[r.excelRow];
    if (e && e[key] !== undefined) return String(e[key]).trim();
    const v = fileCell(r, key);
    return v === '' && fills[key] !== undefined ? String(fills[key]).trim() : v;
  };
  // Categoría del archivo que no existe: se crea (si se puede) o queda sin categoría
  const defaultCatChoice = (raw) => (onCreateCategory && String(raw || '').trim() ? NEW : NONE);
  const catMappedNow = catField && mapping[catField.key] !== '' && mapping[catField.key] !== undefined;
  const useSectionCats = !!catField && sections.length > 0;
  // Categoría escrita en el archivo (columna, o si no viene, el título de sección)
  const rawCategory = (r) => (catMappedNow ? cell(r, catField.key) : '') || (useSectionCats ? r.section : '');

  // Valores de categoría del archivo que no coinciden con ninguna existente
  const unknownCats = useMemo(() => {
    if (!catField || (!catMappedNow && !useSectionCats)) return [];
    const counts = new Map();
    for (const r of dataRows) {
      if (edits[r.excelRow]?.category_id) continue;
      const raw = rawCategory(r);
      if (catKeys(raw).some((k) => catIndex.has(k))) continue;
      const key = normalizeText(raw) || '__empty__';
      const e = counts.get(key) || { key, label: raw || '(vacía)', n: 0 };
      e.n++; counts.set(key, e);
    }
    return [...counts.values()].sort((a, b) => b.n - a.n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataRows, mapping, catIndex, catField, edits, sections]);

  // ── Validación de cada fila ─────────────────────────────────────
  const analysis = useMemo(() => {
    const out = [];
    const catMapped = catMappedNow || useSectionCats;
    for (const r of dataRows) {
      const values = {};
      let status = 'ok', reason = '';
      for (const f of fields) {
        let v = cell(r, f.key);
        if (f.type === 'category') {
          let id;
          const forced = edits[r.excelRow]?.category_id;
          let raw = '';
          if (forced) id = forced;
          else if (!catMapped) id = catMap.__all__ || NONE;
          else {
            raw = rawCategory(r);
            const k = catKeys(raw).find((x) => catIndex.has(x));
            id = k ? catIndex.get(k) : (catMap[normalizeText(raw) || '__empty__'] || defaultCatChoice(raw));
          }
          values.category_id = null;
          if (id === SKIP) { status = 'skip'; reason = 'Categoría que elegiste no importar'; }
          else if (id === NEW) values.__newCat = String(raw).trim();
          else if (id !== NONE && id) {
            values.category_id = Number(id);
            if (excluded.has(Number(id))) { status = 'skip'; reason = 'Categoría filtrada'; }
          }
          continue;
        }
        if (f.type === 'yesno') {
          const y = yesNo(v);
          if (y === null && status !== 'error') { status = 'error'; reason = `${f.label}: escribe Sí o No`; }
          v = y || '';
        }
        if (f.type === 'choice') {
          const o = pickOption(f, v);
          if (o === null && status !== 'error') { status = 'error'; reason = `${f.label}: elige ${f.options.join(', ')}`; }
          v = o || '';
        }
        if (f.type === 'number') {
          const n = looseInt(v);
          if (n === null && status !== 'error') { status = 'error'; reason = `${f.label}: "${v}" no es un número`; }
          else v = n;
        }
        if (f.required && !v && status !== 'error') { status = 'error'; reason = `Falta ${f.label.toLowerCase()}`; }
        if (v && f.type === 'date') {
          const d = toIsoDate(v);
          if (d === null && status === 'ok') { status = 'error'; reason = `${f.label}: "${v}" no es una fecha`; }
          v = d || '';
        }
        values[f.key] = v;
      }
      out.push({ row: r.excelRow, values, status, reason, src: r });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataRows, mapping, catMap, excluded, catIndex, fields, catField, edits, fills, sections]);

  const ready = analysis.filter((a) => a.status === 'ok');
  const counts = {
    ok: ready.length,
    skip: analysis.filter((a) => a.status === 'skip').length,
    error: analysis.filter((a) => a.status === 'error').length,
  };

  // Categorías presentes (para el filtro), con número de filas
  const catsPresent = useMemo(() => {
    const m = new Map();
    for (const a of analysis) {
      const id = a.values.category_id;
      if (id) m.set(id, (m.get(id) || 0) + 1);
    }
    return [...m.entries()].map(([id, n]) => ({ id, n, name: catName(id) })).sort((a, b) => a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis]);

  // Obligatorios que no vienen en el archivo ni se rellenaron (no bloquean: se pueden rellenar abajo)
  const missingRequired = fields.filter((f) => f.required && f.type !== 'category' && !mapping[f.key] && fills[f.key] === undefined);
  const needsGlobalCat = false;

  // Datos que faltan en varias filas → se pueden rellenar todos de una vez
  const emptyByField = useMemo(() => fields
    .filter((f) => f.type !== 'category' && !(f.ask && !(mapping[f.key] !== undefined && mapping[f.key] !== '')) && (f.required || (mapping[f.key] !== undefined && mapping[f.key] !== '') || fills[f.key] !== undefined || extraFill.includes(f.key)))
    .map((f) => ({
      f,
      n: analysis.filter((a) => a.status !== 'skip' && !a.values[f.key]).length,
    }))
    .filter((x) => x.n > 0 || fills[x.f.key] !== undefined || extraFill.includes(x.f.key)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [analysis, fields, mapping, fills, extraFill]);
  // Otros datos que se pueden poner a todas las filas aunque no vengan en el archivo
  const extraOptions = fields.filter((f) => f.type !== 'category' && f.key !== 'code' && !f.ask && !emptyByField.some((x) => x.f.key === f.key));

  const setEdit = (row, key, value) => setEdits((e) => ({ ...e, [row]: { ...(e[row] || {}), [key]: value } }));

  // ── Acciones ────────────────────────────────────────────────────
  const pickFile = async (file) => {
    if (!file) return;
    setError(''); setBusy(true);
    try {
      const { sheets: s } = await readSpreadsheet(file);
      const firstWithData = Math.max(0, s.findIndex((x) => x.rows.some((r) => r.some((c) => String(c).trim()))));
      setSheets(s); setSheetIdx(firstWithData); setFileName(file.name); setCatMap({}); setExcluded(new Set());
      setHeaderOverride(null); setEdits({}); setFills({}); setFillDraft({}); setOnlyProblems(false);
      setStep('columns');
    } catch (e) {
      setError(e?.message || 'No se pudo leer el archivo.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const downloadTemplate = () => {
    const header = fields.map((f) => f.label);
    const example = fields.map((f) => (f.type === 'category' ? (categories[0]?.name || '') : (f.example ?? '')));
    const blob = new Blob([toCsvText([header, example])], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = templateName || 'plantilla.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const submit = async () => {
    if (!ready.length) return setError('No hay filas listas para importar.');
    if (ready.length > MAX_ROWS) return setError(`Máximo ${MAX_ROWS} filas por importación. Divide el archivo.`);
    setBusy(true); setError('');
    try {
      // Primero se crean las categorías nuevas que trae el archivo
      const created = new Map();
      for (const a of ready) {
        const name = a.values.__newCat;
        const k = normalizeText(name);
        if (!name || created.has(k)) continue;
        const c = await onCreateCategory({ name });
        created.set(k, c.id);
      }
      const rows = ready.map((a) => {
        const { __newCat, ...v } = a.values;
        return { _row: a.row, ...v, category_id: __newCat ? created.get(normalizeText(__newCat)) : v.category_id };
      });
      const res = await onImport({ rows, mode });
      if (created.size) res.new_categories = created.size;
      setResult(res); setStep('result');
    } catch (e) {
      setError(e?.error || 'No se pudo importar.');
    } finally {
      setBusy(false);
    }
  };

  const close = () => { if (result) onDone?.(); onClose(); };

  const toggleExcluded = (id) => setExcluded((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  // ── Vista ───────────────────────────────────────────────────────
  const codeField = fields.find((f) => f.key === 'code');
  const codeMapped = codeField && mapping.code !== undefined && mapping.code !== '';
  const mappedFields = fields.filter((f) => mapping[f.key] !== undefined && mapping[f.key] !== '');
  const unmappedFields = fields.filter((f) => !mappedFields.includes(f));
  const firstRow = dataRows[0];
  const sample = (f) => {
    const col = mapping[f.key];
    if (col === undefined || col === '' || !firstRow) return '';
    return String(firstRow.cells[Number(col)] ?? '').trim();
  };
  const rowStatus = useMemo(() => new Map(analysis.map((a) => [a.row, { status: a.status, reason: a.reason }])), [analysis]);
  const usedColumns = useMemo(() => {
    const m = new Map();
    fields.forEach((f) => {
      const c = mapping[f.key];
      if (c !== undefined && c !== '') m.set(Number(c), m.has(Number(c)) ? `${m.get(Number(c))}, ${f.label}` : f.label);
    });
    return m;
  }, [fields, mapping]);
  const problemRows = analysis.filter((r) => r.status === 'error');
  const shownRows = (onlyProblems ? problemRows : analysis).slice(0, PREVIEW_ROWS);
  const tableFields = fields.filter((f) => f.type === 'category' || f.required
    || (mapping[f.key] !== undefined && mapping[f.key] !== '') || fills[f.key] !== undefined || extraFill.includes(f.key));
  const headerChoices = (sheet?.rows || []).slice(0, 25)
    .map((r, i) => ({ i, text: r.map((c) => String(c ?? '').trim()).filter(Boolean).join(' · ') }))
    .filter((x) => x.text);

  // Pasos del asistente (Categorías solo si los datos llevan categoría)
  const STEPS = [
    { id: 'file', label: 'Archivo' },
    { id: 'columns', label: 'Columnas' },
    ...(catField ? [{ id: 'categories', label: 'Categorías' }] : []),
    { id: 'fill', label: 'Completar' },
    { id: 'result', label: 'Listo' },
  ];
  const stepIdx = STEPS.findIndex((x) => x.id === step);
  const go = (d) => setStep(STEPS[Math.max(0, Math.min(STEPS.length - 2, stepIdx + d))].id);
  const inWizard = ['columns', 'categories', 'fill'].includes(step);

  // Ir a la siguiente fila que falta completar
  const nextProblem = () => {
    const first = problemRows[0];
    if (!first) return;
    const el = document.getElementById(`imp-row-${first.row}`);
    if (!el) { setOnlyProblems(true); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const input = el.querySelector('.imp-cell.empty, .imp-cell');
    if (input) setTimeout(() => input.focus(), 300);
  };

  // Mi archivo ya acomodado en las columnas del sistema, con lo que falta en cada fila
  const downloadFixed = () => {
    const outFields = fields.filter((f) => f.type === 'category' || f.required || mappedFields.includes(f) || fills[f.key] !== undefined || extraFill.includes(f.key));
    const header = ['Fila de tu archivo', ...outFields.map((f) => f.label), 'Qué falta'];
    const rows = analysis.filter((a) => a.status !== 'skip').map((a) => [
      a.row,
      ...outFields.map((f) => (f.type === 'category' ? (catName(a.values.category_id) || a.values.__newCat || '') : (a.values[f.key] ?? ''))),
      a.status === 'ok' ? '' : a.reason,
    ]);
    const blob = new Blob([toCsvText([header, ...rows])], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `${(fileName || 'archivo').replace(/\.[^.]+$/, '')}-acomodado.csv`;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Preguntas rápidas (p. ej. «¿Se presta?») para datos Sí/No que el archivo no trae
  const askFields = fields.filter((f) => f.ask && f.type === 'yesno' && !(mapping[f.key] !== undefined && mapping[f.key] !== ''));

  const footer = step === 'file'
    ? <Button variant="secondary" onClick={close}>Cancelar</Button>
    : inWizard
      ? <>
          {step === 'columns'
            ? <Button variant="secondary" icon={<ArrowLeft size={15} />} onClick={() => setStep('file')} disabled={busy}>Elegir otro archivo</Button>
            : <Button variant="secondary" icon={<ArrowLeft size={15} />} onClick={() => go(-1)} disabled={busy}>Atrás</Button>}
          {step === 'fill'
            ? <Button onClick={submit} loading={busy} disabled={!counts.ok || needsGlobalCat}>
                Importar {counts.ok} {counts.ok === 1 ? noun : nouns}
              </Button>
            : <Button onClick={() => go(1)} disabled={!headers.length || (step === 'categories' && needsGlobalCat)}>
                Siguiente <ArrowRight size={15} style={{ marginLeft: 4, verticalAlign: '-3px' }} />
              </Button>}
        </>
      : <Button onClick={close}>Listo</Button>;

  return (
    <Modal open={open} onClose={close} title={title} size="xl" footer={footer}>
      <ol className="imp-steps" aria-label="Pasos">
        {STEPS.map((x, i) => (
          <li key={x.id} className={i === stepIdx ? 'on' : i < stepIdx ? 'done' : ''} aria-current={i === stepIdx ? 'step' : undefined}>
            <span>{i + 1}</span>{x.label}
          </li>
        ))}
      </ol>

      {step === 'file' && (
        <div className="imp-file">
          <div className="imp-howto">
            <p>Con esto agregas muchos {nouns} al {targetLabel} de una sola vez, desde una hoja de Excel.</p>
            <ol>
              <li><strong>Si aún no tienes tu lista</strong>, descarga la plantilla: ya trae las columnas que el sistema entiende.</li>
              <li>Llénala en Excel: <strong>una fila por {noun}</strong>, sin cambiar la primera fila (los nombres de las columnas).</li>
              <li>Guárdala y súbela aquí. Antes de guardar nada te mostraremos cómo quedó cada fila.</li>
            </ol>
          </div>
          <button type="button" className="btn btn-secondary btn-sm imp-template" onClick={downloadTemplate}>
            <Download size={14} /> Descargar plantilla para llenar en Excel
          </button>
          <label className={`imp-drop${busy ? ' imp-drop--busy' : ''}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files?.[0]); }}>
            {busy ? <span className="spinner spinner-lg" /> : <Upload size={30} />}
            <span className="imp-drop-title">{busy ? 'Leyendo archivo…' : 'Arrastra tu archivo aquí o haz clic para elegirlo'}</span>
            <span className="imp-drop-hint">Excel (.xlsx) o CSV · hasta {MAX_ROWS} filas · máximo 10 MB</span>
            <input ref={inputRef} type="file" accept={ACCEPTED_EXTENSIONS} hidden onChange={(e) => pickFile(e.target.files?.[0])} />
          </label>
          {error && <div className="error-text">{error}</div>}
        </div>
      )}

      {inWizard && (
        <div className="imp-map">
          <div className="imp-file-info">
            <FileSpreadsheet size={18} />
            <span className="imp-file-name">{fileName}</span>
            <span className="imp-file-rows">{pl(dataRows.length, 'fila', 'filas')} con datos{ignored ? ` · ${ignored} de totales o títulos repetidos se ignoran` : ''}</span>
            <Button size="sm" variant="secondary" icon={showFile ? <EyeOff size={14} /> : <Eye size={14} />}
              onClick={() => setShowFile((v) => !v)} aria-expanded={showFile}>
              {showFile ? 'Ocultar mi archivo' : 'Ver mi archivo'}
            </Button>
            {sheets.length > 1 && (
              <select className="form-input form-select imp-sheet" value={sheetIdx} onChange={(e) => setSheetIdx(Number(e.target.value))}>
                {sheets.map((sh, i) => <option key={i} value={i}>Hoja: {sh.name}</option>)}
              </select>
            )}
          </div>

          {step === 'columns' && showFile && sheet && (
            <FileViewer rows={sheet.rows} roles={roles} status={rowStatus} columns={usedColumns}
              headerIdx={headerIdx} sheetName={sheets.length > 1 ? sheet.name : ''}
              onPickHeader={(i) => { setHeaderOverride(i); setEdits({}); }} />
          )}

          {step === 'columns' && headerChoices.length > 1 && (
            <div className="imp-header-pick">
              <label className="form-label" htmlFor="imp-hdr">Fila con los títulos de las columnas</label>
              <select id="imp-hdr" className="form-input form-select" value={headerIdx}
                onChange={(e) => { setHeaderOverride(Number(e.target.value)); setEdits({}); }}>
                {headerChoices.map((c) => (
                  <option key={c.i} value={c.i}>Fila {c.i + 1}: {c.text.length > 90 ? `${c.text.slice(0, 90)}…` : c.text}</option>
                ))}
              </select>
              <span className="form-hint">
                {headerOverride === null ? 'La encontramos sola. ' : ''}Si tu Excel tiene un título arriba (como "INVENTARIO 2024"), aquí eliges la fila donde dice "Nombre", "Cantidad", etc.
              </span>
            </div>
          )}

          {!headers.length ? (
            <div className="error-text">Esta hoja está vacía. Si tu archivo tiene varias hojas, elige otra arriba.</div>
          ) : (
            <>
              {/* ── Columnas ─────────────────────────────────── */}
              {step === 'columns' && <section className="imp-block">
                <h4 className="imp-title">¿De qué columna de tu archivo sale cada dato?</h4>
                <p className="imp-text imp-muted">Ya lo acomodamos solos. Revisa la columna del ejemplo: si algo no corresponde, cámbialo en la lista.</p>
                {numberingCol && (
                  <div className="imp-callout imp-callout--info">
                    <Info size={16} />
                    <p>La columna <strong>"{numberingCol}"</strong> parece ser solo la numeración de los renglones (1, 2, 3…), así que no la usamos como código: cada {noun} recibirá un código automático. Si sí son códigos, elígela en la lista de abajo.</p>
                  </div>
                )}
                {missingRequired.length > 0 ? (
                  <div className="imp-callout imp-callout--error">
                    <AlertTriangle size={16} />
                    <p>Tu archivo no trae columna de <strong>{missingRequired.map((f) => f.label).join(', ')}</strong> (es obligatoria). Si viene con otro nombre, elígela en la lista de abajo; si de plano no viene, <strong>la llenas en el paso «Completar»</strong> para todas las filas o una por una.</p>
                  </div>
                ) : (
                  <div className="imp-callout imp-callout--ok">
                    <CheckCircle size={16} />
                    <p>
                      Reconocimos <strong>{mappedFields.length} de {fields.length}</strong> datos en las columnas de tu archivo.
                      {(() => {
                        const rest = unmappedFields.filter((f) => !(f.type === 'category' && useSectionCats) && f.key !== 'code' && !(f.required && fills[f.key] === undefined));
                        return <>
                          {useSectionCats && !catMappedNow && ' La categoría sale de los títulos de sección.'}
                          {codeField && !codeMapped && ` El código se generará automático.`}
                          {rest.length > 0 && ` Otros ${rest.length} datos no vienen (marca, ubicación…): quedan vacíos o los pones en «Completar».`}
                        </>;
                      })()}
                    </p>
                  </div>
                )}
                {(
                  <div className="imp-maptable-wrap">
                    <table className="imp-maptable">
                      <thead>
                        <tr><th>Dato en el sistema</th><th>Columna de tu archivo</th><th>Ejemplo (tu primera fila)</th></tr>
                      </thead>
                      <tbody>
                        {fields.map((f) => (
                          <tr key={f.key} className={f.required && !mappedFields.includes(f) ? 'missing' : ''}>
                            <td>
                              <strong>{f.label}</strong>{f.required && <em className="imp-req">obligatorio</em>}
                              {f.hint && <small>{f.hint}</small>}
                            </td>
                            <td>
                              <select className="form-input form-select" value={mapping[f.key] ?? ''}
                                onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value }))}>
                                <option value="">— No viene en mi archivo —</option>
                                {headers.map((h, i) => <option key={i} value={String(i)}>Columna {colLetter(i)}: {h}</option>)}
                              </select>
                            </td>
                            <td className="imp-sample">{sample(f) || <span>—</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>}

              {/* ── B. Categorías ─────────────────────────────── */}
              {catField && step === 'categories' && (
                <section className="imp-block">
                  <h4 className="imp-title">¿En qué categoría queda cada {noun}?</h4>
                  <p className="imp-text">La categoría agrupa los {nouns} en el inventario y en el catálogo de los alumnos.</p>
                  {sections.length > 0 && (
                    <div className="imp-callout imp-callout--info">
                      <Info size={16} />
                      <div>
                        <p>Tu Excel tiene filas que parecen <strong>títulos de sección</strong> ({sections.slice(0, 5).join(', ')}{sections.length > 5 ? '…' : ''}). {catMappedNow
                          ? 'Las usamos como categoría solo en las filas donde la columna de categoría viene vacía.'
                          : 'Las usamos como la categoría de las filas que están debajo de cada una.'}</p>
                        <label className="imp-inline-check">
                          <input type="checkbox" checked={!useSections} onChange={(e) => { setUseSections(!e.target.checked); setEdits({}); }} />
                          No, esas filas también son {nouns}
                        </label>
                      </div>
                    </div>
                  )}
                  {!catMappedNow && !useSectionCats ? (
                    <div className="form-group imp-global-cat">
                      <label className="form-label">Tu archivo no trae columna de categoría. ¿En cuál quedan todos?</label>
                      <select className="form-input form-select" value={catMap.__all__ || ''}
                        onChange={(e) => setCatMap((m) => ({ ...m, __all__: e.target.value }))}>
                        <option value="">Dejarlos sin categoría</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                  ) : unknownCats.length === 0 ? (
                    <div className="imp-callout imp-callout--ok"><CheckCircle size={16} /><p>Todas las categorías de tu archivo existen en el sistema.</p></div>
                  ) : (
                    <div className="imp-unknown">
                      <div className="imp-callout imp-callout--warn">
                        <AlertTriangle size={16} />
                        <p>Estas categorías de tu archivo <strong>todavía no existen</strong> en el sistema.{onCreateCategory ? ' Si no cambias nada, se crean solas al importar.' : ''} También puedes juntarlas con una que ya tengas.</p>
                      </div>
                      {unknownCats.map((u) => (
                        <div key={u.key} className="imp-unknown-row">
                          <span className="imp-unknown-name" title={u.label}>"{u.label}" <small>({u.n} fila{u.n !== 1 ? 's' : ''})</small></span>
                          <select className="form-input form-select" value={catMap[u.key] || defaultCatChoice(u.key === '__empty__' ? '' : u.label)}
                            onChange={(e) => setCatMap((m) => ({ ...m, [u.key]: e.target.value }))}>
                            {onCreateCategory && u.key !== '__empty__' && <option value={NEW}>Crear la categoría «{u.label}»</option>}
                            <option value={NONE}>Dejarlas sin categoría</option>
                            {categories.map((c) => <option key={c.id} value={c.id}>Ponerlas en: {c.name}</option>)}
                            <option value={SKIP}>No importar estas filas</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  )}

                  {catsPresent.length > 1 && (
                    <div className="imp-filter">
                      <span className="imp-text">¿Quieres subir solo algunas? <strong>Quita la palomita</strong> de las categorías que no quieras importar ahora (el número es cuántas filas trae cada una):</span>
                      <div className="imp-chips">
                        {catsPresent.map((c) => (
                          <label key={c.id} className={`imp-chip${excluded.has(c.id) ? ' imp-chip--off' : ''}`}>
                            <input type="checkbox" className="inv-check" checked={!excluded.has(c.id)} onChange={() => toggleExcluded(c.id)} />
                            <span>{c.name}</span><small>{c.n}</small>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* ── D. Vista previa ───────────────────────────── */}
              {step === 'fill' && <section className="imp-block">
                <h4 className="imp-title">Completa lo que falte</h4>
                <div className="imp-progress" role="progressbar" aria-valuemin={0} aria-valuemax={analysis.length} aria-valuenow={counts.ok}
                  aria-label="Filas listas">
                  <span style={{ width: `${analysis.length ? (counts.ok / analysis.length) * 100 : 0}%` }} />
                </div>
                {askFields.map((f) => {
                  const cur = fills[f.key] === 'Sí' ? 'yes' : fills[f.key] === 'No' ? 'no' : extraFill.includes(f.key) ? 'rows' : '';
                  const choose = (v) => {
                    setFills((x) => { const y = { ...x }; if (v === 'yes') y[f.key] = 'Sí'; else if (v === 'no') y[f.key] = 'No'; else delete y[f.key]; return y; });
                    setFillDraft((d) => ({ ...d, [f.key]: '' }));
                    setExtraFill((x) => (v === 'rows' ? [...new Set([...x, f.key])] : x.filter((k) => k !== f.key)));
                  };
                  return (
                    <div key={f.key} className="imp-ask">
                      <strong>{f.ask}</strong>
                      <div className="imp-ask-opts" role="radiogroup" aria-label={f.ask}>
                        {[['yes', 'Sí, todo'], ['no', 'No, nada'], ['rows', 'Lo elijo en la tabla']].map(([v, t]) => (
                          <button key={v} type="button" role="radio" aria-checked={cur === v} className={cur === v ? 'on' : ''} onClick={() => choose(v)}>{t}</button>
                        ))}
                      </div>
                      {!cur && f.askHint && <small>{f.askHint}</small>}
                    </div>
                  );
                })}
                <div className="imp-summary">
                  <span className="imp-pill imp-pill--ok"><CheckCircle size={13} /> {pl(counts.ok, 'lista', 'listas')} para importar</span>
                  {counts.skip > 0 && <span className="imp-pill imp-pill--skip">{counts.skip} se dejarán fuera</span>}
                  {counts.error > 0 && <span className="imp-pill imp-pill--error"><AlertTriangle size={13} /> {counts.error} por completar</span>}
                  {counts.error > 0 && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={nextProblem}>
                      <CornerDownRight size={14} /> Ir a la que falta
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm imp-download-fixed" onClick={downloadFixed}
                    title="Tu archivo con las columnas del sistema y una columna que dice qué le falta a cada fila">
                    <Download size={14} /> Descargar acomodado para Excel
                  </button>
                </div>

                {(emptyByField.length > 0 || extraOptions.length > 0) && (
                  <div className="imp-fill">
                    <p className="imp-text"><strong>¿Les falta el mismo dato a varias filas?</strong> Escríbelo una vez y se pone en todas las celdas vacías de esa columna (las que ya tienen dato no cambian):</p>
                    {emptyByField.map(({ f, n }) => (
                      <div key={f.key} className="imp-fill-row">
                        <span className="imp-fill-label"><strong>{f.label}</strong>{f.required && <em className="imp-req">obligatorio</em>}<small>{fills[f.key] !== undefined ? `rellenado con "${fills[f.key]}"` : pl(n, "fila sin dato", "filas sin dato")}</small></span>
                        {isPickType(f) ? (
                          <select className="form-input form-select" value={fillDraft[f.key] ?? fills[f.key] ?? ''}
                            onChange={(e) => setFillDraft((d) => ({ ...d, [f.key]: e.target.value }))}>
                            <option value="">Elegir…</option>
                            {pickOptions(f).map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        ) : (
                          <input className="form-input" type={f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text'} min={f.type === 'number' ? 0 : undefined}
                            placeholder={f.example ? `Ej. ${f.example}` : ''} value={fillDraft[f.key] ?? fills[f.key] ?? ''}
                            onChange={(e) => setFillDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
                        )}
                        <button type="button" className="btn btn-secondary btn-sm"
                          disabled={!String(fillDraft[f.key] ?? '').trim()}
                          onClick={() => setFills((x) => ({ ...x, [f.key]: String(fillDraft[f.key]).trim() }))}>
                          Rellenar vacíos
                        </button>
                        {fills[f.key] !== undefined && (
                          <button type="button" className="imp-link" onClick={() => { setFills((x) => { const y = { ...x }; delete y[f.key]; return y; }); setFillDraft((d) => ({ ...d, [f.key]: '' })); }}>Quitar</button>
                        )}
                      </div>
                    ))}
                    {extraOptions.length > 0 && (
                      <div className="imp-fill-add">
                        <span>¿Quieres poner otro dato que no viene en tu archivo?</span>
                        <select className="form-input form-select" value=""
                          onChange={(e) => e.target.value && setExtraFill((x) => [...x, e.target.value])}>
                          <option value="">Elegir dato…</option>
                          {extraOptions.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                <div className="imp-table-tools">
                  <p className="imp-text imp-muted">Puedes <strong>escribir directo en la tabla</strong> para corregir o completar cualquier celda. Las filas en rojo no se importan hasta que las completes.</p>
                  {problemRows.length > 0 && (
                    <label className="imp-inline-check">
                      <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
                      Ver solo las que falta completar ({problemRows.length})
                    </label>
                  )}
                </div>
                <div className="inv-table-wrap imp-preview">
                  <table className="inv-table imp-edit-table">
                    <thead>
                      <tr>
                        <th>Fila</th>
                        <th>Resultado</th>
                        {tableFields.map((f) => <th key={f.key}>{f.label}{f.required ? ' *' : ''}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {shownRows.map((r) => (
                        <tr key={r.row} id={`imp-row-${r.row}`} className={r.status !== 'ok' ? `imp-row--${r.status}` : ''}>
                          <td>{r.row}</td>
                          <td className="imp-status">{r.status === 'ok' ? 'Lista' : r.reason}</td>
                          {tableFields.map((f) => (
                            <td key={f.key}>
                              {f.type === 'category' ? (
                                <select className="imp-cell" value={r.values.category_id || (r.values.__newCat ? NEW : '')}
                                  onChange={(e) => setEdit(r.row, 'category_id', e.target.value === NEW ? undefined : e.target.value ? Number(e.target.value) : NONE)}>
                                  {r.values.__newCat && <option value={NEW}>Nueva: {r.values.__newCat}</option>}
                                  <option value="">Sin categoría</option>
                                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                              ) : isPickType(f) ? (
                                <select className={`imp-cell${f.required && !r.values[f.key] ? ' empty' : ''}`}
                                  value={pickOptions(f).includes(edits[r.row]?.[f.key]) ? edits[r.row][f.key] : (r.values[f.key] || '')}
                                  onChange={(e) => setEdit(r.row, f.key, e.target.value)}>
                                  <option value="">{cell(r.src, f.key) && !r.values[f.key] ? `"${cell(r.src, f.key)}" ?` : '—'}</option>
                                  {pickOptions(f).map((o) => <option key={o} value={o}>{o}</option>)}
                                </select>
                              ) : (
                                <input className={`imp-cell${f.key === 'name' ? ' wide' : ''}${f.required && !r.values[f.key] ? ' empty' : ''}`}
                                  type={f.type === 'date' ? 'date' : 'text'}
                                  value={edits[r.row]?.[f.key] ?? (f.type === 'number' || f.type === 'date' ? (r.values[f.key] || cell(r.src, f.key)) : cell(r.src, f.key))}
                                  placeholder={f.required ? 'Falta' : ''}
                                  onChange={(e) => setEdit(r.row, f.key, e.target.value)} />
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {(onlyProblems ? problemRows.length : analysis.length) > PREVIEW_ROWS && (
                  <span className="form-hint">Se muestran las primeras {PREVIEW_ROWS} de {onlyProblems ? problemRows.length : analysis.length} filas. {!onlyProblems && problemRows.length > 0 ? 'Usa "Ver solo las que falta completar" para ir directo a esas.' : ''}</span>
                )}
              </section>}
              {/* ── C. Repetidos ──────────────────────────────── */}
              {step === 'fill' && <section className="imp-block">
                <h4 className="imp-title">Antes de importar: ¿y si algo ya está en el sistema?</h4>
                {codeField && !codeMapped ? (
                  <div className="imp-callout imp-callout--info">
                    <Info size={16} />
                    <p>Tu archivo no trae columna de <strong>Código</strong>, así que no podemos saber si algo ya existe: <strong>todas las filas se agregarán como {nouns} nuevos</strong>, cada uno con un código automático. Si vuelves a subir el mismo archivo, se duplicarán.</p>
                  </div>
                ) : (
                  <>
                    <p className="imp-text">Sabemos que un {noun} ya existe cuando su <strong>código</strong> es igual al de tu archivo. Elige qué hacer en ese caso:</p>
                    <div className="imp-options">
                      <label className={`imp-option${mode === 'skip' ? ' on' : ''}`}>
                        <input type="radio" name="imp-mode" checked={mode === 'skip'} onChange={() => setMode('skip')} />
                        <span>
                          <span className="imp-option-head"><strong>No cambiar lo que ya existe</strong> <em className="imp-rec">recomendado</em></span>
                          <small>El {noun} se queda exactamente como está y esa fila de tu archivo se ignora. Úsalo si solo quieres <b>agregar lo nuevo</b>.</small>
                        </span>
                      </label>
                      <label className={`imp-option${mode === 'update' ? ' on' : ''}`}>
                        <input type="radio" name="imp-mode" checked={mode === 'update'} onChange={() => setMode('update')} />
                        <span>
                          <strong>Actualizarlo con los datos de mi archivo</strong>
                          <small>Sus datos se cambian por los de tu archivo. Las celdas que dejaste vacías <b>no borran</b> nada: conservan lo que ya tenía. Úsalo para corregir tu inventario en bloque.{updateNote ? ` ${updateNote}` : ''}</small>
                        </span>
                      </label>
                    </div>
                    <p className="imp-text imp-muted">Las filas sin código se agregan como {nouns} nuevos con código automático. Si el código es de algo que se dio de baja, se vuelve a activar con los datos de tu archivo.</p>
                  </>
                )}
              </section>}

              {error && <div className="error-text">{error}</div>}
            </>
          )}
        </div>
      )}

      {step === 'result' && result && (
        <div className="imp-result">
          <CheckCircle size={40} className="imp-result-icon" />
          <h4>Importación terminada</h4>
          <p className="imp-text">Esto fue lo que pasó con cada fila de tu archivo:</p>
          <div className="imp-summary">
            <span className="imp-pill imp-pill--ok">{pl(result.created, 'agregado', 'agregados')} como nuevos</span>
            {result.updated > 0 && <span className="imp-pill imp-pill--ok">{pl(result.updated, 'actualizado', 'actualizados')} con tu archivo</span>}
            {result.lendable > 0 && <span className="imp-pill imp-pill--ok">{result.lendable} se prestan</span>}
            {result.new_categories > 0 && <span className="imp-pill imp-pill--ok">{pl(result.new_categories, 'categoría nueva', 'categorías nuevas')}</span>}
            {result.reactivated > 0 && <span className="imp-pill imp-pill--ok">{result.reactivated} estaban dados de baja y se reactivaron</span>}
            {result.skipped > 0 && <span className="imp-pill imp-pill--skip">{result.skipped} ya existían y no se cambiaron</span>}
            {result.errors?.length > 0 && <span className="imp-pill imp-pill--error">{result.errors.length} no se pudieron importar</span>}
          </div>
          {result.errors?.length > 0 && (
            <div className="imp-errors">
              <div className="imp-errors-head">Corrige estas filas en tu Excel y vuelve a subirlo:</div>
              {result.errors.slice(0, 50).map((e, i) => <div key={i}><strong>Fila {e.row}:</strong> {e.error}</div>)}
              {result.errors.length > 50 && <div>… y {result.errors.length - 50} más.</div>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
