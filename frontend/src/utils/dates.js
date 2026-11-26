// Utilidades de fechas para préstamos (fecha límite / vencidos).

const pad = (n) => String(n).padStart(2, '0');

/** Date → valor para <input type="datetime-local"> en hora local del navegador. */
export function toLocalInput(d) {
  if (!d) return '';
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Valor de <input type="datetime-local"> → ISO (o undefined si está vacío). */
export function fromLocalInput(v) {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** Hoy a las 23:59 (valor sugerido para la fecha límite). */
export function defaultDueInput(daysFromToday = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  d.setHours(23, 59, 0, 0);
  return toLocalInput(d);
}

export function formatDateTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
}

/** Texto corto relativo: "vence en 3 h", "venció hace 2 días". */
export function dueLabel(due, status) {
  if (!due) return 'Sin fecha límite';
  if (status === 'returned') return `Límite: ${formatDateTime(due)}`;
  const diff = new Date(due).getTime() - Date.now();
  const abs = Math.abs(diff);
  const h = Math.round(abs / 3600000);
  const dd = Math.round(abs / 86400000);
  const span = abs < 3600000 ? `${Math.max(1, Math.round(abs / 60000))} min` : h < 48 ? `${h} h` : `${dd} días`;
  return diff >= 0 ? `Vence en ${span}` : `Venció hace ${span}`;
}

/** Valor para <input type="date">: hoy menos N días. */
export function dayInput(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
