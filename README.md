# Sistema de Préstamos — Laboratorio de Redes

Proyecto completo: backend (Node + Express + PostgreSQL) y frontend (React + Vite).
La página y la API salen del **mismo servidor y la misma dirección**, con un nombre fijo en la red local
que no cambia aunque cambie la IP de la computadora.
Los cambios respecto a la versión anterior están en `CAMBIOS.md`.

## Requisitos

- Node.js 20 o más reciente (`node -v`; si tienes una versión vieja, `npm start` te avisa)
- PostgreSQL encendido, con la base que ya usabas (o una nueva)

## Arranque (un solo comando)

Desde la carpeta principal del proyecto:

```bash
npm start
```

La primera vez hace todo solo:

1. Si no existe `backend/.env`, lo crea desde `backend/.env.example` con un `JWT_SECRET` nuevo.
   **Ábrelo y pon los datos de tu PostgreSQL** (`DB_PASSWORD`, etc.) y vuelve a correr `npm start`.
2. Instala las dependencias de `backend/` y `frontend/` (solo si faltan o cambió algún `package.json`).
3. Compila la página en `frontend/dist/` (solo si no existe o cambió el código).
4. Arranca el servidor y muestra las direcciones:

```
🚀 Servidor corriendo en http://localhost:3001
🌐 Desde otros equipos de la red:
   Con nombre fijo (no cambia aunque cambie la IP):
     Personal:     http://prestamos.local:3001/login
     Estudiantes:  http://prestamos.local:3001/student/login
   Por IP (si algún equipo no abre el nombre):
     http://192.168.1.50:3001
```

### Sin terminal: con doble clic (Windows)

- **`iniciar-sistema.bat`**: doble clic y arranca (es lo mismo que `npm start`). Deja la ventana abierta;
  para apagarlo, `Ctrl + C` y `S`. Si el sistema se cae o PostgreSQL aún no enciende al prender el
  servidor, vuelve a intentar solo cada 15 segundos.
- **`arranque-automatico.bat`**: deja `iniciar-sistema.bat` en la carpeta *Inicio* de Windows, así el
  sistema se abre solo cada vez que se inicia sesión en el servidor. Abrirlo otra vez lo quita.
  Para que arranque sin que nadie escriba la contraseña de Windows, activa el inicio de sesión automático
  del servidor (`netplwiz`).

**Solo si es una base de datos NUEVA y vacía**, antes del primer `npm start` corre:
```bash
npm run db:init     # crea las tablas
npm run db:seed     # crea el usuario admin / Admin123! y categorías
```

## Dirección fija: `prestamos.local`

El servidor anuncia el nombre `prestamos.local` en la red local (mDNS, lo mismo que usan
impresoras y Bonjour), apuntando a la IP que tenga la computadora en ese momento. Así:

- Todos usan siempre la misma dirección, aunque cambie el Wi-Fi o la IP.
- El navegador conserva la sesión y las contraseñas guardadas (se guardan por dirección;
  con la IP cambiante se perdían cada vez).
- Ya no hay dos puertos (5173 y 3001): todo sale del 3001.

Funciona solo si el equipo está en la **misma red** que el servidor y el Wi-Fi deja pasar mDNS. Muchas redes
escolares no lo permiten (Wi-Fi y servidor en redes/VLAN distintas, o aislamiento de clientes); en ese caso
ningún celular abre el nombre aunque la IP sí funcione. Primero corre `npm run firewall`; si sigue igual, elige la
IP en **QR para salones**.

Para tener un nombre que abra en todos los equipos:

1. Pon una **IP fija** al servidor.
2. Pide a quien administra la red un registro DNS tipo **A** hacia esa IP (por ejemplo `prestamos.escuela.edu.mx`).
3. En `backend/.env` pon `PUBLIC_URL=http://prestamos.escuela.edu.mx`, reinicia y vuelve a imprimir los QR.

Para cambiar el nombre usa `MDNS_NOMBRE=otro` en `backend/.env`; para apagarlo, `MDNS_NOMBRE=no`.

