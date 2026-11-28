// Descifra una copia de seguridad del sistema (.sql.cifrado → .sql)
//   npm run descifrar-respaldo -- "C:\ruta\respaldo-inventario-2026-11-27.sql.cifrado"
// Pide la clave que se puso al descargarla. El .sql resultante se restaura con psql.
import fs from 'fs';
import readline from 'readline';
import { decryptBackup } from '../src/utils/backupCrypto.js';

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error('Uso: npm run descifrar-respaldo -- <archivo.sql.cifrado>');
  process.exit(1);
}

// Pregunta sin mostrar lo que se escribe
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

const password = process.env.CLAVE_RESPALDO || await askHidden('Clave de la copia de seguridad: ');
try {
  const sql = decryptBackup(fs.readFileSync(file), password);
  const out = /\.cifrado$/i.test(file) ? file.replace(/\.cifrado$/i, '') : `${file}.sql`;
  if (fs.existsSync(out)) { console.error(`Ya existe ${out}; muévelo o bórralo primero.`); process.exit(1); }
  fs.writeFileSync(out, sql, { mode: 0o600 });
  console.log(`Listo: ${out}`);
  console.log('Cuando termines de restaurarlo, borra ese .sql: tiene los datos sin cifrar.');
} catch (err) {
  console.error(`No se pudo descifrar: ${err.message}`);
  process.exit(1);
}
