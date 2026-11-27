// Reportes del laboratorio, explicados paso a paso:
//   1. Elige el periodo  →  2. Elige el reporte y descárgalo (se abre en Excel)
import { useState, useEffect } from 'react';
import {
  FileSpreadsheet, AlertTriangle, Wrench, BarChart3, ClipboardCheck, Download, Info,
} from 'lucide-react';
import PeriodSummaryModal from './PeriodSummaryModal';
import { reportsAPI } from '../api/reports';
import { dayInput } from '../utils/dates';
import './ReportsPanel.css';

const REPORTS = [
  {
    key: 'loans', icon: FileSpreadsheet, title: 'Lista de préstamos',
    use: 'Para saber quién se llevó qué y cuándo.',
    has: ['Una fila por artículo prestado', 'Alumno, aula y quién lo atendió', 'Fecha del préstamo, fecha límite y cuánto falta por devolver'],
  },
  {
    key: 'items', icon: BarChart3, title: 'Material más usado',
    use: 'Para decidir qué conviene comprar o reponer.',
    has: ['Una fila por artículo', 'Veces prestado, piezas prestadas y alumnos distintos', 'Cuántas hay disponibles, en revisión o dañadas', 'Del más prestado al menos prestado'],
  },
  {
    key: 'damages', icon: Wrench, title: 'Daños y faltantes',
    use: 'Para dar seguimiento a material que regresó mal.',
    has: ['Devoluciones con piezas dañadas, incompletas o para revisión', 'Alumno, fecha y quién lo recibió', 'Las observaciones que se escribieron al recibirlo'],
  },
  {
    key: 'overdue', icon: AlertTriangle, title: 'Préstamos vencidos', noRange: true,
    use: 'Para saber a quién hay que buscar hoy.',
    has: ['Préstamos que ya pasaron su fecha límite', 'Días de atraso y material que falta', 'Siempre es la lista de hoy (no usa el periodo)'],
  },
];

const PRESETS = [
  { days: 7, label: 'Última semana' },
  { days: 30, label: 'Último mes' },
  { days: 61, label: 'Bimestre' },
  { days: 183, label: 'Semestre' },
];

export default function ReportsPanel() {
  const [from, setFrom] = useState(dayInput(-30));
  const [to, setTo] = useState(dayInput(0));
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [periodOpen, setPeriodOpen] = useState(false);
  const badRange = from && to && from > to;

  useEffect(() => {
    if (badRange) { setSummary(null); return undefined; }
    const t = setTimeout(() => {
      reportsAPI.summary({ from: from || undefined, to: to || undefined })
        .then(setSummary).catch(() => setSummary(null));
    }, 300);
    return () => clearTimeout(t);
  }, [from, to, badRange]);

  const setPreset = (days) => { setFrom(dayInput(-days)); setTo(dayInput(0)); };
  const activePreset = PRESETS.find((p) => from === dayInput(-p.days) && to === dayInput(0))?.days;

  const run = async (r) => {
    if (badRange && !r.noRange) return setError('La fecha "Desde" no puede ser después de "Hasta".');
    setBusy(r.key); setError(''); setDone('');
    try {
      await reportsAPI[r.key]({ from: from || undefined, to: to || undefined });
      setDone(r.title);
    } catch (e) {
      setError(e?.error || 'No se pudo generar el reporte.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="rp">
      {/* Paso 1 */}
      <section className="rp-step">
        <h2 className="rp-step-title"><span>1</span> Elige el periodo</h2>
        <div className="rp-range">
          <div className="rp-presets">
            {PRESETS.map((p) => (
              <button key={p.days} type="button" className={`rp-chip${activePreset === p.days ? ' on' : ''}`} onClick={() => setPreset(p.days)}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="rp-dates">
            <label className="form-group">
              <span className="form-label">Desde</span>
              <input type="date" className="form-input" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="form-group">
              <span className="form-label">Hasta</span>
              <input type="date" className="form-input" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
        </div>
        {badRange ? (
          <p className="rp-warn"><AlertTriangle size={15} /> La fecha "Desde" no puede ser después de "Hasta".</p>
        ) : summary && (
          <div className="rp-numbers">
            <div><strong>{summary.loans}</strong><span>préstamos</span></div>
            <div><strong>{summary.units}</strong><span>piezas prestadas</span></div>
            <div><strong>{summary.students}</strong><span>alumnos distintos</span></div>
          </div>
        )}
      </section>

      {/* Paso 2 */}
      <section className="rp-step">
        <h2 className="rp-step-title"><span>2</span> Elige el reporte</h2>

        <div className="rp-main">
          <ClipboardCheck size={28} />
          <div>
            <strong>Resumen del periodo</strong>
            <p>Las cifras más importantes en una sola pantalla y un <b>texto ya redactado</b> para copiar a tu reporte bimestral o de servicio social.</p>
          </div>
          <button type="button" className="btn btn-primary" disabled={badRange} onClick={() => { setError(''); setPeriodOpen(true); }}>
            Ver resumen
          </button>
        </div>

        <div className="rp-cards">
          {REPORTS.map((r) => {
            const Icon = r.icon;
            return (
              <article key={r.key} className="rp-card">
                <header>
                  <span className="rp-card-icon"><Icon size={20} /></span>
                  <div>
                    <h3>{r.title}</h3>
                    <p>{r.use}</p>
                  </div>
                </header>
                <ul>{r.has.map((h) => <li key={h}>{h}</li>)}</ul>
                <button type="button" className="btn btn-secondary rp-download" onClick={() => run(r)} disabled={!!busy}>
                  {busy === r.key ? <span className="spinner" style={{ width: 14, height: 14 }} /> : <Download size={16} />}
                  Descargar para Excel
                </button>
              </article>
            );
          })}
        </div>
        {error && <div className="error-text">{error}</div>}
        {done && <p className="rp-done">Listo: «{done}» se descargó. Búscalo en tu carpeta de Descargas y ábrelo con Excel.</p>}
        <p className="rp-note">
          <Info size={14} /> Los reportes se descargan como un archivo que Excel (o Google Sheets) abre directamente, con los acentos bien.
          No necesitas convertir nada.
        </p>
      </section>

      <PeriodSummaryModal open={periodOpen} onClose={() => setPeriodOpen(false)} from={from} to={to} />
    </div>
  );
}

