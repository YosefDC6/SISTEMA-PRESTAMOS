// Pruebas de las utilidades puras (no necesitan base de datos).
// Ejecutar con:  node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HttpError, toPositiveInt, toNonNegativeInt, cleanText, validateClassroom,
  parseItemList, parseOptionalDate, parsePagination, validatePassword,
} from '../src/utils/http.js';
import { isAllowedOrigin, isPrivateHost, parseOriginList } from '../src/utils/cors.js';
import { csvCell, toCsv } from '../src/utils/csv.js';

const throws400 = (fn, re) => assert.throws(fn, (e) => e instanceof HttpError && e.status === 400 && (!re || re.test(e.message)));

test('toPositiveInt / toNonNegativeInt', () => {
  assert.equal(toPositiveInt('5'), 5);
  assert.equal(toPositiveInt(0), null);
  assert.equal(toPositiveInt(-3), null);
  assert.equal(toPositiveInt('2.5'), null);
  assert.equal(toPositiveInt('abc'), null);
  assert.equal(toPositiveInt(undefined), null);
  assert.equal(toNonNegativeInt('0'), 0);
  assert.equal(toNonNegativeInt(-1), null);
});

test('cleanText recorta y vacía', () => {
  assert.equal(cleanText('  hola  '), 'hola');
  assert.equal(cleanText('   '), null);
  assert.equal(cleanText(null), null);
  assert.equal(cleanText('abcdef', 3), 'abc');
});

test('validateClassroom', () => {
  assert.equal(validateClassroom('A', ''), null);
  assert.equal(validateClassroom('other', ' Pasillo 3 '), 'Pasillo 3');
  throws400(() => validateClassroom('', ''), /requerida/);
  throws400(() => validateClassroom('Z', ''), /inválida/);
  throws400(() => validateClassroom('other', '   '), /Describe/);
});

test('parseItemList valida cantidades y duplicados', () => {
  assert.deepEqual(parseItemList([{ item_id: '3', quantity: '2' }]), [{ item_id: 3, quantity: 2 }]);
  throws400(() => parseItemList([]), /al menos/);
  throws400(() => parseItemList(null), /al menos/);
  throws400(() => parseItemList([{ item_id: 1, quantity: 0 }]), /mayores a 0/);
  throws400(() => parseItemList([{ item_id: 1, quantity: 1.5 }]), /mayores a 0/);
  throws400(() => parseItemList([{ item_id: 'x', quantity: 1 }]), /inválido/);
  throws400(() => parseItemList([{ item_id: 1, quantity: 1 }, { item_id: 1, quantity: 2 }]), /duplicados/);
});

test('parseOptionalDate', () => {
  assert.equal(parseOptionalDate(''), null);
  assert.ok(parseOptionalDate('2026-11-12T18:00:00Z') instanceof Date);
  throws400(() => parseOptionalDate('no-es-fecha'), /no es válida/);
});

test('parsePagination es opcional y tiene tope', () => {
  assert.equal(parsePagination({}), null);
  assert.deepEqual(parsePagination({ limit: '20', offset: '40' }), { limit: 20, offset: 40 });
  assert.deepEqual(parsePagination({ limit: '9999' }), { limit: 200, offset: 0 });
});

test('validatePassword', () => {
  throws400(() => validatePassword('corta'));
  throws400(() => validatePassword(undefined));
  validatePassword('suficiente123');
});

test('CORS: red local permitida por defecto', () => {
  assert.equal(isAllowedOrigin(undefined), true);
  assert.equal(isAllowedOrigin('http://localhost:5173'), true);
  assert.equal(isAllowedOrigin('http://192.168.1.50:5173'), true);
  assert.equal(isAllowedOrigin('http://10.0.0.8'), true);
  assert.equal(isAllowedOrigin('http://172.20.1.1'), true);
  assert.equal(isAllowedOrigin('http://172.32.1.1'), false);
  assert.equal(isAllowedOrigin('https://sitio-malicioso.com'), false);
  assert.equal(isAllowedOrigin('null'), false);
  assert.equal(isPrivateHost('8.8.8.8'), false);
});

test('CORS: lista explícita', () => {
  const list = parseOriginList('http://lab.local:5173, https://prestamos.ejemplo.mx/');
  assert.equal(isAllowedOrigin('https://prestamos.ejemplo.mx', list), true);
  assert.equal(isAllowedOrigin('http://192.168.1.50:5173', list), false);
});

test('CSV escapa comas, comillas y fórmulas', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('di "hola"'), '"di ""hola"""');
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell(null), '');
  const out = toCsv([{ header: 'Nombre', key: 'n' }, { header: 'Doble', key: (r) => r.v * 2 }], [{ n: 'Cable', v: 3 }]);
  assert.ok(out.startsWith('﻿Nombre,Doble\r\nCable,6'));
});
