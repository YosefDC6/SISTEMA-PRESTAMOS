-- Migración: Agregar columna avatar_url a la tabla users
-- Ejecutar en psql: \i backend/src/db/migrations/add_avatar_url.sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
