import test from 'node:test';
import assert from 'node:assert/strict';
import { isPersonName } from '../src/utils/http.js';

test('el nombre no puede ser un número de control', () => {
  for (const v of ['Ana López', 'José Ñúñez', "Mía O'Connor-Ruiz"]) assert.equal(isPersonName(v), true, v);
  for (const v of ['20400123', 'C20400123', '', '--', null]) assert.equal(isPersonName(v), false, String(v));
});
