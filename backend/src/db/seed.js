import bcrypt from 'bcrypt';
import pool from '../config/db.js';
import dotenv from 'dotenv';
dotenv.config();

async function seed() {
  const client = await pool.connect();
  try {
    console.log('🌱 Ejecutando seed...');

    // Admin user
    const hash = await bcrypt.hash('Admin123!', 12);
    await client.query(`
      INSERT INTO users (full_name, username, password_hash, role)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (username) DO NOTHING
    `, ['Administrador del Sistema', 'admin', hash, 'admin']);

    // Default categories
    const categories = [
      ['Cables de Consola', 'Cables de conexión de consola (RJ45 a serial/USB)'],
      ['Cables Seriales', 'Cables de conexión serial DCE/DTE'],
      ['Cables Directos', 'Cables Ethernet directos (patch cable)'],
      ['Cables Cruzados', 'Cables Ethernet cruzados (crossover)'],
      ['Adaptadores', 'Adaptadores y convertidores de interfaz'],
      ['Switches', 'Switches gestionables y no gestionables'],
      ['Routers', 'Routers Cisco y similares'],
      ['Herramientas', 'Pinzas, destornilladores, ponchadores y otras herramientas'],
      ['Módulos y Tarjetas', 'Módulos de expansión, tarjetas de red, SFP'],
      ['Otro', 'Materiales varios no clasificados'],
    ];

    for (const [name, description] of categories) {
      await client.query(
        'INSERT INTO categories (name, description) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING',
        [name, description]
      );
    }

    console.log('✅ Seed completado.');
    console.log('👤 Usuario admin creado: admin / Admin123!');
    console.log('⚠️  Cambia la contraseña del admin al primer acceso.');
  } catch (err) {
    console.error('❌ Error en seed:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
