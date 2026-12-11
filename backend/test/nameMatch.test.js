import test from 'node:test';
import assert from 'node:assert/strict';
import { nameTokens, nameScore, bestNameMatches, editDistance } from '../src/utils/nameMatch.js';

test('nombres: acentos, mayúsculas y partículas no cuentan', () => {
  assert.deepEqual(nameTokens('José María  de la PEÑA'), ['jose', 'maria', 'pena']);
  assert.equal(editDistance('garcia', 'garsia'), 1);
});

test('nombres: encuentra al alumno aunque falte un apellido, cambie el orden o haya una letra mal', () => {
  const people = [
    { full_name: 'Alan Josué García López', control_number: '22150001' },
    { full_name: 'Alan García Ruiz', control_number: '22150002' },
    { full_name: 'Josué Alanís Pérez', control_number: '22150003' },
    { full_name: 'María Fernanda Torres', control_number: '22150004' },
  ];
  // Como viene en la hoja (sin acentos, sin segundo apellido)
  assert.equal(bestNameMatches('Alan Josue Garcia', people)[0].control_number, '22150001');
  // Apellido primero
  assert.equal(bestNameMatches('Garcia Lopez Alan', people)[0].control_number, '22150001');
  // Una letra mal leída de la letra a mano
  assert.equal(bestNameMatches('Alan Josue Garsia', people)[0].control_number, '22150001');
  // Nombre abreviado
  assert.equal(bestNameMatches('Ma Fernanda Torres', people)[0].control_number, '22150004');
  // Alguien que no está
  assert.equal(bestNameMatches('Pedro Ramírez', people).length, 0);
});

test('nombres: lo escrito completo pesa más que un nombre que solo comparte una palabra', () => {
  assert.ok(nameScore('Alan Josue Garcia', 'Alan Josué García López') > nameScore('Alan Josue Garcia', 'Alan García Ruiz'));
});
