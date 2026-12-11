// Carrito del alumno: se guarda en el navegador (por alumno) para que no se
// pierda al moverse entre Catálogo, Inicio y Nuevo pedido, ni al recargar.
// Se vacía al enviar el pedido.
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

const EVENT = 'lab-cart-change';
const keyFor = (u) => `lab.cart.${u?.id || u?.control_number || 'anon'}`;
const read = (k) => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || '[]');
    return Array.isArray(v) ? v.filter((c) => c && c.item_id && c.quantity > 0) : [];
  } catch { return []; }
};

/** [{ item_id, item_name, quantity, available }] */
export function useStudentCart() {
  const { studentUser } = useAuth();
  const k = keyFor(studentUser);
  const [cart, setState] = useState(() => read(k));

  useEffect(() => {
    setState(read(k));
    const sync = (e) => { if (!e.key || e.key === k) setState(read(k)); };
    window.addEventListener('storage', sync);   // otra pestaña
    window.addEventListener(EVENT, sync);       // otra parte de esta página
    return () => { window.removeEventListener('storage', sync); window.removeEventListener(EVENT, sync); };
  }, [k]);

  const setCart = useCallback((update) => {
    const next = typeof update === 'function' ? update(read(k)) : update;
    try { localStorage.setItem(k, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
    setState(next);
    window.dispatchEvent(new Event(EVENT));
  }, [k]);

  return [cart, setCart];
}

export const cartCount = (cart) => cart.reduce((a, c) => a + (c.quantity || 0), 0);
