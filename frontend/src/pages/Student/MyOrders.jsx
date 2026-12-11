import { useState, useEffect, useCallback } from 'react';
import { ordersAPI } from '../../api/orders';
import {
  ClipboardList, Clock, CheckCircle, XCircle,
  Package, ChevronDown, ChevronUp, Truck, RotateCcw, AlertTriangle, CalendarClock
} from 'lucide-react';
import { reservationsAPI } from '../../api/reservations';
import { formatDateTime, dueLabel } from '../../utils/dates';
import './MyOrders.css';
import { pl } from '../../utils/plural';

const statusConfig = {
  pending:  { label: 'Pendiente',  color: '#d97706', bg: '#fef3c7', Icon: Clock },
  approved: { label: 'Aprobado',   color: '#059669', bg: '#d1fae5', Icon: CheckCircle },
  cancelled:{ label: 'Cancelado',  color: '#dc2626', bg: '#fee2e2', Icon: XCircle },
};

const loanStatusConfig = {
  active:   { label: 'En préstamo',          color: 'var(--color-primary-dark)', bg: '#dbeafe', Icon: Truck },
  partial:  { label: 'Parcialmente devuelto', color: '#d97706', bg: '#fef3c7', Icon: RotateCcw },
  returned: { label: 'Entregado',             color: '#059669', bg: '#d1fae5', Icon: CheckCircle },
  overdue:  { label: 'Vencido',               color: '#dc2626', bg: '#fee2e2', Icon: AlertTriangle },
};

