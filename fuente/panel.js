import { ahoraEn, sumarDias, diaSemana, fechaLarga } from './reglas.js';
import { cfg, datos, el, modo, prepararDialogos } from './datos.js';

const $ = (id) => document.getElementById(id);
const hoy = () => ahoraEn(cfg.zonaHoraria).fecha;
let fecha = hoy(), citas = [], abierta = null;

const animar = (cambio) => (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(cambio) : cambio());
const permiso = (id) => cfg.permisos.find((p) => p.id === id)?.nombre ?? '';
const telefono = (t) => t.replace(/(\d{3})(?=\d)/g, '$1 ');

function pintar() {
  $('fecha').value = fecha;
  $('titulo-dia').textContent = fechaLarga(fecha);
  const profes = cfg.festivos.includes(fecha) ? [] : cfg.profesores.filter((p) => p.dias.includes(diaSemana(fecha)));
  const horas = [...new Set(profes.flatMap((p) => p.horas))].sort();
  $('vacio').hidden = profes.length > 0;
  $('agenda').hidden = !profes.length;
  const reales = citas.filter((c) => c.tipo === 'cita').length;
  const total = profes.reduce((n, p) => n + p.horas.length, 0);
  $('cuenta').textContent = profes.length ? `${reales} ${reales === 1 ? 'práctica reservada' : 'prácticas reservadas'} y ${total - citas.length} horas libres` : '';
  $('cabecera').replaceChildren(el('th', { scope: 'col' }, 'Hora'), ...profes.map((p) => el('th', { scope: 'col' }, p.nombre, el('small', {}, p.vehiculo))));
  $('cuerpo').replaceChildren(...horas.map((hora) => el('tr', {}, el('th', { scope: 'row' }, hora), ...profes.map((p) => {
    if (!p.horas.includes(hora)) return el('td', { className: 'fuera' }, el('span', { className: 'oculto' }, 'Sin clase'));
    const c = citas.find((x) => x.profesor === p.id && x.hora === hora);
    const boton = !c ? el('button', { type: 'button', className: 'celda libre', ariaLabel: `Bloquear las ${hora} de ${p.nombre}` }, 'Libre')
      : el('button', { type: 'button', className: `celda ${c.tipo}` }, c.tipo === 'cita' ? c.nombre : 'Bloqueada', c.tipo === 'cita' ? el('small', {}, permiso(c.permiso)) : null);
    boton.addEventListener('click', () => abrir({ profesor: p, hora, cita: c }));
    return el('td', {}, boton);
  }))));
}
async function cargar(conAnimacion) {
  try {
    citas = await datos.citas(fecha);
    $('error-panel').textContent = '';
  } catch (e) {
    if (e.estado === 401) return mostrarEntrada();
    citas = [];
    $('error-panel').textContent = e.message;
  }
  conAnimacion ? animar(pintar) : pintar();
}
function abrir(x) {
  abierta = x;
  const { cita, hora, profesor } = x;
  $('ficha-titulo').textContent = !cita ? 'Bloquear esta hora' : cita.tipo === 'cita' ? cita.nombre : 'Hora bloqueada';
  $('ficha-texto').textContent = `${fechaLarga(fecha)} a las ${hora}, con ${profesor.nombre}. ${!cita ? 'Nadie podrá reservarla desde la web.' : cita.tipo === 'cita' ? `${permiso(cita.permiso)}. Teléfono ${telefono(cita.telefono)}.` : 'No aparece en la web.'}`;
  $('ficha-accion').textContent = !cita ? 'Bloquear hora' : cita.tipo === 'cita' ? 'Cancelar la práctica' : 'Volver a abrirla';
  $('ficha-accion').className = cita?.tipo === 'cita' ? 'boton peligro' : 'boton';
  $('ficha-error').textContent = '';
  $('ficha').showModal();
}
$('ficha-accion').addEventListener('click', async () => {
  try {
    abierta.cita ? await datos.anular(abierta.cita.id) : await datos.bloquear({ profesor: abierta.profesor.id, fecha, hora: abierta.hora });
    $('ficha').close();
    await cargar(true);
  } catch (e) { $('ficha-error').textContent = e.message; }
});
const ir = (f) => { fecha = f; cargar(true); };
$('anterior').addEventListener('click', () => ir(sumarDias(fecha, -1)));
$('siguiente').addEventListener('click', () => ir(sumarDias(fecha, 1)));
$('hoy').addEventListener('click', () => ir(hoy()));
$('fecha').addEventListener('change', (e) => e.target.value && ir(e.target.value));

function mostrarEntrada() { $('entrada').hidden = false; $('zona').hidden = true; $('contrasena').focus(); }
function mostrarZona() { $('entrada').hidden = true; $('zona').hidden = false; $('salir').hidden = modo !== 'servidor'; return cargar(); }
$('entrada').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await datos.entrar($('contrasena').value); e.target.reset(); $('error-entrada').textContent = ''; await mostrarZona(); }
  catch (err) { $('error-entrada').textContent = err.message; }
});
$('salir').addEventListener('click', async () => { await datos.salir(); citas = []; pintar(); mostrarEntrada(); });

prepararDialogos();
// En la demo se abre el primer día con clases, para que la agenda no salga vacía en festivo.
if (modo !== 'servidor') while (cfg.festivos.includes(fecha) || !cfg.profesores.some((p) => p.dias.includes(diaSemana(fecha)))) fecha = sumarDias(fecha, 1);
(await datos.sesion()).dentro ? await mostrarZona() : mostrarEntrada();
