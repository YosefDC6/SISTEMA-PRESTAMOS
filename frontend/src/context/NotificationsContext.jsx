// Notificaciones del panel del personal (como en Kozmok):
//
// • Campana: avisos guardados por persona (pedido nuevo, préstamo vencido,
//   stock bajo, cuenta por activar…), con contador de no leídos.
// • Puntitos del menú: una sección se marca cuando llegó algo después de la
//   última vez que la abriste. Al abrirla, el punto se quita.
//
// Se revisa cada 30 s (solo con la pestaña a la vista) y al volver a ella.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { notificationsAPI } from '../api/notifications';

const POLL_MS = 30000;
const NotificationsContext = createContext(null);

const seenKey = (userId) => `lab.notif.seen.${userId || ''}`;
const readSeen = (userId) => {
  try { return JSON.parse(localStorage.getItem(seenKey(userId)) || '{}') || {}; } catch { return {}; }
};
const writeSeen = (userId, v) => {
  try { localStorage.setItem(seenKey(userId), JSON.stringify(v)); } catch { /* sin almacenamiento */ }
};

// ¿Hay algo nuevo en la sección desde la última visita? Se compara con lo que
// mandó el propio servidor (no con el reloj de este equipo).
function isNewBadge(b, seen) {
  if (!b || !b.n) return false;
  if (!seen) return true;
  if (b.latest) return new Date(b.latest).getTime() > (seen.latest ? new Date(seen.latest).getTime() : 0);
  return b.n > (seen.n || 0);
}

// api: de dónde salen los avisos (personal por defecto; el portal del alumno
// pasa la suya). withBadges: puntitos del menú (solo el panel del personal).
export function NotificationsProvider({ children, api = notificationsAPI, withBadges = true }) {
  const { user } = useAuth();
  const userId = user?.id;
  const { pathname } = useLocation();

  const [data, setData] = useState(null);       // { unread, items, categories }
  const [badges, setBadges] = useState({});      // { '/orders': { n, latest }, ... }
  const [seen, setSeen] = useState(() => readSeen(userId));
  const [toast, setToast] = useState(null);      // aviso flotante de lo que acaba de llegar
  const lastId = useRef(null);                   // último id visto (para saber qué es nuevo)
  const toastTimer = useRef(null);

  useEffect(() => { setSeen(readSeen(userId)); lastId.current = null; }, [userId]);

  const markSeen = useCallback((path, b) => {
    if (!b) return;
    setSeen((prev) => {
      const cur = prev[path];
      if (cur && cur.latest === (b.latest ?? null) && cur.n === b.n) return prev;
      const next = { ...prev, [path]: { latest: b.latest ?? null, n: b.n } };
      writeSeen(userId, next);
      return next;
    });
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const [list, bdg] = await Promise.all([
      api.list().catch(() => null),
      withBadges ? api.badges().catch(() => null) : null,
    ]);
    if (list) {
      const fresh = lastId.current === null ? []
        : list.items.filter((n) => !n.is_read && n.id > lastId.current);
      lastId.current = Math.max(lastId.current || 0, list.last_id || 0, ...list.items.map((n) => n.id));
      setData(list);
      if (fresh.length) {
        setToast(fresh.length === 1 ? fresh[0] : { title: `${fresh.length} notificaciones nuevas`, body: fresh.slice(0, 3).map((n) => n.title).join(' · ') });
        clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(null), 6000);
        // La pantalla abierta decide si se recarga (p. ej. la lista de pedidos)
        window.dispatchEvent(new CustomEvent('lab:notifications', { detail: { items: fresh } }));
      }
    }
    if (bdg) setBadges(bdg);
  }, [userId, api, withBadges]);

  // Sondeo periódico + al volver a la pestaña
  useEffect(() => {
    if (!userId) return undefined;
    refresh();
    const t = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
    const onVis = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); clearTimeout(toastTimer.current); };
  }, [userId, refresh]);

  // La sección que estás viendo queda como "vista"
  useEffect(() => { if (badges[pathname]) markSeen(pathname, badges[pathname]); }, [pathname, badges, markSeen]);

  const isNew = useCallback((path) => path !== pathname && isNewBadge(badges[path], seen[path]),
    [badges, seen, pathname]);

  const markRead = useCallback(async (ids) => {
    setData((d) => d && ({
      ...d,
      unread: Math.max(0, d.unread - d.items.filter((n) => ids.includes(n.id) && !n.is_read).length),
      items: d.items.map((n) => (ids.includes(n.id) ? { ...n, is_read: true } : n)),
    }));
    await api.read(ids).catch(() => {});
  }, [api]);

  const markAllRead = useCallback(async () => {
    setData((d) => d && ({ ...d, unread: 0, items: d.items.map((n) => ({ ...n, is_read: true })) }));
    await api.readAll().catch(() => {});
  }, [api]);

  const value = useMemo(() => ({
    data, badges, isNew, refresh, markRead, markAllRead,
    anyNew: Object.keys(badges).some((k) => isNew(k)),
    toast, dismissToast: () => setToast(null),
  }), [data, badges, isNew, refresh, markRead, markAllRead, toast]);

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export const useNotifications = () => useContext(NotificationsContext) || {
  data: null, badges: {}, isNew: () => false, refresh: () => {}, markRead: () => {}, markAllRead: () => {},
  anyNew: false, toast: null, dismissToast: () => {},
};
