// Ponchito, la mascota del Laboratorio de Redes. Es "primo" de Tibu (Kozmok):
// misma figura y mismo estilo (inclinado, contorno oscuro, sombra sólida y la
// carita oscura con ojos amarillos), pero de constructor: casco de obra,
// cinturón de herramientas y un cable de red como cola.
//
//   <Mascota size={64} pose="saluda" />   pose: 'saluda' | 'senala' | 'normal'
export const MASCOTA_NOMBRE = 'Ponchito';

const C = {
  contorno: '#1E0F0F',
  piel: '#E8C48E',      // arena
  sombra: '#7A2E2E',    // vino del laboratorio
  panza: '#FFF7EA',
  casco: '#FFC21A',
  cascoOscuro: '#D99A00',
  cable: '#3B82F6',
  pines: '#E0A100',
  ojos: '#FFD43B',
};

export default function Mascota({ size = 64, pose = 'saluda', title = MASCOTA_NOMBRE, className = '' }) {
  const tinta = { stroke: C.contorno };
  const cuerpo = 'M9 47V28C9 16.5 16.8 8.5 26 8.5S43 16.5 43 28v19q0 2-2 2H11q-2 0-2-2z';
  const cola = 'M42.6 41.5c5.2-.2 8.4 2.6 8.2 6.6-.1 2.6-1.6 4.3-3.6 5';
  const pies = (
    <>
      <rect x="12.5" y="45.5" width="8" height="7" rx="3" />
      <rect x="31.5" y="45.5" width="8" height="7" rx="3" />
    </>
  );
  const brazo = pose === 'saluda'
    ? 'M9.4 33c-3.6-.6-6.2-3.6-6.6-7.8'
    : pose === 'senala'
      ? 'M9.4 33c-3.4-.4-6.4-1.2-9-2.4'
      : 'M9.6 34c-2.6 1.4-3.6 3.8-3.2 6.6';
  const casco = 'M10.2 17.2C10.2 5.6 41.8 5.6 41.8 17.2z';
  const ala = 'M6.6 15.6h38.8a2.2 2.2 0 0 1 0 4.4H6.6a2.2 2.2 0 0 1 0-4.4z';
  const boca = 'M14 29c0-6.6 5.4-9.4 12-9.4S38 22.4 38 29c0 3.2-2.2 5-5 5H19c-2.8 0-5-1.8-5-5z';

  const silueta = (
    <>
      <path d={cola} fill="none" strokeWidth="5.4" strokeLinecap="round" />
      <rect x="44.6" y="51" width="6" height="5" rx="1.2" transform="rotate(-20 47.6 53.5)" />
      {pies}
      <path d={cuerpo} />
      <path d={brazo} fill="none" strokeWidth="3.4" strokeLinecap="round" />
      <path d={casco} />
      <path d={ala} />
    </>
  );

  return (
    <svg className={`mascota ${className}`} viewBox="-2 0 58 60" width={Math.round(size * 58 / 60)} height={size}
      role="img" aria-label={title || undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <g transform="skewX(-8) translate(5 0)">
        {/* Sombra sólida */}
        <g transform="translate(3 3)" fill={C.sombra} stroke={C.sombra} strokeWidth="3.4" strokeLinejoin="round">
          {silueta}
        </g>

        {/* Cable de red como cola, con su conector */}
        <path d={cola} fill="none" stroke={C.contorno} strokeWidth="5.4" strokeLinecap="round" />
        <path d={cola} fill="none" stroke={C.cable} strokeWidth="2.6" strokeLinecap="round" />
        <g transform="rotate(-20 47.6 53.5)">
          <rect x="44.6" y="51" width="6" height="5" rx="1.2" fill="#DDF1FA" stroke={C.contorno} strokeWidth="1.6" />
          <path d="M45.9 54.4v1.2M47.1 54.4v1.2M48.3 54.4v1.2M49.5 54.4v1.2" stroke={C.pines} strokeWidth=".8" />
        </g>

        {/* Pies, cuerpo y brazo */}
        <g fill={C.piel} style={tinta} strokeWidth="3" strokeLinejoin="round" paintOrder="stroke">
          {pies}
          <path d={cuerpo} />
          <path d={brazo} fill="none" strokeWidth="3.4" strokeLinecap="round" />
        </g>

        {/* Panza */}
        <ellipse cx="26" cy="39.5" rx="12.4" ry="8" fill={C.panza} />
        {/* Cinturón de herramientas */}
        <path d="M10.4 43.2h31.2" stroke={C.contorno} strokeWidth="3.2" />
        <path d="M10.4 43.2h31.2" stroke="#6B4A2B" strokeWidth="1.6" />
        <rect x="23.6" y="41.2" width="4.8" height="4" rx="1" fill={C.casco} stroke={C.contorno} strokeWidth="1.2" />
        <rect x="32" y="42.4" width="5.6" height="4.6" rx="1" fill="#8A6239" stroke={C.contorno} strokeWidth="1.2" />

        {/* Carita oscura con ojos amarillos */}
        <path d={boca} fill={C.contorno} stroke={C.contorno} strokeWidth="2.4" strokeLinejoin="round" />
        <g fill="none" stroke={C.ojos} strokeWidth="1.7">
          <ellipse cx="21.4" cy="26.6" rx="2.4" ry="3.1" />
          <ellipse cx="30.6" cy="26.6" rx="2.4" ry="3.1" />
        </g>
        <path d="M23.6 31.6q2.4 1.6 4.8 0" fill="none" stroke={C.ojos} strokeWidth="1.2" strokeLinecap="round" opacity=".85" />

        {/* Casco de obra */}
        <path d={casco} fill={C.casco} stroke={C.contorno} strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M24.3 7.6c1.1-.3 2.3-.3 3.4 0v8.4h-3.4z" fill={C.cascoOscuro} />
        <path d="M13.4 13.4h7.2M31.4 13.4h7.2" stroke={C.sombra} strokeWidth="1.8" strokeLinecap="round" />
        <path d={ala} fill={C.casco} stroke={C.contorno} strokeWidth="2.2" strokeLinejoin="round" />

        {/* Chispa (como la de Tibu) */}
        <path d="M47 4.5l1 2.3 2.3 1-2.3 1-1 2.3-1-2.3-2.3-1 2.3-1z" fill={C.sombra} />
      </g>
    </svg>
  );
}
