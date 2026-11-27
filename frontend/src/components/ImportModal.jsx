import { useState, useMemo, useRef, useEffect } from 'react';
import { Upload, FileSpreadsheet, Download, CheckCircle, AlertTriangle, ArrowLeft, ChevronDown, Info } from 'lucide-react';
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
// Letra de columna como en Excel: 0 → A, 25 → Z, 26 → AA
const colLetter = (i) => { let n = i + 1, s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/**
 * noun: cómo se llama cada fila ("artículo", "registro"); nounPlural opcional.
 * updateNote: aclaración extra de la opción "Actualizar" (p. ej. sobre cantidades prestadas).
 */
export default function ImportModal({
  open, onClose, onDone, title, targetLabel, fields, categories, onImport, templateName,
  noun = 'registro', nounPlural, updateNote,
}) {
  const nouns = nounPlural || `${noun}s`;
  const [showMapping, setShowMapping] = useState(false);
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
    setCatMap({}); setExcluded(new Set()); setMode('skip'); setError(''); setResult(null); setBusy(false); setShowMapping(false);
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
  const mappingOpen = showMapping || missingRequired.length > 0;

  const footer = step === 'file'
    ? <Button variant="secondary" onClick={close}>Cancelar</Button>
    : step === 'map'
      ? <>
          <Button variant="secondary" icon={<ArrowLeft size={15} />} onClick={() => setStep('file')} disabled={busy}>Elegir otro archivo</Button>
          <Button onClick={submit} loading={busy} disabled={!counts.ok || missingRequired.length > 0 || needsGlobalCat}>
            Importar {counts.ok} {counts.ok === 1 ? noun : nouns}
          </Button>
        </>
      : <Button onClick={close}>Listo</Button>;

  return (
    <Modal open={open} onClose={close} title={title} size="xl" footer={footer}>
      <ol className="imp-steps" aria-label="Pasos">
        {['Elige el archivo', 'Revisa', 'Listo'].map((t, i) => {
          const cur = ['file', 'map', 'result'].indexOf(step);
          return <li key={t} className={i === cur ? 'on' : i < cur ? 'done' : ''}><span>{i + 1}</span>{t}</li>;
        })}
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

      {step === 'map' && (
        <div className="imp-map">
          <div className="imp-file-info">
            <FileSpreadsheet size={18} />
            <span className="imp-file-name">{fileName}</span>
            <span className="imp-file-rows">{dataRows.length} fila(s) con datos</span>
            {sheets.length > 1 && (
              <select className="form-input form-select imp-sheet" value={sheetIdx} onChange={(e) => setSheetIdx(Number(e.target.value))}>
                {sheets.map((sh, i) => <option key={i} value={i}>Hoja: {sh.name}</option>)}
              </select>
            )}
          </div>

          {!headers.length ? (
            <div className="error-text">Esta hoja está vacía. Si tu archivo tiene varias hojas, elige otra arriba.</div>
          ) : (
            <>
              {/* ── A. Columnas ───────────────────────────────── */}
              <section className="imp-block">
                <h4 className="imp-title"><span>A</span> ¿De qué columna sale cada dato?</h4>
                {missingRequired.length > 0 ? (
                  <div className="imp-callout imp-callout--error">
                    <AlertTriangle size={16} />
                    <p>No encontramos la columna de <strong>{missingRequired.map((f) => f.label).join(', ')}</strong>, que es obligatoria. Elige abajo qué columna de tu archivo la trae.</p>
                  </div>
                ) : (
                  <div className="imp-callout imp-callout--ok">
                    <CheckCircle size={16} />
                    <p>
                      Reconocimos <strong>{mappedFields.length} de {fields.length}</strong> datos en las columnas de tu archivo.
                      {unmappedFields.length > 0 && <> Los que no vienen se quedarán vacíos: {unmappedFields.map((f) => f.label).join(', ')}.</>}
                    </p>
                  </div>
                )}
                <button type="button" className="imp-toggle" onClick={() => setShowMapping((v) => !v)} aria-expanded={mappingOpen}>
                  <ChevronDown size={15} className={mappingOpen ? 'open' : ''} />
                  {mappingOpen ? 'Ocultar el detalle' : 'Ver o corregir de qué columna sale cada dato'}
                </button>
                {mappingOpen && (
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
              </section>

              {/* ── B. Categorías ─────────────────────────────── */}
              {catField && (
                <section className="imp-block">
                  <h4 className="imp-title"><span>B</span> Categorías</h4>
                  <p className="imp-text">Cada {noun} debe quedar en una categoría que ya exista en el sistema (las ves en <em>Categorías</em>).</p>
                  {!mapping[catField.key] ? (
                    <div className="form-group imp-global-cat">
                      <label className="form-label">Tu archivo no trae columna de categoría. ¿En cuál quedan todos?</label>
                      <select className="form-input form-select" value={catMap.__all__ || ''}
                        onChange={(e) => setCatMap((m) => ({ ...m, __all__: e.target.value }))}>
                        <option value="">Elige una categoría…</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                  ) : unknownCats.length === 0 ? (
                    <div className="imp-callout imp-callout--ok"><CheckCircle size={16} /><p>Todas las categorías de tu archivo existen en el sistema.</p></div>
                  ) : (
                    <div className="imp-unknown">
                      <div className="imp-callout imp-callout--warn">
                        <AlertTriangle size={16} />
                        <p>Estas categorías de tu archivo <strong>no existen</strong> en el sistema. Para cada una, elige en qué categoría existente quedan esas filas, o déjalas fuera.</p>
                      </div>
                      {unknownCats.map((u) => (
                        <div key={u.key} className="imp-unknown-row">
                          <span className="imp-unknown-name" title={u.label}>"{u.label}" <small>({u.n} fila{u.n !== 1 ? 's' : ''})</small></span>
                          <select className="form-input form-select" value={catMap[u.key] || SKIP}
                            onChange={(e) => setCatMap((m) => ({ ...m, [u.key]: e.target.value }))}>
                            <option value={SKIP}>No importar estas filas</option>
                            {categories.map((c) => <option key={c.id} value={c.id}>Ponerlas en: {c.name}</option>)}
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

              {/* ── C. Repetidos ──────────────────────────────── */}
              <section className="imp-block">
                <h4 className="imp-title"><span>{catField ? 'C' : 'B'}</span> ¿Y si algo de tu archivo ya está en el sistema?</h4>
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
              </section>

              {/* ── D. Vista previa ───────────────────────────── */}
              <section className="imp-block">
                <h4 className="imp-title"><span>{catField ? 'D' : 'C'}</span> Así quedará cada fila</h4>
                <div className="imp-summary">
                  <span className="imp-pill imp-pill--ok"><CheckCircle size={13} /> {counts.ok} lista(s) para importar</span>
                  {counts.skip > 0 && <span className="imp-pill imp-pill--skip">{counts.skip} se dejarán fuera</span>}
                  {counts.error > 0 && <span className="imp-pill imp-pill--error"><AlertTriangle size={13} /> {counts.error} con error</span>}
                </div>
                {counts.error > 0 && (
                  <p className="imp-text imp-muted">Las filas con error no se importan; en la columna <em>Resultado</em> dice qué tienen. Corrígelas en tu Excel y vuelve a subir el archivo (con "No cambiar lo que ya existe", lo que ya se importó no se duplica).</p>
                )}
                <div className="inv-table-wrap imp-preview">
                  <table className="inv-table">
                    <thead>
                      <tr>
                        <th>Fila de Excel</th>
                        <th>Resultado</th>
                        {fields.filter((f) => mapping[f.key] || (f.type === 'category' && catMap.__all__)).map((f) => <th key={f.key}>{f.label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.slice(0, PREVIEW_ROWS).map((r) => (
                        <tr key={r.row} className={r.status !== 'ok' ? `imp-row--${r.status}` : ''}>
                          <td>{r.row}</td>
                          <td className="imp-status">{r.status === 'ok' ? 'Lista' : r.reason}</td>
                          {fields.filter((f) => mapping[f.key] || (f.type === 'category' && catMap.__all__)).map((f) => (
                            <td key={f.key}>{f.type === 'category' ? (catName(r.values.category_id) || '—') : (r.values[f.key] || '')}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {analysis.length > PREVIEW_ROWS && <span className="form-hint">Se muestran las primeras {PREVIEW_ROWS} de {analysis.length} filas.</span>}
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
          <p className="imp-text">Esto fue lo que pasó con cada fila de tu archivo:</p>
          <div className="imp-summary">
            <span className="imp-pill imp-pill--ok">{result.created} agregado(s) como nuevos</span>
            {result.updated > 0 && <span className="imp-pill imp-pill--ok">{result.updated} actualizado(s) con tu archivo</span>}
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
