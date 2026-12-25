// Genera web/ a partir de fuente/ y configuracion.json.  Uso: node construir.mjs
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { mejorPrecio } from './fuente/reglas.js';

const c = JSON.parse(readFileSync('configuracion.json', 'utf8'));
// En Vercel, la demo usa su dirección real en canonical, sitemap e imagen para compartir.
if (c.demostracion && process.env.VERCEL_PROJECT_PRODUCTION_URL) c.dominio = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
const esc = (t) => String(t).replace(/[&<>"']/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]);
const euros = (n) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const radio = (name, value, marcado, titulo, detalle) => `<label class="opcion"><input type="radio" name="${name}" value="${esc(value)}"${marcado ? ' checked' : ''}><span><b>${esc(titulo)}</b> <small>${esc(detalle)}</small></span></label>`;

// Agrupa las horas seguidas en turnos: 10, 11, 12, 17, 18 da "10:00 a 12:45" y "17:00 a 18:45".
const aMin = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3)), aHora = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const turnos = (horas) => horas.map(aMin).sort((a, b) => a - b).reduce((t, m) => { const u = t.at(-1); u && m - u[1] <= 60 ? (u[1] = m) : t.push([m, m]); return t; }, []).map(([a, b]) => `${aHora(a)} a ${aHora(b + c.duracionMinutos)}`).join('<br>');
for (const p of c.profesores) for (const x of p.permisos) if (!c.permisos.some((q) => q.id === x)) throw new Error(`${p.nombre}: el permiso ${x} no existe en "permisos".`);
if (!c.demostracion && /pendiente|razón social/i.test(c.nif + c.titular)) throw new Error('Completa "titular" y "nif" antes de publicar (demostracion: false).');

const inicial = mejorPrecio(c.precios, 12);
const n = (k) => inicial.piezas.filter((x) => x === k).length;
const dias = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const v = {
  ...c, duracion: c.duracionMinutos, minutosConduciendo: c.duracionMinutos - 10, telefonoLimpio: c.telefono.replace(/\D/g, ''),
  oficinaDias: c.horarioOficina.dias, oficinaAbre: c.horarioOficina.abre, oficinaCierra: c.horarioOficina.cierra,
  radiosPermiso: c.permisos.map((p, i) => radio('permiso', p.id, !i, p.nombre, p.detalle)).join(''),
  radiosProfesor: radio('profesor', '', true, 'Me da igual', 'Más horas libres') + c.profesores.map((p) => radio('profesor', p.id, false, p.nombre, p.vehiculo)).join(''),
  totalInicial: euros(inicial.total),
  desgloseInicial: [...new Set(inicial.piezas)].sort((a, b) => b - a).map((k) => (k === 1 ? `${n(1)} ${n(1) === 1 ? 'suelta' : 'sueltas'}` : `${n(k)} ${n(k) === 1 ? 'bono' : 'bonos'} de ${k}`)).join(' y '),
  filasPrecio: [['Matrícula', c.precios.matricula], [`Práctica suelta de ${c.duracionMinutos} minutos`, c.precios.practica], ...c.precios.bonos.map((b) => [`Bono de ${b.practicas} prácticas (${euros(b.precio / b.practicas)} cada una)`, b.precio])].map(([a, b]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(euros(b))}</td></tr>`).join(''),
  filasProfesor: c.profesores.map((p) => `<tr><th scope="row">${esc(p.nombre)} <small>${esc(p.vehiculo)}</small></th>${[1, 2, 3, 4, 5].map((d) => (p.dias.includes(d) ? `<td class="si">${turnos(p.horas)}</td>` : '<td>Libra</td>')).join('')}</tr>`).join(''),
  notaDemo: c.demostracion ? '<p class="nota">Web de demostración. El negocio, los profesores, los precios y el teléfono son de ejemplo.</p>' : '',
  notaPanel: c.demostracion ? '<p class="nota">Las prácticas marcadas como ejemplo son datos inventados para la demostración.</p>' : '',
  jsonld: JSON.stringify({
    '@context': 'https://schema.org', '@type': 'LocalBusiness', '@id': `${c.dominio}/#negocio`, name: c.nombre, url: `${c.dominio}/`, image: `${c.dominio}/portada.jpg`,
    description: `Autoescuela en ${c.ciudad} con reserva de prácticas online.`, telephone: `+34${c.telefono.replace(/\D/g, '')}`, email: c.email,
    address: { '@type': 'PostalAddress', streetAddress: c.direccion, postalCode: c.codigoPostal, addressLocality: c.ciudad, addressCountry: 'ES' },
    openingHoursSpecification: { '@type': 'OpeningHoursSpecification', dayOfWeek: dias.slice(1, 6), opens: c.horarioOficina.abre, closes: c.horarioOficina.cierra },
    makesOffer: [{ '@type': 'Offer', name: `Práctica de ${c.duracionMinutos} minutos`, price: c.precios.practica, priceCurrency: 'EUR' }, ...c.precios.bonos.map((b) => ({ '@type': 'Offer', name: `Bono de ${b.practicas} prácticas`, price: b.precio, priceCurrency: 'EUR' }))],
    potentialAction: { '@type': 'ReserveAction', target: `${c.dominio}/#reservar`, name: 'Reservar práctica' },
  }).replaceAll('<', '\\u003c'),
};

rmSync('web', { recursive: true, force: true });
mkdirSync('web/fuentes', { recursive: true });
for (const f of ['index.html', 'panel.html', 'privacidad.html']) {
  const html = readFileSync(`fuente/${f}`, 'utf8')
    .replace(/\{\{\{(\w+)\}\}\}/g, (_, k) => v[k])
    .replace(/\{\{(\w+)\}\}/g, (_, k) => { if (v[k] === undefined) throw new Error(`Falta "${k}" en configuracion.json`); return esc(v[k]); });
  // El modo demo (localStorage) solo existe con demostracion: true. En un negocio real, sin servidor
  // la web da error en vez de confirmar citas que nadie recibiría.
  writeFileSync(`web/${f}`, c.demostracion ? html : html.replace('data-modo="demo"', 'data-modo="servidor"'));
}
for (const f of ['estilos.css', 'reglas.js', 'datos.js', 'app.js', 'panel.js', 'icono.svg', 'portada.jpg']) if (existsSync(`fuente/${f}`)) cpSync(`fuente/${f}`, `web/${f}`);
cpSync('fuente/fuentes', 'web/fuentes', { recursive: true });
// Solo sale al navegador lo que el navegador necesita.
const { titular, nif, dominio, conservarDias, ...publica } = c;
writeFileSync('web/config.json', JSON.stringify(publica));
writeFileSync('web/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${c.dominio}/sitemap.xml\n`);
writeFileSync('web/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${esc(c.dominio)}/</loc></url>\n  <url><loc>${esc(c.dominio)}/privacidad.html</loc></url>\n</urlset>\n`);
console.log(`web/ lista para ${c.nombre}`);
