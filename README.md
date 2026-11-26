# Sistema de Préstamos — Laboratorio de Redes

Proyecto completo: backend (Node + Express + PostgreSQL) y frontend (React + Vite).
Los cambios respecto a la versión anterior están en `CAMBIOS.md`.

## Requisitos

- Node.js 18 o más reciente (`node -v`)
- PostgreSQL encendido, con la base que ya usabas (o una nueva)

## 1. Configura el backend

1. Copia tu archivo `.env` anterior a `backend/.env`.
   Si no lo tienes, duplica `backend/.env.example`, renómbralo a `.env` y llena los datos de tu PostgreSQL.
2. `JWT_SECRET` debe tener **al menos 16 caracteres**. Para generar uno:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

## 2. Arranca el backend (terminal 1)

```bash
cd backend
npm install
npm run dev
```

Debes ver:
```
✅ 5 migración(es) aplicada(s).
🚀 Servidor corriendo en http://localhost:3001
```

**Solo si es una base de datos NUEVA y vacía**, antes de `npm run dev` corre:
```bash
npm run db:init     # crea las tablas
npm run db:seed     # crea el usuario admin / Admin123! y categorías
```

## 3. Arranca el frontend (terminal 2)

```bash
cd frontend
npm install
npm run dev
```

Abre **http://localhost:5173**.
- Personal del laboratorio: `/login`
- Estudiantes: `/student/login`

Desde otros equipos de la red local usa la IP de esta computadora, por ejemplo `http://192.168.1.50:5173`.

## Comandos útiles (dentro de `backend/`)

| Comando | Qué hace |
|---|---|
| `npm run dev` | Inicia el servidor y se reinicia solo al guardar cambios |
| `npm start` | Inicia el servidor (sin recarga automática) |
| `npm run migrate` | Aplica migraciones pendientes manualmente |
| `npm run migrate:images` | Pasa las fotos guardadas en base64 a archivos en `uploads/` |
| `npm test` | Corre las pruebas |

## Problemas comunes

- **"JWT_SECRET no está configurado o es demasiado corto"**: revisa `backend/.env`.
- **"ECONNREFUSED" / no conecta a la base**: PostgreSQL no está encendido o `DB_*` en `.env` no coincide.
- **`npm install` falla en `bcrypt`**: en Windows instala las "Herramientas de compilación de C++" o cambia a Node 20 LTS.
- **El frontend carga pero dice "No hay conexión con el servidor"**: el backend no está corriendo en el puerto 3001.

## Respaldo

Desde la app: **Copia de Seguridad → Generar y Descargar Backup**.
Respalda también la carpeta `backend/uploads/` (fotos de artículos y avatares).
