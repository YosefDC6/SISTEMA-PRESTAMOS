import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Lock, ShieldCheck, ExternalLink, AlertTriangle } from 'lucide-react';
import Mascota from '../../components/guide/Mascota';
import { serverAPI } from '../../api/server';
import './SecureConnection.css';

const SYSTEMS = [
  {
    id: 'windows', label: 'Windows',
    steps: [
      'Abre el archivo que se descargó (certificado-laboratorio.crt) y da clic en "Instalar certificado…".',
      'Elige "Usuario actual" y luego "Colocar todos los certificados en el siguiente almacén".',
      'En "Examinar…" elige "Entidades de certificación raíz de confianza". Siguiente → Finalizar.',
      'Windows te mostrará una advertencia de seguridad: comprueba que la huella coincide con la de esta página y da clic en "Sí".',
      'Cierra el navegador por completo y vuelve a abrirlo.',
    ],
    note: 'Chrome y Edge usan el certificado de Windows. En Firefox: Ajustes → Privacidad y seguridad → Certificados → Ver certificados → Autoridades → Importar, y marca "Confiar en esta CA para identificar sitios web".',
  },
  {
    id: 'android', label: 'Android',
    steps: [
      'Descarga el certificado desde este celular.',
      'Abre Ajustes y busca "certificado de CA" (suele estar en Seguridad → Más ajustes → Cifrado y credenciales → Instalar un certificado).',
      'Elige "Certificado de CA", toca "Instalar de todas formas" y selecciona el archivo descargado.',
      'Android pide que el celular tenga bloqueo de pantalla (PIN, patrón o huella) para instalarlo.',
    ],
    note: 'Los nombres del menú cambian según la marca del celular; el buscador de Ajustes lo encuentra con "certificado".',
  },
  {
    id: 'ios', label: 'iPhone / iPad',
    steps: [
      'Abre esta página en Safari y descarga el certificado; toca "Permitir".',
      'Ve a Ajustes → "Perfil descargado" (arriba) → Instalar, y escribe el código del iPhone.',
      'Luego Ajustes → General → Información → Ajustes de confianza de certificados.',
      'Activa el interruptor de "Laboratorio de Redes - Sistema de Prestamos (CA local)".',
    ],
  },
  {
    id: 'mac', label: 'Mac',
    steps: [
      'Abre el archivo descargado: se agrega al llavero "inicio de sesión" en Acceso a Llaveros.',
      'Da doble clic sobre "Laboratorio de Redes - Sistema de Prestamos (CA local)".',
      'En "Confiar", cambia "Al utilizar este certificado" a "Confiar siempre" y cierra la ventana (pide tu contraseña).',
    ],
  },
];

/**
 * /conexion-segura — cómo dejar un equipo del personal listo para https.
 * Pública a propósito: se abre antes de poder iniciar sesión.
 */
export default function SecureConnection() {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [sys, setSys] = useState(() => {
    const ua = navigator.userAgent;
    return /Android/.test(ua) ? 'android' : /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Macintosh/.test(ua) ? 'mac' : 'windows';
  });

  useEffect(() => {
    serverAPI.secure().then(setInfo).catch(() => setError('No se pudo consultar el servidor.'));
  }, []);

  const current = SYSTEMS.find((s) => s.id === sys);
  const isSecure = window.location.protocol === 'https:';

  return (
    <div className="sc-page">
      <div className="sc-card">
        <div className="sc-head">
          <Mascota size={78} pose="saluda" />
          <div>
            <h1>Conexión segura para el personal</h1>
            <p>
              Con https, las contraseñas y los datos viajan cifrados por el Wi-Fi del laboratorio: nadie conectado
              a la misma red puede leerlos. Se prepara <strong>una sola vez por equipo</strong>. Los alumnos no
              necesitan hacer nada.
            </p>
          </div>
        </div>

        {error && <div className="sc-alert"><AlertTriangle size={18} /> {error}</div>}
        {info && !info.active && (
          <div className="sc-alert">
            <AlertTriangle size={18} />
            La conexión segura no está activada en el servidor (revisa HTTPS en backend/.env y la ventana del servidor).
          </div>
        )}

        {isSecure && (
          <div className="sc-ok">
            <ShieldCheck size={20} />
            <div>
              <strong>Este equipo ya está usando la conexión segura.</strong>
              <span> Si el navegador no muestra advertencias, ya no tienes que hacer nada.</span>
            </div>
            <Link className="btn btn-primary btn-sm" to="/login">Ir a iniciar sesión</Link>
          </div>
        )}

        {info?.active && (
          <ol className="sc-steps">
            <li>
              <h2>Descarga el certificado del laboratorio</h2>
              <a className="btn btn-primary" href="/certificado-laboratorio.crt" download>
                <Download size={16} /> Descargar certificado
              </a>
              <p className="sc-small">
                Huella para comprobar que es el correcto (SHA-256):
                <code className="sc-fp">{info.fingerprint}</code>
                Solo sirve para las direcciones del laboratorio (nombres .local e IPs de la red local): no se
                puede usar para espiar otras páginas.
              </p>
            </li>
            <li>
              <h2>Instálalo como certificado de confianza</h2>
              <div className="sc-tabs" role="tablist">
                {SYSTEMS.map((s) => (
                  <button key={s.id} type="button" role="tab" aria-selected={sys === s.id}
                    className={sys === s.id ? 'active' : ''} onClick={() => setSys(s.id)}>{s.label}</button>
                ))}
              </div>
              <ol className="sc-sub">
                {current.steps.map((t) => <li key={t}>{t}</li>)}
              </ol>
              {current.note && <p className="sc-small">{current.note}</p>}
            </li>
            <li>
              <h2>Entra por la dirección segura</h2>
              <a className="btn btn-secondary" href={info.url}>
                <Lock size={16} /> {info.url?.replace(/\/login$/, '')} <ExternalLink size={14} />
              </a>
              <p className="sc-small">
                Guárdala en favoritos. Si el navegador todavía muestra "La conexión no es privada", el certificado no
                quedó instalado como de confianza: repite el paso 2 y reinicia el navegador.
              </p>
            </li>
          </ol>
        )}

        <p className="sc-foot"><Link to="/login">Volver al inicio de sesión</Link></p>
      </div>
    </div>
  );
}
