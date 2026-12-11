// Conteo físico. Con ESCANER=on: escanea las etiquetas (lector USB o foto con el celular) o
// escribe la cantidad; al terminar, el sistema dice qué falta y qué sobra.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScanBarcode, Camera, CheckCircle2, AlertTriangle, Play, Flag, Download, Trash2, ArrowLeft, Minus, Plus, Wand2, Search, ClipboardCheck } from 'lucide-react';
import { useFeatures } from '../../utils/features';
import Button from '../../components/ui/Button';
import SectionHelp from '../../components/ui/SectionHelp';
import { countsAPI } from '../../api/counts';
import { categoriesAPI } from '../../api/categories';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime } from '../../utils/dates';
import { toCsvText } from '../../utils/spreadsheet';
import { pl } from '../../utils/plural';
import './Counts.css';

const FILTERS = [
  { key: 'all', label: 'Todo' },
  { key: 'pending', label: 'Sin contar' },
  { key: 'missing', label: 'Faltan' },
  { key: 'extra', label: 'Sobran' },
  { key: 'ok', label: 'Cuadran' },
];
const matches = (l, f) => (
  f === 'all' ? true
    : f === 'pending' ? !l.counted
      : f === 'missing' ? l.diff < 0 && (l.counted || l.expected_qty > 0)
        : f === 'extra' ? l.diff > 0
          : l.diff === 0 && l.counted
);
// Al ver un conteo terminado, empieza por lo que falta (o lo que sobra)
const bestFilter = (c) => (c.lines.some((l) => matches(l, 'missing')) ? 'missing' : c.lines.some((l) => l.diff > 0) ? 'extra' : 'all');
const hasCameraScan = typeof window !== 'undefined' && 'BarcodeDetector' in window;

