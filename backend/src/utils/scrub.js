// Quita datos personales de la bitácora cuando se borra una cuenta por
// completo: cualquier valor (de primer nivel) del detalle que sea igual al
// nombre, usuario o número de control borrado se cambia por "(eliminado)".
export async function scrubAuditValues(db, values) {
  const vals = [...new Set(values.filter((v) => v && String(v).trim().length >= 3).map(String))];
  if (!vals.length) return 0;
  const r = await db.query(
    `UPDATE audit_log a
        SET detail = (
          SELECT jsonb_object_agg(e.key, CASE WHEN e.value #>> '{}' = ANY($1::text[]) THEN '"(eliminado)"'::jsonb ELSE e.value END)
            FROM jsonb_each(a.detail) e)
      WHERE jsonb_typeof(a.detail) = 'object'
        AND EXISTS (SELECT 1 FROM jsonb_each(a.detail) e WHERE e.value #>> '{}' = ANY($1::text[]))`,
    [vals]);
  return r.rowCount ?? 0;
}
