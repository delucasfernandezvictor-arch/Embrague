// API y web en un solo proceso, sin dependencias. Necesita Node 22.13 o superior.
//   PANEL_CONTRASENA=... node servidor.js
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { brotliCompressSync } from 'node:zlib';
import { extname } from 'node:path';
import { ahoraEn, clave, diaSemana, esFechaValida, horasDelDia, horasHasta, normalizarTelefono, sumarDias, validarPersona } from './fuente/reglas.js';

const PRODUCCION = process.env.NODE_ENV === 'production';
const CONTRASENA = process.env.PANEL_CONTRASENA ?? '';
if (CONTRASENA.length < 12) { console.error('Define PANEL_CONTRASENA con 12 caracteres o más.'); process.exit(1); }
const cfg = JSON.parse(readFileSync(new URL('./configuracion.json', import.meta.url), 'utf8'));
const ahora = () => ahoraEn(cfg.zonaHoraria);

// ---------- Datos ----------
const bd = new DatabaseSync(process.env.BASE_DATOS ?? 'citas.db');
bd.exec(`PRAGMA journal_mode = WAL; PRAGMA secure_delete = ON;
CREATE TABLE IF NOT EXISTS citas (
  id TEXT PRIMARY KEY, codigo_hash TEXT, profesor TEXT NOT NULL, fecha TEXT NOT NULL, hora TEXT NOT NULL,
  permiso TEXT, nombre TEXT, telefono TEXT, tipo TEXT NOT NULL CHECK (tipo IN ('cita','bloqueo')),
  UNIQUE (profesor, fecha, hora)  -- dos personas a la vez: la base de datos solo deja pasar a una
) STRICT;`);
const q = {
  ocupadas: bd.prepare('SELECT profesor, fecha, hora FROM citas WHERE fecha >= ?'),
  dia: bd.prepare('SELECT id, profesor, fecha, hora, permiso, nombre, telefono, tipo FROM citas WHERE fecha = ? ORDER BY hora'),
  activas: bd.prepare("SELECT count(*) AS n FROM citas WHERE telefono = ? AND fecha >= ? AND tipo = 'cita'"),
  meter: bd.prepare('INSERT INTO citas (id, codigo_hash, profesor, fecha, hora, permiso, nombre, telefono, tipo) VALUES (?,?,?,?,?,?,?,?,?)'),
  buscar: bd.prepare("SELECT id, fecha, hora FROM citas WHERE codigo_hash = ? AND telefono = ? AND tipo = 'cita'"),
  borrar: bd.prepare('DELETE FROM citas WHERE id = ?'),
  caducar: bd.prepare('DELETE FROM citas WHERE fecha < ?'),
};
const caducar = () => q.caducar.run(sumarDias(ahora().fecha, -cfg.conservarDias));
caducar();
setInterval(caducar, 864e5).unref();
const ocupadas = () => new Set(q.ocupadas.all(ahora().fecha).map((c) => clave(c.profesor, c.fecha, c.hora)));
const resumir = (t) => createHash('sha256').update(t).digest('hex');
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// ---------- Sesión de la oficina ----------
const sal = randomBytes(16), claveBuena = scryptSync(CONTRASENA, sal, 32);
const sesiones = new Map();
const COOKIE = PRODUCCION ? '__Host-sesion' : 'sesion';
const cookie = (valor, segundos) => `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${segundos}${PRODUCCION ? '; Secure' : ''}`;
const fichaDe = (req) => (req.headers.cookie ?? '').split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
function dentro(req) {
  const t = fichaDe(req), h = t && resumir(t), caduca = h && sesiones.get(h);
  if (caduca && caduca < Date.now()) sesiones.delete(h);
  return Boolean(caduca && caduca > Date.now());
}

