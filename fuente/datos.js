// Acceso a datos con dos motores y la misma interfaz:
//  - servidor: API real (servidor.js + SQLite)
//  - demo: localStorage, para enseñar la web en cualquier alojamiento estático
import { ahoraEn, clave, diasReservables, horasDelDia, horasHasta, normalizarTelefono, validarPersona, diaSemana } from './reglas.js';

export const cfg = await (await fetch('config.json')).json();
export const modo = document.documentElement.dataset.modo;
export class ErrorCita extends Error {}

async function api(ruta, cuerpo) {
  let r;
  try {
    r = await fetch(`api/${ruta}`, cuerpo && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });
  } catch {
    throw new ErrorCita('No hay conexión. Comprueba tu internet y vuelve a intentarlo.');
  }
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new ErrorCita(json.error ?? 'Algo ha fallado. Vuelve a intentarlo.'), { estado: r.status });
  return json;
}

const servidor = {
  ocupadas: async () => new Set((await api('ocupadas')).ocupadas),
  reservar: (d) => api('reservar', d),
  cancelar: (d) => api('cancelar', d),
  sesion: () => api('panel/sesion'),
  entrar: (contrasena) => api('panel/entrar', { contrasena }),
  salir: () => api('panel/salir', {}),
  citas: async (fecha) => (await api(`panel/citas?fecha=${encodeURIComponent(fecha)}`)).citas,
  anular: (id) => api('panel/anular', { id }),
  bloquear: (d) => api('panel/bloquear', d),
};

const CAJON = 'embrague-demo-1';
let memoria = null;
function leer() {
  if (memoria) return memoria;
  try { memoria = JSON.parse(localStorage.getItem(CAJON)); } catch { /* sin almacenamiento: solo memoria */ }
  if (!Array.isArray(memoria)) guardar(ejemplo());
  return memoria;
}
function guardar(citas) {
  memoria = citas;
  try { localStorage.setItem(CAJON, JSON.stringify(citas)); } catch { /* idem */ }
}
addEventListener('storage', () => { memoria = null; });

function ejemplo() {
  const nombres = ['Marta (ejemplo)', 'Diego (ejemplo)', 'Lucía (ejemplo)', 'Hugo (ejemplo)', 'Sara (ejemplo)', 'Pablo (ejemplo)'];
  const citas = [];
  diasReservables(cfg, ahoraEn(cfg.zonaHoraria)).slice(0, 9).forEach((fecha, d) => cfg.profesores.forEach((p, i) => {
    if (p.dias.includes(diaSemana(fecha))) p.horas.forEach((hora, k) => {
      if ((d * 5 + i * 3 + k * 7) % 11 < 4) citas.push({ id: crypto.randomUUID(), codigo: 'EJEMPLO', profesor: p.id, fecha, hora, permiso: p.permisos[0], nombre: nombres[(d + i + k) % 6], telefono: `60000000${(d + k) % 10}`, tipo: 'cita' });
    });
  }));
  return citas;
}
const ocupadasDe = (citas) => new Set(citas.map((c) => clave(c.profesor, c.fecha, c.hora)));

const demo = {
  ocupadas: async () => ocupadasDe(leer()),
  async reservar(d) {
    const error = validarPersona(d);
    if (error) throw new ErrorCita(error);
    const ahora = ahoraEn(cfg.zonaHoraria);
    const hueco = horasDelDia(cfg, { ...d, ocupadas: ocupadasDe(leer()), ahora }).find((h) => h.hora === d.hora);
    if (!hueco?.libres.length) throw Object.assign(new ErrorCita('Esa hora se acaba de ocupar. Elige otra.'), { estado: 409 });
    const codigo = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[n % 31]).join('');
    const cita = { id: crypto.randomUUID(), codigo, profesor: hueco.libres[0], fecha: d.fecha, hora: d.hora, permiso: d.permiso, nombre: d.nombre.trim(), telefono: normalizarTelefono(d.telefono), tipo: 'cita' };
    guardar([...leer(), cita]);
    return { codigo, profesor: cita.profesor, fecha: cita.fecha, hora: cita.hora };
  },
  async cancelar({ codigo, telefono }) {
    const c = leer().find((x) => x.tipo === 'cita' && x.codigo === String(codigo).trim().toUpperCase() && x.telefono === normalizarTelefono(telefono));
    if (!c) throw new ErrorCita('No encontramos una reserva con ese código y ese teléfono.');
    if (horasHasta(ahoraEn(cfg.zonaHoraria), c.fecha, c.hora) < cfg.cancelacionHoras) throw new ErrorCita(`Faltan menos de ${cfg.cancelacionHoras} horas. Llámanos al ${cfg.telefono}.`);
    guardar(leer().filter((x) => x !== c));
    return { fecha: c.fecha, hora: c.hora };
  },
  sesion: async () => ({ dentro: true }),
  citas: async (fecha) => leer().filter((c) => c.fecha === fecha),
  anular: async (id) => guardar(leer().filter((c) => c.id !== id)),
  async bloquear({ profesor, fecha, hora }) {
    if (ocupadasDe(leer()).has(clave(profesor, fecha, hora))) throw new ErrorCita('Esa hora ya está ocupada.');
    guardar([...leer(), { id: crypto.randomUUID(), profesor, fecha, hora, tipo: 'bloqueo' }]);
  },
};

export const datos = modo === 'servidor' ? servidor : demo;

/** Crea nodos sin innerHTML: los textos de usuarios nunca se interpretan como HTML. */
export function el(etiqueta, props = {}, ...hijos) {
  const n = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) k in n ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...hijos.filter((x) => x != null));
  return n;
}

/** Alternativas para navegadores sin closedby (Safari) ni comandos declarativos. */
export function prepararDialogos() {
  if (!('closedBy' in HTMLDialogElement.prototype)) for (const d of document.querySelectorAll('dialog[closedby=any]')) d.addEventListener('click', (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  });
  if (!('commandForElement' in HTMLButtonElement.prototype)) document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button[commandfor]');
    if (b?.getAttribute('command') === 'close') document.getElementById(b.getAttribute('commandfor')).close();
  });
}

/** aria-invalid cambia a la vez que :user-invalid, nunca antes de que la persona toque el campo. */
export function prepararErrores(form) {
  const sincronizar = (campo) => {
    if (!campo.dataset?.error) return;
    const mal = campo.matches(':user-invalid');
    campo.setAttribute('aria-invalid', mal);
    mal ? campo.setAttribute('aria-describedby', campo.dataset.error) : campo.removeAttribute('aria-describedby');
  };
  // Mensajes propios junto al campo en vez del globo del navegador; el foco va al primer error.
  form.addEventListener('invalid', (e) => { e.preventDefault(); if (e.target === form.querySelector(':invalid')) e.target.focus(); }, true);
  for (const tipo of ['blur', 'change', 'input', 'invalid']) form.addEventListener(tipo, (e) => requestAnimationFrame(() => sincronizar(e.target)), true);
}
