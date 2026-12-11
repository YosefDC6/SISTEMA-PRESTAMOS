import { useState, useEffect } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { labelsPdf, canEncode } from '../../utils/barcode';

/** Genera un PDF con etiquetas de código de barras para los artículos elegidos. */
export default function LabelsModal({ items, onClose }) {
  const [copies, setCopies] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    // Por defecto: una etiqueta por unidad (máximo 30 por artículo)
    setCopies(Object.fromEntries(items.map(i => [i.id, Math.min(Math.max(i.total_qty || 1, 1), 30)])));
  }, [items]);

  const valid = items.filter(i => canEncode(i.code));
  const invalid = items.filter(i => !canEncode(i.code));
  const total = valid.reduce((a, i) => a + (copies[i.id] || 0), 0);

  const generate = async () => {
    setError('');
    const list = [];
    for (const it of valid) for (let k = 0; k < (copies[it.id] || 0); k++) list.push({ code: it.code, name: it.name });
    if (!list.length) return setError('Indica al menos una etiqueta.');
    try {
      const { doc } = await labelsPdf(list);
      doc.save(`etiquetas_${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch {
      setError('No se pudo generar el PDF. Revisa la conexión con el servidor e inténtalo otra vez.');
    }
  };

  return (
    <Modal open={true} onClose={onClose} title="Imprimir etiquetas con código de barras"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        <Button onClick={generate} disabled={!total}>Generar PDF ({total})</Button>
      </>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p className="form-hint" style={{ margin: 0 }}>
          Hoja carta, 30 etiquetas por página. Pega cada etiqueta en su pieza: al escanearla en "Nuevo préstamo"
          el artículo se agrega solo. Prueba primero una hoja con tu lector.
        </p>
        <div style={{ maxHeight: 320, overflowY: 'auto' }}>
          <table className="inv-table" style={{ fontSize: '0.85rem' }}>
            <thead><tr><th>Código</th><th>Artículo</th><th style={{ width: 110 }}>Etiquetas</th></tr></thead>
            <tbody>
              {valid.map(i => (
                <tr key={i.id}>
                  <td><code className="inv-code">{i.code}</code></td>
                  <td>{i.name}</td>
                  <td>
                    <input type="number" className="form-input cart-qty-input" min={0} max={300}
                      value={copies[i.id] ?? 0}
                      onChange={e => setCopies(c => ({ ...c, [i.id]: Math.max(0, Math.min(parseInt(e.target.value) || 0, 300)) }))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {invalid.length > 0 && (
          <div className="error-text">
            Estos códigos tienen caracteres que no admite el código de barras (solo A-Z, 0-9, guion, punto, espacio, $ / + %):{' '}
            {invalid.map(i => i.code).join(', ')}
          </div>
        )}
        {error && <div className="error-text">{error}</div>}
      </div>
    </Modal>
  );
}
