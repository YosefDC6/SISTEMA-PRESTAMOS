// Etiquetas con código de barras Code 39 para los artículos del inventario.
// Code 39 lo leen prácticamente todos los lectores USB (funcionan como teclado),
// así que basta con escanear en el buscador de "Nuevo préstamo".

// Cada carácter: 9 elementos alternando barra/espacio (n = angosto, w = ancho).
export const CODE39 = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
  'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw', 'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn',
  'F': 'nnwnwwnnn', 'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
  'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww', 'O': 'wnnnwnnwn',
  'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn', 'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn',
  'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw', 'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn',
  'Z': 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn', '*': 'nwnnwnwnn',
};

/** ¿Se puede codificar este texto en Code 39? */
export function canEncode(text) {
  return [...String(text).toUpperCase()].every((c) => c !== '*' && CODE39[c]);
}

/**
 * Convierte el texto en una lista de barras { x, w } en unidades de módulo.
 * Relación ancho/angosto = 3, separación entre caracteres = 1 módulo.
 */
export function encode39(text) {
  const chars = ['*', ...String(text).toUpperCase(), '*'];
  const bars = [];
  let x = 0;
  for (const ch of chars) {
    const p = CODE39[ch];
    if (!p) throw new Error(`Carácter no válido para Code 39: "${ch}"`);
    for (let i = 0; i < 9; i++) {
      const w = p[i] === 'w' ? 3 : 1;
      if (i % 2 === 0) bars.push({ x, w });
      x += w;
    }
    x += 1; // espacio entre caracteres
  }
  return { bars, width: x - 1 };
}

function drawBarcode(doc, text, x, y, maxWidth, height) {
  const { bars, width } = encode39(text);
  const module = Math.min(0.35, maxWidth / width); // mm por módulo
  const offset = x + (maxWidth - width * module) / 2;
  doc.setFillColor(0, 0, 0);
  for (const b of bars) doc.rect(offset + b.x * module, y, b.w * module, height, 'F');
}

/**
 * Genera un PDF tamaño carta con etiquetas (3 columnas × 10 filas).
 * items: [{ code, name }]. Se puede repetir un artículo para varias etiquetas.
 */
export async function labelsPdf(items, title = 'Laboratorio de Redes') {
  // La librería de PDF se baja solo cuando se usa
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const cols = 3, rows = 10;
  const marginX = 6, marginY = 12;
  const cellW = (215.9 - marginX * 2) / cols;
  const cellH = (279.4 - marginY * 2) / rows;
  const skipped = [];
  let i = 0;

  for (const it of items) {
    if (!canEncode(it.code)) { skipped.push(it.code); continue; }
    if (i > 0 && i % (cols * rows) === 0) doc.addPage();
    const pos = i % (cols * rows);
    const cx = marginX + (pos % cols) * cellW;
    const cy = marginY + Math.floor(pos / cols) * cellH;

    doc.setDrawColor(220, 220, 220);
    doc.rect(cx + 1, cy + 1, cellW - 2, cellH - 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(120, 120, 120);
    doc.text(title, cx + cellW / 2, cy + 4.5, { align: 'center' });
    doc.setFontSize(8);
    doc.setTextColor(30, 30, 30);
    const name = doc.splitTextToSize(it.name || '', cellW - 6)[0] || '';
    doc.text(name, cx + cellW / 2, cy + 8.5, { align: 'center' });
    drawBarcode(doc, it.code, cx + 3, cy + 10, cellW - 6, cellH - 17);
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.text(String(it.code).toUpperCase(), cx + cellW / 2, cy + cellH - 3, { align: 'center' });
    i++;
  }
  return { doc, count: i, skipped };
}
