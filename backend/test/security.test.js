import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockedMinutes, registerFailure, clearFailures, MAX_FAILS } from '../src/utils/loginGuard.js';
import { readDeviceSecret, isLocalRequest, deviceNameFromUA, devicesEnabled } from '../src/utils/devices.js';

test('bloqueo por cuenta tras varios fallos y se libera al pasar el tiempo', () => {
  const t0 = 1_000_000;
  for (let i = 1; i < MAX_FAILS; i++) assert.equal(registerFailure('staff:Pepe', t0 + i), false);
  assert.equal(lockedMinutes('staff:pepe', t0 + 10), 0);
  assert.equal(registerFailure('STAFF:pepe', t0 + 20), true); // mayúsculas = misma cuenta
  assert.equal(lockedMinutes('staff:pepe', t0 + 30), 15);
  assert.equal(lockedMinutes('staff:pepe', t0 + 16 * 60_000), 0);
  clearFailures('staff:pepe');
});

test('los fallos viejos (más de 15 min) no cuentan', () => {
  let t = 2_000_000;
  for (let i = 0; i < MAX_FAILS * 2; i++) { assert.equal(registerFailure('staff:ana', t), false); t += 3 * 60_000; }
  clearFailures('staff:ana');
});

test('llave de equipo: solo se acepta con formato válido', () => {
  const ok = 'a'.repeat(43);
  assert.equal(readDeviceSecret({ headers: { cookie: `x=1; lab_dev=${ok}; y=2` } }), ok);
  assert.equal(readDeviceSecret({ headers: { cookie: 'lab_dev=<script>' } }), null);
  assert.equal(readDeviceSecret({ headers: {} }), null);
});

test('solo 127.0.0.1 cuenta como la computadora del servidor', () => {
  assert.equal(isLocalRequest({ ip: '127.0.0.1' }), true);
  assert.equal(isLocalRequest({ ip: '::ffff:127.0.0.1' }), true);
  assert.equal(isLocalRequest({ ip: '192.168.1.20' }), false);
});

test('nombre del equipo a partir del navegador', () => {
  assert.equal(deviceNameFromUA('Mozilla/5.0 (Windows NT 10.0) AppleWebKit Chrome/120 Safari/537'), 'Chrome en Windows');
  assert.equal(deviceNameFromUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17) Version/17 Mobile Safari/604'), 'Safari en iPhone/iPad');
});

test('STAFF_DEVICES encendido por defecto', () => {
  const prev = process.env.STAFF_DEVICES;
  delete process.env.STAFF_DEVICES; assert.equal(devicesEnabled(), true);
  process.env.STAFF_DEVICES = 'off'; assert.equal(devicesEnabled(), false);
  if (prev === undefined) delete process.env.STAFF_DEVICES; else process.env.STAFF_DEVICES = prev;
});
