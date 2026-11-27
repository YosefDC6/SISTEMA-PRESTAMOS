import { useState, useMemo, useRef, useEffect } from 'react';
import { Upload, FileSpreadsheet, Download, CheckCircle, AlertTriangle, ArrowLeft } from 'lucide-react';
import Modal from './ui/Modal';
import Button from './ui/Button';
import {
  readSpreadsheet, ACCEPTED_EXTENSIONS, normalizeText, toIsoDate, toCsvText,
} from '../utils/spreadsheet';
import './ImportModal.css';

const MAX_ROWS = 2000;
const PREVIEW_ROWS = 100;
const SKIP = 'skip';

// Variantes para reconocer la categoría aunque venga en plural/singular o sin acentos
const catKeys = (name) => {
  const n = normalizeText(name);
  return [n, n.replace(/es$/, ''), n.replace(/s$/, '')];
};

function findHeaderRow(rows) {
  const idx = rows.findIndex((r) => r.filter((c) => String(c).trim()).length >= 2);
  return idx >= 0 ? idx : rows.findIndex((r) => r.some((c) => String(c).trim()));
}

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
export default function ImportModal({ open, onClose, onDone, title, targetLabel, fields, categories, onImport, templateName }) {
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
    setCatMap({}); setExcluded(new Set()); setMode('skip'); setError(''); setResult(null); setBusy(false);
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
  const { headers, dataRows } = useMemo(() => {
    if (!sheet) return { headers: [], dataRows: [] };
    const h = findHeaderRow(sheet.rows);
    if (h < 0) return { headers: [], dataRows: [] };
    const hdr = sheet.rows[h].map((c, i) => String(c).trim() || `Columna ${i + 1}`);
    const data = [];
    sheet.rows.forEach((r, i) => {
      if (i <= h || !r.some((c) => String(c).trim())) return;
      data.push({ excelRow: i + 1, cells: r });
    });
    return { headers: hdr, dataRows: data };
  }, [sheet]);

  useEffect(() => { if (headers.length) setMapping(autoMap(fields, headers)); }, [headers, fields]);

  const cell = (r, key) => {
    const col = mapping[key];
    return col === '' || col === undefined ? '' : String(r.cells[Number(col)] ?? '').trim();
  };

  // Valores de categoría del archivo que no coinciden con ninguna existente
  const unknownCats = useMemo(() => {
    if (!catField || mapping[catField.key] === '' || mapping[catField.key] === undefined) return [];
    const counts = new Map();
    for (const r of dataRows) {
      const raw = cell(r, catField.key);
      if (catKeys(raw).some((k) => catIndex.has(k))) continue;
      const key = normalizeText(raw) || '__empty__';
      const e = counts.get(key) || { key, label: raw || '(vacía)', n: 0 };
      e.n++; counts.set(key, e);
    }
    return [...counts.values()].sort((a, b) => b.n - a.n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataRows, mapping, catIndex, catField]);

  // ── Validación de cada fila ─────────────────────────────────────
  const analysis = useMemo(() => {
    const out = [];
    const catMapped = catField && mapping[catField.key] !== '' && mapping[catField.key] !== undefined;
    for (const r of dataRows) {
      const values = {};
      let status = 'ok', reason = '';
      for (const f of fields) {
        let v = cell(r, f.key);
        if (f.type === 'category') {
          let id;
          if (!catMapped) id = catMap.__all__;
          else {
            const k = catKeys(v).find((x) => catIndex.has(x));
            id = k ? catIndex.get(k) : catMap[normalizeText(v) || '__empty__'];
          }
          if (!id || id === SKIP) { status = 'skip'; reason = 'Sin categoría válida'; }
          else if (excluded.has(Number(id))) { status = 'skip'; reason = 'Categoría filtrada'; }
          values.category_id = id && id !== SKIP ? Number(id) : null;
          continue;
        }
        if (f.required && !v && status === 'ok') { status = 'error'; reason = `Falta ${f.label.toLowerCase()}`; }
        if (v && f.type === 'number' && !/^\d+(\.0+)?$/.test(v.replace(/\s/g, '')) && status === 'ok') {
          status = 'error'; reason = `${f.label}: "${v}" no es un número entero`;
        }
        if (v && f.type === 'number') v = v.replace(/\s/g, '').replace(/\.0+$/, '');
        if (v && f.type === 'date') {
          const d = toIsoDate(v);
          if (d === null && status === 'ok') { status = 'error'; reason = `${f.label}: "${v}" no es una fecha`; }
          v = d || '';
        }
        values[f.key] = v;
      }
      out.push({ row: r.excelRow, values, status, reason });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataRows, mapping, catMap, excluded, catIndex, fields, catField]);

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

  const missingRequired = fields.filter((f) => f.required && f.type !== 'category' && !mapping[f.key]);
  const needsGlobalCat = catField && !mapping[catField.key] && !catMap.__all__;

  // ── Acciones ────────────────────────────────────────────────────
  const pickFile = async (file) => {
    if (!file) return;
    setError(''); setBusy(true);
    try {
      const { sheets: s } = await readSpreadsheet(file);
      const firstWithData = Math.max(0, s.findIndex((x) => x.rows.some((r) => r.some((c) => String(c).trim()))));
      setSheets(s); setSheetIdx(firstWithData); setFileName(file.name); setCatMap({}); setExcluded(new Set());
      setStep('map');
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
      const rows = ready.map((a) => ({ _row: a.row, ...a.values }));
      const res = await onImport({ rows, mode });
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
  const footer = step === 'file'
    ? <Button variant="secondary" onClick={close}>Cancelar</Button>
    : step === 'map'
      ? <>
          <Button variant="secondary" icon={<ArrowLeft size={15} />} onClick={() => setStep('file')} disabled={busy}>Otro archivo</Button>
          <Button onClick={submit} loading={busy} disabled={!counts.ok || missingRequired.length > 0 || needsGlobalCat}>
            Importar {counts.ok} fila(s)
          </Button>
        </>
      : <Button onClick={close}>Listo</Button>;

  return (
    <Modal open={open} onClose={close} title={title} size="xl" footer={footer}>
      {step === 'file' && (
        <div className="imp-file">
          <p className="imp-intro">
            Carga un archivo <strong>.xlsx</strong>, <strong>.xlsm</strong> o <strong>.csv</strong> para agregar registros al {targetLabel}.
            La primera fila debe tener los nombres de las columnas. Solo se aceptan <strong>categorías que ya existen</strong>;
            en el siguiente paso puedes asignar o descartar las que no coincidan.
          </p>
          <label className={`imp-drop${busy ? ' imp-drop--busy' : ''}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files?.[0]); }}>
            {busy ? <span className="spinner spinner-lg" /> : <Upload size={30} />}
            <span className="imp-drop-title">{busy ? 'Leyendo archivo…' : 'Arrastra el archivo aquí o haz clic para elegirlo'}</span>
            <span className="imp-drop-hint">Excel (.xlsx, .xlsm) o CSV · máximo {MAX_ROWS} filas · 10 MB</span>
            <input ref={inputRef} type="file" accept={ACCEPTED_EXTENSIONS} hidden onChange={(e) => pickFile(e.target.files?.[0])} />
          </label>
          <button type="button" className="btn btn-secondary btn-sm" onClick={downloadTemplate}>
            <Download size={14} /> Descargar plantilla para llenar en Excel
          </button>
          {error && <div className="error-text">{error}</div>}
        </div>
      )}

      {step === 'map' && (
        <div className="imp-map">
          <div className="imp-file-info">
            <FileSpreadsheet size={18} />
            <span className="imp-file-name">{fileName}</span>
            {sheets.length > 1 && (
              <select className="form-input form-select imp-sheet" value={sheetIdx} onChange={(e) => setSheetIdx(Number(e.target.value))}>
                {sheets.map((s, i) => <option key={i} value={i}>Hoja: {s.name}</option>)}
              </select>
            )}
          </div>

          {!headers.length ? (
            <div className="error-text">La hoja está vacía.</div>
          ) : (
            <>
              <section>
                <h4 className="imp-title">1. Columnas del archivo</h4>
                <div className="imp-fields">
                  {fields.map((f) => (
                    <div key={f.key} className="form-group">
                      <label className="form-label">{f.label}{f.required && ' *'}</label>
                      <select className="form-input form-select" value={mapping[f.key] ?? ''}
                        onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value }))}>
                        <option value="">— No importar —</option>
                        {headers.map((h, i) => <option key={i} value={String(i)}>{h}</option>)}
                      </select>
                      {f.hint && <span className="form-hint">{f.hint}</span>}
                    </div>
                  ))}
                </div>
                {missingRequired.length > 0 && (
                  <div className="error-text">Elige la columna de: {missingRequired.map((f) => f.label).join(', ')}.</div>
                )}
              </section>

              {catField && (
                <section>
                  <h4 className="imp-title">2. Categorías</h4>
                  {!mapping[catField.key] ? (
                    <div className="form-group imp-global-cat">
                      <label className="form-label">El archivo no tiene columna de categoría: ¿a cuál van todas las filas?</label>
                      <select className="form-input form-select" value={catMap.__all__ || ''}
                        onChange={(e) => setCatMap((m) => ({ ...m, __all__: e.target.value }))}>
                        <option value="">Elige una categoría…</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                  ) : unknownCats.length === 0 ? (
                    <p className="form-hint">Todas las categorías del archivo coinciden con las existentes.</p>
                  ) : (
                    <div className="imp-unknown">
                      <p className="form-hint">Estos valores no coinciden con ninguna categoría. Asígnalos a una existente o descarta esas filas:</p>
                      {unknownCats.map((u) => (
                        <div key={u.key} className="imp-unknown-row">
                          <span className="imp-unknown-name" title={u.label}>"{u.label}" <small>({u.n} fila{u.n !== 1 ? 's' : ''})</small></span>
                          <select className="form-input form-select" value={catMap[u.key] || SKIP}
                            onChange={(e) => setCatMap((m) => ({ ...m, [u.key]: e.target.value }))}>
                            <option value={SKIP}>Descartar estas filas</option>
                            {categories.map((c) => <option key={c.id} value={c.id}>→ {c.name}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  )}

                  {catsPresent.length > 0 && (
                    <div className="imp-filter">
                      <span className="form-label">Importar solo estas categorías:</span>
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

              <section>
                <h4 className="imp-title">{catField ? '3' : '2'}. Si el código ya existe</h4>
                <div className="imp-mode">
                  <label><input type="radio" name="imp-mode" checked={mode === 'skip'} onChange={() => setMode('skip')} /> Dejar el registro como está (omitir la fila)</label>
                  <label><input type="radio" name="imp-mode" checked={mode === 'update'} onChange={() => setMode('update')} /> Actualizarlo con los datos del archivo (las celdas vacías conservan lo que ya tenía)</label>
                </div>
                <span className="form-hint">Las filas sin código reciben uno automático.</span>
              </section>

              <section>
                <div className="imp-summary">
                  <span className="imp-pill imp-pill--ok"><CheckCircle size={13} /> {counts.ok} lista(s)</span>
                  {counts.skip > 0 && <span className="imp-pill imp-pill--skip">{counts.skip} descartada(s)</span>}
                  {counts.error > 0 && <span className="imp-pill imp-pill--error"><AlertTriangle size={13} /> {counts.error} con error</span>}
                </div>
                <div className="inv-table-wrap imp-preview">
                  <table className="inv-table">
                    <thead>
                      <tr>
                        <th>Fila</th>
                        <th>Estado</th>
                        {fields.filter((f) => mapping[f.key] || (f.type === 'category' && catMap.__all__)).map((f) => <th key={f.key}>{f.label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.slice(0, PREVIEW_ROWS).map((a) => (
                        <tr key={a.row} className={a.status !== 'ok' ? `imp-row--${a.status}` : ''}>
                          <td>{a.row}</td>
                          <td className="imp-status">{a.status === 'ok' ? 'Lista' : a.reason}</td>
                          {fields.filter((f) => mapping[f.key] || (f.type === 'category' && catMap.__all__)).map((f) => (
                            <td key={f.key}>{f.type === 'category' ? (catName(a.values.category_id) || '—') : (a.values[f.key] || '')}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {analysis.length > PREVIEW_ROWS && <span className="form-hint">Vista previa de las primeras {PREVIEW_ROWS} de {analysis.length} filas.</span>}
              </section>
              {error && <div className="error-text">{error}</div>}
            </>
          )}
        </div>
      )}

      {step === 'result' && result && (
        <div className="imp-result">
          <CheckCircle size={40} className="imp-result-icon" />
          <h4>Importación terminada</h4>
          <div className="imp-summary">
            <span className="imp-pill imp-pill--ok">{result.created} nuevo(s)</span>
            {result.updated > 0 && <span className="imp-pill imp-pill--ok">{result.updated} actualizado(s)</span>}
            {result.reactivated > 0 && <span className="imp-pill imp-pill--ok">{result.reactivated} reactivado(s)</span>}
            {result.skipped > 0 && <span className="imp-pill imp-pill--skip">{result.skipped} ya existían (omitidos)</span>}
            {result.errors?.length > 0 && <span className="imp-pill imp-pill--error">{result.errors.length} con error</span>}
          </div>
          {result.errors?.length > 0 && (
            <div className="imp-errors">
              {result.errors.slice(0, 50).map((e, i) => <div key={i}><strong>Fila {e.row}:</strong> {e.error}</div>)}
              {result.errors.length > 50 && <div>… y {result.errors.length - 50} más.</div>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
