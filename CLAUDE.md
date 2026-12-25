# Memoria del proyecto para Claude Code

Claude Code lee este archivo al abrir la carpeta. claude-mem añade encima lo que se haga en cada sesión.

## Qué es
Reservas de prácticas para autoescuelas, adaptable por cliente con `configuracion.json`. Sin dependencias en producción.

## Reglas
- Antes de tocar HTML, CSS o JS del navegador: buscar en Modern Web Guidance (`npx -y modern-web-guidance@latest search "<acción en inglés>"`) y leer la guía.
- **Browser Support:** Allow Newly Available features, but only adopt custom fallback code that adds <= 20 lines and no external dependencies.
- Nunca `innerHTML`: la CSP con Trusted Types lo bloquea. Crear nodos con `el()` de `fuente/datos.js`.
- Las reglas de negocio van en `fuente/reglas.js` y el servidor las vuelve a comprobar.
- `web/` se genera. No editar a mano.
- Antes de entregar: `npm test` y las comprobaciones de `docs/`.
- Git: primero la rama `desarrollo`, después `main`.

## Decisiones
| Decisión | Motivo |
|---|---|
| Horas de pared en Europe/Madrid | La cita es en Segovia aunque el alumno abra la web desde otro país |
| UNIQUE (profesor, fecha, hora) | Evita la doble reserva aunque lleguen dos a la vez |
| Solo nombre y teléfono | Menos datos personales que proteger |
| Código de cancelación guardado como hash | Si se filtra la base, no sirve para cancelar |
| Amarillo de obra, verde de la L y letra Overpass | Mundo visual de la carretera; Overpass deriva de la letra de las señales de tráfico de EE. UU. |
| La demo no funciona con `demostracion: false` | No confirmar citas que nadie recibiría |
