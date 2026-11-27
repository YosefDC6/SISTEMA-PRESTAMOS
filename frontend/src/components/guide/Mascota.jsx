// Ponchito, la mascota del Laboratorio de Redes: un conector RJ45 con casco
// de obra y su cable de cola. Personaje propio del proyecto (mismo estilo que
// Tibu de Kozmok: contorno oscuro y sombra sólida).
//
//   <Mascota size={64} pose="saluda" />   pose: 'saluda' | 'senala' | 'normal'
export const MASCOTA_NOMBRE = 'Ponchito';

const C = {
  tinta: '#2B1414',     // contorno
  sombra: '#7A2E2E',    // sombra sólida (vino del laboratorio)
  casco: '#F2B705',
  cascoOscuro: '#C98F00',
  cuerpo: '#CFEAF6',    // plástico del conector
  brillo: '#FFFFFF',
  pines: '#E0A100',
  cable: '#3B82F6',
  mejillas: '#F4A0A0',
};

export default function Mascota({ size = 64, pose = 'saluda', title = MASCOTA_NOMBRE, className = '' }) {
  const brazoIzq = pose === 'saluda'
    ? 'M9 44C2 43-1.5 38-1 31'            // saludando
    : 'M9 47C3 50 2 54 3 58';              // abajo
  const brazoDer = pose === 'senala'
    ? 'M55 45C62 44 66 41 70 38'           // señalando
    : 'M55 47C61 50 62 54 61 58';
  const manoIzq = pose === 'saluda' ? [-1, 30] : [3, 59];
  const manoDer = pose === 'senala' ? [71, 37.5] : [61, 59];

  const cuerpo = 'M14 30h36a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6V36a6 6 0 0 1 6-6z';
  const casco = 'M10 31C10 13 54 13 54 31z';
  const ala = 'M6 29.5h52a2.6 2.6 0 0 1 0 5.2H6a2.6 2.6 0 0 1 0-5.2z';
  const cola = 'M10 60C3 60 1 68 5 71.5 8 74 7 77 3.5 77';
  const pies = (fill) => (
    <>
      <rect x="18.5" y="64" width="10" height="8" rx="3.5" fill={fill} />
      <rect x="35.5" y="64" width="10" height="8" rx="3.5" fill={fill} />
    </>
  );
  const siluetas = (fill, extra = {}) => (
    <g fill={fill} stroke={fill} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" {...extra}>
      <path d={cola} fill="none" strokeWidth="5.5" />
      {pies(fill)}
      <path d={brazoIzq} fill="none" strokeWidth="5.5" />
      <path d={brazoDer} fill="none" strokeWidth="5.5" />
      <circle cx={manoIzq[0]} cy={manoIzq[1]} r="3.4" />
      <circle cx={manoDer[0]} cy={manoDer[1]} r="3.4" />
      <path d={cuerpo} />
      <path d={casco} />
      <path d={ala} />
    </g>
  );

  return (
    <svg className={`mascota ${className}`} viewBox="-6 9 82 72" width={Math.round(size * 82 / 72)} height={size}
      role="img" aria-label={title}>
      {title && <title>{title}</title>}
      {/* Sombra sólida */}
      <g transform="translate(2.6 2.6)">{siluetas(C.sombra)}</g>

      {/* Cable de cola */}
      <path d={cola} fill="none" stroke={C.tinta} strokeWidth="6" strokeLinecap="round" />
      <path d={cola} fill="none" stroke={C.cable} strokeWidth="3.2" strokeLinecap="round" />

      {/* Pies */}
      <g stroke={C.tinta} strokeWidth="2.4">{pies('#5A4A4A')}</g>

      {/* Cuerpo: el conector */}
      <path d={cuerpo} fill={C.cuerpo} stroke={C.tinta} strokeWidth="2.6" strokeLinejoin="round" />
      <rect x="11.5" y="36" width="3.4" height="18" rx="1.7" fill={C.brillo} opacity=".75" />
      {/* Los 8 pines dorados */}
      <g fill={C.pines} stroke={C.tinta} strokeWidth=".8">
        {Array.from({ length: 8 }, (_, i) => (
          <rect key={i} x={15.4 + i * 4.4} y="57.5" width="2.6" height="6.5" rx=".8" />
        ))}
      </g>

      {/* Brazos */}
      {[brazoIzq, brazoDer].map((d) => (
        <g key={d}>
          <path d={d} fill="none" stroke={C.tinta} strokeWidth="6.4" strokeLinecap="round" />
          <path d={d} fill="none" stroke={C.cuerpo} strokeWidth="3.4" strokeLinecap="round" />
        </g>
      ))}
      <circle cx={manoIzq[0]} cy={manoIzq[1]} r="3.4" fill={C.cuerpo} stroke={C.tinta} strokeWidth="2.4" />
      <circle cx={manoDer[0]} cy={manoDer[1]} r="3.4" fill={C.cuerpo} stroke={C.tinta} strokeWidth="2.4" />

      {/* Cara */}
      <ellipse cx="25.5" cy="45" rx="3.8" ry="4.6" fill="#fff" stroke={C.tinta} strokeWidth="1.6" />
      <ellipse cx="38.5" cy="45" rx="3.8" ry="4.6" fill="#fff" stroke={C.tinta} strokeWidth="1.6" />
      <circle cx="26.3" cy="45.8" r="2.3" fill={C.tinta} />
      <circle cx="39.3" cy="45.8" r="2.3" fill={C.tinta} />
      <circle cx="27.1" cy="44.8" r=".8" fill="#fff" />
      <circle cx="40.1" cy="44.8" r=".8" fill="#fff" />
      <ellipse cx="19.5" cy="51" rx="2.6" ry="1.5" fill={C.mejillas} opacity=".75" />
      <ellipse cx="44.5" cy="51" rx="2.6" ry="1.5" fill={C.mejillas} opacity=".75" />
      <path d="M28.5 51.2q3.5 3.2 7 0" fill="none" stroke={C.tinta} strokeWidth="1.8" strokeLinecap="round" />

      {/* Casco de obra */}
      <path d={casco} fill={C.casco} stroke={C.tinta} strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M29.5 16.6c1.6-.4 3.4-.4 5 0V30h-5z" fill={C.cascoOscuro} />
      <path d={ala} fill={C.casco} stroke={C.tinta} strokeWidth="2.4" strokeLinejoin="round" />
      {/* Emblema: tres nodos de red */}
      <g stroke={C.sombra} strokeWidth="1.3" fill={C.sombra}>
        <path d="M18 25l4-3.4M18 25l4.6 1.4M22 21.6l.6 4.8" fill="none" />
        <circle cx="18" cy="25" r="1.5" />
        <circle cx="22" cy="21.6" r="1.3" />
        <circle cx="22.6" cy="26.4" r="1.3" />
      </g>
    </svg>
  );
}
