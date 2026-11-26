import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Package, ArrowLeftRight, Wrench, AlertTriangle, Clock, ClipboardList, TrendingDown, UserPlus } from 'lucide-react';
import { inventoryAPI } from '../../api/inventory';
import { useAuth } from '../../context/AuthContext';
import Badge from '../../components/ui/Badge';
import DueDate from '../../components/ui/DueDate';
import ReportsPanel from '../../components/ReportsPanel';
import './Dashboard.css';

function StatCard({ icon: Icon, label, value, color, sub, onClick }) {
  return (
    <div
      className={`stat-card stat-card--${color}`}
      onClick={onClick}
      style={{ cursor: onClick ? 'pointer' : 'default' }}
    >
      <div className="stat-card-icon"><Icon size={22} /></div>
      <div className="stat-card-body">
        <div className="stat-card-value">{value ?? '—'}</div>
        <div className="stat-card-label">{label}</div>
        {sub && <div className="stat-card-sub">{sub}</div>}
      </div>
    </div>
  );
}

const ACTION_LABELS = {
  login: 'Inicio de sesión', create_loan: 'Préstamo registrado', update_loan: 'Préstamo modificado',
  register_return: 'Devolución registrada', create_item: 'Artículo creado', reactivate_item: 'Artículo reactivado',
  update_item: 'Artículo editado', create_user: 'Usuario creado', update_user: 'Usuario editado',
  change_item_status: 'Estado cambiado', delete_item: 'Artículo dado de baja', move_item_units: 'Unidades revisadas',
  approve_order: 'Pedido aprobado', cancel_order: 'Pedido cancelado', student_cancel_order: 'Pedido cancelado por estudiante',
  student_register: 'Registro de estudiante', activate_student: 'Estudiante activado', deactivate_student: 'Estudiante desactivado',
  request_reset_password: 'Solicitud de contraseña', reset_student_password: 'Contraseña de estudiante restablecida',
  export_report: 'Reporte descargado', BACKUP_DB: 'Respaldo generado', update_profile: 'Perfil actualizado',
};

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { isAdmin } = useAuth();

  const load = () => {
    setLoading(true);
    inventoryAPI.dashboard()
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const formatDate = (d) => new Date(d).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });

  if (loading && !data) return (
    <div className="flex-center" style={{ height: '60vh' }}>
      <span className="spinner spinner-lg" />
    </div>
  );

  const stats = data?.stats || {};
  const outUnits = (stats.review_units || 0) + (stats.damaged_units || 0);

  return (
    <div className="animate-fade-in">
      <div className="flex-between" style={{ marginBottom: 28 }}>
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Resumen general del laboratorio</p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={load} disabled={loading}>Actualizar</button>
      </div>

      {stats.overdue_loans > 0 && (
        <div className="alert-banner alert-banner--danger">
          <span className="alert-banner-content">
            <AlertTriangle size={18} />
            <span><strong>{stats.overdue_loans} préstamo(s) vencido(s)</strong> con material sin devolver.</span>
          </span>
          <button className="btn btn-danger btn-sm" onClick={() => navigate('/loans', { state: { filter: 'overdue' } })}>
            Ver vencidos
          </button>
        </div>
      )}

      {isAdmin && stats.pending_resets > 0 && (
        <div className="reset-alert-banner">
          <div className="reset-alert-content">
            <span className="reset-alert-icon-wrap">
              <span className="reset-alert-ping" />
              <AlertTriangle size={18} />
            </span>
            <div>
              <strong>Solicitudes de restablecimiento pendientes:</strong> Hay {stats.pending_resets} estudiante(s) solicitando un cambio de contraseña.
            </div>
          </div>
          <button
            className="btn btn-warning btn-sm"
            onClick={() => navigate('/users', { state: { activeTab: 'students' } })}
          >
            Atender solicitudes
          </button>
        </div>
      )}

      {stats.pending_students > 0 && (
        <div className="alert-banner alert-banner--info">
          <span className="alert-banner-content">
            <UserPlus size={18} />
            <span>{stats.pending_students} cuenta(s) de estudiante esperando activación.</span>
          </span>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/users', { state: { activeTab: 'students' } })}>
            Revisar
          </button>
        </div>
      )}

      {outUnits > 0 && (
        <div className="alert-banner alert-banner--warning">
          <span className="alert-banner-content">
            <Wrench size={18} />
            <span>
              {stats.review_units > 0 && <><strong>{stats.review_units}</strong> unidad(es) por revisar</>}
              {stats.review_units > 0 && stats.damaged_units > 0 && ' y '}
              {stats.damaged_units > 0 && <><strong>{stats.damaged_units}</strong> dañada(s)</>}
              {' '}fuera del stock disponible.
            </span>
          </span>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/inventory', { state: { units: true } })}>Revisar en inventario</button>
        </div>
      )}

      <div className="stats-grid">
        <StatCard icon={Package} label="Disponibles" value={stats.available} color="green" onClick={() => navigate('/inventory', { state: { status: 'available' } })} />
        <StatCard icon={ArrowLeftRight} label="Préstamos abiertos" value={stats.active_loans} color="blue"
          sub={stats.overdue_loans > 0 ? `${stats.overdue_loans} vencido(s)` : undefined}
          onClick={() => navigate('/loans')} />
        <StatCard icon={ClipboardList} label="Pedidos pendientes" value={stats.pending_orders} color="purple" onClick={() => navigate('/orders')} />
        <StatCard icon={Wrench} label="Por revisión" value={stats.review} color="orange" onClick={() => navigate('/inventory', { state: { status: 'review' } })} />
        <StatCard icon={AlertTriangle} label="Fuera de servicio" value={stats.out_of_service} color="red" onClick={() => navigate('/inventory', { state: { status: 'out_of_service' } })} />
      </div>

      <div className="dashboard-grid">
        <div className="dash-card" onClick={() => navigate('/loans')} style={{ cursor: 'pointer' }}>
          <div className="dash-card-header">
            <h2 className="dash-card-title">Préstamos abiertos</h2>
            <Badge value="active">{stats.active_loans || 0}</Badge>
          </div>
          {data?.active_loans?.length === 0
            ? <p className="dash-empty">No hay préstamos abiertos.</p>
            : <div className="dash-list">
                {data?.active_loans?.map(l => (
                  <div key={l.id} className="dash-loan-item" style={l.is_overdue ? { borderLeft: '3px solid var(--color-out-of-service)', paddingLeft: 8 } : undefined}>
                    <div className="dash-loan-student">
                      No. Control: <strong>{l.student_id}</strong>
                      {l.student_name && <span style={{ color: 'var(--color-text-muted)' }}> · {l.student_name}</span>}
                    </div>
                    <div className="dash-loan-meta">
                      <span className="dash-badge-aula">Aula {l.classroom === 'other' ? l.classroom_description : l.classroom}</span>
                      <span>{l.item_count} artículo(s)</span>
                      {l.status === 'partial' && <Badge value="partial" />}
                    </div>
                    <div className="dash-loan-date">
                      {l.due_date
                        ? <DueDate due={l.due_date} status={l.status} overdue={l.is_overdue} />
                        : <><Clock size={12} /> {formatDate(l.created_at)}</>}
                    </div>
                  </div>
                ))}
              </div>
          }
        </div>

        <div className="dash-card" onClick={() => navigate('/inventory')} style={{ cursor: 'pointer' }}>
          <div className="dash-card-header">
            <h2 className="dash-card-title">
              <TrendingDown size={16} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              Stock bajo
            </h2>
            {stats.low_stock > 0 && <Badge value="out_of_service">{stats.low_stock}</Badge>}
          </div>
          {!data?.low_stock_items?.length
            ? <p className="dash-empty">Ningún artículo está por debajo de su stock mínimo.</p>
            : <div className="dash-list">
                {data.low_stock_items.map(i => (
                  <div key={i.id} className="low-stock-row">
                    <span>{i.name} <code style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>{i.code}</code></span>
                    <span><span className="low-stock-qty">{i.available_qty}</span> / mín. {i.min_stock}</span>
                  </div>
                ))}
              </div>
          }
        </div>

        <div className="dash-card" onClick={() => navigate('/inventory', { state: { status: 'available' } })} style={{ cursor: 'pointer' }}>
          <div className="dash-card-header">
            <h2 className="dash-card-title">Artículos disponibles</h2>
          </div>
          {data?.available_items?.length === 0
            ? <p className="dash-empty">No hay artículos disponibles.</p>
            : <div className="dash-list">
                {data?.available_items?.map(i => (
                  <div key={i.id} className="dash-item-row">
                    <div className="dash-item-name">{i.name}</div>
                    <div className="dash-item-meta">
                      <span className="dash-item-cat">{i.category_name}</span>
                      <Badge value="available">{i.available_qty} disponibles</Badge>
                    </div>
                  </div>
                ))}
              </div>
          }
        </div>

        <div className="dash-card">
          <div className="dash-card-header">
            <h2 className="dash-card-title">Reportes</h2>
          </div>
          <ReportsPanel />
        </div>

        {isAdmin && (
          <div className="dash-card dash-card--full">
            <div className="dash-card-header">
              <h2 className="dash-card-title">Actividad reciente</h2>
            </div>
            <div className="dash-activity">
              {data?.recent_activity?.map(a => (
                <div key={a.id} className="dash-activity-row">
                  <div className="dash-activity-dot" />
                  <div className="dash-activity-content">
                    <span className="dash-activity-action">{ACTION_LABELS[a.action] || a.action}</span>
                    <span className="dash-activity-user">{a.user_name || 'Estudiante / sistema'}</span>
                  </div>
                  <div className="dash-activity-time">{formatDate(a.created_at)}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