export default function Counts() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [list, setList] = useState([]);
  const [count, setCount] = useState(null);
  const [categories, setCategories] = useState([]);
  const [startCat, setStartCat] = useState('');
  const [filter, setFilter] = useState('all');
  const { scanner } = useFeatures();   // lector de códigos (ESCANER=on en .env)
  const [find, setFind] = useState(''); // sin lector: buscar el artículo para escribir su cantidad
  const [code, setCode] = useState('');
  const [flash, setFlash] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scanRef = useRef(null);
  const camRef = useRef(null);

  const loadList = useCallback(async () => {
    const l = await countsAPI.list();
    setList(l);
    const open = l.find((c) => c.status === 'open');
    if (open) setCount(await countsAPI.get(open.id));
  }, []);
  useEffect(() => {
    loadList().catch((e) => setError(e?.error || 'No se pudo cargar.'));
    categoriesAPI.list().then(setCategories).catch(() => {});
  }, [loadList]);

  const open = count?.status === 'open';
  useEffect(() => { if (open) scanRef.current?.focus(); }, [open]);

  const refresh = async () => setCount(await countsAPI.get(count.id));

  const say = (ok, text) => { setFlash({ ok, text }); clearTimeout(say.t); say.t = setTimeout(() => setFlash(null), 4000); };

  const doScan = async (value) => {
    const v = String(value || '').trim();
    if (!v) return;
    try {
      const r = await countsAPI.scan(count.id, v);
      const left = r.expected_qty - r.counted_qty;
      say(true, `${r.name}: ${r.counted_qty} de ${r.expected_qty}${left < 0 ? ` (sobran ${-left})` : left === 0 ? ' · completo' : ''}`);
      setCount((c) => ({
        ...c,
        lines: c.lines.map((l) => (l.item_id === r.item_id
          ? { ...l, counted: true, counted_qty: r.counted_qty, diff: r.counted_qty - l.expected_qty } : l)),
      }));
    } catch (e) {
      say(false, e?.error || 'No se pudo registrar.');
    }
  };

  const submitScan = (e) => { e.preventDefault(); doScan(code); setCode(''); };

  // Foto con la cámara del celular → leer el código de barras de la imagen
  const scanPhoto = async (file) => {
    if (!file) return;
    try {
      const det = new window.BarcodeDetector({ formats: ['code_39', 'code_128', 'qr_code', 'ean_13'] });
      const img = await createImageBitmap(file);
      const found = await det.detect(img);
      if (!found.length) say(false, 'No se encontró un código en la foto. Acércate más y que no salga borroso.');
      for (const f of found) await doScan(f.rawValue);
    } catch {
      say(false, 'Este navegador no puede leer códigos de una foto. Escribe el código.');
    } finally {
      if (camRef.current) camRef.current.value = '';
    }
  };

  const setQty = async (line, qty) => {
    const n = Math.max(0, Number(qty) || 0);
    setCount((c) => ({ ...c, lines: c.lines.map((l) => (l.item_id === line.item_id ? { ...l, counted: true, counted_qty: n, diff: n - l.expected_qty } : l)) }));
    try { await countsAPI.setLine(count.id, line.item_id, n); } catch (e) { setError(e?.error || 'No se guardó la cantidad.'); refresh(); }
  };

  const start = async () => {
    setBusy(true); setError('');
    try {
      const { id } = await countsAPI.start({ category_id: startCat || undefined });
      setCount(await countsAPI.get(id)); setFilter('all');
      loadList();
    } catch (e) { setError(e?.error || 'No se pudo empezar.'); }
    finally { setBusy(false); }
  };

  const finish = async () => {
    const pending = count.lines.filter((l) => !l.counted).length;
    if (!window.confirm(pending
      ? `Hay ${pl(pending, 'artículo sin contar', 'artículos sin contar')}: quedarán como 0 (faltantes). ¿Terminar el conteo?`
      : '¿Terminar el conteo? Ya no se podrá cambiar.')) return;
    setBusy(true);
    try { const c = await countsAPI.close(count.id); setCount(c); setFilter(bestFilter(c)); loadList(); }
    catch (e) { setError(e?.error || 'No se pudo terminar.'); }
    finally { setBusy(false); }
  };

  const discard = async () => {
    if (!window.confirm('¿Descartar este conteo? Se pierde lo contado.')) return;
    await countsAPI.discard(count.id); setCount(null); loadList();
  };

  const apply = async () => {
    const n = count.lines.filter((l) => l.diff !== 0).length;
    if (!window.confirm(`Se cambiarán las cantidades de ${pl(n, 'artículo', 'artículos')} del inventario para que coincidan con lo contado. ¿Continuar?`)) return;
    setBusy(true);
    try {
      const r = await countsAPI.apply(count.id);
      say(true, `Inventario ajustado: ${pl(r.adjusted, 'artículo', 'artículos')}.${r.skipped.length ? ` Sin cambiar (faltan piezas prestadas o en revisión): ${r.skipped.join(', ')}.` : ''}`);
      setCount(await countsAPI.get(count.id)); loadList();
    } catch (e) { setError(e?.error || 'No se pudo ajustar.'); }
    finally { setBusy(false); }
  };

  const download = () => {
    const rows = [['Código', 'Artículo', 'Categoría', 'Ubicación', 'Debería haber', 'Contado', 'Diferencia'],
      ...count.lines.map((l) => [l.code, l.name, l.category_name || '', l.location || '', l.expected_qty, l.counted_qty, l.diff])];
    const blob = new Blob([toCsvText(rows)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `conteo-${count.id}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const stats = useMemo(() => {
    const L = count?.lines || [];
    return {
      total: L.length,
      counted: L.filter((l) => l.counted).length,
      missing: L.filter((l) => matches(l, 'missing')).length,
      extra: L.filter((l) => l.diff > 0).length,
      ok: L.filter((l) => matches(l, 'ok')).length,
    };
  }, [count]);
  const term = find.trim().toLowerCase();
  const shown = (count?.lines || []).filter((l) => matches(l, filter))
    .filter((l) => !term || l.name.toLowerCase().includes(term) || String(l.code || '').toLowerCase().includes(term));

  // ── Sin conteo seleccionado: empezar uno o ver anteriores ──
  if (!count) {
    return (
      <div className="counts">
        <div className="flex-between" style={{ marginBottom: 20 }}>
          <div>
            <h1 className="page-title">Conteo de inventario</h1>
            <p className="page-subtitle">Cuenta lo que hay en el laboratorio y compáralo con el sistema</p>
          </div>
        </div>
        <SectionHelp section="/counts" />
        <div className="counts-start">
          {scanner ? <ScanBarcode size={36} /> : <ClipboardCheck size={36} />}
          <div className="counts-start-text">
            <strong>Empezar un conteo</strong>
            <span>{scanner
              ? 'Escanea las etiquetas con el lector o con la cámara del celular, o escribe las cantidades.'
              : 'Busca cada artículo y escribe cuántos hay.'} Lo que se presta no cuenta: solo lo que debe estar en el laboratorio.</span>
          </div>
          <select className="form-input form-select" value={startCat} onChange={(e) => setStartCat(e.target.value)} aria-label="Qué contar">
            <option value="">Todo el inventario</option>
            {categories.map((c) => <option key={c.id} value={c.id}>Solo {c.name}</option>)}
          </select>
          <Button icon={<Play size={16} />} onClick={start} loading={busy}>Empezar</Button>
        </div>
        {error && <div className="error-text">{error}</div>}
        {list.length > 0 && (
          <div className="inv-table-wrap" style={{ marginTop: 20 }}>
            <table className="inv-table">
              <thead><tr><th>Conteo</th><th>Qué se contó</th><th>Lo hizo</th><th>Terminado</th><th>Diferencias</th><th /></tr></thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td><strong>#{c.id}</strong></td>
                    <td>{c.category_name || 'Todo el inventario'}</td>
                    <td>{c.started_by_name || '—'}</td>
                    <td>{c.closed_at ? formatDateTime(c.closed_at) : 'En curso'}</td>
                    <td>{c.status === 'closed' ? (c.differences ? <span className="counts-bad">{pl(c.differences, 'artículo', 'artículos')}</span> : <span className="counts-good">Todo cuadra</span>) : '—'}{c.applied_at ? ' · ajustado' : ''}</td>
                    <td><Button size="sm" variant="secondary" onClick={async () => { const d = await countsAPI.get(c.id); setCount(d); setFilter(d.status === 'closed' ? bestFilter(d) : 'all'); }}>Ver</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="counts">
      <div className="flex-between" style={{ marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Conteo #{count.id}{count.category_name ? ` · ${count.category_name}` : ''}</h1>
          <p className="page-subtitle">
            {open ? `Empezó ${formatDateTime(count.started_at)} · ${count.started_by_name || ''}` : `Terminado ${formatDateTime(count.closed_at)}${count.applied_at ? ' · inventario ajustado' : ''}`}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!open && <Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => setCount(null)}>Conteos</Button>}
          <Button variant="secondary" icon={<Download size={16} />} onClick={download}>Descargar para Excel</Button>
          {open && <Button variant="secondary" icon={<Trash2 size={16} />} onClick={discard}>Descartar</Button>}
          {open && <Button icon={<Flag size={16} />} onClick={finish} loading={busy}>Terminar conteo</Button>}
          {!open && isAdmin && !count.applied_at && stats.missing + stats.extra > 0 && (
            <Button icon={<Wand2 size={16} />} onClick={apply} loading={busy}>Ajustar inventario</Button>
          )}
        </div>
      </div>

      {open && !scanner && (
        <div className="counts-scan">
          <Search size={20} />
          <input className="form-input counts-scan-input" value={find} onChange={(e) => setFind(e.target.value)} autoFocus
            placeholder="Busca el artículo por nombre o código y escribe cuántos contaste" autoComplete="off" spellCheck={false} />
        </div>
      )}
      {open && scanner && (
        <form className="counts-scan" onSubmit={submitScan}>
          <ScanBarcode size={22} />
          <input ref={scanRef} className="form-input counts-scan-input" value={code} onChange={(e) => setCode(e.target.value)}
            placeholder="Escanea una etiqueta o escribe el código y Enter" autoComplete="off" spellCheck={false} />
          {hasCameraScan && (
            <>
              <Button type="button" variant="secondary" icon={<Camera size={16} />} onClick={() => camRef.current?.click()}>Foto</Button>
              <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => scanPhoto(e.target.files?.[0])} />
            </>
          )}
        </form>
      )}
      {flash && (
        <div className={`counts-flash ${flash.ok ? 'ok' : 'bad'}`} role="status">
          {flash.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />} {flash.text}
        </div>
      )}
      {error && <div className="error-text">{error}</div>}

      <div className="counts-progress">
        <div className="counts-progress-bar"><span style={{ width: `${stats.total ? (stats.counted / stats.total) * 100 : 0}%` }} /></div>
        <span>{stats.counted} de {pl(stats.total, 'artículo contado', 'artículos contados')}</span>
      </div>

      <div className="inv-lend-filter counts-filters" role="group" aria-label="Mostrar">
        {FILTERS.map((f) => {
          const n = f.key === 'all' ? stats.total : f.key === 'pending' ? stats.total - stats.counted : stats[f.key];
          return (
            <button key={f.key} type="button" className={filter === f.key ? 'on' : ''} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label} <span className="counts-n">{n}</span>
            </button>
          );
        })}
      </div>

      <div className="inv-table-wrap">
        <table className="inv-table counts-table">
          <thead><tr><th>Artículo</th><th>Ubicación</th><th>Debería haber</th><th>Contado</th><th>Diferencia</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={5} className="counts-empty">Nada en esta lista.</td></tr>}
            {shown.map((l) => (
              <tr key={l.item_id} className={!l.counted && open ? 'counts-row-pending' : ''}>
                <td>
                  <div className="inv-name">{l.name}</div>
                  <div className="inv-meta"><code className="inv-code">{l.code}</code>{l.category_name ? ` ${l.category_name}` : ''}{l.on_loan ? ` · ${l.on_loan} prestadas` : ''}</div>
                </td>
                <td>{l.location || '—'}</td>
                <td><strong>{l.expected_qty}</strong></td>
                <td>
                  {open ? (
                    <div className="counts-qty">
                      <button type="button" onClick={() => setQty(l, l.counted_qty - 1)} aria-label="Uno menos" disabled={l.counted_qty <= 0}><Minus size={14} /></button>
                      <input type="number" min="0" value={l.counted ? l.counted_qty : ''} placeholder="—"
                        onChange={(e) => setQty(l, e.target.value)} aria-label={`Contado de ${l.name}`} />
                      <button type="button" onClick={() => setQty(l, l.counted_qty + 1)} aria-label="Uno más"><Plus size={14} /></button>
                    </div>
                  ) : <strong>{l.counted_qty}</strong>}
                </td>
                <td>
                  {!l.counted && open ? <span className="counts-muted">Sin contar</span>
                    : l.diff === 0 ? <span className="counts-good"><CheckCircle2 size={14} /> Cuadra</span>
                      : l.diff < 0 ? <span className="counts-bad">Faltan {-l.diff}</span>
                        : <span className="counts-extra">Sobran {l.diff}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
