// PDF del reporte del periodo (bimestral): portada con cifras, texto redactado
// y tablas de detalle. La librería de PDF se baja solo al usarse.
const WINE = [92, 20, 39];
const GOLD = [168, 116, 15];
const INK = [33, 27, 29];
const MUTED = [110, 100, 104];

const DAYS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const CONDITION = { damaged: 'Dañada', incomplete: 'Incompleta' };
const fmtDay = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const fmtDate = (d) => new Date(d).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '—');

/**
 * data: respuesta de /reports/period · text: texto redactado · who: quien lo genera
 */
export async function periodPdf(data, text, who) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const M = 16;
  const range = data.from && data.to ? `Del ${fmtDay(data.from)} al ${fmtDay(data.to)}` : 'Todo el historial';

  // ── Encabezado ──
  doc.setFillColor(...WINE); doc.rect(0, 0, W, 30, 'F');
  doc.setFillColor(...GOLD); doc.rect(0, 30, W, 1.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
  doc.text('Laboratorio de Redes', M, 13);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11);
  doc.text('Reporte de préstamos e inventario', M, 20);
  doc.text(range, M, 26);
  doc.setFontSize(8.5);
  doc.text(`Generado el ${fmtDate(new Date())}${who ? ` · ${who}` : ''}`, W - M, 26, { align: 'right' });

  // ── Cifras principales ──
  const p = data.punctuality;
  const kpis = [
    [data.loans.loans, 'préstamos'],
    [data.loans.units, 'piezas prestadas'],
    [data.loans.students, 'estudiantes'],
    [pct(p.on_time, p.on_time + p.late), 'devueltos a tiempo'],
    [p.overdue_now, 'vencidos sin devolver'],
    [data.returns.damaged + data.returns.incomplete, 'dañadas o incompletas'],
  ];
  let y = 40;
  const boxW = (W - 2 * M - 5 * 3) / 6;
  kpis.forEach(([v, l], k) => {
    const x = M + k * (boxW + 3);
    doc.setDrawColor(225, 218, 220); doc.setFillColor(250, 247, 247);
    doc.roundedRect(x, y, boxW, 19, 2, 2, 'FD');
    doc.setTextColor(...WINE); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
    doc.text(String(v), x + boxW / 2, y + 9, { align: 'center' });
    doc.setTextColor(...MUTED); doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
    doc.text(doc.splitTextToSize(l, boxW - 2), x + boxW / 2, y + 14, { align: 'center' });
  });
  y += 28;

  // ── Texto ──
  const h2 = (t) => {
    if (y > 245) { doc.addPage(); y = 20; }
    doc.setTextColor(...WINE); doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5);
    doc.text(t, M, y); y += 2;
    doc.setDrawColor(...GOLD); doc.setLineWidth(0.4); doc.line(M, y, W - M, y); y += 5;
  };
  h2('Resumen');
  doc.setTextColor(...INK); doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  for (const para of text.split('\n\n')) {
    const lines = doc.splitTextToSize(para, W - 2 * M);
    if (y + lines.length * 4.6 > 265) { doc.addPage(); y = 20; }
    doc.text(lines, M, y, { lineHeightFactor: 1.35 });
    y += lines.length * 4.6 + 3;
  }

  const table = (title, head, body, opts = {}) => {
    if (!body.length) return;
    h2(title);
    autoTable(doc, {
      startY: y, head: [head], body, margin: { left: M, right: M },
      styles: { fontSize: 8.8, cellPadding: 1.8, textColor: INK, lineColor: [230, 224, 226], lineWidth: 0.1 },
      headStyles: { fillColor: WINE, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 247, 247] },
      ...opts,
    });
    y = doc.lastAutoTable.finalY + 9;
  };

  table('Artículos más prestados', ['Artículo', 'Código', 'Veces', 'Piezas'],
    data.top_items.map((i) => [i.name, i.code, i.times, i.units]),
    { columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' } } });

  const o = data.orders;
  table('Préstamos y pedidos', ['Concepto', 'Cantidad'], [
    ['Préstamos desde pedidos del portal', data.loans.from_orders],
    ['Devueltos a tiempo', p.on_time], ['Devueltos con retraso', p.late],
    ['Vencidos sin devolver al cierre', p.overdue_now], ['Abiertos dentro de su plazo', p.open],
    ['Pedidos recibidos por el portal', o.total], ['Pedidos aprobados', o.approved], ['Pedidos rechazados', o.rejected],
    ['Cancelados por el estudiante', o.cancelled_by_student],
    ...(data.reservations?.total ? [['Reservas para otro día', data.reservations.total], ['Reservas entregadas', data.reservations.delivered]] : []),
    ['Estudiantes registrados en el periodo', data.new_students],
  ], { columnStyles: { 1: { halign: 'right', cellWidth: 30 } } });

  table('Préstamos por día de la semana', ['Día', 'Préstamos'],
    DAYS.slice(1).map((name, k) => [name, data.weekdays.find((w) => w.dow === k + 1)?.loans || 0]).filter((r, k) => k < 5 || r[1] > 0),
    { columnStyles: { 1: { halign: 'right', cellWidth: 30 } } });

  table('Daños y faltantes en devoluciones', ['Fecha', 'Artículo', 'Piezas', 'Estado', 'Alumno', 'Nota'],
    (data.damages || []).map((d) => [fmtDate(d.created_at), d.name, d.quantity, CONDITION[d.condition] || d.condition, d.student_name || d.control_number || '—', d.notes || '']),
    { columnStyles: { 2: { halign: 'right' }, 5: { cellWidth: 45 } } });

  const m = data.maintenance;
  if (m && (m.opened.units || m.repaired || m.discarded || m.open_now.units)) {
    table('Mantenimiento', ['Concepto', 'Piezas'], [
      ['Piezas que entraron a revisión o dañadas', m.opened.units],
      ['Reparadas', m.repaired], ['Dadas de baja', m.discarded],
      ['Pendientes hoy', m.open_now.units],
    ], { columnStyles: { 1: { halign: 'right', cellWidth: 30 } } });
  }

  const c = data.last_count;
  if (c) {
    table(`Conteo físico del ${fmtDate(c.closed_at)}${c.category ? ` (${c.category})` : ''}`, ['Concepto', 'Cantidad'], [
      ['Artículos contados', c.lines], ['Artículos con faltantes', c.missing_items],
      ['Piezas faltantes', c.missing_units], ['Piezas de más', c.extra_units],
    ], { columnStyles: { 1: { halign: 'right', cellWidth: 30 } } });
    if (c.missing.length) {
      table('Lo que faltó en el conteo', ['Artículo', 'Faltan'], c.missing.map((x) => [x.name, -x.diff]),
        { columnStyles: { 1: { halign: 'right', cellWidth: 30 } } });
    }
  }

  // ── Pie de página ──
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text(`Sistema de Préstamos · Laboratorio de Redes · ${range}`, M, 272);
    doc.text(`Página ${i} de ${pages}`, W - M, 272, { align: 'right' });
  }
  return doc;
}
