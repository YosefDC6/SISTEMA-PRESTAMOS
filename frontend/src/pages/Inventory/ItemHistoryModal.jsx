import { useEffect, useState } from 'react';
import { History, Wrench, ClipboardCheck, CalendarClock } from 'lucide-react';
import { ACTION_LABELS } from '../../utils/auditLabels';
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
const TICKET = { open: 'Pendiente', repaired: 'Reparada', discarded: 'Dada de baja' };
const KIND = { review: 'en revisión', damaged: 'dañada' };
const TABS = [
  { id: 'loans', label: 'Préstamos' },
  { id: 'maint', label: 'Mantenimiento' },
  { id: 'other', label: 'Conteos y cambios' },
];
const place = (l) => (l.classroom === 'other' ? (l.classroom_description || 'Otro') : `Aula ${l.classroom}`);

/** Historial de un artículo: quién lo pidió, cuándo, y en qué estado lo regresó. */
export default function ItemHistoryModal({ item, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [tab, setTab] = useState('loans');

  useEffect(() => {
    if (!item) return;
    setData(null); setError(''); setOnlyIssues(false); setTab('loans');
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

          {data.reservations?.length > 0 && (
            <div className="hist-reserved">
              <CalendarClock size={16} />
              <span>Apartado: {data.reservations.map((r) => `${r.quantity} para ${r.requester} (${formatDateTime(r.starts_at)})`).join(' · ')}</span>
            </div>
          )}

          <div className="hist-tabs" role="tablist">
            {TABS.map((t) => {
              const n = t.id === 'loans' ? data.loans.length : t.id === 'maint' ? (data.maintenance || []).length : (data.counts || []).length + (data.changes || []).length;
              return (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`hist-tab${tab === t.id ? ' on' : ''}`} onClick={() => setTab(t.id)}>
                  {t.label} <span>{n}</span>
                </button>
              );
            })}
          </div>

          {tab === 'maint' && <MaintenanceList rows={data.maintenance || []} />}
          {tab === 'other' && <OtherList counts={data.counts || []} changes={data.changes || []} />}

          {tab === 'loans' && data.loans.length > 0 && (
            <label className="flex-gap" style={{ fontSize: '0.85rem', cursor: 'pointer' }}>
              <input type="checkbox" className="inv-check" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
              Solo préstamos con daños, faltantes o vencidos
            </label>
          )}

          {tab !== 'loans' ? null : loans.length === 0 ? (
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
          {tab === 'loans' && data.loans.length >= 300 && <span className="form-hint">Se muestran los 300 préstamos más recientes.</span>}
        </div>
      )}
    </Modal>
  );
}

function MaintenanceList({ rows }) {
  if (!rows.length) return <div className="empty-state"><Wrench size={40} /><p>Nunca ha necesitado revisión ni reparación.</p></div>;
  return (
    <ul className="hist-events">
      {rows.map((t) => (
        <li key={t.id} className={`hist-event hist-event--${t.status}`}>
          <div className="hist-event-head">
            <strong>{t.quantity} {KIND[t.kind]}{t.quantity > 1 ? 's' : ''}</strong>
            <Badge value={t.status === 'open' ? 'review' : t.status === 'repaired' ? 'available' : 'out_of_service'}>{TICKET[t.status]}</Badge>
          </div>
          {t.problem && <p>{t.problem}</p>}
          <span className="inv-desc">
            {formatDateTime(t.opened_at)}{t.opened_by ? ` · reportó ${t.opened_by}` : ''}{t.loan_id ? ` · préstamo #${t.loan_id}` : ''}
          </span>
          {t.status !== 'open' && (
            <span className="inv-desc">
              {TICKET[t.status]} el {formatDateTime(t.closed_at)}{t.closed_by ? ` por ${t.closed_by}` : ''}{t.resolution ? `: “${t.resolution}”` : ''}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function OtherList({ counts, changes }) {
  const events = [
    ...counts.map((c) => ({
      at: c.closed_at, key: `c${c.id}`,
      title: `Conteo #${c.id}: se contaron ${c.counted_qty} de ${c.expected_qty}`,
      tone: c.counted_qty < c.expected_qty ? 'bad' : 'ok',
      sub: `${c.by_name ? `${c.by_name} · ` : ''}${c.applied_at ? 'se ajustó el inventario' : 'sin ajustar el inventario'}`,
    })),
    ...changes.map((a, i) => ({
      at: a.created_at, key: `a${i}`,
      title: ACTION_LABELS[a.action] || a.action,
      sub: [a.by_name, describe(a)].filter(Boolean).join(' · '),
    })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at));
  if (!events.length) return <div className="empty-state"><ClipboardCheck size={40} /><p>Sin conteos ni cambios registrados.</p></div>;
  return (
    <ul className="hist-events">
      {events.map((e) => (
        <li key={e.key} className={`hist-event${e.tone === 'bad' ? ' hist-event--bad' : ''}`}>
          <div className="hist-event-head"><strong>{e.title}</strong><span className="inv-desc">{formatDateTime(e.at)}</span></div>
          {e.sub && <span className="inv-desc">{e.sub}</span>}
        </li>
      ))}
    </ul>
  );
}

const PLACE = { available: 'disponibles', review: 'revisión', damaged: 'dañadas', discard: 'baja' };
function describe(a) {
  const d = a.detail || {};
  if (a.action === 'move_item_units') return `${d.quantity} de ${PLACE[d.from] || d.from} a ${PLACE[d.to] || d.to}`;
  if (a.action === 'maintenance_report') return `${d.quantity} a ${KIND[d.kind]}: ${d.problem}`;
  if (a.action === 'maintenance_resolve') return `${d.quantity} · ${{ repaired: 'reparada', discarded: 'baja', to_damaged: 'pasó a dañada', to_review: 'pasó a revisión' }[d.action] || d.action}${d.resolution ? `: ${d.resolution}` : ''}`;
  if (a.action === 'set_lendable') return d.lendable ? 'Se presta' : 'Ya no se presta';
  return '';
}
