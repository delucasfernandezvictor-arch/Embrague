// Reglas de negocio compartidas por el navegador y el servidor.
// El servidor SIEMPRE vuelve a validar: lo que haga el navegador es solo comodidad.

/** Fecha y hora de pared en la zona de la autoescuela, no en la del visitante. */
export function ahoraEn(zona) {
  if (globalThis.Temporal) {
    const z = Temporal.Now.zonedDateTimeISO(zona);
    return { fecha: z.toPlainDate().toString(), hora: z.toPlainTime().toString().slice(0, 5) };
  }
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

const utc = (fecha, hora = '12:00') => new Date(`${fecha}T${hora}:00Z`);
export const sumarDias = (fecha, n) => {
  const d = utc(fecha);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const diaSemana = (fecha) => utc(fecha).getUTCDay();
export const horasHasta = (ahora, fecha, hora) => (utc(fecha, hora) - utc(ahora.fecha, ahora.hora)) / 36e5;
export const fechaLarga = (fecha) => new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(utc(fecha));
export const clave = (profesor, fecha, hora) => `${profesor}|${fecha}|${hora}`;

export function esFechaValida(fecha) {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = utc(fecha);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

/** Días con clase dentro del plazo de reserva. */
export function diasReservables(cfg, ahora) {
  const dias = [];
  for (let i = 0; i <= cfg.diasVista; i++) {
    const f = sumarDias(ahora.fecha, i);
    if (!cfg.festivos.includes(f) && cfg.profesores.some((p) => p.dias.includes(diaSemana(f)))) dias.push(f);
  }
  return dias;
}

/** Horas de un día: [{ hora, libres: [idProfesor] }]. Una hora sin libres se enseña ocupada. */
export function horasDelDia(cfg, { permiso, profesor, fecha, ocupadas, ahora }) {
  if (cfg.festivos.includes(fecha) || fecha > sumarDias(ahora.fecha, cfg.diasVista)) return [];
  const mapa = new Map();
  for (const p of cfg.profesores) {
    if (!p.permisos.includes(permiso) || (profesor && p.id !== profesor) || !p.dias.includes(diaSemana(fecha))) continue;
    for (const hora of p.horas) {
      if (horasHasta(ahora, fecha, hora) < cfg.avisoMinimoHoras) continue;
      if (!mapa.has(hora)) mapa.set(hora, []);
      if (!ocupadas.has(clave(p.id, fecha, hora))) mapa.get(hora).push(p.id);
    }
  }
  return [...mapa].map(([hora, libres]) => ({ hora, libres })).sort((a, b) => a.hora.localeCompare(b.hora));
}

export const normalizarTelefono = (t) => String(t ?? '').replace(/[\s.-]/g, '').replace(/^(\+34|0034)/, '');

export function validarPersona({ nombre, telefono, acepta }) {
  if (typeof nombre !== 'string' || nombre.trim().length < 2 || nombre.trim().length > 60) return 'Escribe tu nombre (entre 2 y 60 letras).';
  if (!/^[6789]\d{8}$/.test(normalizarTelefono(telefono))) return 'Escribe un teléfono español de 9 cifras.';
  if (acepta !== true) return 'Tienes que aceptar la política de privacidad.';
  return null;
}

/** El precio más bajo para n prácticas combinando bonos y prácticas sueltas. */
export function mejorPrecio(precios, n) {
  const opciones = [{ practicas: 1, precio: precios.practica }, ...precios.bonos];
  const mejor = [{ total: 0, piezas: [] }];
  for (let i = 1; i <= n; i++) {
    mejor[i] = opciones.filter((o) => o.practicas <= i)
      .map((o) => ({ total: mejor[i - o.practicas].total + o.precio, piezas: [...mejor[i - o.practicas].piezas, o.practicas] }))
      .reduce((a, b) => (b.total < a.total ? b : a));
  }
  return mejor[n];
}
