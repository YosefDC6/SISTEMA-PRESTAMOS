// ─────────────────────────────────────────────────────────────────────
// Recorridos guiados de Ponchito.
//
// Cada recorrido es una lista de pasos. En cada paso Ponchito señala un
// elemento de la pantalla (target: selector CSS; si hay varios separados por
// coma, usa el primero que se vea) y explica qué es y cómo se usa.
//   mobileText: texto distinto para celular (pantallas angostas), si hace falta.
//   optional: true → si ese elemento no está en pantalla (p. ej. la tabla está
//   vacía o es solo para admin), el paso se salta. Sin optional, el paso se
//   muestra al centro.
// Para que un botón se pueda señalar, ponle data-guide="nombre" en su página.
// Si cambias una pantalla, actualiza aquí su recorrido.
// ─────────────────────────────────────────────────────────────────────

const ayuda = {
  target: '.section-help',
  title: 'La ayuda rápida',
  text: 'Este recuadro siempre está arriba: dice para qué sirve la sección y los pasos básicos. Puedes ocultarlo y abrirlo cuando quieras.',
  optional: true,
};

export const TOURS = {
  general: {
    route: '/',
    title: 'Conoce el panel',
    desc: 'Para empezar: dónde está cada cosa.',
    steps: [
      { title: '¡Hola! Soy Ponchito', text: 'Te voy a enseñar el panel del laboratorio. Usa "Siguiente" para avanzar; puedes salir cuando quieras con la X o la tecla Esc.' },
      { target: '.sidebar-nav, .sidebar-header', title: 'El menú', text: 'Aquí están todas las secciones, agrupadas por tipo de tarea: lo del día a día (pedidos, préstamos, devoluciones), el inventario, las consultas y la administración. Al pasar el mouse por cada una te digo para qué sirve.', mobileText: 'Toca el nombre del laboratorio, arriba, para abrir el menú: ahí están todas las secciones, agrupadas por tipo de tarea (el día a día, el inventario, las consultas y la administración).' },
      { target: '.notif-bell', title: 'La campana', text: 'Te avisa cuando llega algo nuevo: un pedido de un alumno, un préstamo que se venció, material que se está acabando. El número rojo es lo que no has leído.' },
      { target: '.nav-dot', title: 'Los puntitos', text: 'Un puntito amarillo junto a una sección quiere decir que hay algo nuevo ahí desde la última vez que entraste.', optional: true },
      { target: '.sidebar-user-btn', title: 'Tu cuenta', text: 'Aquí cambias tu nombre, tu foto y tu contraseña. Junto están el modo oscuro y el botón para cerrar sesión.' },
      { target: '[data-guide="guide-btn"]', title: 'Aquí me encuentras', text: 'Cuando quieras repasar cómo se hace algo, dale a "Guía" y elige la sección. ¡Para eso estoy!' },
    ],
  },

  '/': {
    title: 'Inicio',
    steps: [
      ayuda,
      { target: '.stats-grid', title: 'Los números del día', text: 'Cuánto material hay disponible, cuántos préstamos siguen abiertos, los pedidos que esperan respuesta y lo que está en revisión o fuera de servicio. Dale clic a cualquiera para ver el detalle.' },
      { target: '.alert-banner--danger', title: 'Préstamos vencidos', text: 'Si alguien no ha devuelto material a tiempo, aparece este aviso. "Ver vencidos" te lleva directo a la lista.', optional: true },
      { target: '.dashboard-grid', title: 'Listas rápidas', text: 'Los préstamos abiertos, el material con stock bajo y lo disponible. Dale clic a una tarjeta para ir a esa sección.' },
      { target: '[data-guide="dash-refresh"]', title: 'Actualizar', text: 'La pantalla se actualiza sola cada minuto; con este botón lo haces al momento.' },
    ],
  },

  '/orders': {
    title: 'Pedidos',
    steps: [
      ayuda,
      { target: '.orders-filters', title: 'Filtra los pedidos', text: 'Por estado (pendientes, aprobados, cancelados) o busca por nombre o número de control. Los pendientes son los que esperan tu respuesta.' },
      { target: '.inv-table-wrap, .empty-state', title: 'La lista', text: 'Cada pedido dice quién lo hizo, para qué aula y qué material pide.' },
      { target: '.inv-action-btn--success', title: 'Aprobar', text: 'Con la palomita apruebas: el material se aparta y al alumno le llega un aviso para que pase por él. Puedes poner la fecha límite de devolución.', optional: true },
      { target: '.inv-action-btn--danger', title: 'Rechazar', text: 'Si no se puede, recházalo y escribe el motivo: el alumno lo lee en su aviso.', optional: true },
    ],
  },

  '/loans': {
    title: 'Préstamos',
    steps: [
      ayuda,
      { target: '[data-guide="loans-new"]', title: 'Nuevo préstamo', text: 'Cuando un alumno viene en persona: dale aquí, escanea las etiquetas (o busca el material), escribe su número de control y la fecha límite. Listo.' },
      { target: '.inv-filters', title: 'Busca y filtra', text: 'Por estado ("Vencidos" es el más útil para saber a quién buscar) o escribe el número de control o nombre del alumno.' },
      { target: '.inv-table-wrap, .empty-state', title: 'La lista', text: 'Todo el material que está fuera del laboratorio. Dale al ojito de un préstamo para ver el detalle o registrar su devolución.' },
    ],
  },

  '/paper': {
    title: 'Solicitudes en papel',
    steps: [
      ayuda,
      { target: '.paper-modes', title: 'Elige cómo capturar', text: 'Para una solicitud nueva, o para las solicitudes viejas que ya tenías en papel.' },
      { target: '[data-guide="paper-photo"]', title: 'Toma la foto', text: 'Toma la foto del formato (o elige imágenes que ya tengas). Después dale "Leer solicitudes", revisa los datos y guarda: se crea el préstamo con la foto adjunta.', optional: true },
    ],
  },

  '/returns': {
    title: 'Devoluciones',
    steps: [
      ayuda,
      { target: '.inv-filters', title: 'Busca al alumno', text: 'Escribe su número de control, nombre o el número del préstamo.' },
      { target: '.return-card, .empty-state', title: 'Elige el préstamo', text: 'Dale clic al préstamo. Ahí marcas cuántas piezas regresó y en qué estado: funcional, incompleto, por revisión o dañado. Lo funcional vuelve a estar disponible.' },
    ],
  },

  '/inventory': {
    title: 'Inventario préstamos',
    steps: [
      ayuda,
      { target: '[data-guide="inv-new"]', title: 'Agregar desde el general', text: 'Aquí no se registra nada suelto: buscas el registro en el Inventario general y eliges cuántas de sus piezas se prestan. Así cada cosa existe una sola vez.', optional: true },
      { target: '[data-guide="inv-labels"]', title: 'Etiquetas', text: 'Palomea artículos en la tabla y dale aquí para imprimir sus etiquetas con código de barras. Al escanearlas, el préstamo se arma solo.', optional: true },
      { target: '.inv-filters', title: 'Busca y filtra', text: 'Por nombre, código, categoría o estado.' },
      { target: '.inv-table-wrap, .empty-state', title: 'La tabla', text: 'Cuántas piezas hay y cuántas están disponibles. En rojo, lo que está en su stock mínimo. A la derecha, las acciones de cada artículo: editar, ver su historial de préstamos, revisar piezas en revisión o dañadas y cambiar su estado.' },
    ],
  },

  '/lab-inventory': {
    title: 'Inventario general',
    steps: [
      ayuda,
      { target: '.lab-stats', title: 'El resumen', text: 'Cuántos registros y piezas hay en total, y cuántos están dañados o dados de baja.' },
      { target: '[data-guide="lab-import"]', title: 'Subir tu lista', text: 'Todo empieza aquí. Sube el inventario completo desde Excel; si llenas la columna "Unidades para préstamo", esas piezas quedan listas para prestar.', optional: true },
      { target: '[data-guide="lab-export"]', title: 'Descargar para Excel', text: 'Baja toda la lista para revisarla, imprimirla o entregarla.' },
      { target: '.inv-filters', title: 'Filtra', text: 'Por categoría, ubicación (rack, bodega, mesa) o estado.' },
    ],
  },

  '/reports': {
    title: 'Reportes',
    steps: [
      ayuda,
      { target: '.rp-step', title: 'Paso 1: el periodo', text: 'Elige de cuándo a cuándo (por ejemplo "Bimestre"). Abajo ves cuántos préstamos hubo en ese periodo.' },
      { target: '.rp-main', title: 'Para tu reporte bimestral', text: 'El "Resumen del periodo" te da las cifras y un texto ya redactado para copiar.' },
      { target: '.rp-cards', title: 'Reportes para Excel', text: 'Cada tarjeta dice qué trae. Dale "Descargar para Excel" y búscalo en tu carpeta de Descargas.' },
    ],
  },

  '/users': {
    title: 'Usuarios',
    steps: [
      ayuda,
      { target: '[data-guide="users-new"]', title: 'Nuevo usuario', text: 'Crea cuentas para el personal: auxiliares (prestan y atienden) o administradores (además cambian inventario y cuentas).', optional: true },
      { target: '.users-tabs', title: 'Personal, estudiantes y equipos', text: 'En "Estudiantes" activas las cuentas nuevas (revisa que el número de control sea de esa persona). En "Equipos del personal" apruebas desde qué equipos puede entrar el personal.' },
      { target: '.inv-table-wrap', title: 'Acciones de cada cuenta', text: 'Editar, restablecer la contraseña, desactivar. Una cuenta desactivada se puede borrar por completo.', optional: true },
    ],
  },

  '/categories': {
    title: 'Categorías',
    steps: [
      ayuda,
      { target: '[data-guide="cat-new"]', title: 'Nueva categoría', text: 'Crea grupos para ordenar el material (cables, routers, herramientas…).' },
      { target: '.inv-table-wrap', title: 'Tus categorías', text: 'Desde aquí las editas o desactivas.', optional: true },
    ],
  },

  '/history': {
    title: 'Historial',
    steps: [
      ayuda,
      { target: '.inv-filters', title: 'Filtra', text: 'Por persona, tipo de registro o fechas.' },
      { target: '.inv-table-wrap, .empty-state', title: 'Quién hizo qué', text: 'Cada acción del sistema con su fecha y quién la hizo. Sirve para aclarar dudas, por ejemplo "¿quién registró este préstamo?".' },
    ],
  },

  '/qr': {
    title: 'QR para salones',
    steps: [
      ayuda,
      { target: '.qr-options', title: 'Elige dirección y aulas', text: 'La dirección recomendada es la que no cambia aunque cambie la IP. Palomea las aulas que quieras.' },
      { target: '.qr-preview-wrap', title: 'Vista previa', text: 'Así se ve el cartel. Cada aula tiene su QR: al escanearlo, el salón ya queda elegido en el pedido.' },
      { target: '[data-guide="qr-print"]', title: 'Imprimir', text: 'Sale un cartel por hoja. Antes de pegarlos, prueba uno con un celular.' },
    ],
  },

  '/security': {
    title: 'Seguridad',
    steps: [
      ayuda,
      { target: '.sec-cards', title: 'Resumen', text: 'Cuántos intentos de ataque hubo por tipo. Todos se bloquean solos; da clic en uno para ver solo esos.' },
      { target: '.sec-table', title: 'Cada intento', text: 'Cuándo fue, qué intentaron y desde qué equipo (IP). Da clic en una fila para ver más detalle.', optional: true },
    ],
  },

  '/backup': {
    title: 'Copia de seguridad',
    steps: [
      ayuda,
      { target: '[data-guide="backup-btn"]', title: 'Hacer un respaldo', text: 'Descarga una copia cifrada de toda la información con una clave que tú eliges. Hazlo al menos cada semana y guárdala fuera de la computadora del laboratorio.', optional: true },
    ],
  },
};
