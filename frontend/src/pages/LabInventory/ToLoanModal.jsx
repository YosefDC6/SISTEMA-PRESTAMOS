import { useState, useEffect } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { assetsAPI } from '../../api/assets';

/** Pasa unidades de un registro del inventario general al inventario de préstamos. */
export default function ToLoanModal({ asset, categories = [], onClose, onDone }) {
  const already = asset?.loan_item_code ? (asset.loan_item_qty || 0) : 0;
  const max = Math.max(0, (asset?.quantity || 0) - already);
  const [quantity, setQuantity] = useState(1);
  const [visible, setVisible] = useState(true);
  const [categoryId, setCategoryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => { setQuantity(Math.min(1, max) || 1); setVisible(true); setCategoryId(asset?.category_id ? String(asset.category_id) : ''); setError(''); setResult(null); }, [asset, max]);

  const submit = async () => {
    const q = Number(quantity);
    if (!Number.isInteger(q) || q < 1) return setError('Escribe una cantidad entera de 1 o más.');
    if (q > max) return setError(`Máximo ${max} unidad(es).`);
    if (!already && !categoryId) return setError('Elige la categoría con la que aparecerá en préstamos.');
    setBusy(true); setError('');
    try {
      setResult(await assetsAPI.toLoan(asset.id, { quantity: q, visible_to_students: visible, category_id: categoryId || undefined }));
    } catch (e) {
      setError(e?.error || 'No se pudo habilitar.');
    } finally {
      setBusy(false);
    }
  };

  const close = () => { if (result) onDone?.(); onClose(); };

  return (
    <Modal open={!!asset} onClose={close} size="sm" title="Habilitar para préstamo"
      footer={result
        ? <Button onClick={close}>Listo</Button>
        : <>
            <Button variant="secondary" onClick={close}>Cancelar</Button>
            <Button onClick={submit} loading={busy} disabled={max < 1}>Habilitar</Button>
          </>}>
      {result ? (
        <p className="text-wrap" style={{ margin: 0 }}>{result.message}</p>
      ) : asset && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p className="text-wrap" style={{ margin: 0, fontSize: '0.9rem' }}>
            <strong>{asset.name}</strong> ({asset.code}) · {asset.quantity} en el inventario general
            {already > 0 && <>, {already} ya están en préstamos como <code className="inv-code">{asset.loan_item_code}</code></>}.
          </p>
          {max < 1 ? (
            <div className="error-text">Todas las unidades ya están en el inventario de préstamos. Si hay más, primero aumenta la cantidad en el inventario general.</div>
          ) : (
            <>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Unidades para prestar (máx. {max})</label>
                <input className="form-input" type="number" min="1" max={max} value={quantity} onChange={e => setQuantity(e.target.value)} autoFocus />
              </div>
              {!already && (
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Categoría en préstamos *</label>
                  <select className="form-input form-select" value={categoryId} onChange={e => setCategoryId(e.target.value)}>
                    <option value="">Elige una categoría…</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}
              {!already && (
                <label className="flex-gap" style={{ fontSize: '0.88rem', cursor: 'pointer' }}>
                  <input type="checkbox" className="inv-check" checked={visible} onChange={e => setVisible(e.target.checked)} />
                  Visible para estudiantes en el catálogo
                </label>
              )}
              <span className="form-hint">
                {already
                  ? `Se sumarán al artículo ${asset.loan_item_code}.`
                  : 'Se creará un artículo nuevo en el inventario de préstamos con el nombre y modelo de este registro.'}
                {' '}El inventario general no cambia: las piezas siguen registradas aquí.
              </span>
            </>
          )}
          {error && <div className="error-text">{error}</div>}
        </div>
      )}
    </Modal>
  );
}
