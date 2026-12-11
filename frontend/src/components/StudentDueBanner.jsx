import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock } from 'lucide-react';
import { studentsAPI } from '../api/students';
import { formatDateTime } from '../utils/dates';
import { pl } from '../utils/plural';

const REFRESH_MS = 5 * 60 * 1000;
const SOON_MS = 24 * 3600 * 1000;

const sameDay = (a, b) => a.toDateString() === b.toDateString();

/** "hoy a las 14:00", "mañana a las 09:00" o la fecha completa */
export function dueText(due) {
  const d = new Date(due);
  const now = new Date();
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  const time = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  if (sameDay(d, now)) return `hoy a las ${time}`;
  if (sameDay(d, tomorrow)) return `mañana a las ${time}`;
  return `el ${formatDateTime(due)}`;
}

const itemsText = (loan) => (loan.items || []).map((i) => `${i.name}${i.pending > 1 ? ` ×${i.pending}` : ''}`).join(', ');

/** Préstamos del estudiante sin devolver; se recarga cada 5 min y al volver a la pestaña. */
export function useMyLoans() {
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(() => {
    studentsAPI.myLoans().then(setLoans).catch(() => {}).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [load]);
  return { loans, loading, reload: load };
}

/**
 * Aviso en todo el portal: material vencido o que vence en menos de 24 h.
 * Ej.: "Debes devolver Cable de consola ×2 hoy a las 14:00".
 */
export default function StudentDueBanner() {
  const { loans } = useMyLoans();
  const now = Date.now();
  const overdue = loans.filter((l) => l.is_overdue);
  const soon = loans.filter((l) => !l.is_overdue && l.due_date && new Date(l.due_date).getTime() - now < SOON_MS);
  if (!overdue.length && !soon.length) return null;

  const first = overdue[0] || soon[0];
  const more = overdue.length + soon.length - 1;
  return (
    <div className={`alert-banner ${overdue.length ? 'alert-banner--danger' : 'alert-banner--warning'} student-due-banner`}>
      <span className="alert-banner-content">
        {overdue.length ? <AlertTriangle size={18} /> : <Clock size={18} />}
        <span>
          {overdue.length
            ? <><strong>Material vencido:</strong> {itemsText(first)} (debía devolverse {dueText(first.due_date)}). Mientras no lo entregues no podrás hacer pedidos nuevos.</>
            : <><strong>Debes devolver</strong> {itemsText(first)} <strong>{dueText(first.due_date)}</strong>{dueText(first.due_date).endsWith('.') ? '' : '.'}</>}
          {more > 0 && <> Y {pl(more, 'préstamo', 'préstamos')} más.</>}
        </span>
      </span>
      <Link to="/student/dashboard" className={`btn btn-sm ${overdue.length ? 'btn-danger' : 'btn-secondary'}`}>Ver detalle</Link>
    </div>
  );
}
