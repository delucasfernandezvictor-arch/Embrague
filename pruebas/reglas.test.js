import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clave, diasReservables, esFechaValida, horasDelDia, mejorPrecio, normalizarTelefono, validarPersona } from '../fuente/reglas.js';
const cfg = JSON.parse(readFileSync(new URL('../configuracion.json', import.meta.url)));
const ahora = { fecha: '2026-12-25', hora: '19:30' };

test('no se ofrece ningún festivo ni fin de semana', () => {
  const dias = diasReservables(cfg, ahora);
  assert.ok(!dias.includes('2026-12-25') && !dias.includes('2027-01-01') && !dias.includes('2026-12-26'));
  assert.equal(dias[0], '2026-12-28');
});
test('se respeta el aviso mínimo de 12 horas', () => {
  const h = horasDelDia(cfg, { permiso: 'B', profesor: 'nuria', fecha: '2026-12-28', ocupadas: new Set(), ahora: { fecha: '2026-12-27', hora: '22:30' } });
  assert.deepEqual(h.map((x) => x.hora), ['11:00', '12:00', '13:00']);
});
test('una hora ocupada con un profesor sigue libre con otro', () => {
  const h = horasDelDia(cfg, { permiso: 'B', fecha: '2026-12-28', ocupadas: new Set([clave('nuria', '2026-12-28', '10:00')]), ahora }).find((x) => x.hora === '10:00');
  assert.deepEqual(h.libres, ['irene']);
});
test('la moto solo la da quien tiene ese permiso', () => {
  assert.ok(horasDelDia(cfg, { permiso: 'A2', fecha: '2026-12-28', ocupadas: new Set(), ahora }).every((h) => h.libres.join() === 'irene'));
});
test('el precio es el más barato posible', () => {
  assert.equal(mejorPrecio(cfg.precios, 12).total, 354);
  assert.equal(mejorPrecio(cfg.precios, 5).total, 150);
  assert.equal(mejorPrecio(cfg.precios, 1).total, 32);
});
test('teléfonos y personas', () => {
  assert.equal(normalizarTelefono('+34 600 11 22 33'), '600112233');
  assert.equal(validarPersona({ nombre: 'Ana', telefono: '600112233', acepta: true }), null);
  assert.ok(validarPersona({ nombre: 'Ana', telefono: '12', acepta: true }));
  assert.ok(validarPersona({ nombre: 'Ana', telefono: '600112233', acepta: 'true' }));
  assert.ok(!esFechaValida('2026-02-30'));
});
