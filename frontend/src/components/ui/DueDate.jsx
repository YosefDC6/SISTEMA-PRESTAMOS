import { AlertTriangle } from 'lucide-react';
import { formatDateTime, dueLabel } from '../../utils/dates';

/** Muestra la fecha límite de un préstamo y si está vencido. */
export default function DueDate({ due, status, overdue }) {
  if (!due) return <span style={{ color: 'var(--color-text-light)', fontSize: '0.8rem' }}>—</span>;
  return (
    <div className={`due-cell${overdue ? ' due-cell--overdue' : ''}`}>
      <span className="due-cell-date">
        {overdue && <AlertTriangle size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />}
        {formatDateTime(due)}
      </span>
      {status !== 'returned' && <span className="due-cell-rel">{dueLabel(due, status)}</span>}
    </div>
  );
}
