import { useState, useEffect } from 'react';
import { FileSpreadsheet, AlertTriangle, Wrench, BarChart3, ClipboardCheck } from 'lucide-react';
import PeriodSummaryModal from './PeriodSummaryModal';
import { reportsAPI } from '../api/reports';
import { dayInput } from '../utils/dates';

const REPORTS = [
  { key: 'loans', icon: FileSpreadsheet, title: 'Préstamos', desc: 'Cada artículo prestado en el periodo, con estudiante, fechas y estado.' },
  { key: 'items', icon: BarChart3, title: 'Uso por artículo', desc: 'Veces y unidades prestadas por artículo; útil para ver qué falta.' },
  { key: 'damages', icon: Wrench, title: 'Daños y faltantes', desc: 'Devoluciones con piezas dañadas, incompletas o para revisión.' },
  { key: 'overdue', icon: AlertTriangle, title: 'Vencidos (ahora)', desc: 'Préstamos con fecha límite pasada y el material pendiente.', noRange: true },
];

/** Panel para descargar reportes CSV (se abren en Excel). */
export default function ReportsPanel() {
  const [from, setFrom] = useState(dayInput(-30));
  const [to, setTo] = useState(dayInput(0));
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [periodOpen, setPeriodOpen] = useState(false);

  useEffect(() => {
    if (from && to && from > to) { setSummary(null); return; }
    const t = setTimeout(() => {
      reportsAPI.summary({ from: from || undefined, to: to || undefined })
        .then(setSummary).catch(() => setSummary(null));
    }, 300);
    return () => clearTimeout(t);
  }, [from, to]);

  const setPreset = (days) => { setFrom(dayInput(-days)); setTo(dayInput(0)); };

  const run = async (key) => {
    if (from && to && from > to) return setError('La fecha inicial no puede ser mayor que la final.');
    setBusy(key); setError('');
    try {
      await reportsAPI[key]({ from: from || undefined, to: to || undefined });
    } catch (e) {
      setError(e?.error || 'No se pudo generar el reporte.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="reports-panel">
      <div className="reports-range">
        <div className="form-group">
          <label className="form-label">Desde</label>
          <input type="date" className="form-input" value={from} onChange={e => setFrom(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Hasta</label>
          <input type="date" className="form-input" value={to} onChange={e => setTo(e.target.value)} />
        </div>
        <div className="flex-gap" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreset(7)}>7 días</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreset(30)}>30 días</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreset(61)}>Bimestre</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreset(183)}>Semestre</button>
        </div>
      </div>

      {summary && (
        <div className="reports-summary">
          <span><strong>{summary.loans}</strong> préstamos</span>
          <span><strong>{summary.units}</strong> unidades prestadas</span>
          <span><strong>{summary.students}</strong> estudiantes distintos</span>
        </div>
      )}

      <button type="button" className="report-btn report-btn--main" onClick={() => {
        if (from && to && from > to) return setError('La fecha inicial no puede ser mayor que la final.');
        setError(''); setPeriodOpen(true);
      }}>
        <span className="report-btn-title"><ClipboardCheck size={15} /> Resumen del periodo</span>
        <span className="report-btn-desc">Cifras, artículos más usados, puntualidad y daños, con un texto listo para tu reporte bimestral.</span>
      </button>

      <div className="reports-buttons">
        {REPORTS.map(({ key, icon: Icon, title, desc, noRange }) => (
          <button key={key} type="button" className="report-btn" onClick={() => run(key)} disabled={!!busy}>
            <span className="report-btn-title">
              {busy === key ? <span className="spinner" style={{ width: 14, height: 14 }} /> : <Icon size={15} />}
              {title}
            </span>
            <span className="report-btn-desc">{desc}{noRange ? '' : ' (usa el rango de fechas)'}</span>
          </button>
        ))}
      </div>
      {error && <div className="error-text">{error}</div>}
      <span className="form-hint">Los archivos son CSV y se abren directamente en Excel.</span>
      <PeriodSummaryModal open={periodOpen} onClose={() => setPeriodOpen(false)} from={from} to={to} />
    </div>
  );
}
