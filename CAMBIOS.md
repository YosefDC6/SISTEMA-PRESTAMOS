# Mejoras al Sistema de Préstamos — Laboratorio de Redes

Los archivos de este paquete reemplazan a los del proyecto en las mismas rutas
(`backend/src/...` y `frontend/src/...`). Los archivos que no vienen aquí no cambiaron.

## Cómo instalar

1. **Respalda la base de datos** desde la pantalla de Respaldo antes de actualizar.
2. Copia `backend/` y `frontend/` sobre tu proyecto.
3. En `backend/.env` revisa que `JWT_SECRET` tenga **al menos 16 caracteres** (si no, el servidor no arranca).
   Las demás variables nuevas están en `backend/.env.example` y todas son opcionales.
4. Agrega estos scripts al `package.json` del backend:
   ```json
   "migrate": "node src/db/migrate.js",
   "migrate:images": "node src/db/migrateImages.js",
   "test": "node --test"
   ```
5. Arranca el backend normalmente. Las migraciones corren solas **antes** de abrir el puerto
   (crean la tabla `schema_migrations` y aplican los cambios pendientes). Si algo falla, el servidor no arranca y te dice cuál.
6. Opcional: `npm run migrate:images` pasa las fotos que hoy están en base64 dentro de la BD a archivos en `backend/uploads/`.
   Si no lo corres, se convierten solas la próxima vez que edites cada artículo.
7. Los estudiantes tendrán que **volver a iniciar sesión** (sus tokens ahora usan otro secreto).
8. Borra la carpeta `frontend/dist/` del repositorio; ya está en `.gitignore`.

## Seguridad

- Un token de estudiante ya **no** sirve en las rutas del personal (antes podía crear préstamos,
  registrar devoluciones y ver el dashboard con la bitácora). Los tokens se firman con secretos distintos.
- Si desactivas a un usuario o estudiante, pierde el acceso al instante (antes conservaba su sesión 8 h).
- Límite de intentos también en login, registro y "olvidé mi contraseña" de estudiantes.
- "Olvidé mi contraseña" ya no revela si un número de control existe.
- El login tarda lo mismo exista o no el usuario.
- CORS: solo localhost y red local por defecto (`CORS_ORIGINS` para restringir más).
- La bitácora del dashboard solo la ve el admin.
- Equivocarse en la contraseña actual ya no cierra la sesión (respondía 401).
- Las imágenes se validan por contenido real (PNG/JPG/WEBP/GIF), no solo por la extensión.

## Errores corregidos

- **Devoluciones:** el artículo se toma del préstamo, no del navegador; ya no se puede devolver
  una pieza de otro préstamo ni sumar stock al artículo equivocado.
- **Piezas dañadas:** una pieza dañada ya no deja fuera de servicio a todo el artículo ni se suma
  como disponible. Ahora cada artículo lleva `review_qty` (en revisión) y `damaged_qty` (dañadas).
  "Incompleto" cuenta como "en revisión".
- `updateLoan` dejaba una transacción abierta cuando el préstamo no existía.
- Los préstamos manuales ahora quedan ligados a la cuenta del estudiante (`student_db_id`);
  la migración también liga los antiguos.
- Editar un artículo ya no permite dejar el total por debajo de lo prestado/en revisión.
- Los préstamos **parciales** ya aparecen en Devoluciones y en el dashboard.
- No se puede dar de baja un artículo con unidades prestadas.
- No se presta un artículo marcado "en revisión" o "fuera de servicio".
- El login de personal y de estudiantes ahora muestra el mensaje real del servidor.

## Funciones nuevas

- **Fecha límite de devolución** en préstamos (por defecto hoy 23:59). Se marca **vencido**
  en préstamos, devoluciones, dashboard, pedidos y en el portal del estudiante.
- Un estudiante con préstamos vencidos **no puede hacer pedidos nuevos**. Máximo 3 pedidos pendientes.
- El estudiante puede **cancelar su pedido** mientras siga pendiente.
- Al rechazar un pedido se registra el **motivo**, y el estudiante lo ve.
- **Reportes CSV** (abren en Excel) desde el dashboard: préstamos, uso por artículo, daños y vencidos,
  con rango de fechas y botón "Bimestre" para tus reportes.
- **Etiquetas con código de barras** (Code 39) desde Inventario: selecciona artículos → "Etiquetas".
  En "Nuevo préstamo" basta con escanear la etiqueta. Prueba una hoja con tu lector antes de imprimir muchas.
- **Revisar piezas** (botón de llave inglesa en Inventario): mover unidades de revisión/dañadas a disponibles,
  a dañadas o darlas de baja.
- **Alertas de stock mínimo** en el dashboard y filtro "Stock bajo" en Inventario.
- Opcional: `STUDENT_REQUIRE_APPROVAL=true` hace que las cuentas nuevas esperen activación del personal.
- Historial de devoluciones dentro del detalle del préstamo.
- La página de pedidos se actualiza sola cada 30 s.

## Inventario general, importación y ajustes visuales

- Nuevo **Inventario general** del laboratorio (tabla `lab_assets`, migración `006_inventario_general`,
  rutas `/api/assets`), oculto a estudiantes. Incluido en el respaldo.
- **Importar CSV / Excel** en ambos inventarios (`POST /api/items/import` y `/api/assets/import`):
  el navegador lee el archivo (sin librerías externas) y el servidor vuelve a validar cada fila en una
  transacción; una fila con error no detiene las demás.
- Textos largos ya no se salen de cartas, recuadros, insignias ni botones; las tablas se desplazan
  horizontalmente dentro de su recuadro en pantallas chicas.

