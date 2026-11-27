// Equipos autorizados del personal: aquí el admin aprueba, nombra o bloquea
// los navegadores desde los que se puede entrar al panel.
import { useState } from 'react';
import { Check, Ban, Edit2, Trash2, MonitorSmartphone, Server, ShieldCheck } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import { devicesAPI } from '../../api/devices';

const STATUS = {
  pending: { badge: 'partial', label: 'Pendiente' },
  approved: { badge: 'available', label: 'Autorizado' },
  revoked: { badge: 'out_of_service', label: 'Bloqueado' },
};

const when = (d) => (d ? new Date(d).toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

export default function DevicesTab({ data, loading, reload }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  const act = async (id, fn) => {
    setBusy(id); setError('');
    try { await fn(); await reload(); } catch (e) { setError(e?.error || 'No se pudo completar.'); }
    finally { setBusy(null); }
  };

  const approve = (d) => act(d.id, () => devicesAPI.approve(d.id));
  const revoke = (d) => {
    if (!window.confirm(`¿Bloquear «${d.name}»? Las sesiones abiertas en ese equipo se cierran de inmediato.`)) return;
    act(d.id, () => devicesAPI.revoke(d.id));
  };
  const rename = (d) => {
    const name = window.prompt('Nombre del equipo (p. ej. "PC del mostrador", "Celular de Juan")', d.name);
    if (name && name.trim() && name.trim() !== d.name) act(d.id, () => devicesAPI.rename(d.id, name.trim()));
  };
  const remove = (d) => {
    if (!window.confirm(`¿Quitar «${d.name}» de la lista? Si vuelve a intentar entrar, quedará pendiente otra vez.`)) return;
    act(d.id, () => devicesAPI.remove(d.id));
  };

  if (loading && !data) return <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>;

  return (
    <div className="devices-tab">
      <div className={`devices-intro${data?.enabled === false ? ' off' : ''}`}>
        <ShieldCheck size={20} />
        <div>
          {data?.enabled === false ? (
            <p><strong>La verificación de equipos está apagada</strong> (<code>STAFF_DEVICES=off</code> en <code>backend/.env</code>): basta la contraseña para entrar al panel desde cualquier equipo.</p>
          ) : (
            <p>Para entrar al panel no basta la contraseña: el equipo debe estar <strong>autorizado</strong>. Cuando alguien del personal entra desde un equipo nuevo, aparece aquí como <em>pendiente</em> y te llega un aviso. Apruébalo solo si sabes de quién es. La computadora del servidor siempre puede entrar.</p>
          )}
          {data?.current === 'local' && <p className="devices-here"><Server size={14} /> Estás en la computadora del servidor.</p>}
        </div>
      </div>

      {error && <div className="login-error" style={{ marginBottom: 12 }}>{error}</div>}

      {!data?.devices?.length ? (
        <p className="devices-empty"><MonitorSmartphone size={26} /><br />Todavía no hay equipos registrados.</p>
      ) : (
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead><tr><th>Equipo</th><th>Estado</th><th>Lo pidió</th><th>Último uso</th><th>Acciones</th></tr></thead>
            <tbody>
              {data.devices.map((d) => (
                <tr key={d.id} className={d.status === 'pending' ? 'devices-row-pending' : ''}>
                  <td>
                    <div className="inv-name">{d.name}{d.current && <span className="devices-current">este equipo</span>}</div>
                    <small className="devices-sub">Registrado {when(d.created_at)}{d.approved_by_name ? ` · aprobó ${d.approved_by_name}` : ''}</small>
                  </td>
                  <td><Badge value={STATUS[d.status]?.badge}>{STATUS[d.status]?.label}</Badge></td>
                  <td>{d.requested_by_name || '—'}</td>
                  <td>
                    {when(d.last_seen_at)}
                    <small className="devices-sub">{[d.last_user_name, d.last_ip && `IP ${d.last_ip}`].filter(Boolean).join(' · ')}</small>
                  </td>
                  <td>
                    <div className="flex-gap">
                      {d.status !== 'approved' && (
                        <button className="inv-action-btn devices-approve" title="Autorizar" disabled={busy === d.id} onClick={() => approve(d)}><Check size={15} /></button>
                      )}
                      <button className="inv-action-btn" title="Cambiar nombre" disabled={busy === d.id} onClick={() => rename(d)}><Edit2 size={15} /></button>
                      {d.status !== 'revoked' && !d.current && (
                        <button className="inv-action-btn inv-action-btn--danger" title={d.status === 'pending' ? 'Rechazar' : 'Bloquear'} disabled={busy === d.id} onClick={() => revoke(d)}><Ban size={15} /></button>
                      )}
                      {!d.current && (
                        <button className="inv-action-btn inv-action-btn--danger" title="Quitar de la lista" disabled={busy === d.id} onClick={() => remove(d)}><Trash2 size={15} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
