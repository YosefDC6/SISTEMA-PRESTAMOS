import { useEffect, useState } from 'react';
import { Copy, Download, Check, FileText } from 'lucide-react';
import { periodPdf } from '../utils/periodPdf';
import { useAuth } from '../context/AuthContext';
import Modal from './ui/Modal';
import Button from './ui/Button';
import { reportsAPI } from '../api/reports';
import { toCsvText } from '../utils/spreadsheet';
import './PeriodSummaryModal.css';

const DAYS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const fmtDay = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '—');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Texto corrido, listo para pegar en el reporte bimestral. */
function buildText(d) {
  const range = d.from && d.to ? `del ${fmtDay(d.from)} al ${fmtDay(d.to)}` : 'en el periodo';
  const p = d.punctuality;
  const returned = p.on_time + p.late;
  const bad = d.returns.damaged + d.returns.incomplete;
  const lines = [];
  lines.push(`Durante el periodo ${range} se registraron ${plural(d.loans.loans, 'préstamo', 'préstamos')} de material del Laboratorio de Redes, con un total de ${plural(d.loans.units, 'unidad prestada', 'unidades prestadas')} a ${plural(d.loans.students, 'estudiante', 'estudiantes distintos')}.`);
  if (d.orders.total) lines.push(`Por el portal estudiantil se recibieron ${plural(d.orders.total, 'pedido', 'pedidos')}: ${plural(d.orders.approved, 'aprobado', 'aprobados')}, ${plural(d.orders.rejected, 'rechazado', 'rechazados')}, ${plural(d.orders.cancelled_by_student, 'cancelado', 'cancelados')} por el estudiante y ${plural(d.orders.pending, 'pendiente', 'pendientes')}.`);
  if (returned) lines.push(`De los préstamos ya devueltos, ${p.on_time} ${p.on_time === 1 ? 'se entregó' : 'se entregaron'} a tiempo (${pct(p.on_time, returned)}) y ${p.late} con retraso.${p.overdue_now ? ` Al cierre del periodo ${p.overdue_now === 1 ? 'queda' : 'quedan'} ${plural(p.overdue_now, 'préstamo vencido', 'préstamos vencidos')}.` : ''}`);
  if (d.top_items.length) lines.push(`Los artículos más solicitados fueron: ${d.top_items.slice(0, 5).map((i) => `${i.name} (${plural(i.times, 'vez', 'veces')})`).join(', ')}.`);
  if (bad || d.returns.review || d.returns.functional) lines.push(bad || d.returns.review
    ? `En las devoluciones se reportaron ${plural(d.returns.damaged, 'pieza dañada', 'piezas dañadas')}, ${plural(d.returns.incomplete, 'pieza incompleta', 'piezas incompletas')} y ${d.returns.review} para revisión; ${plural(d.returns.functional, 'pieza regresó', 'piezas regresaron')} en buen estado.`
    : `Todo el material devuelto (${plural(d.returns.functional, 'pieza', 'piezas')}) regresó en buen estado.`);
  const m = d.maintenance;
  if (m && (m.opened.units || m.repaired || m.discarded)) lines.push(`En mantenimiento entraron ${plural(m.opened.units, 'pieza', 'piezas')} para revisión o por daño; se repararon ${m.repaired} y se dieron de baja ${m.discarded}.${m.open_now.units ? ` Al día de hoy ${m.open_now.units === 1 ? 'queda 1 pieza pendiente' : `quedan ${m.open_now.units} piezas pendientes`} de revisar.` : ''}`);
  const c = d.last_count;
  if (c) lines.push(`El ${new Date(c.closed_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })} se realizó un conteo físico${c.category ? ` de ${c.category}` : ' del inventario'} (${plural(c.lines, 'artículo', 'artículos')}): ${c.missing_units ? `faltaron ${plural(c.missing_units, 'pieza', 'piezas')} en ${plural(c.missing_items, 'artículo', 'artículos')}` : 'todo cuadró con el sistema'}${c.extra_units ? ` y sobraron ${c.extra_units}` : ''}.`);
  if (d.reservations?.total) lines.push(`Se atendieron ${plural(d.reservations.total, 'reserva', 'reservas')} de material para prácticas de otro día (${d.reservations.delivered} entregadas).`);
  if (d.new_students) lines.push(`Se registraron ${plural(d.new_students, 'estudiante nuevo', 'estudiantes nuevos')} en el sistema.`);
  lines.push(`Actualmente el inventario del laboratorio cuenta con ${plural(d.inventory.assets, 'artículo', 'artículos')} (${plural(d.inventory.asset_units, 'unidad', 'unidades')}), de los cuales ${plural(d.inventory.loan_items, 'artículo se presta', 'artículos se prestan')} (${plural(d.inventory.loan_units, 'unidad', 'unidades')}).`);
  return lines.join('\n\n');
}

