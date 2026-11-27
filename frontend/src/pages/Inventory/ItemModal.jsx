import { useState, useEffect, useRef } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { inventoryAPI } from '../../api/inventory';
import { ImagePlus, X, AlertTriangle, Info } from 'lucide-react';

const empty = { code: '', name: '', category_id: '', description: '', model: '', image_url: '', total_qty: '', min_stock: 0, observations: '', visible_to_students: true };

export default function ItemModal({ open, onClose, onSaved, item, categories }) {
  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [codeStatus, setCodeStatus] = useState(null); // null | 'checking' | 'ok' | 'taken' | 'inactive'
  const debounceRef = useRef(null);

  // Al abrir el modal: cargar datos o generar código automático
  useEffect(() => {
    if (!open) return;
    setError('');
    setCodeStatus(null);

    if (item) {
      setForm({
        code: item.code, name: item.name, category_id: item.category_id || '',
        description: item.description || '', model: item.model || '', image_url: item.image_url || '',
        total_qty: item.total_qty,
        min_stock: item.min_stock || 0, observations: item.observations || '',
        visible_to_students: item.visible_to_students !== false
      });
    } else {
      setForm(empty);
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
            <span className="form-hint">Así lo verán los alumnos en el catálogo: que sea claro y sin abreviaturas.</span>
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Categoría</label>
          <select className="form-input form-select" value={form.category_id} onChange={e => set('category_id', e.target.value)}>
            <option value="">Sin categoría</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <span className="form-hint">Sirve para filtrar el inventario y para que los alumnos lo encuentren en el catálogo.</span>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Modelo</label>
            <input className="form-input" value={form.model} onChange={e => set('model', e.target.value)} placeholder="Modelo del artículo" />
          </div>
          <div className="form-group">
            <label className="form-label">Descripción</label>
            <input className="form-input" value={form.description} onChange={e => set('description', e.target.value)} placeholder="Ej. Para configurar equipos por consola" />
            <span className="form-hint">La ven los alumnos en el catálogo.</span>
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Piezas para préstamo *</label>
            <input className="form-input" type="number" min={outUnits} max={item?.asset_qty ?? undefined} value={form.total_qty} onChange={e => set('total_qty', e.target.value)} required />
            {item?.asset_code
              ? <span className="form-hint">Viene de <code className="inv-code">{item.asset_code}</code> del inventario general ({item.asset_qty} pieza(s)); aquí no puede haber más que eso.</span>
              : !(item && outUnits > 0) && <span className="form-hint">Las piezas de este artículo que se pueden prestar, contando las que estén prestadas.</span>}
            {item && outUnits > 0 && (
              <span className="form-hint">{outUnits} unidad(es) están prestadas, en revisión o dañadas; el total no puede ser menor.</span>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Stock mínimo</label>
            <input className="form-input" type="number" min="0" value={form.min_stock} onChange={e => set('min_stock', e.target.value)} />
            <span className="form-hint">Cuando las piezas disponibles bajen a este número, sale en "Stock bajo" en Inicio y te llega un aviso. Pon 0 si no quieres aviso.</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0' }}>
          <input
            type="checkbox"
            id="visible_to_students"
            checked={form.visible_to_students}
            onChange={e => set('visible_to_students', e.target.checked)}
            style={{ width: 16, height: 16, cursor: 'pointer' }}
          />
          <label htmlFor="visible_to_students" className="form-label" style={{ margin: 0, cursor: 'pointer', fontWeight: 500 }}>
            Visible para estudiantes (aparece en el catálogo para pedidos)
          </label>
        </div>
        <span className="form-hint" style={{ marginTop: -8 }}>Si lo desmarcas, los alumnos no lo ven ni lo pueden pedir; el personal sí puede prestarlo en ventanilla. Útil para equipo delicado o costoso.</span>
        <div className="form-group">
          <label className="form-label">Observaciones</label>
          <textarea className="form-input" value={form.observations} onChange={e => set('observations', e.target.value)} rows={2} placeholder="Ej. Le falta un tornillo a una pieza" />
          <span className="form-hint">Notas internas: solo las ve el personal.</span>
        </div>
        <div className="form-group">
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
        </div>
        {error && <div className="error-text">{error}</div>}
      </form>
    </Modal>
  );
}
