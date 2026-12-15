# Rentit

[![CI](https://github.com/UB-ES-A1-2026/Proyecto/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/UB-ES-A1-2026/Proyecto/actions/workflows/ci.yml)

Aplicación web para **alquilar objetos de uso puntual** que no compensa comprar para usarlos una sola vez. Los propietarios publican sus objetos y otros usuarios los solicitan por unos días, con modos de entrega, pago con fianza, valoraciones y chat.

> Proyecto de la asignatura **Ingeniería del Software**.

- **Demo / producción:** https://rentit-ub.vercel.app (API: https://rentit-api-gfkc.onrender.com/api/health). Se actualiza en cada release a `main`; cómo está montado en [docs/despliegue.md](docs/despliegue.md). La primera petición puede tardar ~1 min: el backend gratuito de Render se duerme.
- **Tablero kanban:** https://github.com/orgs/UB-ES-A1-2026/projects/4/views/1
- **Backlog (épicas y user stories):** Trello del equipo (pide acceso a cualquier miembro).

---

## Índice

1. [Equipo y roles](#equipo-y-roles)
2. [Metodología de trabajo](#metodología-de-trabajo)
3. [Planificación de sprints](#planificación-de-sprints)
4. [Stack tecnológico](#stack-tecnológico)
5. [Estructura del repositorio](#estructura-del-repositorio)
6. [Puesta en marcha en local](#puesta-en-marcha-en-local)
7. [Variables de entorno](#variables-de-entorno)
8. [API: endpoints](#api-endpoints)
9. [Tests](#tests)
10. [Ramas, commits y PR](#ramas-commits-y-pr)
11. [Integración continua y despliegue](#integración-continua-y-despliegue)
12. [Documentación de diseño](#documentación-de-diseño)

---

## Equipo y roles

| Miembro | Rol en S0 | Rol en S1 | Rol en S2 | Rol en S3 |
|---|---|---|---|---|
| Danyal | BE | FE | QA+FE | QA |
| Marc | BE | DevOps+BE | FE | BE |
| Max | FE | BE | DevOps+BE | FE |
| Alex | FE | QA+FE | BE | DevOps+BE |
| Kai | DevOps | BE | FE | FE |
| Francesc | QA | FE | BE | BE |

---

## Metodología de trabajo

Trabajamos con **Scrumban** (Scrum + Kanban):

- Sprints de 2 semanas, con planificación al inicio, demo y retrospectiva al final.
- Tablero **Kanban en GitHub Projects** con las columnas `Backlog → In Progress → Ready → Test → Result → Done`.
- Las **decisiones de diseño** se tratan como user stories o como tareas dentro de una user story.
- Diseño *just enough*: la arquitectura emerge a lo largo de los sprints.
- Las tareas siguen el formato `T<n> - <descripción> (<FE|BE|QA|DevOps>)`, por ejemplo: `T4 - Implementación de la pantalla home (FE)`.
- Cada user story tiene criterios de aceptación en el backlog.

---

## Planificación de sprints

| Sprint | Fechas | Objetivo |
|---|---|---|
| S0 | 6/10 → 20/10 | Esqueleto del proyecto (FE, BE, BD); registro, login, logout y perfil |
| S1 | 20/10 → 10/11 | Pendiente de la planificación del sprint |
| S2 | 10/11 → 24/11 | Pendiente |
| S3 | 24/11 → 15/12 | Pendiente |

Exposición final: 22/12.

---

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| Frontend | React 19 + Vite 8 + React Router 8 (TypeScript) |
| Backend | Node.js 22 + Express 5 (TypeScript), API REST bajo `/api` |
| Base de datos | PostgreSQL 16 con Prisma 6 (Docker en local, Supabase en producción) |
| Autenticación | Token de sesión opaco en `Authorization: Bearer`, guardado como hash en la tabla `sesion`; contraseñas con bcrypt |
| Tests | Vitest (FE y BE), Supertest (API), Playwright (e2e) |
| Calidad | ESLint + Prettier |
| CI/CD | GitHub Actions |
| Despliegue | Vercel (frontend) y Render (backend), en preproducción y en producción |

La justificación está en el ADR [docs/adr/0001-stack.md](docs/adr/0001-stack.md).

---

## Estructura del repositorio

```text
.
├── backend/                 # API REST (Express + Prisma)
│   ├── prisma/              # schema.prisma, migraciones y seed
│   ├── src/
│   │   ├── config/          # Lectura y validación de variables de entorno
│   │   ├── routes/          # Definición de rutas
│   │   ├── middlewares/     # requireAuth, CORS, errores, 404
│   │   ├── controllers/     # Validan la petición y llaman a los services
│   │   ├── services/        # Lógica de negocio (auth, sesiones, usuarios)
│   │   └── repositories/    # Acceso a datos con Prisma
│   └── tests/               # Tests de API y de services (Vitest + Supertest)
├── frontend/                # Aplicación web (React + Vite)
│   ├── src/
│   │   ├── pages/           # Home, Login, Registro, Perfil, 404
│   │   ├── components/      # Layout, PrivateRoute, LogoutButton…
│   │   ├── context/         # AuthContext (sesión del usuario)
│   │   ├── services/        # Únicas llamadas a la API
│   │   └── routes/          # Rutas de React Router
│   └── tests/               # Tests de componentes y servicios (Vitest)
├── e2e/                     # Tests end-to-end (Playwright)
│   └── tests/
├── docker/                  # Script que crea la BD de tests
├── docker-compose.yml       # PostgreSQL local
├── docs/                    # Arquitectura, ADRs, modelo de datos y testing
├── .github/                 # Plantilla de PR
├── AGENTS.md                # Instrucciones para agentes de IA
└── CONTRIBUTING.md          # GitFlow, commits y PRs
```

---

## Puesta en marcha en local

### Requisitos previos

- Node.js 22 (con npm)
- Docker Desktop (o Docker con Docker Compose)
- Git

### Pasos

```bash
# 1. Clonar el repositorio
git clone https://github.com/UB-ES-A1-2026/Proyecto.git
cd Proyecto

# 2. Arrancar PostgreSQL (crea las BD rentit y rentit_test)
docker compose up -d
```

```bash
# 3. Backend (terminal 1, desde la raíz del repositorio)
cd backend
cp .env.example .env
npm install
npm run db:migrate     # aplica las migraciones
npm run db:seed        # carga los usuarios de prueba y objetos de ejemplo
npm run dev            # http://localhost:3000
```

```bash
# 4. Frontend (terminal 2, desde la raíz del repositorio)
cd frontend
cp .env.example .env
npm install
npm run dev            # http://localhost:5173
```

En Windows (PowerShell) usa `Copy-Item .env.example .env` en lugar de `cp`.

**Comprobación rápida:** `http://localhost:3000/api/health` debe responder `{ "status": "ok" }`, y `http://localhost:5173` debe mostrar la página de inicio.

### Usuarios de prueba

Los crea `npm run db:seed` (y también `npm run db:reset`). Todos tienen la contraseña `Rentit2026`.

| Correo | Rol |
|---|---|
| `ana@rentit.test` | usuario |
| `bruno@rentit.test` | usuario |
| `admin@rentit.test` | administrador |

El seed también crea 12 objetos de ejemplo de `ana` y `bruno` (`backend/prisma/demoData.ts`), uno de ellos pausado. En producción no se usa este seed: ver «Datos de demo» en [docs/despliegue.md](docs/despliegue.md).

### Otros comandos útiles (en `backend/`)

| Comando | Para qué |
|---|---|
| `npm run db:reset` | Borra la BD, vuelve a aplicar las migraciones y carga el seed |
| `npm run db:studio` | Abre Prisma Studio para ver los datos |

---

## Variables de entorno

Cada carpeta tiene su `.env.example`; cópialo a `.env` (que nunca se sube al repositorio). Los secretos de producción se guardan en los paneles de Render y Vercel y en GitHub Secrets.

**Backend** (`backend/.env`)

| Variable | Descripción | Ejemplo en local |
|---|---|---|
| `PORT` | Puerto del servidor | `3000` |
| `DATABASE_URL` | URL de PostgreSQL que usa la aplicación | `postgresql://rentit:rentit@localhost:5432/rentit` |
| `DIRECT_URL` | URL de PostgreSQL para las migraciones (en producción, el *session pooler* de Supabase) | igual que `DATABASE_URL` |
| `CORS_ORIGINS` | Orígenes permitidos, separados por comas | `http://localhost:5173` |
| `BCRYPT_ROUNDS` | Coste de bcrypt (entre 4 y 31) | `10` |
| `S3_BUCKET` y el resto de `S3_*` | Bucket de las fotos de los objetos (ADR 0002). **Opcionales**: sin ellas la API arranca igual y la subida de fotos responde `503` | ver `backend/.env.example` |
| `RESEND_API_KEY` | Clave de Resend (empieza por `re_`) para los correos de US-06.04 (ADR 0007). **Opcional**: sin ella no se envía nada y solo se escribe una línea en el log | vacía |
| `MAIL_FROM` | Remitente de los correos. Con un dominio sin verificar, Resend solo deja `onboarding@resend.dev` | `Rentit <onboarding@resend.dev>` |
| `APP_URL` | Dirección del frontend, para el enlace «Ver solicitud» de los correos (origen HTTP o HTTPS, sin barra final) | `http://localhost:5173` |
| `AUTH_RATE_LIMIT_MAX`, `AUTH_SIGNUP_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_IP_EMAIL_MAX`, `AUTH_RATE_LIMIT_EMAIL_MAX` | Límite de intentos del inicio de sesión y del registro (bug #744). **Opcionales**: por defecto 100, 100, 5 y 50. `0` quita esa capa (solo en local y en el CI) | `0` en `backend/.env.example` |

Los tests del backend usan `backend/.env.test`, que apunta a la BD `rentit_test`.

**Frontend** (`frontend/.env`)

| Variable | Descripción | Ejemplo en local |
|---|---|---|
| `VITE_API_URL` | URL base de la API. Es pública: no pongas secretos en variables `VITE_*` | `http://localhost:3000/api` |

---

## API: endpoints

URL base en local: `http://localhost:3000/api`. Todas las peticiones y respuestas son JSON.

**Autenticación:** las rutas marcadas como privadas necesitan la cabecera `Authorization: Bearer <token>`, con el token que devuelven el registro o el login. La sesión caduca a los 7 días o al hacer logout.

**Errores:** todos tienen la forma `{ "error": "<mensaje>", "field": "<campo>" }`. `field` solo aparece si el error es de un campo concreto. Además de los errores de cada endpoint:

| Código | Cuándo |
|---|---|
| `400` | El cuerpo no es un JSON válido |
| `404` | La ruta no existe (`Ruta no encontrada`) |
| `500` | Error interno del servidor |

### Resumen

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| `GET` | `/health` | Público | Comprueba que la API está en marcha |
| `POST` | `/auth/register` | Público | Crea una cuenta e inicia sesión |
| `POST` | `/auth/login` | Público | Inicia sesión |
| `POST` | `/auth/logout` | Privado | Cierra la sesión actual |
| `GET` | `/usuarios/me` | Privado | Devuelve el perfil del usuario |
| `GET` | `/usuarios/me/objetos` | Privado | Devuelve los objetos del usuario |
| `PATCH` | `/objetos/:id` | Privado | Edita un objeto (solo su propietario) |
| `GET` | `/usuarios/me/reservas` | Privado | Devuelve las solicitudes enviadas y recibidas |
| `POST` | `/reservas` | Privado | Solicita el alquiler de un objeto |
| `GET` | `/reservas/disponibilidad` | Privado | Comprueba si un objeto está libre en unas fechas |
| `POST` | `/objetos/:id/pausar` | Privado | Pausa un objeto publicado (solo su propietario) |
| `POST` | `/objetos/:id/reanudar` | Privado | Reanuda un objeto pausado (solo su propietario) |
| `POST` | `/objetos/:id/retirar` | Privado | Retira un objeto (solo su propietario y sin reservas activas) |
| `POST` | `/reservas/:id/aceptar` | Privado (propietario) | Acepta una solicitud pendiente |
| `POST` | `/reservas/:id/rechazar` | Privado (propietario) | Rechaza una solicitud pendiente |
| `POST` | `/objetos/:id/fotos/subida` | Privado (propietario) | Da una URL para subir una foto del objeto |
| `POST` | `/objetos/:id/fotos` | Privado (propietario) | Confirma una foto subida y la guarda |
| `POST` | `/reservas/:id/otra-entrega/ofrecer` | Privado (propietario) | Ofrece otra entrega (casa del propietario o punto de recogida) cuando ningún rider acepta ([detalle](docs/modelo-datos.md#otra-entrega-si-ningún-rider-acepta-sprint-3--us-0504--479)) |
| `GET` | `/reservas/:id/otra-entrega/puntos` | Privado (arrendatario) | Los puntos de recogida entre los que elegir una otra entrega, aunque el objeto no tenga activado ese modo ([detalle](#get-reservasidotra-entregapuntos-privado-solo-el-arrendatario)) |
| `POST` | `/reservas/:id/otra-entrega/elegir` | Privado (arrendatario) | Elige una de las otras entregas que ha ofrecido el propietario y recupera la tarifa del rider ([detalle](docs/modelo-datos.md#elegir-la-otra-entrega-sprint-3--us-0505--480)) |
| `GET` | `/notificaciones` | Privado | Devuelve las notificaciones de la campana y cuántas hay sin leer ([detalle](docs/modelo-datos.md#tabla-notificacion-sprint-3--us-0603--71)) |
| `PATCH` | `/notificaciones/:id/leida` | Privado | Marca una notificación propia como leída |

### `GET /health`

Respuesta `200`:

```json
{ "status": "ok" }
```

### `POST /auth/register`

Cuerpo:

```json
{ "username": "ana", "email": "ana@ejemplo.com", "password": "contraseña123" }
```

| Campo | Reglas |
|---|---|
| `username` | De 3 a 30 caracteres: letras, números, `.`, `_` o `-` |
| `email` | Correo válido, máximo 255 caracteres (se guarda en minúsculas) |
| `password` | Mínimo 8 caracteres y máximo 72 bytes |

Respuesta `201`: igual que la del login (el usuario queda con la sesión iniciada).

| Código | Cuándo | `field` |
|---|---|---|
| `400` | Algún campo no cumple las reglas | `username`, `email` o `password` |
| `409` | Ya existe una cuenta con ese correo | `email` |
| `409` | El nombre de usuario ya está en uso | `username` |
| `429` | Demasiadas altas desde la misma IP en 15 minutos (cuenta junto con `POST /riders`, bug #744) | — |

### `POST /auth/login`

Cuerpo:

```json
{ "email": "ana@rentit.test", "password": "Rentit2026" }
```

Respuesta `200`:

```json
{
  "token": "<token de sesión>",
  "expiresAt": "2026-10-27T10:00:00.000Z",
  "user": {
    "id": "8b0e…",
    "username": "ana",
    "email": "ana@rentit.test",
    "role": "user"
  }
}
```

`role` puede ser `user` o `admin`.

| Código | Cuándo | `field` |
|---|---|---|
| `400` | Correo con formato incorrecto o contraseña vacía | `email` o `password` |
| `401` | No existe ninguna cuenta con ese correo | `email` |
| `401` | La contraseña no es correcta | `password` |
| `403` | La cuenta está bloqueada | — |
| `429` | Demasiados intentos fallidos: desde la misma IP, desde la misma IP con el mismo correo, o con el mismo correo desde todas las IP si esa IP ya ha fallado con él (bug #744) | — |

El `429` responde «Demasiados intentos. Espera unos minutos y vuelve a intentarlo.» y la cabecera `RateLimit` dice cuándo se puede volver a probar. Solo cuentan los intentos fallidos, en tres capas: 100 por IP cada 15 minutos (`AUTH_RATE_LIMIT_MAX`), 5 por IP y correo cada 15 minutos (`AUTH_RATE_LIMIT_IP_EMAIL_MAX`) y 50 por correo desde todas las IP cada hora (`AUTH_RATE_LIMIT_EMAIL_MAX`; pasado ese umbral solo responde `429` a las IP que ya han fallado con ese correo, así que su dueña entra desde la suya). `AUTH_RATE_LIMIT_MAX=0` quita el límite (solo en local y en el CI). El porqué de cada capa está en `docs/despliegue.md`.

### `POST /auth/logout` (privado)

Revoca la sesión del token enviado; a partir de ese momento el token deja de funcionar.

Respuesta `204` sin cuerpo. `401` si el token falta, no es válido o ha caducado.

### `GET /usuarios/me` (privado)

Respuesta `200`:

```json
{
  "id": "8b0e…",
  "username": "ana",
  "email": "ana@rentit.test",
  "role": "user",
  "createdAt": "2026-10-18T09:00:00.000Z"
}
```

`401` si el token falta, no es válido o ha caducado.

### `GET /usuarios/me/objetos` (privado)

Devuelve los objetos del usuario en cualquier estado, del más nuevo al más antiguo. Si no tiene ninguno, la lista va vacía.

Respuesta `200`:

```json
[
  {
    "id": "8b0e…",
    "title": "Taladro percutor",
    "dailyPrice": "5.50",
    "neighborhood": "Gràcia",
    "status": "published",
    "photo": null
  }
]
```

`status` puede ser `published`, `paused` o `withdrawn`. `photo` es la URL de la primera foto, o `null` si no tiene. `401` si el token falta, no es válido o ha caducado.

### `PATCH /objetos/:id` (privado)

Edita un objeto. Solo puede hacerlo su propietario. Hay que enviar los cuatro campos.

Cuerpo:

```json
{ "title": "Taladro percutor", "description": "Con maletín y brocas.", "dailyPrice": 7.5, "deposit": 40 }
```

| Campo | Reglas |
|---|---|
| `title` | De 1 a 100 caracteres |
| `description` | De 1 a 2000 caracteres |
| `dailyPrice` | De 0,50 a 999.999,99, con hasta 2 decimales (lo que Stripe cobra de una vez, bug #742) |
| `deposit` | 0, o de 0,50 a 999.999,99, con hasta 2 decimales |

Respuesta `200`: el objeto con los importes como texto (`"7.50"`), su categoría, sus fotos y el `id` y el `username` del propietario.

| Código | Cuándo | `field` |
|---|---|---|
| `400` | Algún campo no cumple las reglas | `title`, `description`, `dailyPrice` o `deposit` |
| `401` | No hay sesión | — |
| `403` | El objeto no es tuyo | — |
| `404` | El objeto no existe | — |
| `409` | El objeto está retirado | — |

### `GET /usuarios/me/reservas` (privado)

Devuelve las solicitudes que ha hecho el usuario (`sent`) y las que han recibido sus objetos (`received`), de la más nueva a la más antigua y en cualquier estado. Si no hay ninguna, las listas van vacías.

Respuesta `200`:

```json
{
  "sent": [
    {
      "id": "4f1a…",
      "item": { "id": "8b0e…", "title": "Taladro percutor" },
      "startDate": "2026-12-04",
      "endDate": "2026-12-06",
      "totalPrice": "16.50",
      "status": "pending",
      "renter": { "id": "2c9d…", "username": "bruno" },
      "owner": { "id": "7a3e…", "username": "ana" },
      "createdAt": "2026-11-02T10:00:00.000Z"
    }
  ],
  "received": []
}
```

`status` puede ser `pending`, `accepted`, `rejected`, `cancelled`, `paid`, `in_progress` o `finished`. `401` si el token falta, no es válido o ha caducado.

Desde US-05.04 (#479), cada solicitud lleva también `deliveryOffer` (`{ "modes": ["home", "pickup_point"], "offeredAt": "…" }` si el propietario ha ofrecido otra entrega; `null` si no) y las de `received` añaden `noRider`, `canOfferDelivery` y `canOfferHome` (booleanos; ver [la sección de otra entrega](docs/modelo-datos.md#otra-entrega-si-ningún-rider-acepta-sprint-3--us-0504--479)). Al leer, si alguna solicitud del usuario cumple las condiciones de «sin rider», se crea su aviso en la campana.

### `POST /reservas/:id/otra-entrega/ofrecer` (privado, solo el propietario)

Ofrece al arrendatario otra entrega cuando ningún rider ha aceptado la entrega a menos de 24 h del inicio. Cuerpo: `{ "modes": ["home", "pickup_point"] }` (uno o los dos). Respuesta `200`: la solicitud como sale en `received`, con `deliveryOffer`.

| Código | Cuándo | `field` |
|---|---|---|
| `400` | Sin modos, repetidos o con otro modo («Elige al menos un modo de entrega.»); o `home` con el objeto sin dirección («Añade tu dirección en "Editar" para ofrecer este modo.») | `modes` |
| `401` | No hay sesión | — |
| `403` | No eres el propietario | — |
| `404` | La reserva no existe | — |
| `409` | Un rider ya la ha aceptado («Un rider acaba de aceptar la entrega. Ya no hace falta cambiarla.»), ya se ofreció otra entrega, o la solicitud ya no lo necesita | — |

Desde US-05.05 (#480), cada solicitud lleva también `canChooseDelivery` (booleano): es el arrendatario, hay una oferta sin elegir y el alquiler aún no ha empezado (enseña «Elegir entrega»). Al leer, las solicitudes con la oferta sin elegir cuyo inicio ya ha pasado se cancelan solas, con todo devuelto (`status: "cancelled"`, `cancellationReason: "delivery_not_chosen"`).

### `GET /reservas/:id/otra-entrega/puntos` (privado, solo el arrendatario)

Lista los puntos de recogida entre los que elegir cuando el propietario ofrece «punto de recogida». Hace falta porque se puede ofrecer en cualquier objeto, aunque no tenga activado ese modo, y entonces `GET /objetos/:id/entrega` (US-05.01) devuelve la lista vacía. Respuesta `200`: `{ "pickupPoints": [{ "id", "name", "address", "neighborhood", "distanceKm" }] }`, con la misma forma y el mismo orden que en US-05.01 (del más cercano al barrio del objeto al más lejano; `distanceKm` es `null` si el barrio no se conoce).

| Código | Cuándo |
|---|---|
| `401` | No hay sesión |
| `403` | No eres el arrendatario: «Solo el arrendatario puede elegir la entrega de esta reserva.» |
| `404` | La reserva no existe o el id no es válido: «No hemos encontrado esta reserva.» |
| `409` | No hay otra entrega pendiente de elegir, ya empezó o está cancelada (los mismos textos que al elegir), o la oferta no incluye punto de recogida: «El propietario no te ofrece un punto de recogida en esta reserva.» |

### `POST /reservas/:id/otra-entrega/elegir` (privado, solo el arrendatario)

Elige una de las otras entregas que ha ofrecido el propietario. Cuerpo: `{ "mode": "home" | "pickup_point", "pickupPointId": "…" }` (`pickupPointId` solo con `pickup_point`). Respuesta `200`: la solicitud como sale en `sent` (con `deliveryOffer` conservado, `canChooseDelivery: false`, `deliveryAmount: "0.00"`) y `refundedAmount`, la tarifa del rider devuelta (al recargar, `deliveryOffer.refundedDeliveryAmount`, `null` si aún no se ha elegido o no había nada que devolver) (`"5.00"`; `"0.00"` si no había pago).

| Código | Cuándo | `field` |
|---|---|---|
| `400` | Sin modo («Elige un modo de entrega.») | `mode` |
| `400` | Un modo que el propietario no ha ofrecido | `mode` |
| `400` | `pickup_point` sin punto o con un punto que no existe («Elige un punto de recogida.») | `pickupPointId` |
| `401` | No hay sesión | — |
| `403` | No eres el arrendatario | — |
| `404` | La reserva no existe | — |
| `409` | No hay otra entrega pendiente de elegir (o ya se eligió), la reserva ya ha empezado o está cancelada | — |
| `502` | La pasarela no ha podido devolver la tarifa (no cambia nada; se puede reintentar) | — |

### `POST /reservas` (privado)

Solicita el alquiler de un objeto. El importe lo calcula el backend: precio por día × días, contando el primer y el último día.

Cuerpo:

```json
{ "itemId": "8b0e…", "startDate": "2026-12-04", "endDate": "2026-12-06" }
```

Respuesta `201`:

```json
{
  "id": "4f1a…",
  "item": { "id": "8b0e…", "title": "Taladro percutor" },
  "startDate": "2026-12-04",
  "endDate": "2026-12-06",
  "totalPrice": "16.50",
  "status": "pending",
  "renter": { "id": "2c9d…", "username": "bruno" },
  "owner": { "id": "7a3e…", "username": "ana" },
  "createdAt": "2026-11-02T10:00:00.000Z"
}
```

| Código | Cuándo | `field` |
|---|---|---|
| `400` | Falta un campo o tiene un formato incorrecto, la fecha de inicio es anterior a hoy, la de fin es anterior a la de inicio, o el importe que se bloquea (alquiler + entrega) pasa de 999.999,99 € o no llega a 0,50 € (límites de Stripe, bug #742) | `itemId`, `startDate` o `endDate` |
| `401` | No hay sesión | — |
| `403` | El objeto es tuyo | — |
| `404` | El objeto no existe o no está publicado | — |
| `409` | Las fechas se solapan con una reserva aceptada, pagada o en curso (las pendientes no ocupan fechas) | `startDate` |
| `409` | Ya tienes una solicitud pendiente de ese objeto con las mismas fechas | — |

### `GET /reservas/disponibilidad` (privado)

Comprueba si un objeto está libre en unas fechas, antes de solicitarlo. Las fechas ocupadas son las de reservas aceptadas, pagadas o en curso; las pendientes no ocupan. Es solo informativo: `POST /reservas` lo vuelve a comprobar al crear la solicitud.

Parámetros de la URL: `itemId`, `startDate` y `endDate`, por ejemplo `?itemId=8b0e…&startDate=2026-12-04&endDate=2026-12-06`.

Respuesta `200`:

```json
{ "available": true }
```

| Código | Cuándo | `field` |
|---|---|---|
| `400` | Falta un parámetro o tiene un formato incorrecto, la fecha de inicio es anterior a hoy o la de fin es anterior a la de inicio | `itemId`, `startDate` o `endDate` |
| `401` | No hay sesión | — |
| `404` | El objeto no existe o no está publicado | — |

### `POST /reservas/:id/aceptar` y `POST /reservas/:id/rechazar` (privados, solo el propietario)

Sin cuerpo. Una solicitud solo se puede responder una vez, aunque lleguen dos peticiones a la vez.

Respuesta `200`, la reserva actualizada:

```json
{
  "id": "…",
  "item": { "id": "…", "title": "Taladro percutor" },
  "startDate": "2026-12-04",
  "endDate": "2026-12-06",
  "totalPrice": "15.00",
  "status": "accepted",
  "renter": { "id": "…", "username": "bruno" },
  "owner": { "id": "…", "username": "ana" },
  "createdAt": "2026-11-02T10:00:00.000Z"
}
```

| Código | Cuándo |
|---|---|
| `401` | Sin sesión |
| `403` | El objeto es de otra persona |
| `404` | La solicitud no existe |
| `409` | La solicitud ya no está pendiente |
| `409` | Solo al aceptar: las fechas se solapan con otra reserva aceptada, pagada o en curso (`field`: `startDate`). La solicitud sigue pendiente, así que aún se puede rechazar |

### `POST /objetos/:id/pausar` y `POST /objetos/:id/reanudar` (privados)

Pausan un objeto publicado o reanudan uno pausado, sin cuerpo. Un objeto pausado no sale en la búsqueda ni admite solicitudes nuevas, pero conserva sus reservas y sigue en «Mis objetos».

Respuesta `200`:

```json
{
  "id": "8b0e…",
  "title": "Taladro percutor",
  "dailyPrice": "5.50",
  "neighborhood": "Gràcia",
  "status": "paused"
}
```

| Código | Cuándo |
|---|---|
| `401` | No hay sesión |
| `403` | El objeto no es tuyo |
| `404` | El objeto no existe |
| `409` | El objeto no está en el estado necesario: solo se pausa uno publicado y solo se reanuda uno pausado |

### `POST /objetos/:id/retirar` (privado)

Retira un objeto, sin cuerpo. No se borra: pasa a `withdrawn`, deja de estar disponible para los demás y sigue en «Mis objetos».

Respuesta `200`:

```json
{
  "id": "8b0e…",
  "title": "Taladro percutor",
  "dailyPrice": "5.50",
  "neighborhood": "Gràcia",
  "status": "withdrawn"
}
```

| Código | Cuándo |
|---|---|
| `401` | No hay sesión |
| `403` | El objeto no es tuyo |
| `404` | El objeto no existe |
| `409` | Ya está retirado o tiene alguna reserva activa: pendiente, aceptada, pagada o en curso. Las pendientes hay que rechazarlas antes |
### Fotos de un objeto (privado, solo el propietario)

La foto no pasa por nuestro servidor: se sube directamente al bucket con una URL temporal ([ADR 0002](docs/adr/0002-almacenamiento-imagenes.md)). Son tres pasos:

1. `POST /objetos/:id/fotos/subida` con el tipo y el tamaño de la foto:

   ```json
   { "contentType": "image/webp", "size": 183204 }
   ```

   Respuesta `201`: `{ "key": "objetos/<id>/<uuid>.webp", "uploadUrl": "https://…", "expiresIn": 300 }`.
2. El navegador hace `PUT <uploadUrl>` con la foto como cuerpo y la cabecera `Content-Type` **igual** a la que ha pedido (la URL caduca en 5 minutos).
3. `POST /objetos/:id/fotos` con `{ "key": "<la clave del paso 1>" }`. El backend comprueba el fichero subido y, si es válido, guarda solo la clave. Respuesta `201`: `{ "id": "…", "key": "…", "order": 1, "url": "https://…" }`. `url` sirve para enseñarla y caduca en 1 hora.

Reglas: solo **JPG, PNG o WebP**, **5 MB como máximo** y **5 fotos por objeto**. El tipo se comprueba también con los primeros bytes del fichero, así que no se puede colar otro tipo de fichero renombrado.

| Código | Cuándo | `field` |
|---|---|---|
| `400` | Tipo no permitido o tamaño incorrecto (paso 1) | `contentType` o `size` |
| `400` | Clave incorrecta, foto no subida o fichero no válido (paso 3; el fichero se borra) | `key` |
| `403` | El objeto es de otra persona | — |
| `404` | El objeto no existe | — |
| `409` | El objeto ya tiene 5 fotos, está retirado o la foto ya estaba guardada | — o `key` |
| `503` | El almacenamiento de fotos no está configurado en ese servidor | — |

La ficha y la edición devuelven las fotos del objeto con `listItemPhotos(itemId)`, y la búsqueda, la primera de cada objeto con `listFirstPhotoUrls(itemIds)`, las dos en `backend/src/services/photoService.ts`. Sin almacenamiento configurado no fallan: la ficha devuelve `photos: []` y la búsqueda, `photo: null`.

### Probarlo desde la terminal

```bash
# Login: copia el token de la respuesta
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"ana@rentit.test","password":"Rentit2026"}'

# Perfil
curl http://localhost:3000/api/usuarios/me -H "Authorization: Bearer <token>"
```

---

## Tests

Hay tres tipos de tests y cada uno se ejecuta **desde su propia carpeta**. En todas, el comando es `npm test`, pero hace cosas distintas según la carpeta en la que estés:

| Tipo | Carpeta | Qué prueba | Qué necesita en marcha |
|---|---|---|---|
| Backend | `backend/` | Endpoints de la API (Supertest) y services, por separado | PostgreSQL (`docker compose up -d`) |
| Frontend | `frontend/` | Páginas, componentes y servicios, por separado | Nada: las llamadas a la API se simulan |
| End-to-end | `e2e/` | La aplicación completa en un navegador real, como un usuario | PostgreSQL con el seed, backend y frontend |

### Tests del backend

```bash
cd backend
npm test
```

Usan siempre la BD `rentit_test`, que se vacía antes de cada test, así que nunca tocan los datos de `rentit`.

### Tests del frontend

```bash
cd frontend
npm test
```

### Tests end-to-end (Playwright)

Están en `e2e/tests/`, un archivo por user story. Antes de ejecutarlos, arranca la BD, el backend y el frontend como se explica en [Puesta en marcha en local](#puesta-en-marcha-en-local).

La primera vez, instala Playwright y Chromium (es el único navegador que usamos):

```bash
cd e2e
npm install
npx playwright install chromium
```

Después, desde `e2e/`:

```bash
npx playwright test                       # todos los tests (Chromium, uno a uno)
npx playwright test login.spec.ts         # solo un archivo
npx playwright test --headed              # abre el navegador para ver los tests
npx playwright test --ui                  # modo interactivo, paso a paso
npx playwright show-report                # abre el informe de la última ejecución
```

Los tests se ejecutan **uno a uno** (`workers: 1` en `playwright.config.ts`): van contra los servidores de desarrollo y, con varios navegadores a la vez, la API tarda demasiado en responder y fallan por timeout.

`npm test` dentro de `e2e/` es un atajo de `npx playwright test`. `npm run test:smoke` ejecuta solo el smoke test (`smoke.spec.ts`: la API responde, la home carga y un usuario nuevo puede registrarse e iniciar sesión).

La estrategia de pruebas, las convenciones para escribir tests e2e y los casos de prueba de aceptación de cada user story están en [docs/testing.md](docs/testing.md).

### Tests en el CI (GitHub Actions)

El workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (#19) se ejecuta en cada PR hacia `develop`, `staging`, `main` y las ramas `feature/`, y en cada push a `develop`, `staging` y `main`. Tiene tres jobs:

| Job | Qué hace |
|---|---|
| **Backend** | `npm ci`, `prisma generate`, lint, tests (con un PostgreSQL temporal) y build |
| **Frontend** | `npm ci`, lint, tests y build |
| **E2E** | Si los dos anteriores pasan: BD temporal con migraciones y seed, backend compilado, build del frontend y todos los tests de Playwright en Chromium |

Si el PR está en rojo, abre el job que falla en la pestaña *Checks* del PR. El informe de Playwright queda siempre como artefacto (`informe-playwright`) en la ejecución, también cuando todo pasa, con la traza de cada test que falla.

Cosas que conviene saber del CI (TR-11, #759):

- Un push nuevo a un PR cancela la ejecución anterior de ese PR; un push a `develop`, `staging` o `main` **no** cancela la anterior, para que cada commit tenga su resultado.
- Los e2e se reintentan hasta 2 veces (`retries: 2`). Si un test solo pasa en el reintento, el run sale en verde pero con un aviso amarillo «Test inestable» y una tabla en el resumen del job: hay que arreglarlo, no ignorarlo.
- Chromium se guarda en caché por la versión de `@playwright/test`; al subirla, el primer run lo vuelve a descargar.

- Por defecto apuntan al frontend en `http://localhost:5173` y a la API en `http://localhost:3000/api`. Para otro entorno: `BASE_URL=<url del frontend> API_URL=<url de la API> npx playwright test`.
- El test de registro con datos válidos crea un usuario nuevo en cada ejecución; para dejar la BD limpia, usa `npm run db:reset` en `backend/`.

### Antes de abrir un PR

En cada carpeta que hayas modificado (`backend/` o `frontend/`) ejecuta estos tres comandos; los tres tienen que terminar sin errores:

```bash
npm run lint    # ESLint: revisa el estilo y errores típicos del código, sin ejecutarlo
npm test        # ejecuta los tests de esa carpeta
npm run build   # compila el proyecto: comprueba que no hay errores de TypeScript
```

Si has tocado algo que se ve en la interfaz o cambia un flujo de usuario, ejecuta también los tests end-to-end.

### Cobertura actual

| Funcionalidad | Backend | Frontend | E2E |
|---|---|---|---|
| Health / smoke (la app arranca, registro + login) | ✅ | — | ✅ |
| Registro (válido, correo/usuario duplicado, datos inválidos) | ✅ | ✅ | ✅ |
| Login (credenciales correctas e incorrectas) | ✅ | ✅ | ✅ |
| Logout y bloqueo de páginas privadas | ✅ | ✅ | ✅ |
| Perfil | ✅ | ✅ | Pendiente |

---

## Ramas, commits y PR

Usamos **GitFlow**: cada historia de usuario va en una rama `feature/<nº historia>-<descripcion>` que sale de `develop`, y cada una de sus tareas en una rama `task/<nº tarea>-<descripcion>` que vuelve a la rama de la historia mediante un PR revisado por otra persona. Cuando la historia está completa, se hace *rebase* sobre `develop`, se pasan los tests y entra en `develop` con un *merge commit* (nunca con *squash*). Así `develop` solo tiene historias completas y siempre compila. Al final del sprint, `develop` pasa a `staging` (preproducción, US-12.03), se prueba allí y después pasa a `main`, que solo recibe la versión de cada demo. Las reglas completas, el formato de los commits y la **Definition of Done** están en [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Integración continua y despliegue

<!-- Tarea #760: sección en presente. Generado con asistencia de IA – revisado por Alex, 15/12/2026 -->
Todo corre en GitHub Actions, con 7 workflows en `.github/workflows/`:

| Workflow | Cuándo corre | Qué hace |
|---|---|---|
| `ci.yml` («CI») | PR hacia `develop`, `staging`, `main` y `feature/**`; push a `develop`, `staging` y `main` | Jobs **Backend** (lint, tipos, formato y tests con PostgreSQL), **Frontend** (lint, tipos, formato, tests y build), **Test del arreglo** (en los bugs), **Cobertura** y **E2E** (Playwright) |
| `secretos.yml` («Secretos») | Igual que el CI | **gitleaks** revisa todo el historial en busca de claves |
| `metodologia.yml` («Metodología») | Todo PR | Comprueba que la rama y los commits llevan el código de su historia, spike o requisito técnico |
| `deploy-frontend.yml` | PR (preview), push a `staging` y `main` | Compila y despliega la web en Vercel: preview por PR, preproducción y producción |
| `deploy-backend.yml` | Push a `staging` y `main` | Lanza el despliegue en Render, aplica las migraciones y, en preproducción, carga los datos de demo y pasa el smoke test |
| `datos-demo.yml` | A mano | Carga los datos de demo en la BD de producción |
| `metricas-tests.yml` | Cada lunes y a mano | Informe semanal de métricas de tests |

- **Checks obligatorios** para mergear a `develop`, `staging` y `main`: «Backend», «Frontend», «E2E», «gitleaks» y «Metodología».
- **Entornos:** `develop` → PR a `staging` (preproducción: Render `rentit-api-staging`, Vercel `rentit-staging` y su propia base de datos en Supabase) → PR a `main` (producción: Render `rentit-api`, Vercel `rentit` y Supabase). Los secretos de cada entorno están separados.
- **Producción:** web en https://rentit-ub.vercel.app y API en https://rentit-api-gfkc.onrender.com. **Preproducción:** https://rentit-staging.vercel.app y https://rentit-api-staging.onrender.com.
- **Cómo se monta y se opera** (servicios, variables de entorno, secretos, datos y fotos de demo): [docs/despliegue.md](docs/despliegue.md) y [docs/secretos.md](docs/secretos.md).

Más detalle en [docs/arquitectura.md](docs/arquitectura.md#4-despliegue).

---

## Documentación de diseño

| Documento | Contenido |
|---|---|
| [docs/adr/0001-stack.md](docs/adr/0001-stack.md) | Elección del stack y configuración que hay que respetar |
| [docs/arquitectura.md](docs/arquitectura.md) | Capas, flujo de autenticación, estructura de carpetas y despliegue |
| [docs/modelo-datos.md](docs/modelo-datos.md) | Tablas y campos de la base de datos |
| [docs/guia-estilo.md](docs/guia-estilo.md) | Logo, colores, tipografía, componentes comunes y contraste |
| [docs/testing.md](docs/testing.md) | Estrategia de pruebas, convenciones e2e y casos de prueba de aceptación |
| [CONTRIBUTING.md](CONTRIBUTING.md) | GitFlow, commits, PRs y Definition of Done |
| [AGENTS.md](AGENTS.md) | Normas para trabajar con agentes de IA |
