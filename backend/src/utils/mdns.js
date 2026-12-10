// Nombre fijo en la red local: anuncia "prestamos.local" (mDNS, el mismo
// mecanismo que usan las impresoras y Bonjour) apuntando a la IP que tenga
// la computadora en ese momento. Así el sistema se abre siempre en
// http://prestamos.local:3001 aunque cambie la red o la IP, y el navegador
// conserva lo que guarda por dirección: sesión iniciada, contraseñas
// guardadas, etc.
//
// Sin dependencias (dgram de Node). Responde por ese nombre con la IP de la red
// de quien pregunta, y avisa "no hay IPv6" para que el celular no se quede
// esperando. Cada tarjeta de red tiene su propio socket de salida: sin eso, en
// un servidor con varias (Hyper-V, VirtualBox, dos cables) la respuesta sale
// por una sola y puede no ser la de los celulares.
//
// Límite de mDNS: no cruza routers ni VLAN, y muchos Wi-Fi escolares lo
// bloquean. Ahí se usa la IP fija o un nombre en el DNS de la red (README).
// Si el puerto 5353 está ocupado, solo avisa y el sistema sigue por IP.
import dgram from 'dgram';
import os from 'os';

const GRUPO = '224.0.0.251';
const PUERTO = 5353;

export function ipsLocales() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && (i.family === 'IPv4' || i.family === 4) && !i.internal && !i.address.startsWith('169.254.'));
}

const aNum = (ip) => ip.split('.').reduce((a, n) => ((a << 8) >>> 0) + Number(n), 0) >>> 0;

// La IP de esta computadora que está en la misma red que quien pregunta.
function ipPara(origen) {
  const lista = ipsLocales();
  const o = /^\d+\.\d+\.\d+\.\d+$/.test(origen || '') ? aNum(origen) : null;
  if (o !== null) {
    const misma = lista.find((i) => { const m = aNum(i.netmask); return ((aNum(i.address) & m) >>> 0) === ((o & m) >>> 0); });
    if (misma) return [misma.address];
  }
  return lista.map((i) => i.address);
}

function leerNombre(buf, pos) {
  const partes = [];
  let saltos = 0, fin = null;
  while (pos < buf.length) {
    const len = buf[pos];
    if (len === 0) { pos += 1; break; }
    if ((len & 0xc0) === 0xc0) { // puntero (compresión)
      if (fin === null) fin = pos + 2;
      pos = ((len & 0x3f) << 8) | buf[pos + 1];
      if (++saltos > 10) throw new Error('nombre inválido');
      continue;
    }
    partes.push(buf.toString('utf8', pos + 1, pos + 1 + len));
    pos += 1 + len;
  }
  return { nombre: partes.join('.').toLowerCase(), pos: fin !== null ? fin : pos };
}

function codificarNombre(nombre) {
  const partes = nombre.split('.').filter(Boolean).map((p) => {
    const b = Buffer.from(p, 'utf8');
    return Buffer.concat([Buffer.from([b.length]), b]);
  });
  return Buffer.concat([...partes, Buffer.from([0])]);
}

// A = la IP. NSEC = "este nombre solo tiene IPv4".
export function respuesta({ id = 0, nombre, ips, conPregunta = false, tipo = 1 }) {
  const nom = codificarNombre(nombre);
  const clase = conPregunta ? 1 : 0x8001; // IN (+ cache-flush en multicast)
  const registro = (t, datos) => {
    const r = Buffer.alloc(10);
    r.writeUInt16BE(t, 0);
    r.writeUInt16BE(clase, 2);
    r.writeUInt32BE(60, 4); // TTL corto: la IP puede cambiar
    r.writeUInt16BE(datos.length, 8);
    return Buffer.concat([nom, r, datos]);
  };
  const direcciones = ips.map((ip) => registro(1, Buffer.from(ip.split('.').map(Number))));
  const soloIpv4 = registro(47, Buffer.concat([nom, Buffer.from([0, 1, 0x40])]));
  const quiereA = tipo !== 28;
  const cab = Buffer.alloc(12);
  cab.writeUInt16BE(id, 0);
  cab.writeUInt16BE(0x8400, 2); // respuesta con autoridad
  cab.writeUInt16BE(conPregunta ? 1 : 0, 4);
  cab.writeUInt16BE(quiereA ? direcciones.length : 1, 6);
  cab.writeUInt16BE(quiereA ? 1 : direcciones.length, 10);
  const pregunta = conPregunta ? [nom, Buffer.from([0, tipo, 0, 1])] : [];
  const cuerpo = quiereA ? [...direcciones, soloIpv4] : [soloIpv4, ...direcciones];
  return Buffer.concat([cab, ...pregunta, ...cuerpo]);
}

