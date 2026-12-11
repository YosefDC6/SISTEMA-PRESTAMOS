import { useState, useEffect, useRef } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { inventoryAPI } from '../../api/inventory';
import { ImagePlus, X, AlertTriangle, Info, ChevronDown, HandHelping, Archive } from 'lucide-react';
import { CONDITIONS } from './conditions';

const EXTRA = { brand: '', serial_number: '', inventory_number: '', location: '', responsible: '', acquired_at: '' };
const empty = {
  code: '', name: '', category_id: '', description: '', model: '', image_url: '', total_qty: 1, min_stock: 0,
  observations: '', visible_to_students: true, lendable: true, condition: 'good', ...EXTRA,
};

export default function ItemModal({ open, onClose, onSaved, item, categories }) {
  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [codeStatus, setCodeStatus] = useState(null); // null | 'checking' | 'ok' | 'taken' | 'inactive'
  const [moreOpen, setMoreOpen] = useState(false);
  const debounceRef = useRef(null);

  // Al abrir el modal: cargar datos o generar código automático
  useEffect(() => {
    if (!open) return;
    setError('');
    setCodeStatus(null);

    if (item) {
      const extra = Object.fromEntries(Object.keys(EXTRA).map((k) => [k, item[k] ? String(item[k]).slice(0, k === 'acquired_at' ? 10 : undefined) : '']));
      setForm({
        code: item.code, name: item.name, category_id: item.category_id || '',
        description: item.description || '', model: item.model || '', image_url: item.image_url || '',
        total_qty: item.total_qty,
        min_stock: item.min_stock || 0, observations: item.observations || '',
        visible_to_students: item.visible_to_students !== false,
        lendable: item.lendable !== false,
        condition: item.condition || 'good',
        ...extra,
      });
      setMoreOpen(Object.values(extra).some(Boolean));
    } else {
      setForm(empty);
      setMoreOpen(false);
      inventoryAPI.nextCode()
        .then(({ next_code }) => {
          setForm(f => ({ ...f, code: next_code }));
          setCodeStatus('ok');
        })
        .catch(() => {});
    }
  }, [open, item]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Verificar duplicado del código con debounce
  const handleCodeChange = (v) => {
    set('code', v);
    setCodeStatus('checking');
    clearTimeout(debounceRef.current);
    if (!v.trim()) { setCodeStatus(null); return; }
    debounceRef.current = setTimeout(async () => {
      try {
        const { exists, isInactive } = await inventoryAPI.checkCode(v.trim(), item?.id || null);
        if (exists) {
          setCodeStatus(isInactive ? 'inactive' : 'taken');
        } else {
          setCodeStatus('ok');
        }
      } catch {
        setCodeStatus(null);
      }
    }, 600);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (codeStatus === 'taken') {
      setError(`El código "${form.code}" ya está en uso. Por favor elige otro.`);
      return;
    }
    setLoading(true); setError('');
    try {
      if (item) await inventoryAPI.update(item.id, form);
      else await inventoryAPI.create(form);
      onSaved();
    } catch (e) { setError(e?.error || e?.response?.data?.error || 'Error al guardar.'); }
    finally { setLoading(false); }
  };

  const codeInputStyle = {
    borderColor: codeStatus === 'taken' ? '#ef4444' : codeStatus === 'ok' ? '#22c55e' : codeStatus === 'inactive' ? '#eab308' : undefined,
    boxShadow: codeStatus === 'taken' ? '0 0 0 2px rgba(239,68,68,0.18)' : codeStatus === 'ok' ? '0 0 0 2px rgba(34,197,94,0.15)' : codeStatus === 'inactive' ? '0 0 0 2px rgba(234,179,8,0.18)' : undefined,
    transition: 'border-color 0.2s, box-shadow 0.2s',
  };

  const outUnits = item ? (item.total_qty - item.available_qty) : 0;

  return (
    <Modal open={open} onClose={onClose} title={item ? 'Editar artículo' : 'Nuevo artículo'} size="lg"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button form="item-form" type="submit" loading={loading}>
          {item ? 'Guardar cambios' : 'Crear artículo'}
        </Button>
      </>}>
      <form id="item-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">
              Código *
              {codeStatus === 'checking' && (
                <span style={{ marginLeft: 8, fontSize: 12, color: '#94a3b8' }}>verificando...</span>
              )}
              {codeStatus === 'ok' && (
                <span style={{ marginLeft: 8, fontSize: 12, color: '#22c55e' }}>✓ disponible</span>
              )}
              {codeStatus === 'taken' && (
                <span style={{ marginLeft: 8, fontSize: 12, color: '#ef4444' }}>✗ ya está ocupado</span>
              )}
              {codeStatus === 'inactive' && (
                <span style={{ marginLeft: 8, fontSize: 12, color: '#eab308' }}><AlertTriangle size={12} style={{ verticalAlign: '-2px' }} /> dado de baja (se reactivará)</span>
              )}
            </label>
            <input
              className="form-input"
              style={codeInputStyle}
              value={form.code}
              onChange={e => handleCodeChange(e.target.value)}
              required
              placeholder="Se genera automáticamente (editable)"
            />
            {codeStatus !== 'taken' && codeStatus !== 'inactive' && (
              <span className="form-hint">Es el que va en la etiqueta con código de barras. Puedes dejar el automático o escribir el que ya tenga el artículo; no se puede repetir.</span>
            )}
            {codeStatus === 'taken' && (
              <div style={{ marginTop: 4, fontSize: 12, color: '#ef4444' }}>
                <AlertTriangle size={12} style={{ verticalAlign: '-2px' }} /> El código <strong>"{form.code}"</strong> ya está en uso. Cámbialo para continuar.
              </div>
            )}
            {codeStatus === 'inactive' && (
              <div style={{ marginTop: 4, fontSize: 12, color: '#eab308' }}>
                <Info size={12} style={{ verticalAlign: '-2px' }} /> El código <strong>"{form.code}"</strong> pertenece a un artículo dado de baja. Al guardar, el artículo se reactivará y se actualizarán sus datos con los que introduzcas aquí.
              </div>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Nombre *</label>
            <input className="form-input" value={form.name} onChange={e => set('name', e.target.value)} required placeholder="Ej. Cable de consola RJ45 a DB9" />
            <span className="form-hint">Claro y sin abreviaturas: así aparece en el catálogo y en las solicitudes.</span>
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Categoría</label>
            <select className="form-input form-select" value={form.category_id} onChange={e => set('category_id', e.target.value)}>
              <option value="">Sin categoría</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Cantidad (piezas) *</label>
            <input className="form-input" type="number" min={outUnits} value={form.total_qty} onChange={e => set('total_qty', e.target.value)} required />
            {item && outUnits > 0
              ? <span className="form-hint">{outUnits === 1 ? '1 pieza está prestada, en revisión o dañada' : `${outUnits} piezas están prestadas, en revisión o dañadas`}; no puede ser menos.</span>
              : <span className="form-hint">Todas las que hay en el laboratorio.</span>}
          </div>
        </div>

        <div className="item-lend-choice" role="radiogroup" aria-label="¿Se presta?">
          <button type="button" role="radio" aria-checked={form.lendable}
            className={`item-lend-opt${form.lendable ? ' on' : ''}`} onClick={() => set('lendable', true)}>
            <HandHelping size={20} />
            <span><strong>Se presta</strong><small>Se puede pedir y prestar</small></span>
          </button>
          <button type="button" role="radio" aria-checked={!form.lendable}
            className={`item-lend-opt${!form.lendable ? ' on' : ''}`} onClick={() => set('lendable', false)}>
            <Archive size={20} />
            <span><strong>No se presta</strong><small>Solo queda en el inventario</small></span>
          </button>
        </div>

        {form.lendable && (
          <div className="item-lend-box">
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Descripción para alumnos</label>
                <input className="form-input" value={form.description} onChange={e => set('description', e.target.value)} placeholder="Ej. Para configurar equipos por consola" />
              </div>
              <div className="form-group">
                <label className="form-label">Avisarme cuando queden</label>
                <input className="form-input" type="number" min="0" value={form.min_stock} onChange={e => set('min_stock', e.target.value)} />
                <span className="form-hint">Piezas disponibles. 0 = sin aviso.</span>
              </div>
            </div>
            <label className="item-check">
              <input type="checkbox" checked={!form.visible_to_students} onChange={e => set('visible_to_students', !e.target.checked)} />
              Solo en ventanilla: los alumnos no lo ven en el catálogo (equipo delicado o costoso)
            </label>
          </div>
        )}

        <button type="button" className="item-more-toggle" onClick={() => setMoreOpen(v => !v)} aria-expanded={moreOpen}>
          <ChevronDown size={16} className={moreOpen ? 'open' : ''} />
          Más datos: marca, modelo, serie, ubicación, estado…
        </button>
        {moreOpen && (
          <div className="item-more">
            <div className="grid-3">
              <div className="form-group">
                <label className="form-label">Marca</label>
                <input className="form-input" value={form.brand} onChange={e => set('brand', e.target.value)} placeholder="Cisco" maxLength={100} />
              </div>
              <div className="form-group">
                <label className="form-label">Modelo</label>
                <input className="form-input" value={form.model} onChange={e => set('model', e.target.value)} placeholder="Catalyst 2960" maxLength={100} />
              </div>
              <div className="form-group">
                <label className="form-label">Estado físico</label>
                <select className="form-input form-select" value={form.condition} onChange={e => set('condition', e.target.value)}>
                  {CONDITIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Número de serie</label>
                <input className="form-input" value={form.serial_number} onChange={e => set('serial_number', e.target.value)} maxLength={150} />
              </div>
              <div className="form-group">
                <label className="form-label">No. de inventario</label>
                <input className="form-input" value={form.inventory_number} onChange={e => set('inventory_number', e.target.value)} maxLength={100} />
              </div>
              <div className="form-group">
                <label className="form-label">Ubicación</label>
                <input className="form-input" value={form.location} onChange={e => set('location', e.target.value)} placeholder="Rack 1, gaveta 3…" maxLength={150} />
              </div>
              <div className="form-group">
                <label className="form-label">Responsable / resguardo</label>
                <input className="form-input" value={form.responsible} onChange={e => set('responsible', e.target.value)} maxLength={150} />
              </div>
              <div className="form-group">
                <label className="form-label">Fecha de adquisición</label>
                <input className="form-input" type="date" value={form.acquired_at} onChange={e => set('acquired_at', e.target.value)} />
              </div>
            </div>
            {item?.general_code && <span className="form-hint">Código anterior en el inventario general: <code className="inv-code">{item.general_code}</code></span>}
          </div>
        )}

        <div className="form-group">
          <label className="form-label">Observaciones</label>
          <textarea className="form-input" value={form.observations} onChange={e => set('observations', e.target.value)} rows={2} placeholder="Ej. Le falta un tornillo a una pieza" />
          <span className="form-hint">Notas internas: solo las ve el personal.</span>
        </div>
        {(form.lendable || form.image_url) && <div className="form-group">
          <label className="form-label">Imagen para catálogo <span style={{ fontSize: 11, fontWeight: 400, color: '#94a3b8' }}>(opcional, máx. 500 KB)</span></label>
          {form.image_url ? (
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <img src={form.image_url} alt="preview" style={{ width: 120, height: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid #e2e8f0' }} />
              <button
                type="button"
                onClick={() => set('image_url', '')}
                style={{ position: 'absolute', top: -8, right: -8, background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: 22, height: 22, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
              ><X size={12} /></button>
            </div>
          ) : (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '10px 14px', border: '1.5px dashed #cbd5e1', borderRadius: 10, color: '#64748b', fontSize: 13, width: 'fit-content' }}>
              <ImagePlus size={18} />
              <span>Cargar imagen</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                style={{ display: 'none' }}
                onChange={e => {
                  const file = e.target.files[0];
                  if (!file) return;
                  if (file.size > 500 * 1024) { setError('La imagen es demasiado grande. Máximo 500 KB.'); return; }
                  const reader = new FileReader();
                  reader.onload = ev => set('image_url', ev.target.result);
                  reader.readAsDataURL(file);
                }}
              />
            </label>
          )}
        </div>}
        {error && <div className="error-text">{error}</div>}
      </form>
    </Modal>
  );
}
