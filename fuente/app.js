import { ahoraEn, diasReservables, horasDelDia, fechaLarga, mejorPrecio } from './reglas.js';
import { cfg, datos, el, prepararDialogos, prepararErrores } from './datos.js';

const $ = (id) => document.getElementById(id);
const reserva = $('form-reserva'), dialogo = $('dialogo-datos'), persona = $('form-persona');
const nombreProfe = (id) => cfg.profesores.find((p) => p.id === id).nombre;
const euros = (n) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
let ocupadas = new Set();

const elegido = (campo) => new FormData(reserva).get(campo) ?? '';
const horasPara = (fecha) => horasDelDia(cfg, { permiso: elegido('permiso'), profesor: elegido('profesor'), fecha, ocupadas, ahora: ahoraEn(cfg.zonaHoraria) });
const hayLibre = (fecha) => horasPara(fecha).some((h) => h.libres.length);

function opcion(name, value, disabled, checked, ...contenido) {
  return el('label', { className: 'opcion' }, el('input', { type: 'radio', name, value, disabled, checked }), el('span', {}, ...contenido));
}

function pintarProfesores() {
  for (const i of reserva.querySelectorAll('[name=profesor]')) {
    const p = cfg.profesores.find((x) => x.id === i.value);
    i.disabled = Boolean(p) && !p.permisos.includes(elegido('permiso'));
    if (i.disabled && i.checked) reserva.querySelector('[name=profesor][value=""]').checked = true;
  }
}
function pintarDias() {
  const antes = elegido('fecha');
  const dias = diasReservables(cfg, ahoraEn(cfg.zonaHoraria)).map((f) => [f, hayLibre(f)]);
  const activo = dias.find(([f, libre]) => f === antes && libre)?.[0] ?? dias.find(([, libre]) => libre)?.[0];
  $('dias').replaceChildren(...dias.map(([f, libre]) => {
    const d = new Date(`${f}T12:00Z`), t = (o) => new Intl.DateTimeFormat('es-ES', { ...o, timeZone: 'UTC' }).format(d);
    const nodo = opcion('fecha', f, !libre, f === activo, el('b', {}, t({ day: 'numeric' })), ` ${t({ weekday: 'short' })}`, el('small', {}, t({ month: 'short' })));
    nodo.firstChild.ariaLabel = `${fechaLarga(f)}${libre ? '' : ', completo'}`;
    return nodo;
  }));
}
function pintarHoras() {
  const antes = elegido('hora'), fecha = elegido('fecha');
  const horas = fecha ? horasPara(fecha) : [];
  $('horas').replaceChildren(...horas.map(({ hora, libres }) => {
    const nodo = opcion('hora', hora, !libres.length, hora === antes && libres.length > 0, hora);
    if (!libres.length) nodo.firstChild.ariaLabel = `${hora}, ocupada`;
    return nodo;
  }));
  $('sin-horas').hidden = horas.some((h) => h.libres.length);
}
function pintarResumen() {
  const fecha = elegido('fecha'), hora = elegido('hora'), profe = elegido('profesor');
  const permiso = cfg.permisos.find((p) => p.id === elegido('permiso'));
  $('resumen-cuando').textContent = !fecha ? 'Sin días libres' : hora ? `${fechaLarga(fecha)}, ${hora}` : `${fechaLarga(fecha)}`;
  $('resumen-que').textContent = `${permiso.nombre} con ${profe ? nombreProfe(profe) : 'quien esté libre'}, ${cfg.duracionMinutos} minutos`;
  $('continuar').disabled = !hora;
  $('falta-hora').hidden = Boolean(hora);
}
function pintarTodo() { pintarProfesores(); pintarDias(); pintarHoras(); pintarResumen(); }

async function refrescar() {
  try {
    ocupadas = await datos.ocupadas();
    $('error-carga').hidden = true;
  } catch (e) {
    $('error-carga').textContent = `${e.message} También puedes reservar en el ${cfg.telefono}.`;
    $('error-carga').hidden = false;
  }
  pintarTodo();
}