export function iniciarMdns({ nombre = 'prestamos', log = console } = {}) {
  const fqdn = `${String(nombre).toLowerCase().replace(/\.local$/, '')}.local`;
  const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  const reloj = setInterval(() => unirse(), 15000);
  reloj.unref();
  const unidas = new Set();
  const salidas = new Map(); // IP de la tarjeta → socket que envía por ella

  const enviarPor = (ip, msg) => {
    const s = salidas.get(ip);
    if (s) s.send(msg, PUERTO, GRUPO, () => { /* sin red en esa tarjeta */ });
  };
  const anunciar = (ip) => enviarPor(ip, respuesta({ nombre: fqdn, ips: [ip] }));

  const abrirSalida = (ip) => {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const quitar = () => {
      if (salidas.get(ip) === s) salidas.delete(ip);
      try { s.close(); } catch { /* ya cerrado */ }
    };
    s.on('error', quitar);
    // En Windows las preguntas directas pueden llegar a este socket
    s.on('message', atender);
    s.bind(PUERTO, ip, () => {
      try { s.setMulticastInterface(ip); s.setMulticastTTL(255); s.setMulticastLoopback(true); } catch { quitar(); return; }
      anunciar(ip);
      setTimeout(() => anunciar(ip), 1000).unref();
    });
    salidas.set(ip, s);
  };

  const unirse = () => {
    const vivas = new Set(ipsLocales().map((i) => i.address));
    // Las que ya no existen se olvidan (al volver se unen otra vez).
    for (const ip of [...unidas]) if (!vivas.has(ip)) unidas.delete(ip);
    for (const [ip, s] of [...salidas]) {
      if (!vivas.has(ip)) { salidas.delete(ip); try { s.close(); } catch { /* ya cerrado */ } }
    }
    for (const ip of vivas) {
      if (!unidas.has(ip)) {
        try { sock.addMembership(GRUPO, ip); unidas.add(ip); } catch { /* esa tarjeta no admite multicast */ }
      }
      if (!salidas.has(ip)) abrirSalida(ip);
    }
  };

  function atender(msg, rinfo) {
    try {
      if (msg.length < 12 || (msg.readUInt16BE(2) & 0x8000)) return; // solo preguntas
      const id = msg.readUInt16BE(0);
      const qd = msg.readUInt16BE(4);
      let pos = 12, tipo = 0, unicast = false;
      for (let q = 0; q < qd; q++) {
        const r = leerNombre(msg, pos);
        const t = msg.readUInt16BE(r.pos), clase = msg.readUInt16BE(r.pos + 2);
        pos = r.pos + 4;
        // A, AAAA o cualquiera; si pide varias, manda la IPv4
        if (r.nombre === fqdn && [1, 28, 255].includes(t)) {
          tipo = tipo && tipo !== 28 ? tipo : t;
          if (clase & 0x8000) unicast = true;
        }
      }
      if (!tipo) return;
      const ips = ipPara(rinfo.address);
      if (!ips.length) return;
      // Pregunta "de una sola vez" (puerto distinto a 5353): se responde directo.
      if (rinfo.port !== PUERTO) {
        sock.send(respuesta({ id, nombre: fqdn, ips, conPregunta: true, tipo }), rinfo.port, rinfo.address, () => {});
        return;
      }
      if (unicast) sock.send(respuesta({ nombre: fqdn, ips, tipo }), rinfo.port, rinfo.address, () => {});
      for (const ip of ips) enviarPor(ip, respuesta({ nombre: fqdn, ips: [ip], tipo }));
    } catch { /* paquete que no es para nosotros */ }
  }
  sock.on('message', atender);

  sock.on('error', (e) => {
    log.log(`⚠️  Nombre ${fqdn}: no se pudo anunciar (${e.code || e.message}); usa la dirección con IP.`);
    clearInterval(reloj);
    try { sock.close(); } catch { /* ya cerrado */ }
  });

  sock.bind(PUERTO, () => {
    try { sock.setMulticastTTL(255); sock.setMulticastLoopback(true); } catch { /* opcional */ }
    unirse();
  });

  return { nombre: fqdn, cerrar: () => { clearInterval(reloj); for (const s of salidas.values()) { try { s.close(); } catch { /* nada */ } } salidas.clear(); try { sock.close(); } catch { /* nada */ } } };
}