> Si Windows pregunta por el firewall al arrancar, permite el acceso en **redes privadas**
> (puerto 3001 y mDNS 5353/UDP). No lo permitas en redes públicas.
> Si la red de la escuela aparece como **pública** y los celulares no abren la página, corre una vez
> `npm run firewall` en una terminal **como administrador**: abre los puertos del sistema solo para
> equipos de la misma red (nadie de internet ni de otra red puede entrar). `npm run firewall -- quitar` la borra.

## Uso en la red del laboratorio (alumnos desde celular o laptop)

1. La computadora del servidor, de preferencia **conectada por cable** y con IP reservada en el router.
2. `npm start` y, si hace falta, `npm run firewall` (arriba).
3. Imprime los carteles en **QR para salones**: el alumno escanea, se registra (queda pendiente hasta que el
   personal lo active) y hace sus pedidos desde su celular o laptop.

Mientras el sistema esté solo en la red local va por http (sin instalar nada en ningún equipo). Para que una red
compartida no sea un riesgo, el sistema ya:

- ata cada sesión al navegador donde se abrió: si alguien copia una sesión y la usa desde otro navegador, se
  rechaza, se cierra (alumnos) y llega una alerta a *Seguridad* y a la campana;
- pide que el equipo del personal esté **autorizado**, confirma la contraseña en acciones delicadas y cierra la
  sesión del personal por inactividad;
- bloquea cuentas tras contraseñas equivocadas y detecta inyección SQL, código HTML y peticiones de otros sitios.

Lo que más ayuda desde la red (pídelo a quien administre el Wi-Fi):

- Wi-Fi con **WPA2 o WPA3** y contraseña; nunca una red abierta.
- **Aislamiento de clientes** ("AP isolation" / "client isolation") en el Wi-Fi de alumnos: los celulares no se
  ven entre sí, así nadie puede espiar ni hacerse pasar por otro equipo. El servidor por cable sigue visible.
- Ideal: una red (o SSID) para alumnos y otra para el personal.
- Que el personal no use en el sistema la misma contraseña que en otros servicios.

## Cuando se publique en internet

No hay que cambiar código: el https lo da el hosting, un proxy (nginx, Caddy) o un túnel (Cloudflare Tunnel)
con un certificado real, y nadie instala nada. En `backend/.env`:

```
PUBLIC_URL=https://prestamos.midominio.mx
TRUST_PROXY=1
```

Con eso el sistema manda de http a https a quien entre por esa dirección, activa HSTS y cookies seguras, la
acepta en CORS y en la revisión de CSRF, la ofrece primero en los carteles QR y pide https al personal que entre
desde internet. La red local (`http://prestamos.local`) sigue funcionando igual.

## Para quien siga con el proyecto

- Cada sección del panel tiene un bloque **"¿Para qué sirve esta sección y cómo se usa?"**. Su texto
  está todo en `frontend/src/utils/sectionHelp.js`: si cambias cómo funciona una pantalla, actualiza ahí
  su explicación (también es la descripción que sale al pasar el mouse en el menú).
- **Guía con Ponchito** (*apagada por ahora*: se enciende con `GUIDE_ENABLED = true` en
  `frontend/src/components/guide/GuideContext.jsx`): en Inicio, el botón **Guía** abre un panel donde eliges la sección y Ponchito
  (la mascota del laboratorio, primo de Tibu con casco de obra) te lleva ahí y te enseña paso a paso qué hace
  cada cosa. También se abre desde "Enséñame paso a paso" en la ayuda de cada sección. Los recorridos
  están en `frontend/src/components/guide/tours.js`; para que un botón se pueda señalar, ponle
  `data-guide="nombre"`. La mascota está en `components/guide/Mascota.jsx`.
- **Reportes** tiene su propia sección en el menú: se elige el periodo y se descarga cada reporte para
  abrirlo en Excel, o se abre el *Resumen del periodo* con el texto listo para el reporte bimestral.
- **Borrar cuentas**: en Usuarios, una cuenta desactivada (o un registro de alumno pendiente) muestra el
  botón de borrar. Se pide escribir el usuario o número de control para confirmar. Un alumno con material
  sin devolver no se puede borrar; sus préstamos ya devueltos se conservan sin sus datos personales.

## QR para los salones y seguridad

En **QR para salones** (menú del admin) se imprimen carteles con un QR por aula. Al escanearlo, el
estudiante llega a su portal con el salón ya elegido. El QR no lleva ningún dato secreto: solo la dirección.