function OrderTimeline({ order }) {
  const loanKey = order.loan?.is_overdue ? 'overdue' : order.loan?.status;
  const steps = [
    { key: 'created', label: 'Pedido creado', date: order.created_at, done: true },
    { key: 'approved', label: order.status === 'cancelled' ? 'Cancelado' : 'Aprobado por lab',
      date: order.status === 'cancelled' ? order.cancelled_at : order.approved_at,
      done: order.status !== 'pending', cancelled: order.status === 'cancelled' },
    { key: 'loan', label: 'Material entregado', date: null,
      done: !!order.loan, loanStatus: loanKey },
    { key: 'returned', label: 'Material devuelto', date: null,
      done: order.loan?.status === 'returned' },
  ];

  return (
    <div className="mo-timeline">
      {steps.map((step, i) => (
        <div key={step.key} className={`mo-timeline-step${step.done ? ' done' : ''}${step.cancelled ? ' cancelled' : ''}`}>
          <div className="mo-timeline-dot" />
          {i < steps.length - 1 && <div className="mo-timeline-line" />}
          <div className="mo-timeline-content">
            <span className="mo-timeline-label">{step.label}</span>
            {step.date && (
              <span className="mo-timeline-date">
                {new Date(step.date).toLocaleString('es-MX', {
                  day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
                })}
              </span>
            )}
            {step.loanStatus && !step.cancelled && (() => {
              const lCfg = loanStatusConfig[step.loanStatus];
              if (!lCfg) return null;
              const { Icon: LIcon } = lCfg;
              return (
                <span className="mo-loan-badge" style={{ color: lCfg.color, background: lCfg.bg }}>
                  <LIcon size={11} /> {lCfg.label}
                </span>
              );
            })()}
            {step.key === 'loan' && order.loan?.due_date && order.loan.status !== 'returned' && (
              <span className="mo-timeline-date" style={order.loan.is_overdue ? { color: '#dc2626', fontWeight: 600 } : undefined}>
                Devolver antes de: {formatDateTime(order.loan.due_date)} · {dueLabel(order.loan.due_date, order.loan.status)}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function OrderCard({ order, onCancelled }) {
  const [expanded, setExpanded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cfg = statusConfig[order.status] || statusConfig.pending;
  const { Icon } = cfg;
  const validItems = (order.items || []).filter(i => i.item_id);

  const doCancel = async () => {
    setBusy(true); setError('');
    try {
      await ordersAPI.cancelMine(order.id);
      onCancelled();
    } catch (e) {
      setError(e?.error || 'No se pudo cancelar el pedido.');
    } finally {
      setBusy(false); setConfirming(false);
    }
  };

  return (
    <div className="mo-order-card" style={order.loan?.is_overdue ? { borderColor: '#fca5a5' } : undefined}>
      <div className="mo-order-head" onClick={() => setExpanded(e => !e)}>
        <div className="mo-order-head-left">
          <span className="mo-order-id">Pedido #{order.id}</span>
          <span className="mo-order-date">
            {new Date(order.created_at).toLocaleDateString('es-MX', {
              weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
              hour: '2-digit', minute: '2-digit'
            })}
          </span>
          <span className="mo-order-meta">
            Aula {order.classroom}{order.classroom_description ? ` — ${order.classroom_description}` : ''} &nbsp;·&nbsp; {validItems.length} artículo{validItems.length !== 1 ? 's' : ''}
          </span>
          {order.status === 'cancelled' && order.cancel_reason && (
            <span className="cancel-reason">Motivo: {order.cancel_reason}</span>
          )}
        </div>
        <div className="mo-order-head-right">
          {order.loan?.is_overdue && (
            <span className="mo-order-status" style={{ color: '#dc2626', background: '#fee2e2' }}>
              <AlertTriangle size={13} /> Vencido
            </span>
          )}
          <span className="mo-order-status" style={{ color: cfg.color, background: cfg.bg }}>
            <Icon size={13} />
            {cfg.label}
          </span>
          <button className="mo-expand-btn">
            {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mo-order-body">
          <div className="mo-items-section">
            <h4 className="mo-section-title"><Package size={15} /> Materiales</h4>
            <div className="mo-items-list">
              {validItems.map((item, i) => (
                <div key={i} className="mo-item">
                  <span className="mo-item-name">{item.item_name}</span>
                  <span className="mo-item-qty">×{item.quantity}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mo-timeline-section">
            <h4 className="mo-section-title">Estado del pedido</h4>
            <OrderTimeline order={order} />
          </div>

          {order.observations && (
            <div className="mo-notes">
              <span className="mo-notes-label">Observaciones:</span>
              <span className="mo-notes-text">{order.observations}</span>
            </div>
          )}
          {order.approved_by_name && order.status !== 'cancelled' && (
            <div className="mo-notes">
              <span className="mo-notes-label">Atendido por:</span>
              <span className="mo-notes-text">{order.approved_by_name}</span>
            </div>
          )}

          {order.status === 'pending' && (
            <div className="mo-notes" style={{ justifyContent: 'flex-end', gap: 8 }}>
              {confirming ? (
                <>
                  <span className="mo-notes-text">¿Cancelar este pedido?</span>
                  <button className="btn btn-secondary btn-sm" onClick={() => setConfirming(false)} disabled={busy}>No</button>
                  <button className="btn btn-danger btn-sm" onClick={doCancel} disabled={busy}>
                    {busy ? 'Cancelando…' : 'Sí, cancelar'}
                  </button>
                </>
              ) : (
                <button className="btn btn-secondary btn-sm" onClick={() => setConfirming(true)}>
                  <XCircle size={14} style={{ marginRight: 4, verticalAlign: '-2px' }} /> Cancelar pedido
                </button>
              )}
            </div>
          )}
          {error && <div className="cancel-reason">{error}</div>}
        </div>
      )}
    </div>
  );
}

const RES_STATUS = {
  pending: { label: 'Por confirmar', color: '#d97706', bg: '#fef3c7' },
  confirmed: { label: 'Confirmada', color: '#059669', bg: '#d1fae5' },
  delivered: { label: 'Entregada', color: 'var(--color-primary-dark)', bg: '#dbeafe' },
  rejected: { label: 'Rechazada', color: '#dc2626', bg: '#fee2e2' },
  cancelled: { label: 'Cancelada', color: '#6b7280', bg: '#f3f4f6' },
};

// Reservas para otro día: lo que está por venir, con opción de cancelar
function MyReservations() {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(null);
  const load = useCallback(() => { reservationsAPI.mine().then(setRows).catch(() => {}); }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener('lab:notifications', load);
    return () => window.removeEventListener('lab:notifications', load);
  }, [load]);
  const upcoming = rows.filter(r => new Date(r.ends_at) > new Date() || r.status === 'pending');
  if (!upcoming.length) return null;
  const cancel = async (r) => {
    if (!window.confirm('¿Cancelar esta reserva?')) return;
    setBusy(r.id);
    try { await reservationsAPI.cancelMine(r.id); load(); } catch { /* se queda */ } finally { setBusy(null); }
  };
  return (
    <section className="mo-res">
      <h2 className="mo-res-title"><CalendarClock size={17} /> Mis reservas</h2>
      {upcoming.map(r => {
        const st = RES_STATUS[r.status] || RES_STATUS.pending;
        return (
          <div key={r.id} className="mo-res-card">
            <div className="mo-res-head">
              <strong>{new Date(r.starts_at).toLocaleString('es-MX', { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</strong>
              <span className="mo-res-pill" style={{ color: st.color, background: st.bg }}>{st.label}</span>
            </div>
            <span className="mo-res-items">{r.items.map(i => `${i.quantity} × ${i.name}`).join(' · ')}</span>
            {r.reject_reason && <span className="mo-res-reason">Motivo: {r.reject_reason}</span>}
            {['pending', 'confirmed'].includes(r.status) && (
              <button type="button" className="mo-res-cancel" disabled={busy === r.id} onClick={() => cancel(r)}>Cancelar reserva</button>
            )}
          </div>
        );
      })}
    </section>
  );
}

export default function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  const load = useCallback(() => {
    setLoading(true);
    ordersAPI.getMyOrders()
      .then(setOrders)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);
  // Llegó un aviso (pedido aprobado o rechazado): se actualiza la lista
  useEffect(() => {
    window.addEventListener('lab:notifications', load);
    return () => window.removeEventListener('lab:notifications', load);
  }, [load]);

  const filtered = filter === 'all' ? orders : orders.filter(o => o.status === filter);
  const overdue = orders.filter(o => o.loan?.is_overdue);

  return (
    <div className="mo">
      <div className="mo-header">
        <div>
          <h1 className="mo-title">Mis Pedidos</h1>
          <p className="mo-subtitle">{orders.length} pedido{orders.length !== 1 ? 's' : ''} en total</p>
        </div>
      </div>

      {overdue.length > 0 && (
        <div className="alert-banner alert-banner--danger">
          <span className="alert-banner-content">
            <AlertTriangle size={16} />
            Tienes {pl(overdue.length, 'préstamo', 'préstamos')} con la fecha de devolución vencida. Devuelve el material en el laboratorio; mientras tanto no puedes hacer pedidos nuevos.
          </span>
        </div>
      )}

      <MyReservations />

      <div className="mo-filters">
        {[
          { key: 'all', label: 'Todos', count: orders.length },
          { key: 'pending', label: 'Pendientes', count: orders.filter(o => o.status === 'pending').length },
          { key: 'approved', label: 'Aprobados', count: orders.filter(o => o.status === 'approved').length },
          { key: 'cancelled', label: 'Cancelados', count: orders.filter(o => o.status === 'cancelled').length },
        ].map(tab => (
          <button
            key={tab.key}
            className={`mo-filter-btn${filter === tab.key ? ' active' : ''}`}
            onClick={() => setFilter(tab.key)}
          >
            {tab.label}
            {tab.count > 0 && <span className="mo-filter-count">{tab.count}</span>}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mo-loading"><div className="mo-spinner" /></div>
      ) : filtered.length === 0 ? (
        <div className="mo-empty">
          <ClipboardList size={44} className="mo-empty-icon" />
          <p>{filter === 'all' ? 'No tienes pedidos aún.' : `No tienes pedidos ${filter === 'pending' ? 'pendientes' : filter === 'approved' ? 'aprobados' : 'cancelados'}.`}</p>
        </div>
      ) : (
        <div className="mo-list">
          {filtered.map(order => (
            <OrderCard key={order.id} order={order} onCancelled={load} />
          ))}
        </div>
      )}
    </div>
  );
}
