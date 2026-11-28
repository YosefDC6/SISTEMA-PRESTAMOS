// Certificados para HTTPS dentro del laboratorio (sin internet y sin programas extra).
//
// Se crea una "autoridad" propia del laboratorio (CA) una sola vez y, con ella,
// el certificado del servidor. Los equipos del personal instalan el certificado
// de la CA (página /conexion-segura) y desde ahí el navegador confía en
// https://prestamos.local:3443 sin advertencias.
//
// Seguridad: la CA solo puede firmar nombres .local, localhost e IPs privadas
// (Name Constraints). Aunque alguien robara su llave, no le serviría para
// hacerse pasar por Google, el banco, etc. en los equipos que la instalaron.
//
// Todo se guarda en backend/certs/ (no se sube a git). La llave de la CA nunca
// sale de esta computadora.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// ── DER mínimo (lo necesario para un certificado X.509) ────────────
const len = (n) => {
  if (n < 0x80) return Buffer.from([n]);
  const b = [];
  for (let v = n; v > 0; v >>= 8) b.unshift(v & 0xff);
  return Buffer.from([0x80 | b.length, ...b]);
};
const tlv = (tag, ...parts) => {
  const body = Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p))));
  return Buffer.concat([Buffer.from([tag]), len(body.length), body]);
};
const seq = (...p) => tlv(0x30, ...p);
const set = (...p) => tlv(0x31, ...p);
const int = (buf) => {
  let b = Buffer.isBuffer(buf) ? buf : Buffer.from([buf]);
  while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return tlv(0x02, b);
};
const oid = (s) => {
  const n = s.split('.').map(Number);
  const out = [40 * n[0] + n[1]];
  for (const v of n.slice(2)) {
    const bytes = [];
    let x = v;
    do { bytes.unshift(x & 0x7f); x = Math.floor(x / 128); } while (x > 0);
    for (let i = 0; i < bytes.length - 1; i++) bytes[i] |= 0x80;
    out.push(...bytes);
  }
  return tlv(0x06, Buffer.from(out));
};
const utf8 = (s) => tlv(0x0c, Buffer.from(String(s), 'utf8'));
const bool = (v) => tlv(0x01, Buffer.from([v ? 0xff : 0]));
const octet = (b) => tlv(0x04, b);
const bits = (b, unused = 0) => tlv(0x03, Buffer.from([unused]), b);
const time = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  const y = d.getUTCFullYear();
  const s = `${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
  return y < 2050 ? tlv(0x17, Buffer.from(`${String(y).slice(2)}${s}`)) : tlv(0x18, Buffer.from(`${y}${s}`));
};
const ext = (id, critical, value) => seq(oid(id), ...(critical ? [bool(true)] : []), octet(value));
const name = (cn) => seq(set(seq(oid('2.5.4.3'), utf8(cn))), set(seq(oid('2.5.4.10'), utf8('Laboratorio de Redes'))));
const ipBytes = (ip) => Buffer.from(ip.split('.').map(Number));
const ECDSA_SHA256 = seq(oid('1.2.840.10045.4.3.2'));

const keyId = (spkiDer) => {
  // SubjectPublicKeyInfo = SEQ { alg, BIT STRING }: el id es el SHA-1 de los bits de la llave
  const pub = crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' })
    .export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]);
  return crypto.createHash('sha1').update(raw).digest();
};

function makeCert({ subject, issuer, spki, signKey, days, extensions }) {
  const now = new Date(Date.now() - 5 * 60 * 1000); // margen por relojes desfasados
  const end = new Date(now.getTime() + days * 86400000);
  const serial = crypto.randomBytes(16);
  serial[0] &= 0x7f;
  const tbs = seq(
    tlv(0xa0, int(2)), int(serial), ECDSA_SHA256, name(issuer), seq(time(now), time(end)),
    name(subject), spki, tlv(0xa3, seq(...extensions)),
  );
  const sig = crypto.sign('sha256', tbs, signKey);
  const der = seq(tbs, ECDSA_SHA256, bits(sig));
  return { der, pem: toPem(der, 'CERTIFICATE'), notAfter: end };
}
const toPem = (der, label) =>
  `-----BEGIN ${label}-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

// Rangos que puede firmar la CA (además de los nombres)
const PRIVATE_NETS = [
  ['10.0.0.0', '255.0.0.0'], ['172.16.0.0', '255.240.0.0'], ['192.168.0.0', '255.255.0.0'],
  ['127.0.0.0', '255.0.0.0'], ['169.254.0.0', '255.255.0.0'],
];

