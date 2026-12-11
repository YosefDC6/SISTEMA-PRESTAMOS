import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ordersAPI } from '../../api/orders';
import {
  BookOpen, ShoppingCart, ClipboardList, Clock,
  CheckCircle, XCircle, Package, ArrowRight, AlertTriangle, Truck
} from 'lucide-react';
import { formatDateTime, dueLabel } from '../../utils/dates';
import { useMyLoans } from '../../components/StudentDueBanner';
import LoanCard, { LoanCardGrid } from '../../components/LoanCard';
import './StudentDashboard.css';
import { pl } from '../../utils/plural';

const statusConfig = {
  pending:  { label: 'Pendiente',  color: '#f59e0b', bg: '#fef3c7', icon: Clock },
  approved: { label: 'Aprobado',   color: '#10b981', bg: '#d1fae5', icon: CheckCircle },
  cancelled:{ label: 'Cancelado',  color: '#ef4444', bg: '#fee2e2', icon: XCircle },
};

export default function StudentDashboard() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    ordersAPI.getMyOrders()
      .then(setOrders)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const pending = orders.filter(o => o.status === 'pending').length;
  const approved = orders.filter(o => o.status === 'approved').length;
  const recent = orders.slice(0, 5);
  // Material que el estudiante tiene en su poder ahora (de pedidos o de ventanilla)
  const { loans: openLoans } = useMyLoans();

  const formatDate = (d) => d
    ? new Date(d).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—';

  return (
    <div className="sdash animate-in">
      <div className="sdash-greeting">
        <div>
          <h1 className="sdash-greeting-title">
            Hola, {user?.full_name?.split(' ')[0]}
          </h1>
          <p className="sdash-greeting-sub">
            Número de control: <strong>{user?.control_number}</strong>
            {user?.career && <> &nbsp;·&nbsp; {user.career}</>}
            {user?.group_name && <> &nbsp;·&nbsp; Grupo {user.group_name}</>}
          </p>
        </div>
      </div>

      {openLoans.length > 0 && (
        <div className="sdash-section">
          <div className="sdash-section-header">
            <h2 className="sdash-section-title"><Truck size={17} style={{ verticalAlign: '-3px', marginRight: 6 }} />Material en tu poder</h2>
          </div>
          <LoanCardGrid>
            {openLoans.map(l => <LoanCard key={l.id} loan={l} showStudent={false} />)}
          </LoanCardGrid>
        </div>
      )}

      <div className="sdash-stats">
        <div className="sdash-stat-card sdash-stat-blue">
          <div className="sdash-stat-icon"><ClipboardList size={22} /></div>
          <div className="sdash-stat-info">
            <span className="sdash-stat-value">{orders.length}</span>
            <span className="sdash-stat-label">Total pedidos</span>
          </div>
        </div>
        <div className="sdash-stat-card sdash-stat-amber">
          <div className="sdash-stat-icon"><Clock size={22} /></div>
          <div className="sdash-stat-info">
            <span className="sdash-stat-value">{pending}</span>
            <span className="sdash-stat-label">Pendientes</span>
          </div>
        </div>
        <div className="sdash-stat-card sdash-stat-green">
          <div className="sdash-stat-icon"><CheckCircle size={22} /></div>
          <div className="sdash-stat-info">
            <span className="sdash-stat-value">{approved}</span>
            <span className="sdash-stat-label">Aprobados</span>
          </div>
        </div>
      </div>

      <div className="sdash-actions">
        <Link to="/student/catalog" className="sdash-action-card sdash-action-catalog">
          <div className="sdash-action-icon"><BookOpen size={28} /></div>
          <div className="sdash-action-text">
            <span className="sdash-action-title">Ver catálogo</span>
            <span className="sdash-action-desc">Explora los materiales disponibles</span>
          </div>
          <ArrowRight size={18} className="sdash-action-arrow" />
        </Link>
        <Link to="/student/orders/new" className="sdash-action-card sdash-action-order">
          <div className="sdash-action-icon"><ShoppingCart size={28} /></div>
          <div className="sdash-action-text">
            <span className="sdash-action-title">Nuevo pedido</span>
            <span className="sdash-action-desc">Solicita materiales para tu práctica</span>
          </div>
          <ArrowRight size={18} className="sdash-action-arrow" />
        </Link>
      </div>

      <div className="sdash-section">
        <div className="sdash-section-header">
          <h2 className="sdash-section-title">Pedidos recientes</h2>
          <Link to="/student/orders" className="sdash-section-link">Ver todos</Link>
        </div>

        {loading ? (
          <div className="sdash-loading"><div className="sdash-spinner" /></div>
        ) : recent.length === 0 ? (
          <div className="sdash-empty">
            <Package size={40} className="sdash-empty-icon" />
            <p>Aún no tienes pedidos.</p>
            <Link to="/student/orders/new" className="sdash-empty-link">Crear tu primer pedido →</Link>
          </div>
        ) : (
          <div className="sdash-orders-list">
            {recent.map(order => {
              const cfg = statusConfig[order.status] || statusConfig.pending;
              const Icon = cfg.icon;
              return (
                <div key={order.id} className="sdash-order-item">
                  <div className="sdash-order-left">
                    <span className="sdash-order-id">#{order.id}</span>
                    <span className="sdash-order-date">{formatDate(order.created_at)}</span>
                    <span className="sdash-order-classroom">Aula {order.classroom}</span>
                    <span className="sdash-order-items">
                      {pl(order.items?.filter(i => i.item_id).length || 0, 'artículo', 'artículos')}
                    </span>
                  </div>
                  <span
                    className="sdash-order-badge"
                    style={{ color: cfg.color, background: cfg.bg }}
                  >
                    <Icon size={13} />
                    {cfg.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
