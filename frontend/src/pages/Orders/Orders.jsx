import { useState, useEffect, useCallback } from 'react';
import { ordersAPI } from '../../api/orders';
import {
  ClipboardList, Search, CheckCircle, XCircle,
  ChevronDown, ChevronUp, User, MapPin, RefreshCw, AlertTriangle
} from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import DueDate from '../../components/ui/DueDate';
import { defaultDueInput, fromLocalInput, toLocalInput } from '../../utils/dates';
import './Orders.css';

import SectionHelp from '../../components/ui/SectionHelp';
import { pl } from '../../utils/plural';
const STATUS_LABELS = {
  pending:   { label: 'Pendiente', color: 'review' },
  approved:  { label: 'Aprobado',  color: 'available' },
  cancelled: { label: 'Cancelado', color: 'out_of_service' },
};

const QUICK_REASONS = [
  'No hay stock suficiente',
  'El estudiante no se presentó',
  'Material reservado para otra práctica',
  'Pedido duplicado',
];

function ApproveModal({ open, onClose, order, onDone }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [due, setDue] = useState(defaultDueInput(0));

  useEffect(() => { if (open) { setError(''); setDue(defaultDueInput(0)); } }, [open]);

  const handleApprove = async () => {
    const dueIso = fromLocalInput(due);
    if (dueIso && new Date(dueIso) <= new Date()) return setError('La fecha límite debe ser posterior a este momento.');
    setLoading(true); setError('');
    try {
      await ordersAPI.approve(order.id, { due_date: dueIso });
      onDone();
      onClose();
    } catch (e) { setError(e?.error || 'Error al aprobar el pedido.'); }
    finally { setLoading(false); }
  };

  if (!order) return null;
  const validItems = (order.items || []).filter(i => i.item_id);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Aprobar pedido"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={handleApprove} loading={loading}>Aprobar y avisar al alumno</Button>
      </>}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {order.student_overdue_loans > 0 && (
          <div className="alert-banner alert-banner--danger" style={{ marginBottom: 0 }}>
            <span className="alert-banner-content">
              <AlertTriangle size={16} />
              Este estudiante tiene {pl(order.student_overdue_loans, 'préstamo vencido', 'préstamos vencidos')} sin devolver.
            </span>
          </div>
        )}
        <div className="orders-modal-info">
          <div className="orders-modal-student">
            <User size={16} />
            <div>
              <strong>{order.student_name}</strong>
              <span>{order.control_number}</span>
              {order.career && <span>{order.career}</span>}
            </div>
          </div>
          <div className="orders-modal-meta">
            <MapPin size={14} />
            <span>Aula {order.classroom}{order.classroom_description ? ` — ${order.classroom_description}` : ''}</span>
          </div>
        </div>

        <div>
          <p className="orders-modal-label">Material que se le apartará:</p>
          <div className="orders-modal-items">
            {validItems.map((item, i) => (
              <div key={i} className="orders-modal-item">
                <span>{item.item_name}</span>
                <span className="orders-modal-item-qty">×{item.quantity}</span>
              </div>
            ))}
          </div>
        </div>

        {order.observations && (
          <div className="orders-modal-obs">
            <strong>Observaciones del estudiante:</strong> {order.observations}
          </div>
        )}

        <div className="form-group">
          <label className="form-label">Fecha límite de devolución</label>
          <input type="datetime-local" min={toLocalInput(new Date())} className="form-input" value={due} onChange={e => setDue(e.target.value)} />
          <span className="form-hint">Si la dejas vacía, vence hoy a las 23:59.</span>
        </div>

        <div className="orders-modal-warning">
          <AlertTriangle size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
          Al aprobar, el material se aparta (se descuenta del inventario), se crea el préstamo y al alumno le llega un aviso para que pase por él.
        </div>

        {error && <div className="error-text">{error}</div>}
      </div>
    </Modal>
  );
}