function createCA(extraNames) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const dnsAllowed = [...new Set(['local', 'localhost', ...extraNames])];
  const permitted = tlv(0xa0,
    ...dnsAllowed.map((d) => seq(tlv(0x82, Buffer.from(d)))),
    ...PRIVATE_NETS.map(([ip, mask]) => seq(tlv(0x87, Buffer.concat([ipBytes(ip), ipBytes(mask)])))));
  const cert = makeCert({
    subject: 'Laboratorio de Redes - Sistema de Prestamos (CA local)',
    issuer: 'Laboratorio de Redes - Sistema de Prestamos (CA local)',
    spki, signKey: privateKey, days: 3650,
    extensions: [
      ext('2.5.29.19', true, seq(bool(true), int(0))),                  // es CA, sin CAs debajo
      ext('2.5.29.15', true, bits(Buffer.from([0x06]), 1)),             // firmar certificados y CRL
      ext('2.5.29.14', false, octet(keyId(spki))),
      ext('2.5.29.30', true, seq(permitted)),                           // solo nombres locales
    ],
  });
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: cert.pem, notAfter: cert.notAfter.toISOString() };
}

function createServerCert(ca, hosts, ips) {
  const caKey = crypto.createPrivateKey(ca.key);
  const caSpki = crypto.createPublicKey(caKey).export({ type: 'spki', format: 'der' });
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const san = seq(...hosts.map((h) => tlv(0x82, Buffer.from(h))), ...ips.map((ip) => tlv(0x87, ipBytes(ip))));
  const cert = makeCert({
    subject: hosts[0] || ips[0] || 'localhost',
    issuer: 'Laboratorio de Redes - Sistema de Prestamos (CA local)',
    spki, signKey: caKey,
    days: 397, // lo máximo que aceptan Chrome y Safari
    extensions: [
      ext('2.5.29.19', true, seq()),
      ext('2.5.29.15', true, bits(Buffer.from([0x80]), 7)),             // firma digital
      ext('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))),           // servidor web
      ext('2.5.29.17', false, san),
      ext('2.5.29.14', false, octet(keyId(spki))),
      ext('2.5.29.35', false, seq(tlv(0x80, keyId(caSpki)))),
    ],
  });
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: cert.pem, notAfter: cert.notAfter.toISOString() };
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const isPrivate = (ip) => /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

/**
 * Asegura la CA y el certificado del servidor para estos nombres e IPs.
 * Si cambió la red (otra IP) o el certificado está por vencer, lo rehace.
 * Devuelve { key, cert, caCert, changed }.
 */
export function ensureCerts(dir, { hosts = [], ips = [] } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const f = (n) => path.join(dir, n);
  const write = (n, data) => fs.writeFileSync(f(n), data, { mode: 0o600 });
  const read = (n) => (fs.existsSync(f(n)) ? fs.readFileSync(f(n), 'utf8') : null);

  const wantHosts = [...new Set([...hosts, 'localhost'].map((h) => h.toLowerCase()))];
  const wantIps = [...new Set(['127.0.0.1', ...ips.filter((ip) => IPV4.test(ip) && isPrivate(ip))])];

  let ca = read('ca.key') && read('ca.crt') ? { key: read('ca.key'), cert: read('ca.crt') } : null;
  let meta = {};
  try { meta = JSON.parse(read('info.json') || '{}'); } catch { meta = {}; }
  const caExpiring = !meta.caNotAfter || new Date(meta.caNotAfter) - Date.now() < 30 * 86400000;
  if (!ca || caExpiring) {
    const extra = wantHosts.filter((h) => !h.endsWith('.local') && h !== 'localhost');
    ca = createCA(extra);
    write('ca.key', ca.key);
    write('ca.crt', ca.cert);
    meta = { caNotAfter: ca.notAfter };
  }

  const sameNames = JSON.stringify(meta.hosts) === JSON.stringify(wantHosts)
    && JSON.stringify(meta.ips) === JSON.stringify(wantIps);
  const srvExpiring = !meta.notAfter || new Date(meta.notAfter) - Date.now() < 30 * 86400000;
  let changed = false;
  if (!read('server.key') || !read('server.crt') || !sameNames || srvExpiring) {
    const srv = createServerCert(ca, wantHosts, wantIps);
    write('server.key', srv.key);
    write('server.crt', srv.cert);
    meta = { ...meta, hosts: wantHosts, ips: wantIps, notAfter: srv.notAfter };
    changed = true;
  }
  write('info.json', JSON.stringify(meta, null, 2));
  return { key: read('server.key'), cert: read('server.crt'), caCert: read('ca.crt'), changed };
}

/** Huella SHA-256 de un certificado PEM (para comprobar que es el del laboratorio). */
export function fingerprint(pem) {
  const b64 = String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const hex = crypto.createHash('sha256').update(Buffer.from(b64, 'base64')).digest('hex').toUpperCase();
  return hex.match(/.{2}/g).join(':');
}
