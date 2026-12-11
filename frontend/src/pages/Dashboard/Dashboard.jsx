import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Package, ArrowLeftRight, Wrench, AlertTriangle, ClipboardList, TrendingDown, UserPlus, CalendarClock } from 'lucide-react';
import { inventoryAPI } from '../../api/inventory';
import { useAuth } from '../../context/AuthContext';
import Badge from '../../components/ui/Badge';
import { loanTone } from '../../components/LoanCard';
import { dueLabel } from '../../utils/dates';
import { ACTION_LABELS } from '../../utils/auditLabels';
import './Dashboard.css';

import SectionHelp from '../../components/ui/SectionHelp';
import GuideButton from '../../components/guide/GuideButton';
import { pl } from '../../utils/plural';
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


export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { isAdmin } = useAuth();

  const [updatedAt, setUpdatedAt] = useState(null);

  const load = () => {
    setLoading(true);
    inventoryAPI.dashboard()
      .then((d) => { setData(d); setUpdatedAt(new Date()); })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  // Se actualiza solo cada minuto (solo si la pestaña está a la vista) y al volver a ella
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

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
          <h1 className="page-title">Inicio</h1>
          <p className="page-subtitle">
            Cómo está el laboratorio hoy
            {updatedAt && <> · actualizado {updatedAt.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</>}
          </p>
        </div>
        <div className="flex-gap">
          <GuideButton />
          <button className="btn btn-secondary btn-sm" data-guide="dash-refresh" onClick={load} disabled={loading}>
            {loading ? <span className="spinner" style={{ width: 14, height: 14 }} /> : null} Actualizar
          </button>
        </div>
      </div>
      <SectionHelp section="/" />

      {stats.overdue_loans > 0 && (
        <div className="alert-banner alert-banner--danger">
          <span className="alert-banner-content">
            <AlertTriangle size={18} />
            <span><strong>{pl(stats.overdue_loans, 'préstamo vencido', 'préstamos vencidos')}</strong> con material sin devolver.</span>
          </span>
          <button className="btn btn-danger btn-sm" onClick={() => navigate('/loans', { state: { filter: 'overdue' } })}>
            Ver vencidos
          </button>
        </div>
      )}

      {(stats.reservations_today > 0 || stats.reservations_pending > 0) && (
        <div className="alert-banner alert-banner--info">
          <span className="alert-banner-content">
            <CalendarClock size={18} />
            <span>
              {stats.reservations_today > 0 && <><strong>{pl(stats.reservations_today, 'reserva', 'reservas')} para hoy.</strong> </>}
              {stats.reservations_pending > 0 && <>{pl(stats.reservations_pending, 'reserva espera', 'reservas esperan')} confirmación.</>}
            </span>
          </span>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/reservations')}>Ver reservas</button>
        </div>
      )}

      {isAdmin && (() => {
        // Aviso si hace 3 días o más que no se hace copia de seguridad
        const d = stats.last_backup_at ? Math.floor((Date.now() - new Date(stats.last_backup_at).getTime()) / 86400000) : null;
        if (d !== null && d < 3) return null;
        return (
          <div className="alert-banner alert-banner--warning">
            <span className="alert-banner-content">
              <AlertTriangle size={18} />
              <span>{d === null ? <strong>Aún no hay ninguna copia de seguridad.</strong> : <><strong>Hace {d} días</strong> que no se hace una copia de seguridad.</>}</span>
            </span>
            <button className="btn btn-secondary btn-sm" onClick={() => navigate('/backup')}>Ir a copias</button>
          </div>
        );
      })()}

      {isAdmin && stats.pending_resets > 0 && (
        <div className="reset-alert-banner">
          <div className="reset-alert-content">
            <span className="reset-alert-icon-wrap">
              <span className="reset-alert-ping" />
              <AlertTriangle size={18} />
            </span>
            <div>
              <strong>Solicitudes de restablecimiento pendientes:</strong> Hay {pl(stats.pending_resets, 'estudiante', 'estudiantes')} solicitando un cambio de contraseña.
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
            <span>{pl(stats.pending_students, 'cuenta de estudiante espera', 'cuentas de estudiante esperan')} activación.</span>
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
              {stats.review_units > 0 && <><strong>{stats.review_units}</strong> {stats.review_units === 1 ? 'pieza' : 'piezas'} por revisar</>}
              {stats.review_units > 0 && stats.damaged_units > 0 && ' y '}
              {stats.damaged_units > 0 && <><strong>{stats.damaged_units}</strong> {stats.damaged_units === 1 ? 'dañada' : 'dañadas'}</>}
              {' '}fuera del stock disponible.
            </span>
          </span>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/maintenance')}>Ir a mantenimiento</button>
        </div>
      )}

      <div className="stats-grid">
        <StatCard icon={Package} label="Artículos para prestar" value={stats.available} color="green" onClick={() => navigate('/inventory', { state: { status: 'available' } })} />
        <StatCard icon={ArrowLeftRight} label="Préstamos abiertos" value={stats.active_loans} color="blue"
          sub={stats.overdue_loans > 0 ? pl(stats.overdue_loans, 'vencido', 'vencidos') : undefined}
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
                {data?.active_loans?.map(l => {
                  const tone = loanTone(l);
                  return (
                    <div key={l.id} className={`dash-loan-row dash-loan-row--${tone.key}`}>
                      <span className="dash-loan-led" aria-hidden="true" />
                      <div className="dash-loan-main">
                        <strong>{l.student_name || `No. ${l.student_id}`}</strong>
                        <small>
                          {[l.student_name && l.student_id !== 'S/N' ? `No. ${l.student_id}` : null,
                            l.classroom === 'other' ? l.classroom_description : `Aula ${l.classroom}`,
                            pl(l.item_count, 'artículo', 'artículos')].filter(Boolean).join(' · ')}
                        </small>
                      </div>
                      <span className="dash-loan-due">{dueLabel(l.due_date, l.status)}</span>
                    </div>
                  );
                })}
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
          <div className="dash-reports-link">
            <p>Descarga la lista de préstamos, el material más usado, daños y vencidos para abrirlos en Excel, o genera el <strong>resumen del periodo</strong> con el texto listo para tu reporte bimestral.</p>
            <button className="btn btn-primary" onClick={() => navigate('/reports')}>Ir a Reportes</button>
          </div>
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