Para que nadie se cuele a la administración:

- **Equipos autorizados**: el panel del personal solo abre en equipos aprobados por un admin
  (*Usuarios → Equipos del personal*). Si alguien entra con una contraseña correcta desde un equipo nuevo,
  queda *pendiente* y llega un aviso a la campana. La computadora del servidor siempre puede entrar,
  ya sea por `localhost`, por `prestamos.local` o por su IP (desde ahí se aprueban los demás). Para apagarlo: `STAFF_DEVICES=off` en `backend/.env`.
- **Bloqueo por intentos**: 8 contraseñas incorrectas seguidas bloquean esa cuenta 15 minutos y llega un
  aviso a la campana de los admins. El bloqueo se guarda en la base de datos: reiniciar el servidor no lo quita.
- **Conexión segura (https) para el personal**: opcional y apagada por defecto, ver abajo.
- **Confirmar la contraseña en acciones delicadas**: crear, editar, desactivar o borrar cuentas del personal,
  restablecer contraseñas, borrar alumnos, aprobar o borrar equipos y descargar la copia de seguridad piden
  la contraseña otra vez (vale 5 minutos). Una sesión olvidada abierta no basta para hacer esos cambios.
- **Cierre por inactividad**: tras 20 minutos sin usar el panel (mouse, teclado o pantalla) se cierra la sesión
  del personal; un minuto antes pregunta "¿Sigues ahí?". `STAFF_IDLE_MINUTES` en `backend/.env` (0 = nunca).
- **Cuentas de estudiante con activación**: las nuevas esperan a que el personal las active, así nadie se
  registra con el número de control de otro (`STUDENT_REQUIRE_APPROVAL=false` para quitarlo).
- Revisa de vez en cuando que nadie haya pegado otro QR encima del cartel: el cartel muestra la dirección
  exacta que debe abrir.

## Conexión segura (https) para el personal (opcional, apagada)

**Está apagada por defecto** (`HTTPS=no`) para que nadie tenga que instalar nada: el sistema se usa igual que
siempre. Sin https, lo que viaja por el Wi-Fi del laboratorio va sin cifrar; las demás protecciones (equipos
autorizados, bloqueo por intentos, confirmar contraseña, cierre por inactividad) siguen activas.

Cuando el sistema sea público, el https lo dará el hosting o un proxy con un certificado real (como se
planea en Kozmok) y no habrá que instalar nada en los equipos. Si antes de eso se quiere cifrar dentro del
laboratorio, se enciende con `HTTPS=si` en `backend/.env`:

- Al arrancar, el servidor crea un **certificado propio del laboratorio** (carpeta `backend/certs/`, no se sube
  a git; la llave nunca sale de esa computadora) y abre `https://prestamos.local:3443`. Si cambia la IP, el
  certificado se rehace solo.
- **Cada equipo del personal lo instala una vez** desde `http://prestamos.local/conexion-segura` (también hay un
  enlace en el inicio de sesión): descargar → instalar como "de confianza" → entrar por la dirección https.
  Hay instrucciones para Windows, Android, iPhone y Mac, y la huella para comprobar que es el correcto.
- El certificado **solo sirve para direcciones del laboratorio** (`.local` e IPs privadas): aunque alguien
  robara la llave, no le serviría para hacerse pasar por otras páginas.
- Con `STAFF_HTTPS=obligatorio` (por defecto) el panel del personal solo funciona por https; la computadora del
  servidor siempre puede entrar por http. `opcional` permite http.
- Los **alumnos** siguen entrando por http (no hay que instalarles nada). Se usa el puerto 3443 y no el 443 a
  propósito: así el celular que intenta https solo regresa a http sin mostrar advertencias.
- Si borras `backend/certs/`, se crea un certificado nuevo y hay que instalarlo otra vez en cada equipo.
- `HTTPS_PORT` cambia el puerto.

## Defensas contra ataques (las mismas de Kozmok)

- **Contraseñas con bcrypt** (nunca se guardan en texto) y **política de contraseñas**: 8+ caracteres con
  mayúscula, minúscula, número y símbolo; no de las más usadas ni con el usuario, número de control o nombre.
  Solo aplica a contraseñas nuevas; las formas muestran una lista que se va palomeando.
