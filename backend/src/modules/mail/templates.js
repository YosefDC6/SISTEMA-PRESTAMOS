// Correos para las cuentas y pedidos de los alumnos. Cada función regresa
// { subject, text, html } con el mismo diseño que los avisos de devolución.
import { mailConfig } from './mail.service.js';
import { LAB_TZ } from '../../utils/stock.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const fmt = (d) => new Date(d).toLocaleString('es-MX', { timeZone: LAB_TZ, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/**
 * parts: { hello, lines: [texto], box?: [[etiqueta, valor]], button?: { label, url }, after?: [texto] }
 */
function layout(subject, parts) {
  const lab = mailConfig().labName;
  const hello = `Hola${parts.hello ? ` ${parts.hello}` : ''}:`;
  const text = [
    hello, '',
    ...parts.lines.flatMap((l) => [l, '']),
    ...(parts.box || []).map(([k, v]) => `${k}: ${v}`),
    ...(parts.box ? [''] : []),
    ...(parts.button ? [`${parts.button.label}: ${parts.button.url}`, ''] : []),
    ...(parts.after || []).flatMap((l) => [l, '']),
    `${lab} · Este correo se envió automáticamente; no es necesario responderlo.`,
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f4f2f2;font-family:Segoe UI,Arial,sans-serif;color:#2a2225">
<div style="max-width:520px;margin:24px auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e6dfe0">
  <div style="background:#5c1427;color:#fff;padding:16px 22px;font-weight:700;font-size:15px">${esc(lab)}</div>
  <div style="padding:22px;line-height:1.5">
    <p style="margin:0 0 12px">${esc(hello)}</p>
    ${parts.lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join('')}
    ${parts.box ? `<table style="margin:4px 0 16px;border-collapse:collapse;background:#faf7f7;border-radius:10px;width:100%">${parts.box.map(([k, v]) =>
      `<tr><td style="padding:8px 12px;color:#8a7f82;font-size:13px">${esc(k)}</td><td style="padding:8px 12px;font-weight:700;font-family:Consolas,monospace">${esc(v)}</td></tr>`).join('')}</table>` : ''}
    ${parts.button ? `<p style="margin:8px 0 18px"><a href="${esc(parts.button.url)}" style="display:inline-block;background:#5c1427;color:#fff;text-decoration:none;padding:11px 20px;border-radius:10px;font-weight:700">${esc(parts.button.label)}</a></p>
    <p style="margin:0 0 14px;font-size:12px;color:#8a7f82">Si el botón no funciona, copia esta dirección en el navegador:<br>${esc(parts.button.url)}</p>` : ''}
    ${(parts.after || []).map((l) => `<p style="margin:0 0 12px;font-size:13px;color:#6b6466">${esc(l)}</p>`).join('')}
    <p style="margin:6px 0 0;color:#8a7f82;font-size:12px">Este correo se envió automáticamente; no es necesario responderlo.</p>
  </div>
</div></body></html>`;
  return { subject, text, html };
}

export const T = {
  // Registro: confirmar que el correo de la escuela es suyo
  verify: ({ name, url, activates }) => layout(`Confirma tu cuenta del ${mailConfig().labName}`, {
    hello: firstName(name),
    lines: [activates
      ? 'Recibimos tu registro en el portal de préstamos. Para activar tu cuenta, confirma que este correo de la escuela es tuyo:'
      : 'Recibimos tu registro en el portal de préstamos. Confirma que este correo de la escuela es tuyo; así el personal puede activar tu cuenta sin que vayas al laboratorio:'],
    button: { label: activates ? 'Activar mi cuenta' : 'Confirmar mi correo', url },
    after: ['El enlace sirve 48 horas. Si tú no te registraste, ignora este correo.'],
  }),

  // Cuenta activada (por el personal o al confirmar el correo)
  welcome: ({ name, control, url }) => layout('Tu cuenta ya está activa', {
    hello: firstName(name),
    lines: ['Tu cuenta del portal de préstamos ya está activa. Desde ahí puedes ver el material disponible, pedirlo y revisar cuándo tienes que devolverlo.'],
    box: [['Número de control', control]],
    button: { label: 'Entrar al portal', url },
    after: ['Inicia sesión con tu número de control y la contraseña que elegiste al registrarte.'],
  }),

  // Cuenta creada por el personal con contraseña provisional
  created: ({ name, control, temp, url }) => layout('Tu cuenta del portal de préstamos', {
    hello: firstName(name),
    lines: ['El personal del laboratorio creó tu cuenta en el portal de préstamos. Entra con estos datos; al hacerlo te pedirá cambiar la contraseña por una tuya.'],
    box: [['Número de control', control], ['Contraseña provisional', temp]],
    button: { label: 'Entrar al portal', url },
    after: ['La contraseña provisional deja de servir en cuanto pongas la tuya.'],
  }),

  // Enlace para que el alumno ponga una contraseña nueva
  reset: ({ name, url }) => layout('Restablece tu contraseña', {
    hello: firstName(name),
    lines: ['Pediste restablecer la contraseña de tu cuenta del portal de préstamos (o el personal te lo envió para ayudarte).'],
    button: { label: 'Poner una contraseña nueva', url },
    after: ['El enlace sirve 1 hora y solo una vez. Si no lo pediste, ignora este correo: tu contraseña no cambia.'],
  }),

  // Contraseña provisional puesta por el personal
  tempPassword: ({ name, control, temp, url }) => layout('Tu contraseña provisional', {
    hello: firstName(name),
    lines: ['El personal del laboratorio te asignó una contraseña provisional. Al entrar te pedirá cambiarla por una tuya.'],
    box: [['Número de control', control], ['Contraseña provisional', temp]],
    button: { label: 'Entrar al portal', url },
  }),

  // Aviso de seguridad: se cambió la contraseña
  passwordChanged: ({ name, when }) => layout('Se cambió tu contraseña', {
    hello: firstName(name),
    lines: [`La contraseña de tu cuenta del portal de préstamos se cambió el ${fmt(when)}.`],
    after: ['Si fuiste tú, no tienes que hacer nada. Si no, avisa al personal del laboratorio cuanto antes.'],
  }),

  // Pedido aprobado o rechazado
  orderApproved: ({ name, id, items, due, url }) => layout('Tu pedido fue aprobado', {
    hello: firstName(name),
    lines: [`Tu pedido #${id} fue aprobado. Pasa al laboratorio por tu material:`, ...items.map((i) => `• ${i}`)],
    box: due ? [['Devuélvelo antes del', fmt(due)]] : undefined,
    button: { label: 'Ver mis pedidos', url },
  }),
  orderRejected: ({ name, id, reason, url }) => layout('Tu pedido no fue aprobado', {
    hello: firstName(name),
    lines: [`Tu pedido #${id} no fue aprobado.`, reason ? `Motivo: ${reason}` : 'Pregunta en el laboratorio el motivo.'],
    button: { label: 'Ver mis pedidos', url },
  }),

  // Para el personal: alguien se registró
  staffNewStudent: ({ name, control, career, verified, url }) => layout(`Registro nuevo: ${name}`, {
    hello: '',
    lines: [verified
      ? `${name} (${control}) confirmó su correo de la escuela y su cuenta quedó activa.`
      : `${name} (${control}) se registró en el portal y espera activación.`],
    box: [['Número de control', control], ['Carrera', career || '—']],
    button: { label: 'Ver estudiantes', url },
  }),
};
