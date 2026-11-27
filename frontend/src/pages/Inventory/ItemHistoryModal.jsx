import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import Badge from '../../components/ui/Badge';
import DueDate from '../../components/ui/DueDate';
import { inventoryAPI } from '../../api/inventory';
import { formatDateTime } from '../../utils/dates';

const CONDITION = {
  functional: { label: 'Funcional', badge: 'available' },
  damaged: { label: 'Dañado', badge: 'out_of_service' },
  incomplete: { label: 'Incompleto', badge: 'partial' },
  review: { label: 'Por revisión', badge: 'review' },
};
const STATUS = { active: 'active', partial: 'partial', returned: 'returned' };
const place = (l) => (l.classroom === 'other' ? (l.classroom_description || 'Otro') : `Aula ${l.classroom}`);

/** Historial de un artículo: quién lo pidió, cuándo, y en qué estado lo regresó. */
export default function ItemHistoryModal({ item, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);

  useEffect(() => {
    if (!item) return;
    setData(null); setError(''); setOnlyIssues(false);
    inventoryAPI.history(item.id).then(setData).catch((e) => setError(e?.error || 'No se pudo cargar el historial.'));
  }, [item]);

  const hasIssue = (l) => l.is_overdue || (l.returns || []).some((r) => r.condition !== 'functional');
  const loans = (data?.loans || []).filter((l) => !onlyIssues || hasIssue(l));
  const s = data?.stats;

  return (
    <Modal open={!!item} onClose={onClose} size="xl" title={item ? `Historial · ${item.name}` : ''}>
      {error && <div className="error-text">{error}</div>}
      {!data && !error && <div className="flex-center" style={{ padding: 40 }}><span className="spinner spinner-lg" /></div>}
      {data && (
        <div className="hist-wrap">
          <div className="hist-stats">
            <div><strong>{s.times}</strong><span>préstamos</span></div>
            <div><strong>{s.units}</strong><span>unidades prestadas</span></div>
            <div><strong>{s.students}</strong><span>estudiantes</span></div>
            <div className={s.damaged_units ? 'hist-stat--bad' : ''}><strong>{s.damaged_units}</strong><span>regresaron dañadas o incompletas</span></div>
            <div><strong>{s.last_loan ? formatDateTime(s.last_loan) : '—'}</strong><span>último préstamo</span></div>
          </div>

          {data.loans.length > 0 && (
            <label className="flex-gap" style={{ fontSize: '0.85rem', cursor: 'pointer' }}>
              <input type="checkbox" className="inv-check" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
              Solo préstamos con daños, faltantes o vencidos
            </label>
          )}

          {loans.length === 0 ? (
            <div className="empty-state"><History size={40} /><p>{data.loans.length ? 'Ningún préstamo con problemas.' : 'Este artículo aún no se ha prestado.'}</p></div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead>
                  <tr><th>Préstamo</th><th>Estudiante</th><th>Cant.</th><th>Fecha límite</th><th>Devoluciones</th><th>Estado</th></tr>
                </thead>
                <tbody>
                  {loans.map((l) => (
                    <tr key={`${l.loan_id}-${l.quantity}`} className={hasIssue(l) ? 'row-overdue' : ''}>
                      <td>
                        <div className="inv-name">#{l.loan_id}</div>
                        <div className="inv-desc">{formatDateTime(l.created_at)} · {place(l)}</div>
                        {l.lent_by && <div className="inv-desc">Prestó: {l.lent_by}</div>}
                      </td>
                      <td>
                        <div className="inv-name">{l.student_name || '—'}</div>
                        <div className="inv-desc">No. control {l.control_number}</div>
                      </td>
                      <td>{l.returned_qty}/{l.quantity}<div className="inv-desc">devueltas</div></td>
                      <td><DueDate due={l.due_date} status={l.status} overdue={l.is_overdue} /></td>
                      <td>
                        {(l.returns || []).length === 0 ? <span className="inv-desc">Sin devoluciones</span> : (
                          <div className="hist-returns">
                            {l.returns.map((r, i) => {
                              const c = CONDITION[r.condition] || { label: r.condition, badge: 'default' };
                              return (
                                <div key={i} className="hist-return">
                                  <Badge value={c.badge}>{r.quantity} · {c.label}</Badge>
                                  <span className="inv-desc">{formatDateTime(r.date)}{r.received_by ? ` · recibió ${r.received_by}` : ''}</span>
                                  {r.notes && <span className="inv-desc">“{r.notes}”</span>}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td><Badge value={l.is_overdue ? 'overdue' : STATUS[l.status] || 'default'} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.loans.length >= 300 && <span className="form-hint">Se muestran los 300 préstamos más recientes.</span>}
        </div>
      )}
    </Modal>
  );
}
