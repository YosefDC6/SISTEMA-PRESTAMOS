// Manual para las nuevas generaciones del servicio social.
//
// Lo de "Cada sección" sale de utils/sectionHelp.js y del menú (navGroups), así
// que se mantiene al día solo: si cambia una pantalla, se actualiza su ayuda allá.
// Lo demás (arranque, turno, fin de semestre, problemas) está escrito aquí.
import { Link } from 'react-router-dom';
import { Printer, Power, Clock3, LayoutList, CalendarCheck, LifeBuoy, RefreshCw, UserPlus, ShieldCheck } from 'lucide-react';
import { navGroups } from '../../components/layout/navGroups';
import { helpFor } from '../../utils/sectionHelp';
import { useFeatures } from '../../utils/features';
import { useAuth } from '../../context/AuthContext';
import './Manual.css';

const CHAPTERS = [
  { id: 'primer-dia', label: 'Tu primer día', icon: UserPlus },
  { id: 'encender', label: 'Encender y apagar', icon: Power },
  { id: 'turno', label: 'Tu turno', icon: Clock3 },
  { id: 'secciones', label: 'Cada sección', icon: LayoutList },
  { id: 'semestre', label: 'Fin de semestre', icon: CalendarCheck },
  { id: 'problemas', label: 'Si algo falla', icon: LifeBuoy },
  { id: 'actualizar', label: 'Actualizar el sistema', icon: RefreshCw },
];

function Chapter({ id, icon: Icon, title, children }) {
  return (
    <section id={id} className="man-chapter">
      <h2 className="man-h2"><Icon size={20} /> {title}</h2>
      {children}
    </section>
  );
}

const Cmd = ({ children }) => <code className="man-cmd">{children}</code>;

