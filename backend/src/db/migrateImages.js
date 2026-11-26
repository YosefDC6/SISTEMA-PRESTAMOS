// Pasa las imágenes guardadas en base64 dentro de la BD a archivos en uploads/.
// Uso (una sola vez, con el backend detenido o en marcha):
//   node src/db/migrateImages.js
// Es seguro repetirlo: solo toca valores que todavía empiezan con "data:".
import pool from '../config/db.js';
import { storeImage, isDataUrl } from '../utils/images.js';

async function convert(table, column, folder) {
  const rows = (await pool.query(`SELECT id, ${column} AS img FROM ${table} WHERE ${column} LIKE 'data:%'`)).rows;
  let ok = 0, fail = 0;
  for (const r of rows) {
    if (!isDataUrl(r.img)) continue;
    try {
      const url = await storeImage(r.img, folder);
      await pool.query(`UPDATE ${table} SET ${column} = $1 WHERE id = $2`, [url, r.id]);
      ok++;
    } catch (err) {
      fail++;
      console.warn(`  ⚠ ${table} #${r.id}: ${err.message} (se deja como estaba)`);
    }
  }
  console.log(`${table}.${column}: ${ok} convertidas, ${fail} con error, ${rows.length} encontradas.`);
}

try {
  await convert('items', 'image_url', 'items');
  await convert('users', 'avatar_url', 'avatars');
} catch (err) {
  console.error('❌', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
