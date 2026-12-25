import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { ahoraEn, diasReservables, horasDelDia, sumarDias } from '../fuente/reglas.js';
const cfg = JSON.parse(readFileSync(new URL('../configuracion.json', import.meta.url)));
const URL_BASE = 'http://localhost:3977', CLAVE = 'clave-solo-para-pruebas';
const ahora = ahoraEn(cfg.zonaHoraria);
const fecha = diasReservables(cfg, ahora).find((f) => f > sumarDias(ahora.fecha, 2) && horasDelDia(cfg, { permiso: 'B', profesor: 'nuria', fecha: f, ocupadas: new Set(), ahora }).length);
let p;
const post = (ruta, d, h = {}) => fetch(`${URL_BASE}/api/${ruta}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: URL_BASE, ...h }, body: typeof d === 'string' ? d : JSON.stringify(d) });
const cita = (x = {}) => ({ permiso: 'B', profesor: 'nuria', fecha, hora: '10:00', nombre: 'Ana', telefono: '600112233', acepta: true, ...x });

before(async () => {
  p = spawn(process.execPath, ['servidor.js'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: 3977, PANEL_CONTRASENA: CLAVE, BASE_DATOS: ':memory:', DETRAS_DE_PROXY: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => p.stdout.once('data', r));
});
after(() => p.kill());
let codigo;
test('dos reservas a la vez de la misma hora: solo entra una', async () => {
  const r = await Promise.all([1, 2, 3, 4].map((i) => post('reservar', cita({ telefono: `60011220${i}` }), { 'x-forwarded-for': '10.0.0.1' })));
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409, 409, 409]);
});
test('la lista pública no enseña datos personales', async () => {
  const t = await (await fetch(`${URL_BASE}/api/ocupadas`)).text();
  assert.ok(t.includes('nuria') && !t.includes('Ana') && !/6001122/.test(t));
});
test('cancelar exige código y teléfono correctos', async () => {
  const h = { 'x-forwarded-for': '10.0.0.2' };
  codigo = (await (await post('reservar', cita({ hora: '11:00' }), h)).json()).codigo;
  assert.equal((await post('cancelar', { codigo, telefono: '699999999' }, h)).status, 404);
  assert.equal((await post('cancelar', { codigo, telefono: '600 112 233' }, h)).status, 200);
});
test('el panel está cerrado sin sesión', async () => {
  assert.equal((await fetch(`${URL_BASE}/api/panel/citas?fecha=${fecha}`)).status, 401);
  assert.equal((await post('panel/anular', { id: 'x' })).status, 401);
});
test('entrar da una cookie HttpOnly y deja ver la agenda', async () => {
  const h = { 'x-forwarded-for': '10.0.0.3' };
  assert.equal((await post('panel/entrar', { contrasena: 'mala' }, h)).status, 403);
  const r = await post('panel/entrar', { contrasena: CLAVE }, h), c = r.headers.get('set-cookie');
  assert.match(c, /HttpOnly; SameSite=Strict/);
  const sesion = { cookie: c.split(';')[0] };
  const { citas } = await (await fetch(`${URL_BASE}/api/panel/citas?fecha=${fecha}`, { headers: sesion })).json();
  assert.equal(citas.length, 1);
  assert.equal((await post('panel/salir', {}, sesion)).status, 200);
  assert.equal((await fetch(`${URL_BASE}/api/panel/citas?fecha=${fecha}`, { headers: sesion })).status, 401);
});
test('la contraseña se bloquea tras 5 intentos', async () => {
  const h = { 'x-forwarded-for': '10.0.0.4' }, e = [];
  for (let i = 0; i < 6; i++) e.push((await post('panel/entrar', { contrasena: 'mala' }, h)).status);
  assert.deepEqual(e, [403, 403, 403, 403, 403, 429]);
});
test('se rechazan otros orígenes, cuerpos grandes y datos raros', async () => {
  const h = { 'x-forwarded-for': '10.0.0.5' };
  assert.equal((await post('reservar', cita(), { ...h, origin: 'https://malo.example' })).status, 403);
  assert.equal((await post('reservar', cita({ nombre: 'x'.repeat(5000) }), h)).status, 413);
  assert.equal((await post('reservar', '[]', h)).status, 400);
  assert.equal((await post('reservar', cita({ fecha: "2026-01-01' OR 1=1" }), h)).status, 400);
  assert.equal((await post('reservar', cita({ nombre: { a: 1 } }), h)).status, 400);
});
test('no se puede salir de la carpeta web', async () => {
  for (const r of ['/..%2fconfiguracion.json', '/%2e%2e/servidor.js', '/citas.db']) assert.equal((await fetch(URL_BASE + r)).status, 404);
});
test('las cabeceras de seguridad están puestas', async () => {
  const h = (await fetch(URL_BASE)).headers;
  assert.match(h.get('content-security-policy'), /require-trusted-types-for 'script'/);
  assert.equal(h.get('x-content-type-options'), 'nosniff');
});