function CancelModal({ open, onClose, order, onDone }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => { if (open) { setError(''); setReason(''); } }, [open]);

  const handleCancel = async () => {
    setLoading(true); setError('');
    try {
      await ordersAPI.cancel(order.id, reason.trim() || undefined);
      onDone();
      onClose();
    } catch (e) { setError(e?.error || 'Error al cancelar.'); }
    finally { setLoading(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title="Rechazar / cancelar pedido"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Volver</Button>
        <Button variant="danger" onClick={handleCancel} loading={loading}>Cancelar pedido</Button>
      </>}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p style={{ margin: 0 }}>¿Cancelar el pedido <strong>#{order?.id}</strong> de {order?.student_name}?</p>
        <div className="form-group">
          <label className="form-label">Motivo (el estudiante lo verá en "Mis pedidos")</label>
          <textarea className="form-input" rows={2} value={reason} maxLength={500}
            onChange={e => setReason(e.target.value)} placeholder="Ej: No hay stock suficiente" />
          <div className="flex-gap" style={{ flexWrap: 'wrap', marginTop: 6 }}>
            {QUICK_REASONS.map(r => (
              <button key={r} type="button" className="btn btn-secondary btn-sm" onClick={() => setReason(r)}>{r}</button>
            ))}
          </div>
        </div>
        <p style={{ color: 'var(--color-text-muted)', fontSize: 14, margin: 0 }}>Esta acción no se puede deshacer.</p>
        {error && <div className="error-text">{error}</div>}
      </div>
    </Modal>
  );
}