reserva.addEventListener('change', (e) => {
  if (e.target.name === 'permiso' || e.target.name === 'profesor') pintarTodo();
  else if (e.target.name === 'fecha') { pintarHoras(); pintarResumen(); }
  else pintarResumen();
});
reserva.addEventListener('submit', (e) => {
  e.preventDefault();
  $('dialogo-cuando').textContent = $('resumen-cuando').textContent;
  $('error-persona').textContent = '';
  $('paso-datos').hidden = false;
  $('paso-hecho').hidden = true;
  dialogo.showModal();
});

let ultima = null;
persona.addEventListener('submit', async (e) => {
  e.preventDefault();
  const boton = $('confirmar');
  if (boton.ariaBusy === 'true') return;
  boton.ariaBusy = 'true';
  boton.textContent = 'Reservando…';
  $('error-persona').textContent = '';
  try {
    ultima = await datos.reservar({
      permiso: elegido('permiso'), profesor: elegido('profesor') || null, fecha: elegido('fecha'), hora: elegido('hora'),
      nombre: $('nombre').value, telefono: $('telefono').value, acepta: $('acepta').checked,
    });
    $('hecho-cuando').textContent = `${fechaLarga(ultima.fecha)} a las ${ultima.hora} con ${nombreProfe(ultima.profesor)}`;
    $('codigo').textContent = ultima.codigo;
    $('paso-datos').hidden = true;
    $('paso-hecho').hidden = false;
    $('titulo-hecho').focus();
    persona.reset();
    await refrescar();
  } catch (err) {
    $('error-persona').textContent = err.message;
    if (err.estado === 409) await refrescar();
  } finally {
    boton.ariaBusy = 'false';
    boton.textContent = 'Confirmar reserva';
  }
});

$('calendario').addEventListener('click', () => {
  const f = ultima.fecha.replaceAll('-', ''), [h, m] = ultima.hora.split(':').map(Number);
  const fin = h * 60 + m + cfg.duracionMinutos, dos = (n) => String(n).padStart(2, '0');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Reservas de autoescuela//ES', 'BEGIN:VEVENT', `UID:${crypto.randomUUID()}`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART;TZID=${cfg.zonaHoraria}:${f}T${dos(h)}${dos(m)}00`, `DTEND;TZID=${cfg.zonaHoraria}:${f}T${dos(Math.floor(fin / 60))}${dos(fin % 60)}00`,
    `SUMMARY:Práctica con ${nombreProfe(ultima.profesor)}`, `LOCATION:${cfg.nombre}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  el('a', { href: url, download: 'practica.ics' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('form-cancelar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const aviso = $('aviso-cancelar');
  aviso.className = 'aviso';
  aviso.textContent = 'Buscando tu reserva…';
  try {
    const c = await datos.cancelar({ codigo: $('cancelar-codigo').value, telefono: $('cancelar-telefono').value });
    aviso.textContent = `Reserva del ${fechaLarga(c.fecha)} a las ${c.hora} cancelada. La hora vuelve a estar libre.`;
    e.target.reset();
    await refrescar();
  } catch (err) {
    aviso.classList.add('mal');
    aviso.textContent = err.message;
  }
});

function calcular() {
  const n = Number($('cuantas').value), { total, piezas } = mejorPrecio(cfg.precios, n);
  const cuenta = Map.groupBy ? [...Map.groupBy(piezas, (x) => x)].map(([k, v]) => [k, v.length]) : [...new Set(piezas)].map((k) => [k, piezas.filter((x) => x === k).length]);
  $('cuantas-valor').textContent = n === 1 ? '1 práctica' : `${n} prácticas`;
  $('total').textContent = euros(total);
  $('desglose').textContent = cuenta.sort((a, b) => b[0] - a[0]).map(([k, v]) => (k === 1 ? `${v} ${v === 1 ? 'suelta' : 'sueltas'}` : `${v} ${v === 1 ? 'bono' : 'bonos'} de ${k}`)).join(' y ');
}
$('cuantas').addEventListener('input', calcular);

prepararDialogos();
prepararErrores(persona);
prepararErrores($('form-cancelar'));
calcular();
await refrescar();
// Al volver con el botón Atrás (bfcache) o a la pestaña, las horas pueden haber cambiado.
addEventListener('pageshow', (e) => e.persisted && refrescar());
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && !dialogo.open && refrescar());