function buildCsv(d) {
  const rows = [
    ['Resumen del periodo', d.from || '', d.to || ''],
    [],
    ['Concepto', 'Cantidad'],
    ['Préstamos', d.loans.loans], ['Unidades prestadas', d.loans.units], ['Estudiantes distintos', d.loans.students],
    ['Préstamos desde pedidos del portal', d.loans.from_orders],
    ['Devueltos a tiempo', d.punctuality.on_time], ['Devueltos con retraso', d.punctuality.late],
    ['Vencidos sin devolver', d.punctuality.overdue_now], ['Abiertos en tiempo', d.punctuality.open],
    ['Pedidos recibidos', d.orders.total], ['Pedidos aprobados', d.orders.approved], ['Pedidos rechazados', d.orders.rejected],
    ['Pedidos cancelados por el estudiante', d.orders.cancelled_by_student], ['Pedidos pendientes', d.orders.pending],
    ['Piezas devueltas funcionales', d.returns.functional], ['Piezas dañadas', d.returns.damaged],
    ['Piezas incompletas', d.returns.incomplete], ['Piezas para revisión', d.returns.review],
    ['Estudiantes registrados', d.new_students],
    [],
    ['Artículos más prestados', 'Código', 'Veces', 'Unidades'],
    ...d.top_items.map((i) => [i.name, i.code, i.times, i.units]),
    [],
    ['Lugar', 'Préstamos'], ...d.classrooms.map((c) => [c.classroom, c.loans]),
    [],
    ['Día', 'Préstamos'], ...d.weekdays.map((w) => [DAYS[w.dow], w.loans]),
  ];
  return toCsvText(rows);
}

export default function PeriodSummaryModal({ open, onClose, from, to }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    if (!open) return;
    setData(null); setError(''); setCopied(false);
    reportsAPI.period({ from: from || undefined, to: to || undefined })
      .then(setData).catch((e) => setError(e?.error || 'No se pudo generar el resumen.'));
  }, [open, from, to]);

  const text = data ? buildText(data) : '';

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); }
    catch {
      // Sin HTTPS el portapapeles puede no estar disponible: se selecciona el texto
      const ta = document.getElementById('period-text');
      ta?.select(); document.execCommand?.('copy');
    }
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  const download = () => {
    const blob = new Blob([buildCsv(data)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `resumen_${from || 'inicio'}_${to || 'hoy'}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadPdf = async () => {
    setPdfBusy(true);
    try {
      const doc = await periodPdf(data, text, user?.full_name);
      doc.save(`reporte_${from || 'inicio'}_${to || 'hoy'}.pdf`);
    } catch { setError('No se pudo generar el PDF.'); }
    finally { setPdfBusy(false); }
  };

  const maxDay = Math.max(1, ...(data?.weekdays || []).map((w) => w.loans));
  const maxItem = Math.max(1, ...(data?.top_items || []).map((i) => i.times));

  return (
    <Modal open={open} onClose={onClose} size="xl" title="Resumen del periodo"
      footer={data && <>
        <Button variant="secondary" icon={<Download size={15} />} onClick={download}>Descargar para Excel</Button>
        <Button variant="secondary" icon={<FileText size={15} />} loading={pdfBusy} onClick={downloadPdf}>Descargar PDF</Button>
        <Button icon={copied ? <Check size={15} /> : <Copy size={15} />} onClick={copy}>{copied ? 'Copiado' : 'Copiar texto'}</Button>
      </>}>
      {error && <div className="error-text">{error}</div>}
      {!data && !error && <div className="flex-center" style={{ padding: 40 }}><span className="spinner spinner-lg" /></div>}
      {data && (
        <div className="ps-wrap">
          <p className="ps-range">{data.from && data.to ? `Del ${fmtDay(data.from)} al ${fmtDay(data.to)}` : 'Todo el historial'}</p>

          <div className="ps-kpis">
            <div><strong>{data.loans.loans}</strong><span>préstamos</span></div>
            <div><strong>{data.loans.units}</strong><span>unidades prestadas</span></div>
            <div><strong>{data.loans.students}</strong><span>estudiantes</span></div>
            <div><strong>{pct(data.punctuality.on_time, data.punctuality.on_time + data.punctuality.late)}</strong><span>devueltos a tiempo</span></div>
            <div className={data.punctuality.overdue_now ? 'ps-bad' : ''}><strong>{data.punctuality.overdue_now}</strong><span>vencidos sin devolver</span></div>
            <div className={data.returns.damaged + data.returns.incomplete ? 'ps-bad' : ''}><strong>{data.returns.damaged + data.returns.incomplete}</strong><span>piezas dañadas o incompletas</span></div>
          </div>

          <div className="ps-grid">
            <section>
              <h4>Artículos más prestados</h4>
              {data.top_items.length === 0 ? <p className="form-hint">Sin préstamos en el periodo.</p> : data.top_items.map((i) => (
                <div key={i.code} className="ps-bar-row">
                  <span className="ps-bar-label" title={i.name}>{i.name}</span>
                  <span className="ps-bar"><span style={{ width: `${(i.times / maxItem) * 100}%` }} /></span>
                  <span className="ps-bar-value">{i.times}</span>
                </div>
              ))}
            </section>
            <section>
              <h4>Préstamos por día</h4>
              {DAYS.slice(1, 6).map((name, k) => {
                const n = data.weekdays.find((w) => w.dow === k + 1)?.loans || 0;
                return (
                  <div key={name} className="ps-bar-row">
                    <span className="ps-bar-label">{name}</span>
                    <span className="ps-bar"><span style={{ width: `${(n / maxDay) * 100}%` }} /></span>
                    <span className="ps-bar-value">{n}</span>
                  </div>
                );
              })}
              <h4 style={{ marginTop: 14 }}>Pedidos del portal</h4>
              <p className="ps-small">
                {data.orders.total} recibidos · {data.orders.approved} aprobados · {data.orders.rejected} rechazados ·{' '}
                {data.orders.cancelled_by_student} cancelados por el estudiante · {data.orders.pending} pendientes
              </p>
            </section>
          </div>

          <section>
            <h4>Texto para el reporte</h4>
            <textarea id="period-text" className="form-input ps-text" readOnly value={text} rows={10} />
            <span className="form-hint">Revísalo y ajústalo antes de pegarlo en tu reporte.</span>
          </section>
        </div>
      )}
    </Modal>
  );
}
