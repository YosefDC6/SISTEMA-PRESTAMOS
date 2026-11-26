import { useState, useEffect } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { inventoryAPI } from '../../api/inventory';

const DESTINATIONS = {
  review: [
    { value: 'available', label: 'Revisada y funciona → disponible' },
    { value: 'damaged', label: 'Está dañada → mover a dañadas' },
    { value: 'discard', label: 'Dar de baja (se descuenta del total)' },
  ],
  damaged: [
    { value: 'available', label: 'Reparada → disponible' },
    { value: 'review', label: 'Mandar a revisión' },
    { value: 'discard', label: 'Dar de baja (se descuenta del total)' },
  ],
};

/** Revisar unidades en revisión / dañadas de un artículo. */
export default function UnitsModal({ item, onClose, onSaved }) {
  const [from, setFrom] = useState('review');
  const [to, setTo] = useState('available');
  const [qty, setQty] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!item) return;
    const f = item.review_qty > 0 ? 'review' : 'damaged';
    setFrom(f); setTo('available'); setQty(1); setError('');
  }, [item]);

  if (!item) return null;
  const max = from === 'review' ? item.review_qty : item.damaged_qty;

  const save = async () => {
    if (!max) return setError('No hay unidades en ese grupo.');
    setSaving(true); setError('');
    try {
      await inventoryAPI.moveUnits(item.id, { from, to, quantity: qty });
      onSaved();
    } catch (e) {
      setError(e?.error || 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={true} onClose={onClose} title={`Revisar unidades — ${item.name}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        <Button onClick={save} loading={saving} disabled={!max}>Aplicar</Button>
      </>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="units-grid">
          <div className="units-box">
            <div className="units-box-value" style={{ color: 'var(--color-review)' }}>{item.review_qty}</div>
            <div className="units-box-label">En revisión</div>
          </div>
          <div className="units-box">
            <div className="units-box-value" style={{ color: 'var(--color-out-of-service)' }}>{item.damaged_qty}</div>
            <div className="units-box-label">Dañadas</div>
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Unidades a mover</label>
          <select className="form-input form-select" value={from}
            onChange={e => { setFrom(e.target.value); setTo('available'); setQty(1); }}>
            <option value="review" disabled={!item.review_qty}>En revisión ({item.review_qty})</option>
            <option value="damaged" disabled={!item.damaged_qty}>Dañadas ({item.damaged_qty})</option>
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">¿Qué pasó con ellas?</label>
          <select className="form-input form-select" value={to} onChange={e => setTo(e.target.value)}>
            {DESTINATIONS[from].map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Cantidad</label>
          <input type="number" className="form-input" min={1} max={max || 1} value={qty}
            onChange={e => setQty(Math.max(1, Math.min(parseInt(e.target.value) || 1, max || 1)))} />
          <span className="form-hint">Disponibles ahora: {item.available_qty} de {item.total_qty}.</span>
        </div>
        {error && <div className="error-text">{error}</div>}
      </div>
    </Modal>
  );
}
