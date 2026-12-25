# Revisión de seguridad

Fecha: 25/12/2026. Alcance: `servidor.js`, `construir.mjs` y `fuente/`.
Método: lectura del código con las clases de ataque de la skill `security-audit` de Cloudflare y pruebas contra el servidor en local.

**Límite:** es una revisión de una sola pasada. No se ha lanzado la auditoría completa de la skill, que usa varios agentes independientes (su planificador calcula unos 8 para este código). Conviene hacerla antes de vender.

## Corregido durante la revisión

| Problema | Gravedad | Solución |
|---|---|---|
| Publicada sin servidor, la web de un negocio real confirmaría citas guardadas solo en el navegador del alumno | Alta | El modo demo solo existe con `demostracion: true` |
| Los datos borrados podían seguir legibles dentro del archivo SQLite | Baja | `PRAGMA secure_delete = ON` |

## Comprobado

| Ataque | Defensa | Prueba |
|---|---|---|
| Doble reserva simultánea | Restricción UNIQUE en la base | 4 peticiones a la vez: entra 1 |
| Ver la agenda sin entrar | Sesión exigida en todas las rutas del panel | 401 |
| Adivinar la contraseña | 5 intentos cada 15 minutos, scrypt y comparación en tiempo constante | El sexto da 429 |
| Robar la sesión con JavaScript | Cookie HttpOnly, SameSite=Strict y, en producción, Secure con prefijo `__Host-` | HttpOnly y SameSite, probados. Secure, solo leído |
| Petición desde otra web (CSRF) | Se exige JSON y el mismo origen | 403 |
| Inyección SQL | Consultas preparadas y fecha validada | 400 |
| Inyección de HTML (XSS) | Sin `innerHTML`, CSP y Trusted Types | `Ana <b>Prueba</b>` sale como texto en la agenda |
| Leer archivos del servidor | Los archivos se cargan al arrancar; no se construyen rutas con la URL | 404 |
| Datos personales en la API pública | Solo se publican profesor, día y hora | Sin nombre ni teléfono |
| Cuerpos enormes | Máximo 4 KB | 413 |

## Riesgos que quedan

| Riesgo | Gravedad | Qué hacer |
|---|---|---|
| El teléfono no se verifica: alguien puede llenar la agenda con números inventados (tope: 10 reservas cada 15 minutos por IP y 3 activas por teléfono) | Media | Código por SMS antes de confirmar |
| Un número con 3 prácticas recibe un aviso que revela que es alumno | Baja | Se resuelve con el mismo SMS |
| Una sola contraseña para toda la oficina | Baja | Usuarios individuales si trabajan varias personas |
| `citas.db` no está cifrada | Media | Disco cifrado, permisos mínimos y copias cifradas |
| Quien tenga muchas IP esquiva los límites | Baja | Cortafuegos o límite en el proxy |
