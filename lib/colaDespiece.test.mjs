// node --test lib/colaDespiece.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aCortes, esRechazo, kgEnCola, piezasEnCola, sincronizar, sinEncolados } from './colaDespiece.ts';

const p = (id, extra = {}) => ({ id, usuarioId: 'u1', loteId: 'L', consumoKg: 10, piezas: 1, registros: [], finalizadoAt: '', ...extra });
const envio = respuesta => {
  const llamadas = [];
  return { llamadas, enviar: async x => { llamadas.push(x.id); return respuesta; } };
};

test('envío correcto quita el pendiente', async () => {
  assert.deepEqual(await sincronizar([p('a')], 'u1', envio(null).enviar), []);
});

test('sin red lo conserva sin rechazo y no intenta los siguientes', async () => {
  const e = envio({ message: 'Network request failed', code: '' });
  const r = await sincronizar([p('a'), p('b')], 'u1', e.enviar);
  assert.equal(r.length, 2);
  assert.equal(r[0].rechazo, undefined);
  assert.deepEqual(e.llamadas, ['a']);
});

test('rechazo lo marca y sigue con el siguiente', async () => {
  const e = envio({ code: 'P0001', message: 'x' });
  const r = await sincronizar([p('a'), p('b')], 'u1', e.enviar);
  assert.equal(r[0].rechazo, 'x');
  assert.deepEqual(e.llamadas, ['a', 'b']);
});

test('un rechazado no se reintenta solo', async () => {
  const e = envio(null);
  const r = await sincronizar([p('a', { rechazo: 'x' })], 'u1', e.enviar);
  assert.equal(r.length, 1);
  assert.deepEqual(e.llamadas, []);
});

test('no envía pendientes de otro usuario', async () => {
  const e = envio(null);
  const r = await sincronizar([p('a', { usuarioId: 'u2' })], 'u1', e.enviar);
  assert.equal(r.length, 1);
  assert.deepEqual(e.llamadas, []);
});

test('sesión vencida no es rechazo', async () => {
  const r = await sincronizar([p('a')], 'u1', envio({ code: 'PGRST301', message: 'JWT expired' }).enviar);
  assert.equal(r[0].rechazo, undefined);
  assert.equal(esRechazo({ code: '23505' }), true);
  assert.equal(esRechazo({}), false);
});

test('kgEnCola y piezasEnCola suman por lote y respetan excluirId', () => {
  const cola = [p('a'), p('b', { consumoKg: 5, piezas: 2 }), p('c', { loteId: 'otro' })];
  assert.equal(kgEnCola(cola, 'L'), 15);
  assert.equal(piezasEnCola(cola, 'L'), 3);
  assert.equal(kgEnCola(cola, 'L', 'a'), 5);
});

test('aCortes calcula la tara desde el peso real', () => {
  assert.deepEqual(aCortes([{ productoId: 'x', peso: 10, pesoReal: 8.5 }]), [{ producto_id: 'x', peso_bruto: 10, peso_tara: 1.5 }]);
});

test('al recargar descarta los cortes capturados que ya están en la cola', () => {
  const cola = [p('a', { registros: [{ id: '1' }] })];
  assert.deepEqual(sinEncolados([{ id: '1' }, { id: '2' }], cola), [{ id: '2' }]);
});

test('un error del servidor que no es rechazo se anota y no detiene a los demás', async () => {
  const e = envio({ code: 'PGRST202', message: 'no existe la función' });
  const r = await sincronizar([p('a'), p('b')], 'u1', e.enviar);
  assert.equal(r[0].aviso, 'no existe la función');
  assert.equal(r[0].rechazo, undefined);
  assert.deepEqual(e.llamadas, ['a', 'b']);
});
