import './Badge.css';

const colors = {
  available: 'badge-available',
  loaned: 'badge-loaned',
  review: 'badge-review',
  out_of_service: 'badge-out',
  partial: 'badge-partial',
  returned: 'badge-available',
  active: 'badge-loaned',
  overdue: 'badge-out',
  pending: 'badge-partial',
  inactive: 'badge-out',
  admin: 'badge-admin',
  aux: 'badge-aux',
  functional: 'badge-available',
  damaged: 'badge-out',
  incomplete: 'badge-partial',
  default: 'badge-default',
};

const labels = {
  available: 'Disponible', loaned: 'Prestado', review: 'Por revisión',
  out_of_service: 'Fuera de servicio', partial: 'Parcial', returned: 'Devuelto',
  active: 'Activo', overdue: 'Vencido', pending: 'Pendiente', inactive: 'Inactivo',
  admin: 'Admin', aux: 'Auxiliar',
  functional: 'Funcional', damaged: 'Dañado', incomplete: 'Incompleto',
};

export default function Badge({ value, children, style, className = '' }) {
  const cls = colors[value] || colors.default;
  return <span className={`badge ${cls} ${className}`.trim()} style={style}>{children || labels[value] || value}</span>;
}
