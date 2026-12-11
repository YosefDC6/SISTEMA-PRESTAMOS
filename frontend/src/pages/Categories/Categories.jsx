import { useState, useEffect, useCallback } from 'react';
import { Plus, Edit2, Tag } from 'lucide-react';
import { categoriesAPI } from '../../api/categories';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Badge from '../../components/ui/Badge';

import SectionHelp from '../../components/ui/SectionHelp';
import { pl } from '../../utils/plural';
function CategoryModal({ open, onClose, onSaved, category }) {
  const [form, setForm] = useState({ name: '', description: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) { setForm(category ? { name: category.name, description: category.description || '' } : { name: '', description: '' }); setError(''); }
  }, [open, category]);

  const handleSubmit = async (e) => {
    e.preventDefault(); setLoading(true); setError('');
    try {
      if (category) await categoriesAPI.update(category.id, form);
      else await categoriesAPI.create(form);
      onSaved();
    } catch (e) { setError(e?.error || 'Error al guardar.'); }
    finally { setLoading(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={category ? 'Editar categoría' : 'Nueva categoría'}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button form="cat-form" type="submit" loading={loading}>{category ? 'Guardar' : 'Crear'}</Button>
      </>}>
      <form id="cat-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="form-group"><label className="form-label">Nombre *</label>
          <input className="form-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="Ej: Cables de Consola" /></div>
        <div className="form-group"><label className="form-label">Descripción</label>
          <textarea className="form-input" rows={2} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Descripción opcional..." /></div>
        {error && <div className="error-text">{error}</div>}
      </form>
    </Modal>
  );
}

export default function Categories() {
  const [cats, setCats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    categoriesAPI.list(true).then(setCats).catch(console.error).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleToggle = async (cat) => {
    try { await categoriesAPI.toggle(cat.id); load(); }
    catch (e) { alert(e?.error || 'Error'); }
  };

  return (
    <div className="animate-fade-in">
      <div className="flex-between" style={{ marginBottom: 24 }}>
        <div><h1 className="page-title">Categorías</h1>
          <p className="page-subtitle">{pl(cats.length, 'categoría', 'categorías')}</p></div>
        <Button data-guide="cat-new" icon={<Plus size={16} />} onClick={() => { setEditing(null); setModalOpen(true); }}>Nueva categoría</Button>
      </div>
      <SectionHelp section="/categories" />

      {loading ? (
        <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>
      ) : (
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead><tr><th>Nombre</th><th>Descripción</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>
              {cats.map(c => (
                <tr key={c.id}>
                  <td><div className="flex-gap"><Tag size={15} style={{ color: 'var(--color-primary-light)' }} /><strong>{c.name}</strong></div></td>
                  <td><span style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>{c.description || '—'}</span></td>
                  <td><Badge value={c.active ? 'available' : 'out_of_service'}>{c.active ? 'Activa' : 'Inactiva'}</Badge></td>
                  <td>
                    <div className="flex-gap">
                      <button className="inv-action-btn" onClick={() => { setEditing(c); setModalOpen(true); }}><Edit2 size={15} /></button>
                      <button className={`inv-action-btn ${c.active ? 'inv-action-btn--danger' : ''}`} onClick={() => handleToggle(c)}>
                        {c.active ? 'Desactivar' : 'Activar'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CategoryModal open={modalOpen} onClose={() => { setModalOpen(false); setEditing(null); }}
        onSaved={() => { setModalOpen(false); setEditing(null); load(); }} category={editing} />
    </div>
  );
}
