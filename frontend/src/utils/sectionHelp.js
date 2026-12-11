// ─────────────────────────────────────────────────────────────────────
// Ayuda de cada sección del panel ("¿Para qué sirve? ¿Cómo se usa?").
//
// Está toda en este archivo para que sea fácil de mantener: si cambias
// cómo funciona una pantalla, actualiza aquí su texto.
//   menu:  frase corta que aparece al pasar el mouse en el menú lateral
//   what:  para qué sirve la sección (1–2 frases)
//   steps: pasos para el uso más común
//   tips:  detalles que conviene saber (opcional)
// ─────────────────────────────────────────────────────────────────────

export const SECTION_HELP = {
  '/': {
    menu: 'Resumen del día: qué está prestado, qué venció y qué falta',
    what: 'Es la pantalla de inicio: muestra de un vistazo cómo está el laboratorio hoy.',
    steps: [
      'Revisa los números de arriba: material disponible, préstamos abiertos, pedidos pendientes y lo que está en revisión o fuera de servicio. Da clic en uno para ver el detalle.',
      'Si hay préstamos vencidos aparece un aviso rojo: "Ver vencidos" te lleva a la lista.',
      'Revisa "Stock bajo" para saber qué material se está acabando.',
    ],
    tips: ['La información se actualiza sola cada minuto; también puedes darle a "Actualizar".'],
  },
  '/orders': {
    menu: 'Pedidos que los alumnos hacen desde su celular',
    what: 'Aquí llegan los pedidos que los alumnos hacen desde el portal de estudiantes (o escaneando el QR del salón).',
    steps: [
      'Abre un pedido pendiente para ver qué material pide y para qué aula.',
      'Si hay material, dale "Aprobar": el material se aparta y al alumno le llega un aviso para que pase por él.',
      'Si no se puede, dale "Rechazar" y escribe el motivo: el alumno lo verá en su aviso.',
      'Cuando el alumno llegue, entrégale el material; el préstamo ya está registrado en "Préstamos".',
    ],
    tips: ['Te llega una notificación en la campana cada vez que entra un pedido nuevo.'],
  },
  '/loans': {
    menu: 'Registrar y consultar material prestado',
    what: 'Todo el material que está fuera del laboratorio. Aquí también registras un préstamo cuando el alumno viene en persona.',
    steps: [
      'Para prestar en ventanilla: "Nuevo préstamo", busca los artículos y escribe el número de control del alumno: aparece su nombre y si tiene algo vencido.',
      'Elige la fecha límite de devolución (si la dejas vacía, vence hoy a las 23:59).',
      'Usa el filtro de estado (por ejemplo "Vencidos") y el buscador para encontrar un préstamo.',
    ],
    scanner: {
      steps: [
        'Para prestar en ventanilla: "Nuevo préstamo", escanea o busca los artículos y escanea la credencial del alumno (o escribe su número de control): aparece su nombre y si tiene algo vencido.',
        'Elige la fecha límite de devolución (si la dejas vacía, vence hoy a las 23:59).',
        'Usa el filtro de estado (por ejemplo "Vencidos") y el buscador para encontrar un préstamo.',
      ],
    },
    tips: ['Los préstamos que vienen de un pedido aprobado aparecen aquí solos.', 'Si el material está apartado en una reserva antes de la fecha límite, el sistema no deja prestarlo y dice hasta cuándo se puede.'],
  },
  '/reservations': {
    menu: 'Apartar material para una práctica de otro día',
    what: 'Material apartado para una fecha y hora: un profesor que da práctica el jueves o un alumno que lo pide con anticipación.',
    steps: [
      '"Nueva reserva": quién la pide, día, horario y material. El sistema te dice si alcanza en ese horario.',
      'Las que piden los alumnos desde el portal llegan "Por confirmar": confírmalas o recházalas con el motivo (al alumno le llega el aviso).',
      'El día de la reserva dale "Entregar": se crea el préstamo con ese material y vence cuando termina la reserva.',
    ],
    tips: ['Mientras una reserva esté activa, ese material no se puede prestar a otra persona en ese horario.', 'Se puede reservar hasta con 60 días de anticipación.'],
  },
  '/paper': {
    menu: 'Capturar préstamos desde la foto del formato impreso',
    what: 'Para cuando el alumno llenó el formato de papel de "Solicitud de material": tomas la foto y el sistema captura el préstamo.',
    steps: [
      'Dale "Tomar foto" (o "Elegir imágenes" si ya tienes las fotos).',
      'Dale "Leer solicitudes" y revisa que los datos leídos sean correctos.',
      'Corrige lo que haga falta y dale "Guardar": se crea el préstamo con la foto adjunta.',
    ],
    tips: ['La foto se guarda en una carpeta privada; solo la ve el personal.'],
  },
  '/returns': {
    menu: 'Recibir el material que regresan los alumnos',
    what: 'Cuando un alumno regresa material, aquí se registra la devolución y en qué estado llegó.',
    steps: [
      'Busca el préstamo abierto del alumno (por número de control, nombre o número de préstamo) y dale clic.',
      'Marca cuántas piezas regresó y su estado: funcional, dañado, incompleto o por revisión.',
      'Confirma: lo funcional vuelve a estar disponible y lo demás pasa a Mantenimiento.',
    ],
    tips: ['Las piezas dañadas o incompletas aparecen en Mantenimiento y en el reporte "Daños y faltantes".'],
  },
  '/inventory': {
    menu: 'Todo lo del laboratorio y qué se presta',
    what: 'Una sola lista con todo lo que hay en el laboratorio. La casilla «Se presta» decide qué pueden pedir los alumnos y qué se puede prestar en ventanilla.',
    steps: [
      'Agrega artículos con "Nuevo artículo" o sube tu lista con "Importar Excel".',
      'Activa «Se presta» en lo que se puede prestar: aparece en el catálogo de los alumnos y en los préstamos.',
      'Usa el filtro "Se presta / No se presta" para ver solo una parte.',
      'Pon un "stock mínimo" para que el sistema te avise cuando queden pocas piezas.',
    ],
    tips: ['Lo que no se presta (mobiliario, equipo fijo) se queda aquí solo como inventario.', '"Dar de baja" lo oculta sin borrar su historial.', 'Los materiales de la hoja "Solicitud de material" quedan marcados como «Se presta».', 'Solo un administrador puede agregar o cambiar artículos; un auxiliar lo puede consultar.', 'El botón de historial de cada artículo muestra todo lo que le ha pasado: préstamos, reparaciones, conteos y cambios.'],
    scanner: {
      steps: [
        'Agrega artículos con "Nuevo artículo" o sube tu lista con "Importar Excel".',
        'Activa «Se presta» en lo que se puede prestar: aparece en el catálogo de los alumnos y en los préstamos.',
        'Usa el filtro "Se presta / No se presta" para ver solo una parte.',
        'Pon un "stock mínimo" para que el sistema te avise cuando queden pocas piezas.',
        'Selecciona artículos y dale "Etiquetas" para imprimir sus códigos de barras.',
      ],
      tips: ['Lo que no se presta (mobiliario, equipo fijo) se queda aquí solo como inventario.', '"Dar de baja" lo oculta sin borrar su historial.', 'Solo un administrador puede agregar o cambiar artículos; un auxiliar lo puede consultar.', 'Escanea una etiqueta en el buscador y presiona Enter para ver el historial completo de esa pieza.'],
    },
  },
  '/counts': {
    menu: 'Contar lo que hay y compararlo con el sistema',
    what: 'Cuenta físicamente el material del laboratorio y el sistema te dice qué falta, qué sobra y qué cuadra.',
    steps: [
      'Dale "Empezar" (todo el inventario o solo una categoría).',
      'Busca cada artículo y escribe cuántos contaste (o usa + y −). Pueden contar varias personas a la vez.',
      'Al terminar, revisa las listas "Faltan" y "Sobran" y descárgalas para Excel.',
      'Si el conteo es correcto, un administrador puede "Ajustar inventario" para que el sistema quede igual a lo contado.',
    ],
    scanner: {
      steps: [
        'Dale "Empezar" (todo el inventario o solo una categoría).',
        'Escanea cada etiqueta con el lector (o "Foto" con el celular): cada lectura suma 1. También puedes escribir la cantidad.',
        'Al terminar, revisa las listas "Faltan" y "Sobran" y descárgalas para Excel.',
        'Si el conteo es correcto, un administrador puede "Ajustar inventario" para que el sistema quede igual a lo contado.',
      ],
    },
    tips: ['"Debería haber" no incluye lo prestado: solo lo que tiene que estar en el laboratorio.', 'Solo puede haber un conteo abierto a la vez; varias personas pueden contar al mismo tiempo.'],
  },
  '/manual': {
    menu: 'Guía completa para quien entra al servicio social (se puede imprimir)',
    what: 'Todo lo necesario para usar y cuidar el sistema: arranque, el turno, cada sección y qué hacer si algo falla.',
    steps: [
      'Léelo completo en tu primer día.',
      'Dale "Imprimir o guardar PDF" para tener una copia en papel junto al servidor.',
    ],
  },
  '/maintenance': {
    menu: 'Piezas en revisión o dañadas y qué se hizo con ellas',
    what: 'Cada pieza que no se presta porque está en revisión o dañada, con qué le pasa y desde cuándo.',
    steps: [
      'Las piezas que regresan dañadas, incompletas o para revisión aparecen aquí solas. Para una que falla en el laboratorio usa "Reportar una falla".',
      'Cuando se arregle, dale "Ya quedó": vuelve a estar disponible. Si no tiene arreglo, "Está dañada" o, un administrador, "Baja".',
      'Usa "Nota" para apuntar qué se revisó o qué falta.',
    ],
    tips: ['Lo resuelto queda en la pestaña "Resueltas" y en el historial de cada artículo.'],
  },
  '/usage': {
    menu: 'Gráficas: qué se presta más, cuándo y dónde',
    what: 'Para decidir qué comprar, qué reparar primero y en qué horarios hace falta más gente en el laboratorio.',
    steps: [
      'Elige el periodo: último mes, bimestre o semestre.',
      'Revisa los días y horas con más préstamos y lo más prestado.',
      'Pasa el mouse sobre una barra o un cuadro para ver la cifra exacta.',
    ],
  },
  '/reports': {
    menu: 'Descargar información para Excel y reportes bimestrales',
    what: 'Aquí sacas las cifras del laboratorio sin contar a mano: para tu reporte bimestral o para revisar a detalle en Excel.',
    steps: [
      'Elige el periodo (por ejemplo, "Bimestre").',
      'Para tu reporte bimestral, abre "Resumen del periodo" y copia el texto ya redactado.',
      'Para revisar a detalle, descarga el reporte que necesites y ábrelo con Excel.',
    ],
  },
  '/users': {
    menu: 'Cuentas del personal, alumnos y equipos autorizados',
    what: 'Administra quién puede entrar al sistema: personal del laboratorio, alumnos y los equipos desde donde el personal puede entrar.',
    steps: [
      'Personal: crea cuentas para auxiliares y administradores.',
      'Estudiantes: activa las cuentas nuevas (revisa que el número de control sea de verdad de esa persona) o crea una con "Nueva cuenta": queda con contraseña provisional que el alumno cambia al entrar.',
      'Si un alumno olvidó su contraseña, abre su historial: ahí le pones una provisional (o le mandas un enlace por correo, si están encendidos).',
      'Equipos del personal: aprueba solo los equipos que sepas de quién son.',
    ],
    tips: [
      'Las contraseñas no se guardan de forma legible: nadie puede verlas, ni el administrador.',
      'Para borrar una cuenta por completo, primero desactívala; luego aparece el botón de borrar.',
      'Un alumno con material sin devolver no se puede borrar.',
    ],
  },
  '/categories': {
    menu: 'Grupos para ordenar el material',
    what: 'Las categorías agrupan el material (cables, routers, herramientas…) para encontrarlo más rápido.',
    steps: ['Crea una categoría con "Nueva categoría".', 'Asígnala al agregar o editar artículos del inventario.'],
  },
  '/history': {
    menu: 'Bitácora de todo lo que se hace en el sistema',
    what: 'Registro de quién hizo qué y cuándo: préstamos, devoluciones, cambios al inventario, cuentas, etc.',
    steps: ['Filtra por persona, tipo de registro o fechas.', 'Úsalo para aclarar dudas: "¿quién registró este préstamo?".'],
    tips: ['La bitácora no se puede editar ni borrar desde el sistema.'],
  },
  '/qr': {
    menu: 'QR para los salones y para el personal',
    what: 'Carteles con QR para que los alumnos entren al portal desde su celular, y una tarjeta para que el personal entre al panel.',
    steps: [
      'Alumnos: elige la dirección y las aulas, y dale "Imprimir" (sale un cartel por hoja).',
      'Personal: imprime la tarjeta, descárgala o copia el enlace para mandarlo por mensaje.',
      'Antes de pegar o mandar un QR, escanéalo con un celular para comprobar que abre.',
    ],
    tips: ['Al personal créale antes su cuenta en Usuarios; la primera vez que entre, aprueba su celular en Equipos del personal.'],
  },
  '/backup': {
    menu: 'Respaldar la base de datos',
    what: 'Copias de toda la información del sistema por si algo falla con la computadora. Arriba ves si está todo respaldado y qué días hubo copia.',
    steps: ['Revisa la franja de arriba: verde es que hay copia reciente. Si sale en amarillo o rojo, dale "Hacer copia ahora".', 'Una vez por semana dale "Descargar copia con clave", elige una clave y anótala: sin ella no se puede restaurar.', 'Guarda el archivo fuera de la computadora del laboratorio (USB o nube).'],
    tips: ['Un respaldo tiene datos personales de los alumnos: guárdalo en un lugar seguro.'],
  },
  '/security': {
    menu: 'Eventos de seguridad',
    what: 'Bitácora de seguridad: aquí aparece lo que el sistema detectó, desde intentos de ataque (inyección SQL, código en formularios, contraseñas adivinadas, sesiones copiadas) hasta cosas normales como sesiones cerradas por inactividad. Cada evento dice si es normal o no.',
    steps: [
      'Arriba ves cuántos hubo por tipo; da clic en uno para filtrar.',
      'Da clic en una fila para ver el veredicto: si es normal, qué significa y qué hacer.',
      'Los de severidad alta también llegan a la campana.',
    ],
    tips: [
      'Los marcados «Normal» no requieren nada. Los «Fuera de lo normal» se bloquean solos; la página es para saber qué pasó y desde qué equipo (IP).',
      'Si una misma IP aparece muchas veces, ubica ese equipo en el laboratorio.',
    ],
  },
};

/** Ayuda de una sección; si el lector está activo (ESCANER=on) usa su versión. */
export function helpFor(section, scanner = false) {
  const h = SECTION_HELP[section];
  if (!h) return null;
  return scanner && h.scanner ? { ...h, ...h.scanner } : h;
}