- **Inyección SQL**: todas las consultas usan parámetros (`$1, $2…`), el dato nunca se pega al SQL. Además un
  filtro (`middleware/inputGuard.js`) detecta los patrones típicos (`' OR '1'='1`, `UNION SELECT`, `; DROP`,
  `pg_sleep`…), bloquea la petición y la registra. `INPUT_SQL_FILTER=registrar` solo registra.
- **XSS**: a todo texto que entra (menos contraseñas e imágenes) se le quitan las etiquetas HTML; si traía
  código, se registra. React además escapa todo lo que muestra.
- **CSRF**: lo que cambia datos debe venir de esta misma página (Origin/Referer).
- **Fuerza bruta**: límite por IP, bloqueo de la cuenta tras 8 fallos (guardado en la base) y retraso
  progresivo en cada fallo; mismo mensaje y mismo tiempo exista o no la cuenta.
- Los errores de la base nunca se muestran (mensajes genéricos) y las respuestas de la API no se guardan en caché.
- **Bitácora de seguridad**: *Administración → Seguridad* muestra cada intento (qué, cuándo, desde qué IP y
  equipo). Los de severidad alta también llegan a la campana.
- **Ataques de prueba**: con el servidor abierto, `npm run prueba:seguridad` intenta inyección SQL, XSS, CSRF,
  sesiones falsas y adivinar contraseñas; todo debe salir rechazado (✔).

## Seguridad de la dirección única

- Página y API en el mismo origen: CORS solo acepta la red local (o lo que pongas en `CORS_ORIGINS`).
- Cabeceras de seguridad en todas las respuestas: `Content-Security-Policy` (solo código de este
  servidor), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- El límite de intentos de inicio de sesión solo cree la IP real a un proxy de esta misma
  computadora (`TRUST_PROXY=loopback`): un equipo de la red no puede falsificar su IP.
- `HOST=127.0.0.1` en `backend/.env` cierra el sistema a la red (solo esta computadora).
- `prestamos.local` solo funciona dentro de la red local; no expone el sistema a internet.
- PostgreSQL debería aceptar conexiones solo de la misma computadora: si `listen_addresses` no es `localhost`,
  el servidor lo avisa en la ventana y en la campana.
- `npm run revisar-seguridad` revisa si las librerías tienen fallas conocidas (necesita internet); córrelo
  de vez en cuando y actualiza con `npm update` en `backend` y `frontend`.

## Actualizar el sistema en el servidor

Las actualizaciones se bajan de GitHub con git (así nunca se pierde `backend/.env` ni las fotos de
`backend/uploads`, que no están en el repositorio):

1. Haz una **copia de seguridad** desde la app (por si acaso).
2. En la ventana del sistema presiona **Ctrl + C**.
3. En una terminal, dentro de la carpeta del proyecto:
   ```bash
   git pull
   npm start
   ```
   `npm start` instala lo que falte, compila la página y aplica los cambios a la base de datos.

Si `git pull` dice que hay cambios locales que se perderían, no los borres: avisa a quien mantiene el
proyecto. No se sube el sistema desde el panel (con un ZIP) a propósito: si alguien entrara con una cuenta
de admin podría meter código al servidor.

## Comandos útiles (desde la carpeta principal)

| Comando | Qué hace |
|---|---|
| `npm start` | Instala, compila si hace falta y arranca todo en una sola dirección |
| `npm run dev` | Igual, pero el servidor se reinicia solo al guardar cambios del backend |
| `npm run build` | Solo compila la página |
| `npm run migrate` | Aplica migraciones pendientes manualmente |
| `npm run migrate:images` | Pasa las fotos guardadas en base64 a archivos en `backend/uploads/` |
| `npm test` | Corre las pruebas del backend |
| `npm run descifrar-respaldo -- archivo.sql.cifrado` | Descifra una copia de seguridad (pide la clave) |
| `npm run revisar-seguridad` | Busca fallas conocidas en las librerías (`npm audit`) |
| `npm run prueba:seguridad` | Ataques simulados contra el servidor abierto (todo debe salir ✔) |

