// Dirección con la que se arman los enlaces de los correos (activar cuenta,
// restablecer contraseña). Nunca se toma de la petición (el encabezado Host lo
// puede inventar cualquiera): sale de PUBLIC_URL o de la dirección local fija.
import { PUBLIC } from './publicUrl.js';

let local = `http://localhost:${process.env.PORT || 3001}`;

/** app.js la fija al arrancar: http://prestamos.local o http://prestamos.local:3001 */
export const setLocalBase = (url) => { if (url) local = url.replace(/\/+$/, ''); };

export const baseUrl = () => (PUBLIC?.url || local);
