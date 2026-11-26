// Generación de CSV compatible con Excel (UTF-8 con BOM para acentos).

export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = value instanceof Date ? formatDate(value) : String(value);
  // Evita que Excel interprete el contenido como fórmula
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function formatDate(d, tz = process.env.LAB_TIMEZONE || 'America/Mexico_City') {
  if (!d) return '';
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('es-MX', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' });
}

/**
 * columns: [{ header: 'Título', key: 'campo' | (row) => valor }]
 */
export function toCsv(columns, rows) {
  const head = columns.map((c) => csvCell(c.header)).join(',');
  const body = rows.map((r) =>
    columns.map((c) => csvCell(typeof c.key === 'function' ? c.key(r) : r[c.key])).join(',')
  );
  return '﻿' + [head, ...body].join('\r\n') + '\r\n';
}

export function sendCsv(res, filename, columns, rows) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(toCsv(columns, rows));
}
