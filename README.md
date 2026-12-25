# Embrague: reservas online para autoescuelas

Web y agenda de oficina para que una autoescuela reciba reservas de prácticas sin llamadas.
Autor: Víctor de Lucas Fernández, 2.º DAM.

## Ponerla en marcha

Necesitas Node 22.13 o superior. No hay que instalar dependencias.

```bash
# Linux o macOS
PANEL_CONTRASENA="pon-aqui-12-caracteres-o-mas" npm run iniciar
```
```powershell
# Windows (PowerShell)
$env:PANEL_CONTRASENA="pon-aqui-12-caracteres-o-mas"; npm run iniciar
```

- Web: http://localhost:3000
- Agenda de la oficina: http://localhost:3000/panel.html
- Pruebas: `npm test`

## Adaptarla a un cliente

1. Cambia `configuracion.json`: nombre, dirección, teléfono, profesores, horarios, precios y festivos.
2. Cambia el color en `--amarillo` y `--verde` (`fuente/estilos.css`) y el icono en `fuente/icono.svg`.
3. Sustituye `fuente/portada.jpg` (la imagen que sale al compartir el enlace).
4. Pon `"demostracion": false`. El programa no deja publicar si faltan el titular y el NIF.
5. Ejecuta `node construir.mjs`.

Las respuestas a las dudas habituales están en `fuente/index.html`: que las revise la autoescuela.

## Publicarla

**Demo para enseñar (gratis):** Vercel detecta `vercel.json`. Las reservas se guardan solo en el navegador de quien prueba.

**Negocio real:** hace falta un servidor con disco que no se borre (un VPS o un contenedor con volumen), HTTPS y copia de seguridad diaria de `citas.db`. Vercel no sirve para esto porque no conserva la base de datos.

| Variable | Para qué |
|---|---|
| `PANEL_CONTRASENA` | Contraseña de la oficina, mínimo 12 caracteres |
| `NODE_ENV=production` | Cookie segura y HTTPS obligatorio |
| `DETRAS_DE_PROXY=1` | Solo si hay un proxy propio delante (Caddy, Nginx) que conserve la cabecera Host |
| `BASE_DATOS` | Ruta del archivo de datos |
| `PORT` | Puerto, 3000 por defecto |

El `Dockerfile` está incluido, pero no se ha probado a construir la imagen.

## Archivos

| Archivo | Qué hace |
|---|---|
| `configuracion.json` | Todo lo que cambia de un cliente a otro |
| `construir.mjs` | Genera `web/` con los textos ya escritos en el HTML |
| `servidor.js` | API, sesión de la oficina y base de datos SQLite |
| `fuente/reglas.js` | Reglas de horarios y precios, compartidas por web y servidor |
| `fuente/datos.js` | Conecta con el servidor o, en la demo, con el navegador |
| `docs/` | Memoria, auditoría de seguridad y resultados de las herramientas |

La tipografía Overpass tiene licencia OFL (`fuente/fuentes/OFL.txt`).