// ---------- Límite de peticiones ----------
const contadores = new Map();
setInterval(() => { for (const [k, v] of contadores) if (v.hasta < Date.now()) contadores.delete(k); }, 6e4).unref();
function limitar(req, nombre, maximo, minutos) {
  // Solo se confía en X-Forwarded-For si hay un proxy propio delante (DETRAS_DE_PROXY=1).
  const ip = (process.env.DETRAS_DE_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;
  const k = `${nombre}|${ip}`;
  let v = contadores.get(k);
  if (!v || v.hasta < Date.now()) contadores.set(k, v = { n: 0, hasta: Date.now() + minutos * 6e4 });
  if (++v.n > maximo) throw fallo(429, `Demasiados intentos. Espera ${minutos} minutos o llama al ${cfg.telefono}.`);
}

// ---------- API ----------
const fallo = (estado, mensaje) => Object.assign(new Error(mensaje), { estado });
const texto = (x, max = 40) => (typeof x === 'string' && x.length <= max ? x : '');
const rutas = {
  'GET /api/ocupadas': () => ({ ocupadas: [...ocupadas()] }), // sin nombres ni teléfonos
  'POST /api/reservar': ({ req, d }) => {
    limitar(req, 'reservar', 10, 15);
    const persona = { nombre: texto(d.nombre, 60), telefono: texto(d.telefono), acepta: d.acepta };
    const error = validarPersona(persona);
    if (error) throw fallo(400, error);
    if (!esFechaValida(d.fecha) || !cfg.permisos.some((p) => p.id === d.permiso)) throw fallo(400, 'Elige vehículo, día y hora.');
    const tel = normalizarTelefono(persona.telefono);
    if (q.activas.get(tel, ahora().fecha).n >= cfg.maxReservasActivas) throw fallo(409, `Ya tienes ${cfg.maxReservasActivas} prácticas reservadas. Haz una antes de pedir otra.`);
    const hueco = horasDelDia(cfg, { permiso: d.permiso, profesor: d.profesor || null, fecha: d.fecha, ocupadas: ocupadas(), ahora: ahora() }).find((h) => h.hora === d.hora);
    const codigo = Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join('');
    for (const profesor of hueco?.libres ?? []) {
      try {
        q.meter.run(randomUUID(), resumir(codigo), profesor, d.fecha, d.hora, d.permiso, persona.nombre.trim(), tel, 'cita');
        return { codigo, profesor, fecha: d.fecha, hora: d.hora };
      } catch (e) { if (!/UNIQUE/.test(e.message)) throw e; }
    }
    throw fallo(409, 'Esa hora se acaba de ocupar. Elige otra.');
  },
  'POST /api/cancelar': ({ req, d }) => {
    limitar(req, 'cancelar', 8, 15);
    const c = q.buscar.get(resumir(texto(d.codigo, 12).trim().toUpperCase()), normalizarTelefono(texto(d.telefono)));
    if (!c) throw fallo(404, 'No encontramos una reserva con ese código y ese teléfono.');
    if (horasHasta(ahora(), c.fecha, c.hora) < cfg.cancelacionHoras) throw fallo(409, `Faltan menos de ${cfg.cancelacionHoras} horas. Llámanos al ${cfg.telefono}.`);
    q.borrar.run(c.id);
    return { fecha: c.fecha, hora: c.hora };
  },
  'GET /api/panel/sesion': ({ req }) => ({ dentro: dentro(req) }),
  'POST /api/panel/entrar': ({ req, res, d }) => {
    limitar(req, 'entrar', 5, 15);
    if (!timingSafeEqual(scryptSync(texto(d.contrasena, 200), sal, 32), claveBuena)) throw fallo(403, 'La contraseña no es correcta.');
    const t = randomBytes(32).toString('base64url');
    sesiones.set(resumir(t), Date.now() + 8 * 36e5);
    res.setHeader('set-cookie', cookie(t, 8 * 3600));
    return { dentro: true };
  },
  'POST /api/panel/salir': ({ req, res }) => {
    sesiones.delete(resumir(fichaDe(req) ?? ''));
    res.setHeader('set-cookie', cookie('', 0));
    return {};
  },
  'GET /api/panel/citas': ({ url }) => {
    const f = url.searchParams.get('fecha');
    if (!esFechaValida(f)) throw fallo(400, 'La fecha no es válida.');
    return { citas: q.dia.all(f) };
  },
  'POST /api/panel/anular': ({ d }) => { q.borrar.run(texto(d.id)); return {}; },
  'POST /api/panel/bloquear': ({ d }) => {
    const p = cfg.profesores.find((x) => x.id === d.profesor);
    if (!p || !esFechaValida(d.fecha) || !p.horas.includes(d.hora) || !p.dias.includes(diaSemana(d.fecha))) throw fallo(400, 'Esa hora no existe en el horario.');
    try { q.meter.run(randomUUID(), null, p.id, d.fecha, d.hora, null, null, null, 'bloqueo'); } catch (e) { if (/UNIQUE/.test(e.message)) throw fallo(409, 'Esa hora ya está ocupada.'); throw e; }
    return {};
  },
};
const PUBLICAS = new Set(['/api/panel/sesion', '/api/panel/entrar']);

async function cuerpo(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw fallo(415, 'Formato no admitido.');
  let origen = null;
  try { origen = new URL(req.headers.origin).host; } catch { /* sin Origin no se acepta */ }
  if (origen !== req.headers.host || (req.headers['sec-fetch-site'] ?? 'same-origin') !== 'same-origin') throw fallo(403, 'Petición no permitida.');
  const trozos = [];
  let bytes = 0;
  for await (const t of req) { if ((bytes += t.length) > 4096) throw fallo(413, 'Petición demasiado grande.'); trozos.push(t); }
  let d;
  try { d = JSON.parse(Buffer.concat(trozos).toString()); } catch { throw fallo(400, 'Datos no válidos.'); }
  if (typeof d !== 'object' || !d || Array.isArray(d)) throw fallo(400, 'Datos no válidos.');
  return d;
}

// ---------- Archivos: se cargan al arrancar, así una ruta rara nunca llega al disco ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const archivos = new Map();
const web = new URL('./web/', import.meta.url);
for (const e of readdirSync(web, { recursive: true, withFileTypes: true })) {
  if (!e.isFile()) continue;
  const ruta = `${e.parentPath}/${e.name}`.replaceAll('\\', '/').split('/web/').at(-1).replace(/^\/+/, '');
  let datos = readFileSync(new URL(ruta, web));
  if (ruta.endsWith('.html')) datos = Buffer.from(datos.toString().replace('data-modo="demo"', 'data-modo="servidor"'));
  const ext = extname(ruta);
  archivos.set(`/${ruta}`, { datos, tipo: TIPOS[ext] ?? 'application/octet-stream', br: ['.woff2', '.jpg'].includes(ext) ? null : brotliCompressSync(datos), etag: `"${createHash('sha256').update(datos).digest('base64url').slice(0, 20)}"`, cache: ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache' });
}
archivos.set('/', archivos.get('/index.html'));

const CABECERAS = {
  'content-security-policy': "default-src 'none'; script-src 'self' 'inline-speculation-rules'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; require-trusted-types-for 'script'; trusted-types 'none'",
  'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin',
  'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  ...(PRODUCCION && { 'strict-transport-security': 'max-age=31536000' }),
};

const servidor = createServer(async (req, res) => {
  for (const [k, v] of Object.entries(CABECERAS)) res.setHeader(k, v);
  const json = (estado, d) => { res.writeHead(estado, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(d)); };
  try {
    const url = new URL(req.url, 'http://local');
    if (url.pathname.startsWith('/api/')) {
      const accion = rutas[`${req.method} ${url.pathname}`];
      if (!accion) throw fallo(404, 'No existe.');
      if (url.pathname.startsWith('/api/panel/') && !PUBLICAS.has(url.pathname) && !dentro(req)) throw fallo(401, 'Vuelve a entrar.');
      return json(200, accion({ req, res, url, d: req.method === 'POST' ? await cuerpo(req) : {} }));
    }
    const a = archivos.get(url.pathname);
    if (!a || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Página no encontrada'); }
    res.setHeader('cache-control', a.cache); res.setHeader('etag', a.etag); res.setHeader('vary', 'accept-encoding');
    if (req.headers['if-none-match'] === a.etag) { res.writeHead(304); return res.end(); }
    const br = a.br && /\bbr\b/.test(req.headers['accept-encoding'] ?? '');
    res.writeHead(200, { 'content-type': a.tipo, ...(br && { 'content-encoding': 'br' }) });
    res.end(req.method === 'HEAD' ? undefined : br ? a.br : a.datos);
  } catch (e) {
    if (!e.estado) console.error(e);
    if (!res.headersSent) json(e.estado ?? 500, { error: e.estado ? e.message : 'Algo ha fallado. Vuelve a intentarlo.' });
  }
});
servidor.headersTimeout = 10_000;
servidor.requestTimeout = 15_000;
servidor.listen(process.env.PORT ?? 3000, () => console.log(`Web en http://localhost:${servidor.address().port}`));