## Solicitudes en papel

- Migración `008_solicitudes_papel`: `loans.source`, `requester_name`, `requester_career`, `request_image`
  y tabla `form_materials` (material impreso → artículo).
- `/api/paper`: materiales del formato, `POST /loans` (modo `active` o `historical`), foto privada de la solicitud.
- `utils/slipReader.js`: detección de esquinas, corrección de perspectiva, alineación con las líneas de la
  tabla y detección de tinta por casilla (sin librerías, en el navegador).
- Préstamos sin estudiante registrado muestran el nombre escrito en la solicitud; la búsqueda acepta nombre.

## Avisos, historial, resumen bimestral y modo oscuro

- `GET /api/students/me/loans` y aviso de fecha límite en el portal del estudiante.
- `POST /api/assets/:id/to-loan` (migración `007_activo_ligado_a_prestamo`: `lab_assets.loan_item_id`).
- `GET /api/items/:id/history` y ventana de historial por artículo.
- `GET /api/reports/period`: resumen del periodo con texto para el reporte bimestral y CSV.
- Modo oscuro (`html[data-theme="dark"]`, `styles/dark.css`) y dashboard con actualización automática.

## Sesiones recordadas

- Casilla "Mantener la sesión iniciada": token de 30 días en `localStorage`; sin ella, `sessionStorage`.
  Renovación automática con `POST /api/auth/refresh` y `/api/students/refresh`.
- Lista de cuentas usadas en el equipo en ambos logins (sin contraseñas), con opción de quitarlas.
- Sesiones separadas para personal y estudiantes; sincronizadas entre pestañas; al vencer, se vuelve a la misma página.
- Los tokens llevan una huella de la contraseña: cambiarla o restablecerla invalida las sesiones de otros equipos.

## Notificaciones del panel

- Migración `009_notificaciones`: tablas `notifications`, `notif_cursor`, `notif_low_stock` y
  `students.reset_requested_at`.
- `modules/notifications`: cada 30 s (y al momento cuando un estudiante hace un pedido, lo cancela, se
  registra o pide restablecer su contraseña) se revisa lo nuevo y se guarda un aviso por persona según su rol.
  Avisos: pedido nuevo, pedido cancelado por el estudiante, préstamo vencido, stock bajo / sin unidades
  (admin y aux); cuenta por activar y solicitud de contraseña (solo admin). Se borran solos a los 60 días.
- `GET /api/notifications`, `POST /api/notifications/read` (`{ ids }` o `{ all: true }`) y
  `GET /api/notifications/badges` (por sección del menú: pendientes y fecha del más reciente).
- Frontend: campana con contador en la barra lateral, panel de avisos, aviso flotante cuando llega algo y
  puntito en cada sección del menú con algo nuevo desde tu última visita (se quita al abrirla).
  Al abrir un aviso, la página llega filtrada (préstamos vencidos, stock bajo, pestaña de estudiantes).

## QR para salones y seguridad del panel

- **Equipos autorizados del personal** (migración `010_equipos_personal`, `utils/devices.js`,
  `modules/devices`): para entrar al panel no basta la contraseña; el navegador recibe una llave de equipo
  (cookie httpOnly, SameSite=Strict) y un admin debe aprobarlo en *Usuarios → Equipos del personal*. El
  token lleva el equipo (`dev`) y se verifica en cada petición: un token copiado a otro equipo no sirve y
  bloquear un equipo corta su sesión al instante. La computadora del servidor (127.0.0.1) siempre entra;
  mientras no haya equipos aprobados, el primer admin que entra aprueba el suyo. `STAFF_DEVICES=off` lo apaga.
  Las sesiones abiertas antes de esta versión tienen que volver a iniciar una vez.
- **Bloqueo por cuenta** (`utils/loginGuard.js`): 8 contraseñas incorrectas en 15 min bloquean la cuenta
  15 min (personal y estudiantes), además del límite por IP. En la computadora del servidor no aplica.
- **Avisos de seguridad** (categoría `security`, solo admin): equipo nuevo pidiendo acceso y cuenta bloqueada.
- **Registro de estudiantes con activación** por defecto (`STUDENT_REQUIRE_APPROVAL=true`; `npm start` lo
  cambia una vez en `.env`).
- `/api/items/catalog` ahora pide sesión de estudiante; se quitó `authenticateAny` (no se usaba y no
  verificaba el equipo).
- **QR para salones** (`/qr`, solo admin): carteles imprimibles (uno por hoja carta) y PNG por salón. El QR
  abre `/student/qr?salon=A`, que deja el salón elegido en el pedido. Generador de QR propio
  (`utils/qrcode.js`, sin librerías), verificado decodificando con OpenCV.
- `GET /api/server/addresses` (admin): nombre `.local`, puerto e IPs para armar el QR.

## Cuentas recordadas en el equipo

- "Cuentas en este equipo" ya no guarda cuentas de estudiantes (y borra las que había): en las
  computadoras compartidas del laboratorio se veían nombres y números de control de otros alumnos.
- En el panel del personal, la cuenta solo se recuerda si se marca "Mantener la sesión iniciada";
  si se entra sin marcarla, se quita de la lista.

## Perfil y avisos del alumno

- Migración `011_alumno_perfil`: `student_sessions` (una fila por inicio de sesión; su id va en el
  token como `sid` y se verifica en cada petición) y `student_notifications`.
