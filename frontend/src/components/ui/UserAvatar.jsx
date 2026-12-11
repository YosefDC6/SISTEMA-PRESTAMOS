import { useState } from 'react';
import Modal from './Modal';
import { initialsOf } from '../../utils/session';
import './UserAvatar.css';

/**
 * Foto de perfil (o iniciales si no hay). Con foto, al tocarla se ve en grande.
 */
export default function UserAvatar({ name, src, size = 36, subtitle }) {
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const photo = src && !broken;
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };

  if (!photo) {
    return <span className="uav" style={style} aria-hidden="true">{initialsOf(name || '?')}</span>;
  }
  return (
    <>
      <button type="button" className="uav uav-photo" style={style} onClick={() => setOpen(true)}
        aria-label={`Ver la foto de ${name}`} title="Ver foto">
        <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={name} size="sm">
        <figure className="uav-full">
          <img src={src} alt={`Foto de ${name}`} />
          {subtitle && <figcaption>{subtitle}</figcaption>}
        </figure>
      </Modal>
    </>
  );
}