export default function Manual() {
  const { isAdmin } = useAuth();
  const { scanner } = useFeatures();

  return (
    <div className="manual-page animate-fade-in">
      <header className="man-head">
        <div>
          <h1 className="page-title">Manual del laboratorio</h1>
          <p className="page-subtitle">Lo que necesita saber quien entra al servicio social para usar y cuidar el sistema.</p>
        </div>
        <button className="btn btn-secondary man-noprint" onClick={() => window.print()}>
          <Printer size={16} /> Imprimir o guardar PDF
        </button>
      </header>

      <nav className="man-toc" aria-label="Contenido">
        {CHAPTERS.map(({ id, label, icon: Icon }) => (
          <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }}>
            <Icon size={15} /> {label}
          </a>
        ))}
      </nav>

      <Chapter id="primer-dia" icon={UserPlus} title="Tu primer día">
        <p>
          El sistema lleva el control de todo lo que el laboratorio presta: qué hay, quién se llevó qué y cuándo lo
          tiene que devolver. Los alumnos piden material desde su celular (con el QR del salón) y el personal lo
          aprueba, lo entrega y registra la devolución.
        </p>
        <div className="man-two">
          <div className="man-box">
            <h3>Auxiliar</h3>
            <p>Atiende el día a día: pedidos, préstamos, devoluciones, solicitudes en papel, inventario y conteos.</p>
          </div>
          <div className="man-box">
            <h3>Administrador</h3>
            <p>Además crea cuentas, aprueba equipos, ajusta el inventario después de un conteo, revisa el historial y las copias de seguridad.</p>
          </div>
        </div>
        <ol className="man-steps">
          <li>Pide a un administrador que te cree tu cuenta (Usuarios → Administradores y Auxiliares).</li>
          <li>Entra desde la computadora del laboratorio o desde tu celular en <Cmd>http://prestamos.local</Cmd> (o la IP del servidor). Si tu equipo no está aprobado, el sistema te lo dice y un administrador lo aprueba en Usuarios → Equipos del personal.</li>
          <li>La primera vez cambia tu contraseña (tu nombre, abajo a la izquierda → Perfil).</li>
          <li>Recorre cada sección: todas tienen un botón <strong>¿Cómo se usa?</strong> arriba con los pasos.</li>
        </ol>
        <p className="man-note"><ShieldCheck size={16} /> Tu cuenta es tuya: todo lo que haces queda en el historial con tu nombre. No la prestes ni la dejes abierta en una computadora compartida.</p>
      </Chapter>

      <Chapter id="encender" icon={Power} title="Encender y apagar el sistema">
        <p>El sistema vive en la computadora servidor del laboratorio. La base de datos (PostgreSQL) se enciende sola con Windows; la página hay que arrancarla.</p>
        <ol className="man-steps">
          <li>Enciende el servidor y espera a que cargue Windows.</li>
          <li>Abre <Cmd>iniciar-sistema.bat</Cmd> con doble clic (en la carpeta del proyecto). También sirve escribir <Cmd>npm start</Cmd> en una terminal ahí mismo. Si ya se activó el arranque automático, se abre solo al iniciar sesión.</li>
          <li>Espera a que diga <em>Servidor corriendo</em> y muestre las direcciones. <strong>Deja esa ventana abierta</strong>: si la cierras, el sistema se apaga.</li>
          <li>Para apagarlo: en esa ventana presiona <Cmd>Ctrl + C</Cmd> (y <Cmd>S</Cmd> si pregunta). Después ya puedes apagar el servidor.</li>
        </ol>
        <p>Los alumnos entran con el QR pegado en los salones. Desde otros equipos se entra con <Cmd>http://prestamos.local</Cmd> o con la IP que aparece en la ventana.</p>
        <p className="man-note">Cada día el sistema guarda solo una copia de seguridad en la carpeta <Cmd>backend/respaldos</Cmd>. Si el servidor estuvo apagado, la hace al encenderlo.</p>
      </Chapter>

      <Chapter id="turno" icon={Clock3} title="Tu turno">
        <div className="man-three">
          <div className="man-box">
            <h3>Al llegar</h3>
            <ul>
              <li>Abre <Link to="/">Inicio</Link>: revisa si hay préstamos vencidos o pedidos esperando.</li>
              <li>Aprueba o rechaza los <Link to="/orders">pedidos</Link> pendientes.</li>
              <li>Si hay hojas de papel del turno anterior, captúralas en <Link to="/paper">Solicitudes en papel</Link>.</li>
              <li>Revisa en <Link to="/reservations">Reservas</Link> si hay material apartado para hoy y confirma las que pidieron los alumnos.</li>
            </ul>
          </div>
          <div className="man-box">
            <h3>Durante el turno</h3>
            <ul>
              <li>Entrega el material de los pedidos aprobados.</li>
              <li>Si alguien viene sin pedido: <Link to="/loans">Préstamos</Link> → Nuevo préstamo. Busca el material y escribe su número de control.</li>
              <li>Cuando regresen material: <Link to="/returns">Devoluciones</Link>: busca al alumno y abre su préstamo. Revisa que venga completa y en buen estado; si no, márcala como dañada o para revisión.</li>
              <li>A la hora de una reserva, entrégala desde Reservas.</li>
            </ul>
          </div>
          <div className="man-box">
            <h3>Antes de irte</h3>
            <ul>
              <li>Revisa qué vence hoy y quién no ha devuelto.</li>
              <li>Deja el material en su lugar. Lo que quedó en revisión o dañado ya aparece en <Link to="/maintenance">Mantenimiento</Link>; apunta en la nota qué le pasa.</li>
              <li>Cierra tu sesión si usaste una computadora compartida.</li>
            </ul>
          </div>
        </div>
      </Chapter>

      <Chapter id="secciones" icon={LayoutList} title="Cada sección">
        <p>Lo mismo que aparece en el botón <strong>¿Cómo se usa?</strong> de cada pantalla, junto en un solo lugar.</p>
        {navGroups.map((g) => (
          <div key={g.title || 'inicio'} className="man-group">
            {g.title && <h3 className="man-group-title">{g.title}</h3>}
            {g.items.map(({ to, icon: Icon, label, adminOnly }) => {
              const h = helpFor(to, scanner);
              if (!h || to === '/manual') return null;
              return (
                <article key={to} className="man-section">
                  <h4>
                    <Icon size={17} /> <Link to={to}>{label}</Link>
                    {adminOnly && <span className="man-tag">Solo administrador</span>}
                  </h4>
                  <p>{h.what}</p>
                  {h.steps?.length > 0 && <ol>{h.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}
                  {h.tips?.length > 0 && <ul className="man-tips">{h.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>}
                </article>
              );
            })}
          </div>
        ))}
      </Chapter>

      <Chapter id="semestre" icon={CalendarCheck} title="Fin de semestre (o cambio de generación)">
        <ol className="man-steps">
          <li>Haz un <Link to="/counts">conteo físico</Link> de todo el inventario. Revisa lo que falta antes de ajustar el sistema.</li>
          <li>En <Link to="/reports">Reportes</Link> → Resumen del periodo, descarga el <strong>PDF</strong> para tu reporte bimestral o final. En <Link to="/usage">Uso</Link> ves qué se presta más y a qué horas.</li>
          <li>Revisa <Link to="/maintenance">Mantenimiento</Link>: lo que no tiene arreglo, que un administrador lo dé de baja.</li>
          <li>Pide a los alumnos con préstamos vencidos que devuelvan el material (Préstamos → filtro Vencidos).</li>
          {isAdmin ? (
            <>
              <li>Crea las cuentas de quienes entran y <strong>desactiva</strong> las de quienes se van (Usuarios). No compartan cuentas entre generaciones.</li>
              <li>Quita los equipos del personal que ya no se usan (Usuarios → Equipos del personal).</li>
              <li>Revisa en <Link to="/backup">Copia de seguridad</Link> que las copias automáticas se estén haciendo y guarda una en una USB.</li>
            </>
          ) : (
            <li>Avisa a un administrador para que cree las cuentas nuevas y desactive las de quienes se van.</li>
          )}
          <li>Entrega a la siguiente generación este manual impreso y la contraseña del servidor (en persona, no por mensaje).</li>
        </ol>
      </Chapter>

      <Chapter id="problemas" icon={LifeBuoy} title="Si algo falla">
        <dl className="man-faq">
          <dt>La página no abre en ningún equipo</dt>
          <dd>Revisa que el servidor esté encendido y que la ventana de <Cmd>npm start</Cmd> siga abierta. Si la cerraron, vuelve a correrlo.</dd>
          <dt><Cmd>prestamos.local</Cmd> no abre, pero la IP sí</dt>
          <dd>En el servidor, abre PowerShell como administrador y corre <Cmd>npm run firewall</Cmd> (solo se hace una vez).</dd>
          <dt>Dice que no conecta con la base de datos</dt>
          <dd>PostgreSQL no está encendido. En el servidor: Servicios de Windows → postgresql → Iniciar.</dd>
          <dt>Dice que el puerto ya está en uso</dt>
          <dd>El sistema ya está abierto en otra ventana. Ciérrala con <Cmd>Ctrl + C</Cmd> o usa esa.</dd>
          <dt>El celular dice que no puede dar una conexión segura</dt>
          <dd>El navegador agregó <Cmd>https://</Cmd>. Escribe la dirección completa con <Cmd>http://</Cmd> o usa el QR.</dd>
          <dt>Un alumno no puede entrar</dt>
          <dd>Puede que su cuenta esté pendiente de activar o que pidió cambiar su contraseña: búscalo en Usuarios → Estudiantes.</dd>
          <dt>Se registró algo mal (cantidad, fecha, foto)</dt>
          <dd>No lo borres: corrígelo desde el detalle (las fotos tienen «Quitar foto»). Todo queda en el historial.</dd>
        </dl>
      </Chapter>

      <Chapter id="actualizar" icon={RefreshCw} title="Actualizar el sistema">
        <p>Las mejoras se bajan de GitHub. Hazlo cuando no haya alumnos usando el sistema.</p>
        <ol className="man-steps">
          <li>Haz una copia de seguridad (Copia de seguridad → Hacer copia ahora).</li>
          <li>En la ventana del sistema presiona <Cmd>Ctrl + C</Cmd>.</li>
          <li>En esa misma carpeta escribe <Cmd>git pull</Cmd> y luego <Cmd>npm start</Cmd>. Solo instala lo que falte y aplica los cambios a la base de datos.</li>
        </ol>
        <p className="man-note">Si <Cmd>git pull</Cmd> dice que hay cambios locales que se perderían, no borres nada: avisa a quien mantiene el proyecto. El archivo <Cmd>backend/.env</Cmd> y las fotos no se tocan al actualizar.</p>
      </Chapter>
    </div>
  );
}
