import test from 'node:test';
import assert from 'node:assert/strict';
import { respuesta } from '../src/utils/mdns.js';

test('mDNS: a la pregunta A responde la IP y avisa que no hay IPv6', () => {
  const b = respuesta({ nombre: 'prestamos.local', ips: ['192.168.1.50'] });
  assert.equal(b.readUInt16BE(2), 0x8400);
  assert.equal(b.readUInt16BE(6), 1);  // una respuesta
  assert.equal(b.readUInt16BE(10), 1); // un adicional (NSEC)
  assert.ok(b.includes(Buffer.from([192, 168, 1, 50])));
});

test('mDNS: a la pregunta AAAA responde primero NSEC (solo IPv4)', () => {
  const b = respuesta({ nombre: 'prestamos.local', ips: ['192.168.1.50'], tipo: 28 });
  assert.equal(b.readUInt16BE(12 + 17), 47);
});
