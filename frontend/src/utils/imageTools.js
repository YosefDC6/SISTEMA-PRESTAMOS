// Ayudas de imagen para el navegador (canvas).

/** Abre un archivo de imagen respetando la orientación de la cámara y lo reduce a maxSide. */
export async function loadImage(file, maxSide = 2400) {
  if (!file?.type?.startsWith('image/'))
    throw new Error('El archivo no es una imagen. Si es PDF, toma una foto o guárdalo como JPG.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('No se pudo abrir la imagen (formato no soportado, p. ej. HEIC). Usa JPG o PNG.'));
      img.src = URL.createObjectURL(file);
    });
  }
  const w0 = bitmap.width, h0 = bitmap.height;
  const k = Math.min(1, maxSide / Math.max(w0, h0));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w0 * k); canvas.height = Math.round(h0 * k);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

/** Gira un canvas 90° a la derecha. */
export function rotateCanvas(src) {
  const c = document.createElement('canvas');
  c.width = src.height; c.height = src.width;
  const ctx = c.getContext('2d');
  ctx.translate(c.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(src, 0, 0);
  return c;
}

export const canvasData = (canvas) => canvas.getContext('2d', { willReadFrequently: true })
  .getImageData(0, 0, canvas.width, canvas.height);

export function imageDataToCanvas({ width, height, data }) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  c.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return c;
}

/** Recorta (x0,y0,x1,y1 en px) y regresa un canvas de ancho máx. maxW. */
export function cropCanvas(src, box, maxW = 1100, pad = 6) {
  const x0 = Math.max(0, Math.floor(box.x0 - pad)), y0 = Math.max(0, Math.floor(box.y0 - pad));
  const x1 = Math.min(src.width, Math.ceil(box.x1 + pad)), y1 = Math.min(src.height, Math.ceil(box.y1 + pad));
  const w = x1 - x0, h = y1 - y0;
  const k = Math.min(1, maxW / w);
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(src, x0, y0, w, h, 0, 0, c.width, c.height);
  c.offset = { x0, y0, k };
  return c;
}

/** JPEG que no pase de maxBytes (baja calidad/tamaño si hace falta). */
export function toJpeg(canvas, maxBytes = 1_000_000) {
  let c = canvas;
  for (let attempt = 0; attempt < 6; attempt++) {
    for (const q of [0.85, 0.75, 0.65]) {
      const url = c.toDataURL('image/jpeg', q);
      if (url.length * 0.75 <= maxBytes) return url;
    }
    const s = document.createElement('canvas');
    s.width = Math.round(c.width * 0.8); s.height = Math.round(c.height * 0.8);
    s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
    c = s;
  }
  return c.toDataURL('image/jpeg', 0.6);
}