- Menú del alumno al dar clic en su nombre: **Mi perfil** (datos completos, material sin devolver),
  **Cambiar contraseña** (cierra la sesión en los demás dispositivos), **Dispositivos** (interruptor
  "Mantener la sesión iniciada", lista de dispositivos con sesión abierta, cerrar uno o todos los demás)
  y **Cerrar sesión** (ahora también avisa al servidor).
- Campana en el portal del alumno: aviso cuando el personal **aprueba** su pedido (qué recoger y hasta
  cuándo devolverlo) o lo **rechaza** (con el motivo). "Mis pedidos" se actualiza sola al llegar un aviso.
- Rutas: `GET/DELETE /api/students/me/sessions[/:id]`, `POST /api/students/logout`,
  `GET /api/students/me/notifications`, `POST /api/students/me/notifications/read`;
  `POST /api/students/refresh` acepta `{ remember }`.
- Las sesiones de alumno abiertas antes de esta versión tienen que volver a iniciar una vez.
- Se quitaron los emojis de la interfaz (saludo del alumno y avisos del panel) y se cambiaron por íconos.

## Panel más fácil de entender y borrar cuentas

- Ayuda en cada sección (`components/ui/SectionHelp.jsx`, textos en `utils/sectionHelp.js`): para qué
  sirve, pasos y consejos; se puede ocultar y queda oculta en ese navegador.
- Menú lateral agrupado (Día a día, Inventario, Consultas, Administración) con descripción al pasar el
  mouse; "Dashboard" ahora se llama "Inicio".
- **Reportes** como sección propia (`/reports`): 1) elegir periodo, 2) elegir reporte. Cada reporte dice
  para qué sirve y qué trae, con botón "Descargar para Excel" (antes era una línea chica que decía CSV).
- Pedidos: "Confirmar entrega" pasó a "Aprobar pedido" (el material se aparta y al alumno le llega el aviso).
- Historial: el detalle se muestra legible ("Artículos: 2 · Alumno: …") en lugar de JSON.
- **Borrar cuentas por completo** (solo admin): `DELETE /api/users/:id` y `DELETE /api/students/:id`
  con `{ confirm }`. Solo cuentas desactivadas (o registros pendientes de alumno); nunca la propia ni el
  último admin; un alumno con material sin devolver no se puede borrar. Se borran cuenta, pedidos,
  sesiones y avisos; los préstamos devueltos se conservan anonimizados y la bitácora se limpia de su
  nombre, usuario y número de control (`utils/scrub.js`).

## Dirección sin número de puerto