Para trabajar en el diseño con recarga instantánea sigue sirviendo el modo de Vite:
`npm run dev --prefix frontend` (abre http://localhost:5173 y usa el backend del 3001).

## Problemas comunes

- **"JWT_SECRET no está configurado o es demasiado corto"**: `npm start` lo genera solo; si arrancas el backend a mano, revisa `backend/.env`.
- **"ECONNREFUSED" / no conecta a la base**: PostgreSQL no está encendido o `DB_*` en `.env` no coincide.
- **"El puerto 3001 ya está en uso"**: el servidor ya está abierto en otra ventana.
- **El celular dice "no puede proporcionar una conexión segura"**: el navegador cambió la dirección a
  `https://`. Usa la dirección **sin `:3001`** (`http://prestamos.local/student/login`); el servidor también
  escucha en el puerto 80 para eso. Si la consola dice que no pudo abrir el puerto 80, otro programa lo
  usa (por ejemplo IIS o Skype): ciérralo o usa el QR, que siempre funciona.
- **`prestamos.local` no abre, pero la IP sí**: corre `npm run firewall` como administrador. Si sigue igual, la red bloquea mDNS: usa la IP o un nombre en el DNS (ver *Dirección fija*).
- **`npm install` falla en `bcrypt`**: actualiza Node a la versión LTS más reciente (trae el módulo ya compilado).

## Solicitudes en papel

Menú **Solicitudes en papel** (personal). Sirve para el formato impreso "Solicitud de material":

1. Toma foto de la **hoja completa** (10 solicitudes) o de **una solicitud recortada**, o sube escaneos (JPG/PNG).
   Funciona con la cámara del celular. Mejor sobre una superficie oscura y con buena luz.
2. El sistema encuentra las esquinas (se pueden ajustar arrastrando los círculos), endereza la foto y
   **marca en qué casillas de CANT. hay algo escrito**. No lee la letra: tú confirmas las cantidades,
   el número de control (de la credencial), el nombre y el aula viendo el recorte al lado.
3. Dos modos:
   - **Préstamo nuevo**: se registra como cualquier préstamo y descuenta del inventario.
   - **Solicitudes viejas**: pasan al historial como ya devueltas, con su fecha; no mueven existencias
     pero cuentan en reportes e historial por artículo. Si no se conoce el número de control queda como `S/N` con el nombre.
4. La foto de cada solicitud queda guardada con su préstamo (botón *Ver foto* en el detalle). También
   puedes adjuntar la foto a un préstamo que ya existía.

**Materiales del formato** (solo admin): indica qué artículo del inventario corresponde a cada material
impreso (Cable directo, Cable cruzado, …). Los renglones de "OTRO(S)" se eligen en cada solicitud.

Todo se procesa en el navegador; las fotos no salen del laboratorio. Se guardan en
`backend/private_uploads/` (no son públicas: solo se ven con sesión del personal). Esa carpeta no va en la
copia de seguridad de la base de datos: respáldala aparte si quieres conservar las fotos.

## Otras funciones

- **Aviso de devolución para estudiantes**: en todo el portal aparece un aviso cuando tienen material vencido
  o que vence en menos de 24 h ("Debes devolver Cable de consola ×2 hoy a las 14:00"), y en su inicio ven
  todo el material que tienen en su poder.
- **Tarjetas de préstamo**: en *Préstamos* cada préstamo se ve como una tarjeta parecida a la hoja
  "Solicitud de material" (folio, alumno, material, aula y fecha límite), con color según su estado; lo
  vencido sale primero. Se agrupan por urgencia y cada grupo enseña pocas tarjetas ("Mostrar más"); el botón
  **Tabla** regresa a la vista anterior. Los alumnos ven las mismas tarjetas
  en su inicio.
- **Historial por artículo** (botón de reloj en *Inventario*): quién lo pidió, cuándo, quién lo
  prestó y en qué estado lo regresaron.
- **Resumen del periodo** (Dashboard → Reportes): texto listo para pegar en el reporte bimestral del
  servicio social, más un CSV con las cifras.
- **Modo oscuro** (botón de luna en el menú y en el portal de estudiantes); por defecto sigue al sistema.
- El dashboard se actualiza solo cada minuto mientras la pestaña está visible.
- **Notificaciones** (campana en la barra lateral): avisa de pedidos nuevos o cancelados por estudiantes,
  préstamos que se vencen y artículos que llegan a su stock mínimo; al admin, además, cuentas de estudiante
  por activar y solicitudes de contraseña. Cada sección del menú muestra un **puntito** cuando llegó algo
  después de la última vez que la abriste.

## Sesiones y cuentas recordadas

- **Mantener la sesión iniciada** (casilla en ambos logins): la sesión sigue abierta aunque cierres la
  pestaña o el navegador, hasta 30 días (`JWT_REMEMBER_EXPIRES_IN`). Sin marcarla, se cierra al cerrar la pestaña.
  Mientras se usa la app la sesión se renueva sola, así no vence a media jornada.
- **Cuentas en este equipo**: el login muestra las cuentas usadas antes (nombre y usuario o número de control,
  nunca la contraseña). Al elegir una solo falta escribir la contraseña; la ✕ la quita del equipo.
- La sesión del **personal** y la de **estudiantes** son independientes: abrir una no cierra la otra.
- Si la sesión termina, al volver a entrar regresas a la página donde estabas.
- Al **cambiar la contraseña** (o si un admin la restablece) se cierran las sesiones abiertas en otros equipos.
- En computadoras compartidas del laboratorio, no marques la casilla y cierra sesión al terminar.

## Inventario e importación desde Excel

- **Una sola lista.** Todo lo del laboratorio está en **Inventario**, con marca, modelo, serie, número de
  inventario, ubicación, estado físico y resguardo (en "Más datos" al editar).
- **«Se presta»**: el interruptor de cada artículo decide si se puede prestar. Lo que se presta aparece en el
  catálogo de los alumnos y en los préstamos; lo que no, se queda solo como inventario. "Solo ventanilla"
  (al editar) lo deja prestar en persona sin que los alumnos lo vean.
- Los materiales de la hoja **"Solicitud de material"** (Solicitudes en papel → Materiales del formato)
  quedan marcados como «Se presta» al guardarlos.
- Al actualizar desde la versión con dos inventarios, la migración `015` los une: lo enlazado queda en un
  solo artículo (con los datos del general y sus piezas) y lo que solo estaba en el general entra como
  «No se presta». El código anterior (`LAB-###`) se guarda y se puede buscar.
- **Importar Excel** (solo administradores) es un asistente: *Archivo → Columnas → Categorías → Completar*.
  Acepta `.xlsx`, `.xlsm` y `.csv` (coma, punto y coma o tabulador; UTF-8 o ANSI); los `.xls` viejos se
  guardan antes como `.xlsx` o `.csv` desde Excel.
  1. Encuentra solo la fila de títulos (aunque haya un título arriba) y de qué columna sale cada dato;
     **Ver mi archivo** muestra la hoja con colores.
  2. Las categorías que no existen se **crean solas** (o las juntas con una que ya tengas, o las dejas fuera).
  3. En *Completar*: pregunta si todo **se presta**, rellena de una vez el mismo dato en varias filas,
     deja escribir directo en la tabla, marca en rojo lo que falta y **Ir a la que falta** te lleva ahí.
     **Descargar acomodado para Excel** baja tu archivo con las columnas del sistema y una columna
     "Qué falta".
  4. Si el código ya existe: dejarlo igual o actualizarlo (las celdas vacías no borran nada). Sin código,
     recibe uno automático. Máximo 2000 filas por archivo.

## Respaldo

Desde la app: **Copia de Seguridad → Generar y descargar copia cifrada**. Se elige una clave (mínimo 8
caracteres) y el archivo sale cifrado (`.sql.cifrado`, AES-256-GCM): trae los datos de los alumnos y las
contraseñas cifradas, así que sin la clave no se puede leer ni modificar. **La clave no se guarda en ningún
lado**: anótala en un lugar seguro.

Para restaurar:
1. `npm run descifrar-respaldo -- "ruta\respaldo-inventario-AAAA-MM-DD.sql.cifrado"` → pide la clave y deja el `.sql`.
2. `psql -U postgres -d lab_inventory -f respaldo-inventario-AAAA-MM-DD.sql`
3. Borra el `.sql` descifrado al terminar.

Respalda también la carpeta `backend/uploads/` (fotos de artículos y avatares).
