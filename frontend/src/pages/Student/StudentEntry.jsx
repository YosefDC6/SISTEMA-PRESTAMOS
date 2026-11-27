// Entrada desde el QR pegado en los salones: /student/qr?salon=A
// Recuerda el salón (para el pedido) y manda al formulario de pedido; si no
// hay sesión de estudiante, primero al login (que regresa aquí al entrar).
// El QR no lleva ningún dato secreto: es solo la dirección del portal.
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export const SALONES = ['A', 'B', 'C'];
const KEY = 'lab.salon';

export const readSalon = () => {
  try { const s = sessionStorage.getItem(KEY); return SALONES.includes(s) ? s : ''; } catch { return ''; }
};

export default function StudentEntry() {
  const { user } = useAuth();
  const { search } = useLocation();
  const salon = String(new URLSearchParams(search).get('salon') || '').toUpperCase();
  try {
    if (SALONES.includes(salon)) sessionStorage.setItem(KEY, salon);
  } catch { /* sin almacenamiento */ }
  const target = '/student/orders/new';
  return user
    ? <Navigate to={target} replace />
    : <Navigate to="/student/login" replace state={{ from: target }} />;
}