- El servidor también escucha en el puerto 80 (`PUERTO_80=si` por defecto): la dirección queda
  `http://prestamos.local`. Si el navegador del celular intenta `https` primero, falla al instante y
  regresa solo a `http` (con `:3001` algunos navegadores se quedaban en "no puede proporcionar una
  conexión segura"). Si el puerto 80 está ocupado o sin permiso, sigue solo con el 3001 y lo avisa.
- La consola y el QR usan la dirección sin número cuando el puerto 80 está abierto.

## Importar y formularios explicados paso a paso

- Importador (`components/ImportModal.jsx`) guiado: pasos 1-2-3, instrucciones antes de subir el
  archivo, aviso de cuántos datos se reconocieron, tabla "dato del sistema → columna de tu archivo →
  ejemplo de tu primera fila" (opcional, se abre sola si falta algo obligatorio), categorías explicadas y
  la decisión de qué hacer con lo que ya existe como dos opciones con su explicación (y aviso si el
  archivo no trae Código). Resultado final explicado en palabras.
- Explicaciones en los formularios más usados: artículo (código, nombre, descripción visible al alumno,
  cantidad, stock mínimo, visibilidad, observaciones internas), devolución (qué pasa con cada estado),
  nuevo préstamo (número de control) y cuentas del personal (usuario y qué puede hacer cada rol).

## Importar Excel desordenado y completar a mano

- Encuentra sola la fila de títulos (aunque arriba haya un título o datos sueltos) y se puede corregir.
- Filas con un solo texto ("CABLES", "ROUTERS") se usan como categoría de las filas de abajo (se puede desactivar).
- Ignora filas de TOTAL y encabezados repetidos; "-", "N/A", "S/N" cuentan como vacío.
- Cantidades escritas a mano: "10 pzas", "1,200", "6.0".
- Si la columna "No." es solo numeración (1, 2, 3…) no se usa como código.
- La vista previa es editable: se corrige o completa cualquier celda, se puede ver solo lo que falta y
  rellenar de una vez todas las celdas vacías de un dato (también datos que no vienen en el archivo).
  Una columna obligatoria que no viene ya no bloquea: se rellena.

## Guía con Ponchito

- Mascota propia del laboratorio: **Ponchito**, "primo" de Tibu (Kozmok): misma figura y estilo (inclinado,
  contorno oscuro, sombra sólida, carita oscura con ojos amarillos) pero de constructor, con casco de obra,
  cinturón de herramientas y un cable de red como cola (`components/guide/Mascota.jsx`).
- Botón **Guía** en Inicio (junto a Actualizar) → panel para elegir sección → recorrido guiado: se ilumina
  cada elemento y Ponchito explica qué es y cómo se usa. Teclado: → siguiente, ← atrás, Esc salir.
  Los pasos de elementos que no están en pantalla (tabla vacía, solo admin) se saltan solos.
- Recorridos: "Conoce el panel" y uno por cada sección (`components/guide/tours.js`). Se marcan como
  vistos; también se abren con "Enséñame paso a paso" en la ayuda de cada sección.
- El menú lateral se movió a `components/layout/navGroups.js` (lo comparten el menú y la guía).

## Un solo inventario (el general manda)

- Todo nace en el **Inventario general**; **Inventario préstamos** solo elige qué parte se presta
  (**Agregar desde inventario general**). Ya no hay "Nuevo artículo" ni importación en préstamos
  (`POST /api/items` y `/api/items/import` responden 409 con la explicación).
- Reglas: el general no puede quedar con menos piezas que las que están en préstamos (ni de baja ni
  eliminado mientras tenga); préstamos no puede tener más piezas que su registro del general.
- Importación del general con columna opcional **"Unidades para préstamo"**.
- Migración `012_inventario_unico`: crea un registro `LAB-###` enlazado para cada artículo de préstamo
  que no lo tenía y sube la cantidad del general si era menor que la de préstamos.
- En el menú, *Inventario general* va antes que *Inventario préstamos*.
- Datos de prueba: un solo archivo, `docs/datos-prueba/inventario-general-prueba.xlsx`.

## Visor del archivo al importar

- **Ver mi archivo** en el paso "Revisa": la hoja tal como viene, con letras de columna y números de fila
  como en Excel, qué dato del sistema sale de cada columna y colores por fila (títulos, secciones,
  ignoradas, se saltan, con problema; el motivo aparece al pasar el mouse). Clic en el número de una
  fila para usarla como fila de títulos (`components/import/FileViewer.jsx`).

## Seguridad (https, confirmación, inactividad, respaldo cifrado)

- **https para el personal** (opcional, **apagado por defecto** con `HTTPS=no`) con certificado propio del laboratorio, creado sin programas extra
  (`utils/certs.js`): CA de 10 años limitada a `.local` e IPs privadas (Name Constraints) y certificado del
  servidor de 397 días que se rehace si cambia la IP o está por vencer. Servidor https en `HTTPS_PORT` (3443).
  `STAFF_HTTPS=obligatorio`: el login y la API del personal responden 403 `HTTPS_REQUIRED` por http salvo en la
  PC del servidor. Página pública `/conexion-segura` y `/certificado-laboratorio.crt`. Cookie del equipo con
  `Secure` cuando llega por https.
- **Confirmar contraseña** (`middleware/requireConfirm.js`, `POST /api/auth/confirm`): permiso de 5 minutos
  atado a la cuenta, al equipo y a la contraseña actual. El panel lo pide solo (`ConfirmPasswordHost`,
  interceptor de `api/client.js`) y repite la petición.
- **Cierre por inactividad** del personal (`IdleGuard`, `STAFF_IDLE_MINUTES`, 20 por defecto), sincronizado
  entre pestañas.
- **Copia de seguridad cifrada**: `POST /api/backup` con clave; `npm run descifrar-respaldo`. Además el respaldo
  ahora incluye equipos del personal, sesiones y avisos, y borra las filas iniciales antes de insertar
  (antes la restauración fallaba por `form_materials` duplicado).
- Bloqueos por intentos guardados en la base de datos (migración `013_login_guard`); aviso a los admins también
  si se bloquea al confirmar una acción.
- Aviso si PostgreSQL acepta conexiones desde la red; `npm run revisar-seguridad` (`npm audit`).
- Ponchito sin boca.

## Defensas de Kozmok

- `middleware/inputGuard.js`: filtro de inyección SQL (bloquea y registra), limpieza de HTML contra XSS y
  verificación de origen contra CSRF; `Cache-Control: no-store` en la API.
- Bitácora de seguridad (`security_events`, migración `014`), página *Administración → Seguridad* y aviso a la
  campana en lo de severidad alta. Se registran también cuentas bloqueadas, exceso de peticiones y tokens falsos.
- Política de contraseñas de Kozmok (servidor y formas, con lista en vivo `PasswordRules`).
- Retraso progresivo en contraseñas equivocadas; bloqueo de cuentas de alumno también registrado.
- `npm run prueba:seguridad`: ataques simulados (como `pruebas-seguridad` de Kozmok).

## Red local lista y preparada para publicar

- `PUBLIC_URL` (`utils/publicUrl.js`): al publicar detrás de un proxy o túnel con https, redirección http→https,
  HSTS, cookies `Secure`, CORS y CSRF con esa dirección, QR con la dirección pública y https obligatorio para el
  personal que entra desde internet. Vacío = solo red local, como hasta ahora.
- Sesiones atadas al navegador (`browserTag`, claim `ub`): una sesión copiada a otro navegador se rechaza, se
  cierra (alumnos) y se registra como `sesion_robada` (alta). No se rompe con actualizaciones del navegador ni con
  "versión de escritorio".
- `npm run firewall` (Windows, como administrador): abre los puertos del sistema y mDNS solo para la red local.
- README: uso en la red del laboratorio, recomendaciones de Wi-Fi y cómo publicarlo.

## Guía apagada

- La guía de Ponchito queda apagada por ahora (`GUIDE_ENABLED = false`): no aparece el botón **Guía** ni
  "Enséñame paso a paso". Las ayudas de cada sección siguen. El código se conserva para encenderla después.

## La PC del servidor se reconoce por cualquier dirección

- Antes solo contaba como "esta computadora" si se entraba por `localhost`; por `prestamos.local` o por su IP
  pedía aprobar el equipo. Ahora cualquier IP propia del servidor cuenta como local (`isLocalRequest`).

## El nombre `.local` no abría en los celulares

- Era el firewall del servidor: se corrige una vez con `npm run firewall`. La página de QR avisa que se pruebe antes
  de imprimir y deja elegir la IP como respaldo.
- `utils/mdns.js`: responde por la tarjeta de red correcta cuando el servidor tiene varias, se anuncia al arrancar
  y al cambiar de red, y contesta las preguntas de IPv6 para que el celular no se quede esperando.
- README: cómo tener un nombre que abra en todos los equipos (registro DNS + `PUBLIC_URL=http://...`).

## Registro: el nombre quedaba con el número de control

- El navegador confundía los campos al guardar o rellenar cuentas. Ahora cada campo indica qué es (`autoComplete`).
- El registro rechaza un nombre con números o sin letras (en la página y en el servidor).

## Autorizar o bloquear equipos daba "Error interno del servidor"

- PostgreSQL no podía deducir el tipo de `$2` en `devices.controller.js`; ahora se indica (`$2::varchar`).

## Un solo inventario con «Se presta»

- Inventario general e Inventario préstamos se unen en **Inventario** (migración `015`): cada artículo tiene la
  casilla **«Se presta»** y los datos del general (marca, serie, ubicación, estado físico…). `lab_assets` queda
  como respaldo con `merged_item_id`; se quitó `/api/assets`.
- Solo lo que se presta sale en el catálogo, en Préstamos, en pedidos y en solicitudes en papel; el servidor lo
  valida (`lockItemsForLoan`, pedidos). Los materiales del formato en papel se marcan como «Se presta».
- `PATCH /api/items/:id/lendable`, alta y edición de artículos de nuevo en `/api/items`, importación con
  columna "Se presta". Las columnas `DATE` se leen como texto (sin corrimiento por zona horaria).

## Tarjetas de préstamo

- `LoanCard`: tarjeta tipo "Solicitud de material" en Préstamos (con vista de tabla) y en el inicio del alumno.
  `GET /api/loans` trae ahora el material de cada préstamo y la carrera.
- Con muchos préstamos no se satura: las tarjetas se agrupan (Vencidos, Vencen en menos de 24 h, Al corriente,
  Devueltos), cada grupo se puede plegar y enseña pocas a la vez con "Mostrar más"; la tarjeta muestra hasta 3
  materiales y el detalle tiene todo.

## Importador de Excel como asistente

- Pasos *Archivo → Columnas → Categorías → Completar*, barra de avance, "Ir a la que falta", pregunta rápida
  «¿Se presta?», listas Sí/No y de estado físico en la tabla, categorías nuevas que se crean solas y descarga
  del archivo acomodado con la columna "Qué falta".

## Cartel QR

- El nombre del Wi-Fi va en su propio renglón y ya no descuadra el cartel.

## Estilo nuevo en todo el sistema

- `styles/theme.css` (se carga al final): vino y oro sobre fondo neutro, letras Unbounded (títulos, logo, cifras)
  y Figtree (todo lo demás) incluidas en el sistema (`@fontsource-variable`, sin Google Fonts: funciona sin internet).
- Menú como patch panel: la sección activa lleva riel dorado y LED verde.
- Sin MAYÚSCULAS en etiquetas, encabezados de tablas ni menú; filtros en una sola barra; ayuda de cada sección
  cerrada por defecto ("¿Cómo se usa?").
- Portal de alumnos con los mismos colores y letras (antes azul y verde); cifras del alumno en un renglón en el celular.

## Pulido general

- Inicio: préstamos abiertos como renglones con LED (rojo vencido, ámbar por vencer) y la fecha igual que en las
  tarjetas ("Venció hace 18 h"); la cifra "Artículos para prestar" (antes "Disponibles").
- Plurales correctos en todo el sistema ("1 artículo", "3 artículos") con `utils/plural.js`.
- Préstamos se cargan de 100 en 100 con "Cargar más" (usa la paginación que ya tenía `/api/loans`).
- Celular: tablas con desplazamiento, filtros apilados, cifras de Inicio en dos columnas y logo completo.
- Sin mayúsculas ni azules sueltos en el resto de pantallas; etiquetas de rol y PDF del inventario en vino y oro.

## Mejor uso del espacio

- Mi perfil en dos columnas (foto y nombre a la izquierda, datos a la derecha; contraseñas nueva y de confirmación
  lado a lado). Nuevo usuario en dos columnas con el rol como dos opciones.
- Las páginas usan todo el ancho en pantallas grandes (sin tope de 1480 px); Copia de seguridad ya no queda
  centrada y angosta; las tarjetas de Reportes se estiran para llenar el renglón.

## Carrito del alumno que no se pierde

- `utils/studentCart.js`: un solo carrito para Catálogo y Nuevo pedido, guardado en el navegador por alumno.
  Sobrevive al cambiar de pantalla o recargar, se sincroniza entre pestañas y se vacía al enviar el pedido.
  El menú del portal muestra cuántas piezas hay en el carrito.

## Detalle del préstamo ordenado y fechas límite sin trampas

- `LoanDetail.css` nunca se importaba: los datos salían pegados ("No. Control22151208"). Ahora se carga y el
  detalle va en celdas (etiqueta arriba, valor abajo), con el estudiante y su número de control juntos.
- La fecha límite no puede quedar en el pasado: los selectores no dejan elegir antes de ahora y el servidor lo
  rechaza al prestar, aprobar un pedido, capturar una solicitud en papel o cambiarla al modificar un préstamo
  (`parseDueDate`). Dejarla igual en un préstamo ya vencido sí se permite.
- Migración `016`: `loans.registered_at` guarda cuándo se capturó de verdad cada préstamo (la pone el servidor).
  En una solicitud vieja en papel, el detalle muestra la fecha de la hoja y "Capturado en el sistema el …".

## Portal de alumnos en azul

- El portal de alumnos (login, registro, inicio, catálogo, pedidos) usa azul en claro y en oscuro; el panel del
  personal se queda en vino y oro. Se activa con `html:has(.student-layout|.sauth-page)` en `theme.css`, y las
  tarjetas de acción del alumno usan `--st-card1` / `--st-card2`.

## QR para el personal

- "QR para salones" pasa a **Códigos QR** con dos pestañas: Alumnos (los carteles de siempre) y **Personal**: una
  tarjeta con QR a `/login` para servicio social y encargados, con los pasos (cuenta, aprobar el celular) y
  botones para imprimir, descargar PNG, copiar el enlace o compartirlo desde el celular.

## Tarjetas de préstamo tipo boleto

- Rediseño de `LoanCard`: iniciales del alumno, fecha límite grande en el color del estado, barra con el tiempo del
  préstamo que ya pasó, línea perforada con muescas y abajo el material con su cantidad. Sin datos repetidos
  (la etiqueta de estado solo aparece cuando agrega algo, como "Devolución parcial").
- Aviso del alumno sin punto doble ("02:22 a.m..").

## Fotos adjuntas que se pueden quitar

- En **Solicitudes en papel** y en el detalle de un préstamo, la foto de la hoja tiene **Quitar foto**
  (por si se subió la equivocada). Queda registrado en el historial.
- En el inventario, la foto de un artículo se puede quitar aunque ya no esté marcado como «Se presta».

## Visor del Excel a pantalla completa

- Al importar, **Ver mi archivo** abre el Excel en toda la pantalla con zoom (80 %–180 %, se recuerda).
  `Esc` cierra solo el visor, no la importación.

## Conteo físico del inventario

- Nueva sección **Inventario → Conteo**. Se empieza un conteo (todo o una categoría) y se escanean las
  etiquetas con el lector, se escribe el código o se toma **foto** de la etiqueta en el celular.
  Cada escaneo suma uno; también se puede corregir la cantidad a mano.
- «Debería haber» = lo que está en el laboratorio (disponible + en revisión + dañado), sin lo prestado.
- Filtros: sin contar, faltan, sobran, cuadran. Se puede descargar para Excel.
- Al **terminar**, lo que no se contó queda en 0 y el conteo se guarda tal cual. Un admin puede
  **Ajustar inventario** una sola vez para que las cantidades queden como se contaron.
- Solo puede haber un conteo abierto a la vez. Migración `017_conteo_fisico` (se aplica sola).

## Copias de seguridad automáticas

- El servidor guarda una copia completa **cada día** en `backend/respaldos/` (o la carpeta de `BACKUP_DIR`)
  y conserva las últimas 30 (`BACKUP_KEEP`). Si el servidor estuvo apagado a la hora (`BACKUP_HOUR`, 2:00),
  la hace al encenderlo. También copia las fotos nuevas a `respaldos/fotos/`.
- Con `BACKUP_PASSWORD` en el `.env` salen cifradas; si no, como `.sql` normal.
- En **Copia de seguridad** se ven las copias guardadas y hay un botón **Hacer copia ahora**.
- En **Inicio**, el admin ve un aviso si llevan 3 días o más sin copia.
- Restaurar: `psql -U postgres -d lab_inventory -f respaldo-auto-….sql` (si está cifrada, primero
  `npm run descifrar-respaldo -- archivo.sql.cifrado`).

## Avisos de devolución por correo (opcional)

- Si en `backend/.env` se configura un correo (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`), cada
  préstamo de un alumno recibe **un correo la mañana del día que vence** (desde `MAIL_NOTICE_HOUR`, 8:00) y
  **otro si se le pasa la fecha**. Nunca más de esos dos por préstamo, y nada de madrugada.
- El alumno pone su correo (o apaga los avisos) en **Mi cuenta → Mi perfil**. Con `STUDENT_EMAIL_PATTERN`
  (ej. `L{control}@toluca.tecnm.mx`) se usa el correo de la escuela de quien no puso uno.
- **Usuarios → Avisos por correo** (admin): si está activo, cuántos se enviaron o fallaron, correo de prueba
  y «Revisar avisos ahora». Si no está configurado, muestra cómo hacerlo.
- Usa el paquete `nodemailer` (se instala solo con `npm start`; necesita Node 20 o más nuevo).
  Migración `018_avisos_correo`.

## Manual para nuevas generaciones

- Nueva sección **Consultas → Manual** (para todo el personal): primer día, encender y apagar, qué hacer en
  el turno, cada sección, fin de semestre, problemas comunes y cómo actualizar.
- **Imprimir o guardar PDF** saca una versión limpia en hoja carta (sin menú).
- «Cada sección» se arma con las mismas ayudas de **¿Cómo se usa?** (`utils/sectionHelp.js`): si cambias una
  pantalla y su ayuda, el manual se actualiza solo.

## Sesiones sin falsas alarmas (mismo criterio que Kozmok)

- Antes, si el navegador «se presentaba» distinto (vista de celular de las herramientas F12, modo escritorio),
  el sistema lo tomaba como **sesión robada**, sacaba a la persona y lo marcaba como alerta «Alta».
- Ahora, como en Kozmok (`compararNavegador`):
  - **Actualización del navegador:** no cuenta.
  - **Mismo navegador desde otra red** (Wi-Fi ↔ datos, otra red): es la misma persona, la sesión sigue.
  - **Vista de celular de F12** en la misma computadora (misma red o mismo equipo autorizado): la sesión
    sigue y se anota una vez cada 30 min como «Vista de celular en la computadora» (baja). También el camino
    de regreso: sesión abierta en vista de celular y luego en vista normal.
  - **Cualquier otra cosa** (otro navegador, aunque sea en la misma red, o la sesión en otro equipo): se cierra
    esa sesión y se anota «Sesión copiada a otro equipo» (alta).

## Correos para cuentas y pedidos (programados, APAGADOS)

Todo queda listo pero apagado (`CORREOS=off`). Para encenderlo: `CORREOS=on` y los datos de un correo
(`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) en `backend/.env`, y reiniciar. Con `CORREOS=off`
el sistema funciona exactamente como antes.

- **Registro con correo de la escuela:** al registrarse, al alumno le llega a su correo institucional
  (`STUDENT_EMAIL_PATTERN`, ej. `L{control}@toluca.tecnm.mx`) un enlace para confirmar que es suyo. Al
  abrirlo **la cuenta se activa sola**, sin ir al laboratorio (`CORREO_ACTIVA_CUENTAS=off` para que solo
  quede como "correo confirmado" y la active el personal). `CORREO_PERSONAL` recibe aviso de cada registro.
- **Bienvenida** cuando se activa la cuenta.
- **«¿Olvidaste tu contraseña?»** manda un enlace (sirve 1 hora, una sola vez) para que el alumno ponga una
  nueva él mismo, sin ir al laboratorio. Si no tiene correo, la solicitud llega al personal como antes.
- **Pedido aprobado o rechazado** por correo, además de los avisos de devolución que ya existían.
- **Aviso de seguridad** cuando se cambia la contraseña.
- **Usuarios → Estudiantes → Nueva cuenta:** el personal crea la cuenta con una **contraseña provisional**
  (funciona aunque los correos estén apagados: se muestra una vez para dársela en persona). Al entrar, el
  alumno tiene que poner su propia contraseña.
- En el historial de cada alumno, sección de **cuenta y soporte**: su correo (y si lo confirmó), cuándo
  cambió su contraseña, quién creó la cuenta, **Enviar enlace para contraseña nueva**, **Contraseña
  provisional** (admin) y los correos que se le han enviado.
- **Usuarios → Correos** (antes «Avisos por correo»): si están encendidos, qué manda el sistema, prueba de
  envío y los últimos correos que salieron o fallaron.
- Las contraseñas **no se guardan ni se pueden ver** (solo su huella bcrypt): para ayudar a alguien se le
  manda el enlace o una provisional.
- Migración `020_correos_cuentas`.

## Lector de códigos de barras: apagado por ahora

- Todo lo del lector queda programado pero **apagado**, porque por ahora todo se captura a mano:
  sin etiquetas con código de barras, sin «escanear» en Nuevo préstamo, Inventario ni Conteo.
  El Conteo se hace buscando cada artículo y escribiendo la cantidad.
- Cuando tengan lector: en `backend/.env` pon `ESCANER=on` y reinicia el sistema. Aparecen el botón
  **Etiquetas**, el lector en **Conteo** (también foto con el celular), la credencial escaneada en
  **Nuevo préstamo** y el Enter que abre el historial en **Inventario**. Las ayudas cambian solas.

## Préstamo con la credencial (con `ESCANER=on`)

- En **Nuevo préstamo**, escribe el número de control y Enter (o escanea la credencial, con el lector activo):
  aparece el nombre, la carrera y si tiene préstamos vencidos o está bloqueado. Lee el número aunque la credencial traiga letras o guiones.
  También funciona escaneándola en el buscador de artículos.

## Historial completo de cada pieza

- El historial del artículo ahora tiene pestañas: **Préstamos**, **Mantenimiento** (qué le pasó y qué se
  hizo) y **Conteos y cambios**. Muestra también si está apartado en una reserva.
- En **Inventario**, escanea una etiqueta en el buscador y presiona Enter: se abre su historial.

## Reservas para otro día

- Nueva sección **Día a día → Reservas**: apartar material para una práctica (día y horario). El sistema dice
  si alcanza en ese horario, contando lo prestado y otras reservas.
- Los alumnos pueden pedir una reserva desde **Nuevo pedido → ¿Para cuándo? → Otro día**. Llega «Por
  confirmar»; al confirmarla o rechazarla les llega el aviso. Pueden verla y cancelarla en Mis pedidos.
- Mientras una reserva esté activa, ese material **no se puede prestar** si no regresaría antes de que
  empiece (el sistema dice cuántas piezas sí se pueden prestar).
- El día de la reserva, **Entregar** crea el préstamo; vence cuando termina la reserva.
- En Inicio aparece un aviso con las reservas de hoy y las que esperan confirmación.

## Disponibilidad en el catálogo

- El catálogo de los alumnos dice cuántas hay **ahora** y, si todas están prestadas, **cuándo se libera** la
  próxima («se libera hoy a las 2:00 p. m.»). Lo apartado en reservas de las próximas horas no se ofrece.

## Bloqueo por retrasos

- Si un alumno devuelve tarde **3 préstamos en 120 días**, no puede pedir desde el portal durante 7 días
  (se configura en `.env`: `LATE_LIMIT`, `LATE_WINDOW_DAYS`, `LATE_BLOCK_DAYS`). En ventanilla sí se le puede prestar.
- El alumno ve un aviso con la fecha en que podrá volver a pedir, y otro cuando le falta un retraso para el bloqueo.
- En **Usuarios → Estudiantes → historial** se ve cuántos retrasos lleva; un admin puede **Perdonar retrasos**.

## Reporte bimestral en PDF

- **Reportes → Resumen del periodo → Descargar PDF**: portada con las cifras, el texto redactado y tablas
  de lo más prestado, puntualidad, pedidos, daños con el nombre del alumno, mantenimiento y el último conteo.
- El texto redactado ahora también habla de mantenimiento, conteo físico y reservas.

## Panel de uso

- Nueva sección **Consultas → Uso**: préstamos por día, mapa de calor por día y hora, aulas, cómo regresó el
  material y lo más prestado, del último mes, bimestre o semestre.

## Mantenimiento de equipos

- Nueva sección **Inventario → Mantenimiento**: cada pieza en revisión o dañada con qué le pasa, desde cuándo
  y de qué préstamo regresó así. Se crea sola al registrar una devolución dañada, incompleta o para revisión.
- **Reportar una falla** para una pieza del laboratorio que falla. Acciones: **Ya quedó** (vuelve a disponible),
  **Está dañada / A revisión**, **Nota** y, para un admin, **Baja**.
- Las piezas que ya estaban en revisión o dañadas al actualizar quedan como pendientes.
- Migración `019_reservas_mantenimiento_retrasos` (se aplica sola).

## Arranque con doble clic

- `iniciar-sistema.bat`: arranca el sistema con doble clic y lo reintenta si se cae.
- `arranque-automatico.bat`: hace que se abra solo al iniciar sesión en Windows (abrirlo otra vez lo quita).

## Sesiones más seguras (como en Kozmok)

- **La sesión va en una cookie que el JavaScript de la página no puede leer** (HttpOnly, SameSite=Strict,
  solo para `/api`). Antes vivía en el almacenamiento del navegador, al alcance de cualquier script.
  Personal y alumnos tienen cada uno su cookie, así que pueden tener sesión a la vez en el mismo navegador.
  Al actualizar, **todos tienen que volver a iniciar sesión una vez**.
- La cookie se renueva sola mientras se usa el sistema. «Mantener la sesión» la guarda 30 días; sin marcarlo,
  se borra al cerrar el navegador.
- **Cerrar sesión la cierra en el servidor**: si alguien se hubiera copiado la cookie, deja de servir.
  Las sesiones del personal ahora también quedan en la base (tabla `staff_sessions`, va en el respaldo).
- **Cierre por inactividad en el servidor**, no solo en la pantalla:
  - Personal: `STAFF_IDLE_MINUTES` (20 por defecto). Queda registrado en Seguridad como evento normal.
  - Alumnos que **no** marcaron «Mantener la sesión»: `STUDENT_IDLE_MINUTES` (60 por defecto).
  - Las revisiones automáticas de la página (avisos, listas que se refrescan) no cuentan como uso.
- **Cada evento de Seguridad trae un veredicto**: si es normal o no, qué significa y qué hacer. Toca un
  evento para verlo. El aviso de arriba solo cuenta lo que está fuera de lo normal. Los eventos viejos
  toman el veredicto de su tipo.
- Para scripts sigue funcionando `Authorization: Bearer …`.

## Solicitudes en papel: foto girada y nombre → número de control

- Si la foto viene de lado o al revés, se endereza sola (prueba las 4 orientaciones y ve en cuál encajan
  las líneas de la tabla). También decide si es hoja completa o solicitud suelta.
- La hoja solo trae el nombre: al escribirlo, el sistema sugiere a quién corresponde (cuentas de alumnos y
  alumnos sin cuenta que ya pidieron material con su número de control). No importan acentos, el orden de
  nombres y apellidos ni una letra mal leída. Al elegirlo se llenan el número de control y la carrera.
- Arriba del campo se ve el recorte del nombre escrito a mano, para no tener que abrir la foto.

## Mantenimiento técnico (diciembre)

- **Node 20 o más nuevo** es obligatorio ahora. Si el equipo tiene uno más viejo, `npm start` lo dice y no
  arranca: instala la versión LTS de nodejs.org encima.
- **0 vulnerabilidades** en `npm audit` (backend y frontend): bcrypt 6, react-router 7, vite 6 y nodemailer 10.
  Las contraseñas guardadas siguen funcionando igual.
- Se quitó el aviso `DEP0190` que salía al arrancar en Windows.
- La página carga más rápido: la librería de PDF (~400 KB) solo se baja al generar un PDF, y React va en un
  archivo aparte que el navegador guarda entre actualizaciones (el archivo principal bajó de 1.1 MB a 0.5 MB).
- Pruebas nuevas con base de datos real: esquema y migraciones (que cada una se pueda volver a correr),
  importador de Excel y conteo físico. Necesitan PostgreSQL:
  `TEST_PG_URL=postgres://postgres:CLAVE@localhost:5432/postgres npm test` (crean y borran una base temporal).
  Sin esa variable, `npm test` corre solo las pruebas que no necesitan base.

## Mantenimiento

- Migraciones versionadas en `src/db/migrations.js`. Para un cambio nuevo: agrega una migración al final
  **y** actualiza `schema.sql`.
- Validación y errores centralizados (`src/utils/http.js`, clase `HttpError`) en lugar de comparar textos.
- Paginación opcional (`?limit=&offset=`, total en la cabecera `X-Total-Count`) en préstamos, pedidos,
  estudiantes y bitácora. Sin `limit` responden igual que antes.
- `myOrders` usa una sola consulta (antes una por pedido).
- El respaldo se genera en partes, dentro de una transacción de solo lectura y envuelto en `BEGIN/COMMIT`.
  **Las fotos ya no van en el .sql:** respalda también la carpeta `backend/uploads/`.
- Pruebas: `npm test` (validaciones, CORS y CSV; no necesitan base de datos).