function OrderRow({ order, onApprove, onCancel }) {
  const [expanded, setExpanded] = useState(false);
  const validItems = (order.items || []).filter(i => i.item_id);
  const statusCfg = STATUS_LABELS[order.status] || STATUS_LABELS.pending;

  const formatDt = (d) => d
    ? new Date(d).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—';

  return (
    <>
      <tr className={`orders-row${expanded ? ' orders-row-expanded' : ''}`}>
        <td>
          <code className="inv-code">#{order.id}</code>
        </td>
        <td>
          <div className="orders-student-cell">
            <span className="orders-student-name">{order.student_name}</span>
            <code className="orders-student-control">{order.control_number}</code>
            {order.career && <span className="orders-student-career">{order.career}</span>}
            {order.student_overdue_loans > 0 && (
              <Badge value="overdue" style={{ marginTop: 4 }}>{pl(order.student_overdue_loans, 'vencido', 'vencidos')}</Badge>
            )}
          </div>
        </td>
        <td>
          <div className="orders-items-summary">
            {validItems.slice(0, 2).map((item, i) => (
              <span key={i} className="orders-item-chip">{item.item_name} ×{item.quantity}</span>
            ))}
            {validItems.length > 2 && (
              <span className="orders-item-chip orders-item-chip-more">+{validItems.length - 2} más</span>
            )}
          </div>
        </td>
        <td>
          <span className="orders-classroom">
            Aula {order.classroom}
            {order.classroom_description && <span className="orders-classroom-desc"> — {order.classroom_description}</span>}
          </span>
        </td>
        <td>
          <span className="orders-date">{formatDt(order.created_at)}</span>
        </td>
        <td>
          <Badge value={statusCfg.color}>{statusCfg.label}</Badge>
          {order.status === 'cancelled' && order.cancelled_by_student && (
            <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: 2 }}>por el estudiante</div>
          )}
        </td>
        <td>
          <div className="flex-gap">
            {order.status === 'pending' && (
              <>
                <button className="inv-action-btn inv-action-btn--success" title="Aprobar pedido" onClick={() => onApprove(order)}>
                  <CheckCircle size={15} />
                </button>
                <button className="inv-action-btn inv-action-btn--danger" title="Cancelar pedido" onClick={() => onCancel(order)}>
                  <XCircle size={15} />
                </button>
              </>
            )}
            <button className="inv-action-btn" title="Ver detalle" onClick={() => setExpanded(e => !e)}>
              {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          </div>
        </td>
      </tr>
      {expanded && (
        <tr className="orders-detail-row">
          <td colSpan={7}>
            <div className="orders-detail">
              <div className="orders-detail-section">
                <strong>Todos los materiales:</strong>
                <div className="orders-detail-items">
                  {validItems.map((item, i) => (
                    <div key={i} className="orders-detail-item">
                      <span>{item.item_name}</span>
                      <span className="orders-detail-item-qty">×{item.quantity}</span>
                    </div>
                  ))}
                </div>
              </div>
              {order.observations && (
                <div className="orders-detail-section">
                  <strong>Observaciones:</strong> <span>{order.observations}</span>
                </div>
              )}
              {order.approved_by_name && (
                <div className="orders-detail-section">
                  <strong>Aprobado por:</strong> <span>{order.approved_by_name}</span>
                  {order.approved_at && <span> — {formatDt(order.approved_at)}</span>}
                </div>
              )}
              {order.loan && (
                <div className="orders-detail-section">
                  <strong>Préstamo #{order.loan.id}:</strong>{' '}
                  {order.loan.is_overdue ? <Badge value="overdue" /> : <Badge value={order.loan.status} />}
                  <div style={{ marginTop: 4 }}><DueDate due={order.loan.due_date} status={order.loan.status} overdue={order.loan.is_overdue} /></div>
                </div>
              )}
              {order.status === 'cancelled' && (
                <div className="orders-detail-section">
                  <strong>Cancelado{order.cancelled_by_student ? ' por el estudiante' : order.cancelled_by_name ? ` por ${order.cancelled_by_name}` : ''}:</strong>{' '}
                  <span>{order.cancel_reason || 'Sin motivo registrado'}</span>
                  {order.cancelled_at && <span> — {formatDt(order.cancelled_at)}</span>}
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [approveOrder, setApproveOrder] = useState(null);
  const [cancelOrder, setCancelOrder] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    ordersAPI.list({ status: statusFilter || undefined, search: search || undefined })
      .then(setOrders)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [statusFilter, search]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  // Llegó un aviso de pedido (nuevo o cancelado): se recarga la lista
  useEffect(() => {
    const onNotif = (e) => { if (e.detail?.items?.some((n) => n.category === 'orders')) load(); };
    window.addEventListener('lab:notifications', onNotif);
    return () => window.removeEventListener('lab:notifications', onNotif);
  }, [load]);

  // Actualización automática de pedidos pendientes cada 30 s
  useEffect(() => {
    if (statusFilter !== 'pending') return;
    const t = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => clearInterval(t);
  }, [statusFilter, load]);

  const pendingCount = orders.filter(o => o.status === 'pending').length;

  return (
    <div className="animate-fade-in">
      <div className="flex-between" style={{ marginBottom: 24 }}>
        <div>
          <h1 className="page-title">
            Pedidos de Estudiantes
            {pendingCount > 0 && statusFilter === 'pending' && (
              <span className="orders-pending-badge">{pendingCount} pendiente{pendingCount !== 1 ? 's' : ''}</span>
            )}
          </h1>
          <p className="page-subtitle">Gestiona los pedidos de material de los estudiantes</p>
        </div>
        <button className="inv-action-btn" title="Actualizar" onClick={load} style={{ padding: '8px 14px' }}>
          <RefreshCw size={16} />
        </button>
      </div>
      <SectionHelp section="/orders" />

      <div className="orders-filters">
        <div className="orders-search-wrap">
          <Search size={16} className="orders-search-icon" />
          <input
            className="form-input orders-search-input"
            placeholder="Buscar por nombre o número de control..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div className="orders-status-tabs">
          {[
            { value: 'pending', label: 'Pendientes' },
            { value: 'approved', label: 'Aprobados' },
            { value: 'cancelled', label: 'Cancelados' },
            { value: '', label: 'Todos' },
          ].map(tab => (
            <button
              key={tab.value}
              className={`orders-tab${statusFilter === tab.value ? ' active' : ''}`}
              onClick={() => setStatusFilter(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading && orders.length === 0 ? (
        <div className="flex-center" style={{ padding: 60 }}>
          <span className="spinner spinner-lg" />
        </div>
      ) : orders.length === 0 ? (
        <div className="flex-center" style={{ padding: 60, flexDirection: 'column', gap: 12, color: 'var(--color-text-muted)' }}>
          <ClipboardList size={40} style={{ opacity: 0.4 }} />
          <p>No hay pedidos para mostrar.</p>
        </div>
      ) : (
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Estudiante</th>
                <th>Materiales</th>
                <th>Aula</th>
                <th>Fecha/Hora</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {orders.map(order => (
                <OrderRow
                  key={order.id}
                  order={order}
                  onApprove={setApproveOrder}
                  onCancel={setCancelOrder}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {approveOrder && (
        <ApproveModal open={true} onClose={() => setApproveOrder(null)} order={approveOrder} onDone={load} />
      )}
      {cancelOrder && (
        <CancelModal open={true} onClose={() => setCancelOrder(null)} order={cancelOrder} onDone={load} />
      )}
    </div>
  );
}
