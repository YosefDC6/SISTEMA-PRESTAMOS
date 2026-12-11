import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Bell, ClipboardList, Clock, PackageX, GraduationCap, ShieldAlert, CheckCircle2, XCircle, X } from 'lucide-react';
import { useNotifications } from '../../context/NotificationsContext';
import './NotificationBell.css';
import { pl } from '../../utils/plural';

const ICONS = {
  orders: ClipboardList, overdue: Clock, stock: PackageX, students: GraduationCap, security: ShieldAlert,
  approved: CheckCircle2, rejected: XCircle, // avisos del alumno
};
// Al abrir un aviso, la página llega con el filtro que corresponde
const NAV_STATE = { overdue: { filter: 'overdue' }, stock: { low: true } };

function timeAgo(date) {
  const min = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

export default function NotificationBell({ variant = 'staff' }) {
  const { data, refresh, markRead, markAllRead, toast, dismissToast } = useNotifications();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 360 });
  const btnRef = useRef(null);
  const panelRef = useRef(null);
  const unread = data?.unread || 0;

  const place = () => {
    const b = btnRef.current?.getBoundingClientRect();
    if (!b) return;
    const W = window.innerWidth, H = window.innerHeight;
    const width = Math.min(370, W - 16);
    const aside = btnRef.current.closest('.sidebar')?.getBoundingClientRect();
    if (W > 768 && aside && variant === 'staff') {
      // Escritorio: la campana está abajo en la barra; el panel se abre a su derecha
      setPos({ left: aside.right + 8, bottom: Math.max(8, H - b.bottom), width });
    } else {
      // Móvil: debajo de la barra superior
      setPos({ left: Math.max(8, Math.min(b.right - width, W - width - 8)), top: b.bottom + 8, width });
    }
  };
  useLayoutEffect(() => { if (open) place(); }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    const onResize = () => setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const toggle = (e) => {
    e.stopPropagation();
    setOpen((o) => { if (!o) refresh(); return !o; });
  };

  const openItem = (n) => {
    if (!n.is_read) markRead([n.id]);
    setOpen(false);
    dismissToast();
    if (n.url) navigate(n.url, { state: NAV_STATE[n.category] });
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`notif-bell notif-bell--${variant}${open ? ' open' : ''}`}
        onClick={toggle}
        aria-label={unread ? `Notificaciones: ${unread} sin leer` : 'Notificaciones'}
        aria-expanded={open}
        title={unread ? `${pl(unread, 'notificación', 'notificaciones')} sin leer` : 'Notificaciones'}
      >
        <Bell size={18} />
        {unread > 0 && <span className="notif-bell-count">{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && createPortal(
        <div
          ref={panelRef}
          className={`notif-panel notif-panel--${variant}`}
          role="dialog"
          aria-label="Notificaciones"
          style={pos}
        >
          <div className="notif-panel-head">
            <strong>Notificaciones</strong>
            {unread > 0 && (
              <button type="button" className="notif-link-btn" onClick={markAllRead}>Marcar todas como leídas</button>
            )}
          </div>
          <div className="notif-panel-list">
            {!data ? (
              <p className="notif-empty">Cargando…</p>
            ) : !data.items.length ? (
              <p className="notif-empty"><Bell size={22} /><br />No tienes notificaciones todavía.</p>
            ) : data.items.map((n) => {
              const Icon = ICONS[n.category] || Bell;
              return (
                <button
                  key={n.id}
                  type="button"
                  className={`notif-item${n.is_read ? '' : ' unread'}`}
                  onClick={() => openItem(n)}
                >
                  <span className={`notif-item-icon c-${n.category}`}><Icon size={16} /></span>
                  <span className="notif-item-text">
                    <span className="notif-item-title">{n.title}</span>
                    {n.body && <span className="notif-item-body">{n.body}</span>}
                    <span className="notif-item-meta">
                      {(data.categories || {})[n.category] || ''} · {timeAgo(n.created_at)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )}

      {toast && !open && createPortal(
        <div className={`notif-toast notif-toast--${variant}`} role="status" aria-live="polite">
          <button type="button" className="notif-toast-main" onClick={() => (toast.id ? openItem(toast) : (dismissToast(), setOpen(true)))}>
            <Bell size={16} />
            <span>
              <strong>{toast.title}</strong>
              {toast.body && <small>{toast.body}</small>}
            </span>
          </button>
          <button type="button" className="notif-toast-close" onClick={dismissToast} aria-label="Cerrar aviso"><X size={14} /></button>
        </div>,
        document.body
      )}
    </>
  );
}
