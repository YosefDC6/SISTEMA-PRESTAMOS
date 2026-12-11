import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emailFor, buildNotice, EMAIL_RE } from '../src/modules/mail/mail.service.js';

const cfg = { pattern: 'L{control}@toluca.tecnm.mx', labName: 'Laboratorio de Redes' };

test('emailFor: usa el correo propio, luego el patrón, y respeta si desactivó los avisos', () => {
  assert.equal(emailFor({ email: 'yo@gmail.com', control_number: '22151208' }, cfg), 'yo@gmail.com');
  assert.equal(emailFor({ email: null, control_number: '22151208' }, cfg), 'L22151208@toluca.tecnm.mx');
  assert.equal(emailFor({ email: 'yo@gmail.com', email_notices: false, control_number: '1' }, cfg), null);
  assert.equal(emailFor({ email: null, control_number: '22151208' }, { pattern: '' }), null);
  assert.equal(emailFor({ email: 'malo@', control_number: '22151208' }, { pattern: '' }), null);
});

test('EMAIL_RE rechaza intentos de meter más destinatarios o cabeceras', () => {
  assert.ok(EMAIL_RE.test('alumno@toluca.tecnm.mx'));
  for (const bad of ['a@b', 'a b@c.mx', 'a@c.mx,b@d.mx', 'a@c.mx\r\nBcc: x@y.mx', '<a@c.mx>']) assert.ok(!EMAIL_RE.test(bad), bad);
});

test('buildNotice arma asunto, artículos y escapa el HTML', () => {
  const loan = { id: 7, name: 'Ana <b>López</b>', due_date: new Date().toISOString(), items: [{ q: 2, n: 'Cable <consola>' }] };
  const hoy = buildNotice('due_today', loan, cfg);
  assert.match(hoy.subject, /Hoy vence/);
  assert.match(hoy.text, /2 × Cable <consola>/);
  assert.ok(!hoy.html.includes('<consola>'));
  assert.ok(hoy.html.includes('Cable &lt;consola&gt;'));
  const venc = buildNotice('overdue', loan, cfg);
  assert.match(venc.subject, /ya venció/);
  assert.match(venc.text, /Préstamo #7/);
});

test('plantillas de cuenta: escapan el HTML y traen el enlace', async () => {
  const { T } = await import('../src/modules/mail/templates.js');
  const r = T.reset({ name: 'Ana <script>', url: 'http://prestamos.local/student/restablecer?t=abc' });
  assert.ok(!r.html.includes('<script>'));
  assert.ok(r.html.includes('restablecer?t=abc'));
  assert.match(r.text, /restablecer\?t=abc/);
  const c = T.created({ name: 'Beto', control: '123', temp: 'Abcd-2345-Efg', url: 'http://x/student/login' });
  assert.match(c.text, /Abcd-2345-Efg/);
});

test('contraseña provisional: fácil de dictar y cumple las reglas', async () => {
  const { tempPassword } = await import('../src/modules/students/accounts.controller.js');
  const { passwordProblem } = await import('../src/utils/http.js');
  for (let i = 0; i < 50; i++) {
    const t = tempPassword();
    assert.match(t, /^[A-HJ-NP-Z][a-hj-np-z]{3}-[2-9]{4}-[A-HJ-NP-Z][a-hj-np-z]{2}$/);
    assert.equal(passwordProblem(t, { username: '22151208', name: 'Ana López' }), null);
  }
});
