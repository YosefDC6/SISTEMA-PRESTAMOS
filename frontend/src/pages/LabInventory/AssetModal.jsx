import { useState, useEffect } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { assetsAPI } from '../../api/assets';
import { CONDITIONS } from './conditions';

const empty = {
  code: '', name: '', category_id: '', brand: '', model: '', serial_number: '', inventory_number: '',
  quantity: 1, location: '', condition: 'good', responsible: '', acquired_at: '', observations: '',
};

export default function AssetModal({ open, onClose, onSaved, asset, categories, locations = [] }) {
  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (asset) {
      const f = { ...empty };
      for (const k of Object.keys(empty)) if (asset[k] !== null && asset[k] !== undefined) f[k] = asset[k];
      setForm(f);
    } else {
      setForm(empty);
      assetsAPI.nextCode().then(({ next_code }) => setForm((f) => ({ ...f, code: f.code || next_code }))).catch(() => {});
    }
  }, [open, asset]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e?.preventDefault();
    if (!form.name.trim()) return setError('El nombre es requerido.');
    setLoading(true); setError('');
    try {
      const data = { ...form, category_id: form.category_id || null, quantity: Number(form.quantity) || 0 };
      if (asset) await assetsAPI.update(asset.id, data);
      else await assetsAPI.create(data);
      onSaved();
    } catch (err) {
      setError(err?.error || 'No se pudo guardar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={asset ? 'Editar registro' : 'Nuevo registro del inventario general'}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={submit} loading={loading}>{asset ? 'Guardar cambios' : 'Agregar'}</Button>
      </>}>
      <form onSubmit={submit} className="asset-form">
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Código</label>
            <input className="form-input" value={form.code} onChange={(e) => set('code', e.target.value)} placeholder="LAB-001" maxLength={100} />
          </div>
          <div className="form-group">
            <label className="form-label">Nombre *</label>
            <input className="form-input" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Switch Cisco Catalyst 2960" maxLength={255} required />
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Categoría</label>
            <select className="form-input form-select" value={form.category_id || ''} onChange={(e) => set('category_id', e.target.value)}>
              <option value="">Sin categoría</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Estado</label>
            <select className="form-input form-select" value={form.condition} onChange={(e) => set('condition', e.target.value)}>
              {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Marca</label>
            <input className="form-input" value={form.brand} onChange={(e) => set('brand', e.target.value)} maxLength={100} />
          </div>
          <div className="form-group">
            <label className="form-label">Modelo</label>
            <input className="form-input" value={form.model} onChange={(e) => set('model', e.target.value)} maxLength={100} />
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Número de serie</label>
            <input className="form-input" value={form.serial_number} onChange={(e) => set('serial_number', e.target.value)} maxLength={150} />
          </div>
          <div className="form-group">
            <label className="form-label">No. de inventario (institucional)</label>
            <input className="form-input" value={form.inventory_number} onChange={(e) => set('inventory_number', e.target.value)} maxLength={100} />
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Cantidad</label>
            <input className="form-input" type="number" min="0" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Ubicación</label>
            <input className="form-input" list="asset-locations" value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="Rack 1, Gabinete A…" maxLength={150} />
            <datalist id="asset-locations">{locations.map((l) => <option key={l} value={l} />)}</datalist>
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Responsable / resguardo</label>
            <input className="form-input" value={form.responsible} onChange={(e) => set('responsible', e.target.value)} maxLength={150} />
          </div>
          <div className="form-group">
            <label className="form-label">Fecha de adquisición</label>
            <input className="form-input" type="date" value={form.acquired_at || ''} onChange={(e) => set('acquired_at', e.target.value)} />
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Observaciones</label>
          <textarea className="form-input" rows={3} value={form.observations} onChange={(e) => set('observations', e.target.value)} maxLength={2000} />
        </div>
        {error && <div className="error-text">{error}</div>}
      </form>
    </Modal>
  );
}
