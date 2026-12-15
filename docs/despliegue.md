# Despliegue en producción

Cómo está montada la URL pública de Rentit (TR-04 · #85: tareas #96 y #97; secretos en #100) y qué hay que configurar a mano la primera vez. Sigue el [ADR 0001](adr/0001-stack.md): frontend en **Vercel**, backend en **Render** y PostgreSQL en **Supabase**, todo en planes gratuitos.

> Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 25/10/2026.
> La sección «Preproducción (staging)» (US-12.03, #278 y #279): generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 11/11/2026.
> Correo (`APP_URL`, `RESEND_API_KEY`, `MAIL_FROM`), límite de intentos, `trust proxy` y fotos de demo (tarea #760, TR-12): generado con asistencia de IA – revisado por Alex, 15/12/2026.
> Estado de producción y de preproducción actualizado tras el primer despliegue (#427): generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 24/11/2026.

**Estado (25/10/2026; producción actualizada el 24/11/2026):** configurado. Frontend en https://rentit-ub.vercel.app (proyecto `rentit` del *scope* `marcsanz-dev` en Vercel) y backend en https://rentit-api-gfkc.onrender.com (`rentit-api`, Frankfurt), con Supabase en Frankfurt. Los secretos `VERCEL_*` y `RENDER_DEPLOY_HOOK_URL` y la variable `API_URL` ya están en GitHub. Producción despliega lo que hay en `main`: ahora, la versión del Sprint 1 (etiqueta `sprint-1`, con el hotfix #270).

**Preproducción (11/11/2026; primer despliegue el 23/11/2026):** la rama `staging` despliega un segundo entorno completo, con otras cuentas y otra base de datos, antes de pasar a producción. Su guía está en [«Preproducción (staging)»](#preproducción-staging). **Montada el 11/11/2026:** Supabase `rentit-staging` y Render `rentit-api-staging` (https://rentit-api-staging.onrender.com, Frankfurt) en las cuentas de Max; Vercel `rentit-staging` en el equipo `wrdb` de Alex. La rama `staging`, el Environment `staging` (con su política de ramas), la regla `proteger-rama-staging` y los 7 secretos `STAGING_*` y la variable `STAGING_API_URL` ya están en GitHub. **Primer despliegue el 23/11/2026** (PR #419 de `develop` a `staging`): backend, migraciones, datos de demo, frontend y smoke test en verde. Web en https://rentit-staging.vercel.app y API en https://rentit-api-staging.onrender.com/api. Para ello se creó la variable `STAGING_WEB_URL` (`https://rentit-staging.vercel.app`), se comprobó `CORS_ORIGINS` en Render con esa misma URL y se fijó Node 22.x en el proyecto de Vercel (con 26.x fallaba el build). Si falta algún secreto o variable, el workflow de `staging` queda **en rojo** (no en verde): el Environment existe, así que faltar configuración es un error.

## Cómo funciona

```mermaid
flowchart LR
  dev[PR a develop o main] -- "Actions: preview" --> vprev[Vercel · preview]
  main[push a main · release] -- "Actions: vercel deploy --prod" --> vprod[Vercel · producción]
  main -- "Actions: deploy hook" --> render[Render · rentit-api]
  render -- "npm run db:deploy (migraciones)" --> supa[(Supabase · PostgreSQL)]
  vprod -- "VITE_API_URL" --> render
  render -- "pooler IPv4" --> supa
```

- **Solo se despliega a producción desde `main`**, es decir, en cada release de `staging` o hotfix (CONTRIBUTING, «Despliegue»). Un push a `staging` despliega **preproducción** (sección siguiente).
- Cada PR hacia `develop` o `main` genera una **preview** del frontend; la URL sale en el resumen del job «Despliegue del frontend / Vercel».
- **Migraciones automáticas (#97):** el backend arranca con `npm run db:deploy && npm start`, así que cada despliegue aplica las migraciones nuevas antes de servir peticiones.
- Los dos despliegues los lanza **GitHub Actions** (`.github/workflows/deploy-frontend.yml` y `deploy-backend.yml`), no las integraciones Git de Vercel y Render:
  - En el plan Hobby, Vercel bloquea los despliegues de repos de una **organización** y de commits de personas que no son la dueña de la cuenta ([foro de Vercel](https://community.vercel.com/t/why-cant-hobby-accounts-deploy-from-organizations/10015), [otro caso](https://community.vercel.com/t/vercel-deployment-blocked-because-commit-author-does-not-have-contributing-access-on-hobby-plan/36192)). Nuestro repo es de la organización `UB-ES-A1-2026` y mergeamos personas distintas.
  - Instalar las apps de GitHub de Vercel o Render en la organización lo tendría que aprobar su dueño (el profesor).
  - Con la CLI de Vercel (token) y el *deploy hook* de Render no hace falta ninguna de las dos cosas.
- Mientras falten los secretos de **producción** (`VERCEL_*`, `RENDER_DEPLOY_HOOK_URL`), los dos workflows avisan y terminan **en verde sin desplegar**: no bloquean a nadie. En **preproducción** no es así: faltar un `STAGING_*` deja el job en rojo.
- El despliegue del backend a producción solo corre desde `main` (push o *Run workflow* elegido sobre `main`); lanzarlo a mano desde `develop` o una rama no hace nada.
- El despliegue del frontend son **dos jobs en máquinas distintas**: *Build* compila el código (también el de un PR) **sin el token de Vercel**, y *Vercel* despliega lo ya compilado con el token, sin ejecutar código del repo. Así un PR no puede leer el token (revisión de Kai en #165).

## Preproducción (staging)

Desde el Sprint 2 (US-12.03, #276) no se pasa de `develop` a `main` directamente: antes se despliega la versión en **preproducción**, un entorno igual que producción pero con sus propios servicios y su propia base de datos, y allí se prueba (smoke test e2e y pruebas a mano). Solo cuando todo está bien se hace el PR a `main`.

```mermaid
flowchart LR
  feat[feature/ · bugfix/] -- "PR + CI + 1 aprobación" --> dev[develop]
  dev -- "PR + CI + 1 aprobación" --> stg[staging]
  stg -- "push: Actions" --> rstg[Render · rentit-api-staging]
  stg -- "push: Actions" --> vstg[Vercel · rentit-staging]
  rstg -- "db:deploy + seed demo" --> sstg[(Supabase · rentit-staging)]
  stg -- "pruebas OK: PR + etiqueta sprint-N" --> main[main]
  main -- "push: Actions" --> prod[Render + Vercel + Supabase de producción]
```

- Un **push a `staging`** lanza los mismos dos workflows que producción (`deploy-backend.yml` y `deploy-frontend.yml`), pero con los secretos y servicios de preproducción. Un push a `main` sigue desplegando producción exactamente como antes.
- Backend: se comprueba que existan `STAGING_RENDER_DEPLOY_HOOK_URL` y `STAGING_API_URL` (si no, error), se lanza el *deploy hook* de `rentit-api-staging`, se espera a que `$STAGING_API_URL/health` responda (cada intento con `--max-time 10`) y, solo entonces, un job aplica las migraciones y carga los datos de demo en la BD de preproducción (`npm run db:deploy` y `npm run db:seed:demo`).
- Frontend: se despliega al proyecto `rentit-staging` como producción **de ese proyecto** (URL estable). Con la misma separación de seguridad que producción: el build, que ejecuta código del repo, va sin token.
- **Smoke test** (T5, #280): después del seed, el job «Smoke test (preproducción)» de `deploy-backend.yml` lanza `npm run test:smoke` de `e2e/` contra la web (`STAGING_WEB_URL`) y la API (`STAGING_API_URL`) de preproducción: la API responde, la página inicial carga y una cuenta nueva se registra, cierra sesión y vuelve a entrar. Antes espera a que la web responda, porque el frontend se despliega a la vez en el otro workflow. Si `seed` falló o se saltó, el smoke **falla** en su primer paso: un seed que no ha terminado bien nunca deja el smoke en verde. Si falla un test, las trazas de Playwright quedan en el artefacto `smoke-preproduccion` del run. Cada ejecución crea una cuenta `smoke_…` en la BD de preproducción.
- **Si algo falla** (falta un `STAGING_*`, el hook, que la API no responda, una migración o el seed), el workflow queda en **rojo**. Ese check rojo en el commit de `staging` es la señal: no se abre el PR a `main` hasta arreglarlo (con un `bugfix/` hacia `staging`, CONTRIBUTING regla 7). Lo mismo si falla el smoke test.
- Los PR hacia `staging` pasan el CI y gitleaks, pero **no generan preview** del frontend: usaría el proyecto y el backend de producción, y la versión ya se previsualizó en sus PR a `develop`.

### Por qué cuentas separadas

| | Producción | Preproducción |
|---|---|---|
| Supabase, Render | Cuentas de Marc | Cuentas de **Max** |
| Vercel | Cuenta de Marc (*scope* `marcsanz-dev`) | Equipo **`wrdb`** de **Alex** (proyecto `rentit-staging`, aparte de los demás proyectos de ese equipo) |
| Base de datos | `rentit` | `rentit-staging` |
| Fotos | `rentit-fotos` | `rentit-fotos-staging` |
| Secretos en GitHub | Nivel repo (`RENDER_DEPLOY_HOOK_URL`, `VERCEL_*`…) | Environment `staging` (`STAGING_*`) |

Los datos y las claves **no se comparten nunca**: así, un seed o una migración que salga mal en preproducción no puede tocar los datos reales, y lo que se prueba allí (incluidos los datos de demo, que son públicos en el repo) no mezcla cuentas de prueba con las de producción. Es lo que pide la historia: «las claves y la base de datos de producción nunca se usan en preproducción, ni al revés».

### Guía para montar preproducción (la hace Max, una vez)

Es la misma guía de producción de más abajo, con otros nombres y en tus cuentas. **Ninguna clave se escribe en el repo ni en el chat.** Ya están creados en GitHub la rama `staging`, el Environment `staging` (solo despliega la rama `staging`) y la regla `proteger-rama-staging`. Los servicios (P1–P3) y los secretos y variables del Environment (P4) **se montaron el 11/11/2026**; esta guía queda para rehacerlos si hace falta.

#### P1. Supabase
1. *New project* (en la organización «Rentit staging», plan Free) → nombre `rentit-staging`, región **Central EU (Frankfurt)**, contraseña larga generada y guardada en tu gestor de contraseñas. **Desmarca «Enable Data API»**: solo usamos la BD por Prisma, y con la Data API las tablas sin RLS se podrían leer con la clave pública (ADR 0004).
2. *Connect* → copia las dos cadenas del **pooler** (como en el paso 1 de producción): *Transaction pooler* (6543, con `?pgbouncer=true`) → `DATABASE_URL` de Render y secreto `STAGING_DATABASE_URL`; *Session pooler* (5432) → `DIRECT_URL` de Render y secreto `STAGING_DIRECT_URL`.
3. **Storage → New bucket** `rentit-fotos-staging`, **privado**. En *Project Settings → Storage → S3 Connection* copia el *Endpoint* y la *Region* y crea una *S3 Access Key* (el *Secret* solo se ve una vez), como en el paso 6 de producción.

#### P2. Render
1. *New → Web Service → Public Git Repository* → `https://github.com/UB-ES-A1-2026/Proyecto`, con la tabla del paso 2 de producción pero:

   | Campo | Valor |
   |---|---|
   | Name | `rentit-api-staging` |
   | Branch | **`staging`** |
   | Auto-Deploy | **No** (lo lanza GitHub Actions) |
   | Region, Root Directory, Runtime, Build/Start Command, Instance Type, Health Check Path | Igual que producción (`backend`, `npm ci && npm run build`, `npm run db:deploy && npm start`, `/api/health`…) |

2. *Environment*, igual que producción pero con los valores de preproducción:

   | Variable | Valor |
   |---|---|
   | `NODE_VERSION` | `22` |
   | `DATABASE_URL` / `DIRECT_URL` | Los dos pooler de `rentit-staging` |
   | `CORS_ORIGINS` | La URL de Vercel de `rentit-staging`, sin barra final. **Es obligatoria: sin ella el backend no arranca** («Falta la variable de entorno CORS_ORIGINS»). Si aún no sabes la URL, pon `https://rentit-staging.vercel.app` (es una suposición: Vercel puede asignar otro dominio) y **corrígela con la URL real** en el paso P5.4 |
   | `BCRYPT_ROUNDS` | `10` |
   | `AUTH_RATE_LIMIT_MAX`, `AUTH_SIGNUP_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_IP_EMAIL_MAX`, `AUTH_RATE_LIMIT_EMAIL_MAX` | No se ponen (los de por defecto, como producción). Nunca `0` |
   | `APP_URL` | La URL de Vercel de `rentit-staging`, **sin barra final** (la misma que `CORS_ORIGINS`). Sin ella los correos enlazan a `http://localhost:5173` |
   | `RESEND_API_KEY` | Clave de Resend (`re_…`), **secreto**: solo en Render. Sin ella no se envía ningún correo (paso 8) |
   | `MAIL_FROM` | El remitente. Si no se pone, `Rentit <onboarding@resend.dev>`, que solo entrega a la cuenta de Resend (paso 8) |
   | `STRIPE_SECRET_KEY` | `sk_test_…`, secreto (paso 7) |
   | `S3_BUCKET` | `rentit-fotos-staging` |
   | `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Los de `rentit-staging` (paso P1.3) |
   | `S3_FORCE_PATH_STYLE` | `true` |

   `CORS_PREVIEW_PATTERN` no hace falta: preproducción no tiene previews.
3. *Settings → Deploy Hook* → será el secreto `STAGING_RENDER_DEPLOY_HOOK_URL`. La URL de la API (`https://rentit-api-staging.onrender.com/api`, el dominio exacto lo da Render) será la variable `STAGING_API_URL`.

#### P3. Vercel
1. Crea el proyecto sin conectar Git: `npx vercel@63.1.0 project add rentit-staging --scope <equipo>` (nosotros: equipo `wrdb` de Alex), o `npx vercel@63.1.0 link --project rentit-staging` desde una carpeta aparte. `project add` no crea `.vercel/project.json`: el `projectId` sale en *Settings → General* del proyecto y el `orgId` (el *Team ID*) en *Settings → General* del **equipo**. Con `link` salen los dos en `.vercel/project.json`.
2. *Settings → Build and Deployment*: **Root Directory = `frontend`**, *Framework* = Vite.
3. *Environment Variables*: `VITE_API_URL` = la URL de la API de preproducción (`…/api`), en **Production** (el workflow despliega con `--prod`).
4. *Account Settings → Tokens*: crea un token con alcance **solo el proyecto `rentit-staging`** (Vercel deja elegir un proyecto dentro del equipo) y caducidad de 90 días. Si el despliegue falla con un 403 por el alcance, crea otro con alcance el equipo entero. El token actual **caduca hacia el 9/02/2027**: antes, Alex (dueño del equipo `wrdb`) crea otro y Max sustituye el secreto `STAGING_VERCEL_TOKEN`.
5. Con la URL del proyecto, vuelve a Render y rellena `CORS_ORIGINS`.

#### P4. GitHub: secretos y variables del Environment `staging`
El Environment `staging` **ya existe**, con *Deployment branches and tags → Selected branches* = solo `staging` (así ninguna otra rama ni PR puede leer estos secretos) y sin aprobadores: el control de calidad es el PR a `staging`. Solo hay que añadirle los secretos y variables.

Secretos y variables **del Environment `staging`** (no del repo):

| Nombre | Tipo | Valor |
|---|---|---|
| `STAGING_RENDER_DEPLOY_HOOK_URL` | Secreto | Deploy hook de `rentit-api-staging` |
| `STAGING_VERCEL_TOKEN` | Secreto | Token de Vercel del paso P3 |
| `STAGING_VERCEL_ORG_ID` | Secreto | `orgId` (*Team ID*), ver P3.1 |
| `STAGING_VERCEL_PROJECT_ID` | Secreto | `projectId`, ver P3.1 |
| `STAGING_DATABASE_URL` | Secreto | Transaction pooler de `rentit-staging` (6543, `?pgbouncer=true`) |
| `STAGING_DIRECT_URL` | Secreto | Session pooler de `rentit-staging` (5432) |
| `STAGING_DEMO_PASSWORD` | Secreto | Contraseña de las cuentas de demo de preproducción (12+ caracteres) |
| `STAGING_API_URL` | Variable | `https://<servicio>.onrender.com/api` de preproducción |
| `STAGING_WEB_URL` | Variable | URL de Vercel de `rentit-staging` (para el smoke test, T5) |

> **Por qué nombres distintos y no los de producción en otro Environment.** Si el secreto de staging se llamara igual que uno de producción que está a nivel de repo (por ejemplo, `DEMO_PASSWORD` o `PROD_DATABASE_URL`) y faltara en el Environment, GitHub usaría **en silencio el valor de producción**: un push a `staging` podría cargar los datos de demo en la BD de producción. Con prefijo `STAGING_*` nadie más tiene ese nombre, y si falta, el workflow lo dice y se para. Por eso los jobs de preproducción solo usan nombres `STAGING_*` y los de producción no declaran el Environment.

#### P5. Primer despliegue y comprobación
El orden importa: hoy `staging` es una copia de `develop` **sin** los workflows nuevos, y lo que está en `staging` solo conoce los secretos de producción.
1. ~~**Max** crea los servicios (P1–P3) y pone los secretos y variables en el Environment `staging` (P4).~~ Hecho el 11/11/2026.
2. Esta historia (US-12.03) se mergea en `develop`.
3. Se abre un PR `develop` → `staging` (CI y 1 aprobación de otra persona) y se mergea. **Ese push es el primer despliegue**: lanza solo los dos workflows con los secretos de preproducción. A partir de ahí, cada push a `staging` los lanza.
4. Con la URL real del proyecto de Vercel: corrige `CORS_ORIGINS` en Render (y redespliega) y crea la variable `STAGING_WEB_URL`.
5. Comprobaciones (abajo).

> **No lances ningún workflow de despliegue sobre `staging` antes del paso 3** (ni *Run workflow* con la rama `staging`): hasta entonces `staging` lleva los workflows antiguos, que solo conocen los secretos de producción.

**Comprobaciones:**
   - `https://<servicio>.onrender.com/api/health` → `{"status":"ok"}`.
   - Los jobs «Render (preproducción)» y «Migraciones y datos de demo» en verde.
   - En la URL de `rentit-staging`: entra con `laura@demo.rentit.test` y la contraseña `STAGING_DEMO_PASSWORD`, mira los objetos de la demo y publica uno con foto.
   - El smoke test a mano, desde `e2e/`: `BASE_URL=<URL de Vercel de staging> API_URL=<URL de Render de staging>/api npm run test:smoke`.

## Configuración inicial (una vez, la hace la persona de DevOps)

Necesitas cuentas en Supabase, Render y Vercel (las tres gratis y sin tarjeta) y ser admin del repo. **Ninguna clave se escribe en el repo ni en el chat**: van solo en los paneles de cada servicio y en *Settings → Secrets and variables → Actions* de GitHub.

### 1. Supabase (base de datos)
1. *New project* → nombre `rentit`, región **Central EU (Frankfurt)**, contraseña larga generada (guárdala en tu gestor de contraseñas).
2. *Connect* → copia las dos cadenas del **pooler** (no la «Direct connection», que solo funciona por IPv6 y Render no la alcanza):
   - **Transaction pooler** (puerto **6543**) → será `DATABASE_URL`, añadiendo `?pgbouncer=true` al final.
   - **Session pooler** (puerto **5432**) → será `DIRECT_URL` (la usa `prisma migrate deploy`).

### 2. Render (backend)
1. *New → Web Service → Public Git Repository* → `https://github.com/UB-ES-A1-2026/Proyecto`.
2. Configuración:

   | Campo | Valor |
   |---|---|
   | Name | `rentit-api` |
   | Region | Frankfurt (la misma zona que Supabase) |
   | Branch | `main` |
   | Root Directory | `backend` |
   | Runtime | Node |
   | Build Command | `npm ci && npm run build` |
   | Start Command | `npm run db:deploy && npm start` |
   | Instance Type | Free |
   | Health Check Path | `/api/health` (en *Settings → Health Checks*) |
   | Auto-Deploy | No (lo lanza GitHub Actions) |

3. *Environment*:

   | Variable | Valor |
   |---|---|
   | `NODE_VERSION` | `22` |
   | `DATABASE_URL` | Transaction pooler de Supabase + `?pgbouncer=true` |
   | `DIRECT_URL` | Session pooler de Supabase |
   | `CORS_ORIGINS` | La URL de producción de Vercel (paso 4). Es obligatoria: sin ella el backend no arranca, así que pon una provisional si aún no la sabes |
   | `CORS_PREVIEW_PATTERN` | Se rellena en el paso 4 |
   | `APP_URL` | La URL de producción de Vercel (`https://rentit-ub.vercel.app`), **sin barra final**. Sin ella, los correos de producción enlazan a `http://localhost:5173` |
   | `RESEND_API_KEY` | Clave de Resend (`re_…`), **secreto**: solo en Render. Sin ella no se envía ningún correo (paso 8) |
   | `MAIL_FROM` | El remitente. Si no se pone, `Rentit <onboarding@resend.dev>`, que solo entrega a la cuenta de Resend (paso 8) |
   | `BCRYPT_ROUNDS` | `10` |
   | `AUTH_RATE_LIMIT_MAX`, `AUTH_SIGNUP_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_IP_EMAIL_MAX`, `AUTH_RATE_LIMIT_EMAIL_MAX` | No se ponen: 100, 100, 5 y 50 por defecto (ver abajo). **Nunca `0`**, que quita el límite |

   `PORT` no se pone: lo da Render. Las variables de S3 y de Stripe están en los pasos 6 y 7.

   **Límite de intentos (bug #744).** El inicio de sesión, el registro y el alta de rider responden `429` («Demasiados intentos…»). En el inicio de sesión solo cuentan los intentos **fallidos**, en tres capas:

   | Capa | Por defecto | Variable | Para qué |
   |---|---|---|---|
   | Por IP, con todas las cuentas | 100 cada 15 min | `AUTH_RATE_LIMIT_MAX` | Frena a quien prueba muchas cuentas desde una IP. Es alto a propósito (ver «IP compartida») |
   | Por IP y correo | 5 cada 15 min | `AUTH_RATE_LIMIT_IP_EMAIL_MAX` | Frena pronto a quien ataca una cuenta desde su IP, sin afectar a la dueña, que entra desde otra IP |
   | Por correo, desde todas las IP | 50 cada hora | `AUTH_RATE_LIMIT_EMAIL_MAX` | El freno contra la fuerza bruta repartida entre muchas IP contra una cuenta. Pasado el umbral, el `429` es **solo para las IP que ya han fallado con ese correo** en la hora |

El registro y el alta de rider tienen su propio contador por IP, aparte del de inicio de sesión: **100 cada 15 min** (`AUTH_SIGNUP_RATE_LIMIT_MAX`), y cuenta todas las peticiones, también las que fallan por un error del formulario.

   **IP compartida (NAT).** Los contadores por IP agrupan a todas las personas que salen por la misma IP pública: en la universidad (eduroam) toda la clase comparte una. Por eso los dos por IP son altos (100): con 20, una clase en una demo se bloqueaba entre sí. Las cuentas las protegen las otras dos capas, que no dependen de la IP compartida. Si en una demo se llega al límite, se puede subir sin tocar código con `AUTH_RATE_LIMIT_MAX` y `AUTH_SIGNUP_RATE_LIMIT_MAX` en las variables de Render. Después de desplegar, comprueba una vez que `req.ip` es la IP del cliente y no la del balanceador (log temporal), porque Render no documenta cuántos proxies pone delante.

   **Por qué la tercera capa no bloquea a la dueña:** cuando un correo pasa de 50 fallos en la hora, cada IP atacante cae después de su primer fallo con ese correo, así que la fuerza bruta repartida entre muchas IP se frena. Una IP que no ha fallado nunca con ese correo (la conexión de la dueña) sigue pudiendo entrar con su contraseña. Si la dueña se equivoca una vez en esa hora, su IP también queda frenada hasta que acaba la ventana. Los contadores de las tres capas están en memoria: valen para una sola instancia (la de Render y la demo) y se vacían al desplegar. Un 0 quita una capa; `AUTH_RATE_LIMIT_MAX=0` las quita todas. El backend tiene `trust proxy` = 1 porque Render pone **exactamente un** proxy delante, que añade la IP real del cliente al final de `X-Forwarded-For`: con 1, la IP es esa última entrada y lo que el cliente escriba delante se ignora, así que no puede inventarse una IP distinta en cada intento para saltarse el límite (lo comprueba `backend/tests/api/authRateLimit.test.ts`). Nunca `true`, que se fiaría de todas las entradas. Sin proxy (en local y en los tests) no hay cabecera y se usa la IP de la conexión. Si algún día se pone otro proxy delante (por ejemplo, Cloudflare), hay que subir ese número en `backend/src/app.ts`. Los contadores están en memoria: se reinician al desplegar y valen para una sola instancia. En local y en los e2e del CI, `backend/.env.example` lo deja en `0` (sin límite), porque los tests inician sesión muchas veces desde la misma IP.

   > **Limitación conocida (15/12/2026, bug #873):** la comprobación en preproducción ha dado que en Render hay **más de un** proxy delante: `req.ip` sale como una IP privada de un balanceador (`10.…`), distinta en cada petición. Los contadores **por IP** (las capas 1 y 2 del login y el límite del armario) casi no frenan; el que sí funciona es el **por correo** (capa 3), que no depende de la IP. La cabecera del cliente sigue sin usarse, así que nadie puede falsear su IP. No se cambia `trust proxy` antes de la demo para no abrir el falseo con prisas; el arreglo (log temporal de las cabeceras reales, el número de saltos correcto o la cabecera que pone Render, y tests) va en #873.
4. *Settings → Deploy Hook* → copia la URL y guárdala en GitHub como **secreto** `RENDER_DEPLOY_HOOK_URL`.
5. En GitHub, *Variables* (no secretos) → `API_URL` = `https://<servicio>.onrender.com/api`. El workflow la usa para comprobar que la API responde después de desplegar.

### 3. Vercel (frontend)
1. En tu ordenador, desde la **raíz** del repo: `npx vercel@63.1.0 link` → crea el proyecto `rentit` en tu cuenta (sin conectar Git). Genera `.vercel/project.json` (está en `.gitignore`), con `orgId` y `projectId`.
2. En el panel del proyecto → *Settings*:
   - *Build and Deployment* → **Root Directory = `frontend`**, *Framework* = Vite.
   - *Environment Variables* → `VITE_API_URL` = `https://<servicio>.onrender.com/api`, en **Production** y **Preview**. Más adelante, `VITE_STRIPE_PUBLISHABLE_KEY` (clave de prueba, ver el paso 7).
3. *Account Settings → Tokens* → crea un token solo para este proyecto, con caducidad al final del curso.
4. En GitHub, **secretos**: `VERCEL_TOKEN`, `VERCEL_ORG_ID` y `VERCEL_PROJECT_ID` (los dos últimos, de `.vercel/project.json`).

### 4. CORS (otra vez en Render)
- `CORS_ORIGINS` = la URL de producción de Vercel, sin barra final (por ejemplo, `https://rentit-xyz.vercel.app`). **Si cambia el dominio de Vercel, hay que cambiarla también:** si no, la API rechaza a la web y sale «No se puede conectar con el servidor».
- `CORS_PREVIEW_PATTERN` = expresión de las previews con el nombre del proyecto y tu *scope* de Vercel (lo que va después del último guion en la URL de una preview). Por ejemplo, `^https://rentit-[a-z0-9-]+-<scope>\.vercel\.app$` (en nuestro caso, `<scope>` = `marcsanz-dev`). El backend no arranca si la expresión no está anclada o si acepta cualquier `*.vercel.app` (ADR 0001 §3).

> **`CORS_PREVIEW_PATTERN` no es una barrera de seguridad.** En `vercel.app` cualquiera puede crear un proyecto con un nombre que encaje con el patrón. No pasa nada grave porque la sesión va en la cabecera `Authorization` y no en cookies: una web ajena con CORS permitido no puede usar la sesión de nadie. El CORS solo evita que otras webs usen nuestra API desde el navegador por accidente; la seguridad la dan `requireAuth` y los permisos de los services.

### 5. Primer despliegue y comprobación
1. *Actions → Despliegue del backend → Run workflow* con la rama **`main`** (el backend de producción solo se despliega desde `main`; desde otra rama el job no corre) y *Despliegue del frontend → Run workflow*. Si lanzas el frontend desde `develop`, sale como preview; producción llega con la siguiente release a `main`.
2. Comprueba:
   - `https://<servicio>.onrender.com/api/health` → `{"status":"ok"}`.
   - En la URL de Vercel: registrarse, iniciar sesión, recargar `/perfil` (sin 404 gracias a `frontend/vercel.json`) y cerrar sesión.
   - El smoke test contra producción, desde `e2e/`: `BASE_URL=<url de Vercel> API_URL=<url de Render>/api npm run test:smoke`.
3. Pon la URL pública en el README («Demo / producción»).

### 6. Fotos de los objetos (Supabase Storage)
Las fotos van a un bucket **privado** de Supabase Storage a través de su API de S3 ([ADR 0002](adr/0002-almacenamiento-imagenes.md), #106). Mientras no esté configurado, la API funciona igual y la subida de fotos responde `503`.

1. En Supabase → **Storage → New bucket**: nombre `rentit-fotos`, **sin** marcar *Public bucket*.
2. En **Project Settings → Storage → S3 Connection**: copia el *Endpoint* y la *Region*, y en **S3 Access Keys → New access key** crea una clave (el *Secret* solo se ve una vez).
3. En Render → `rentit-api` → **Environment**, añade:

   | Variable | Valor |
   |---|---|
   | `S3_BUCKET` | `rentit-fotos` |
   | `S3_ENDPOINT` | El *Endpoint* del paso 2 (`https://<proyecto>.supabase.co/storage/v1/s3`) |
   | `S3_REGION` | La *Region* del paso 2 |
   | `S3_ACCESS_KEY_ID` | El *Access key ID* |
   | `S3_SECRET_ACCESS_KEY` | El *Secret access key* (secreto: solo en Render) |
   | `S3_FORCE_PATH_STYLE` | `true` |

4. Guarda: Render vuelve a desplegar solo. Comprueba la subida desde la web publicando un objeto con foto. Si el navegador da un error de CORS al hacer el `PUT`, revisa la configuración de CORS del bucket en Supabase.

### 7. Stripe en modo de prueba (T10 · #285)
Los pagos usan Stripe con **claves de prueba**. Sin claves, el backend usa la pasarela simulada y el formulario de tarjeta simulado: así funcionan el desarrollo local, el CI, los e2e y el seed de demo. Con las claves puestas, se usa Stripe. **En staging y producción las dos claves son obligatorias**: sin `STRIPE_SECRET_KEY` los pagos serían simulados (no se mueve nada en Stripe) y el backend escribe en el log «AVISO: pasarela simulada (falta STRIPE_SECRET_KEY): los pagos no son reales».

1. Crea una cuenta en [stripe.com](https://stripe.com) y quédate en el **entorno de prueba** (*Developers → API keys*): copia la clave publicable (`pk_test_…`) y la secreta (`sk_test_…`). **Solo se permiten claves de prueba**: el backend no arranca si `STRIPE_SECRET_KEY` no empieza por `sk_test_`, y nunca se usan claves `live`.
2. En **Render** → `rentit-api` → *Environment* (en `staging` y en producción): `STRIPE_SECRET_KEY` = `sk_test_…`. Es un secreto: solo en Render.
3. En **Vercel** → proyecto → *Environment Variables*: `VITE_STRIPE_PUBLISHABLE_KEY` = `pk_test_…`, en **Production** y **Preview** (la compilación la lee con `vercel pull`). Es pública, pero tampoco va en el repo.
4. Para Apple Pay y Google Pay (solo con HTTPS): en Stripe → *Settings → Payment method domains* añade `rentit-ub.vercel.app` y, para Apple Pay, sube el fichero de verificación que indique Stripe. En `localhost` solo sale la tarjeta.
5. Para probar en local, pon las dos claves en `backend/.env` y `frontend/.env` (copia de `.env.example`; los `.env` no se suben). Tarjetas de prueba: `4242 4242 4242 4242` (se acepta), `4000 0000 0000 0002` (se rechaza), `4000 0027 6000 3184` (pide verificación 3D Secure); cualquier fecha futura y cualquier CVC.
6. Comprobación: solicita un alquiler con la `4242…` y mira en el *Dashboard* de Stripe (modo de prueba) un PaymentIntent «Sin capturar» (`requires_capture`).

### 8. Correo con Resend (US-06.04 · [ADR 0007](adr/0007-correo-resend.md))
Los correos de las reservas (solicitud aceptada, objeto recibido o entregado, objeto devuelto) se envían con Resend. Nunca se envía a direcciones de dominios reservados (`.test`, `.example`…), así que las cuentas `@demo.rentit.test` no reciben correo. Sin `RESEND_API_KEY` el backend arranca igual, pero **no envía nada** (solo escribe una línea en el log; en producción avisa). Se configura en **Render**, en `rentit-api-staging` y en `rentit-api`, cada uno con su valor y su clave:

| Variable | Valor |
|---|---|
| `RESEND_API_KEY` | La clave de la API de Resend (*API Keys*, empieza por `re_`). **Secreto**: solo en Render, nunca en el repo ni en GitHub. Si no empieza por `re_`, el backend no arranca |
| `MAIL_FROM` | El remitente, por ejemplo `Rentit <avisos@tu-dominio>`. Por defecto `Rentit <onboarding@resend.dev>` |
| `APP_URL` | La URL de Vercel **de ese entorno**, sin barra final y sin ruta: `https://rentit-staging.vercel.app` en preproducción y `https://rentit-ub.vercel.app` en producción. Es la base del enlace «Ver solicitud». Si falta, los correos enlazan a `http://localhost:5173`; si lleva barra final o ruta, el backend no arranca |

> **Aviso del dominio verificado.** Con `onboarding@resend.dev` (el remitente por defecto) y sin dominio verificado, **Resend solo entrega a la dirección de la cuenta propietaria**: el resto de usuarios no recibiría nada. Para escribir a cualquiera, alguien del equipo tiene que **verificar un dominio** en Resend (*Domains*, con registros DNS) y poner `MAIL_FROM` con una dirección de ese dominio. Mientras no esté verificado, en la demo hay que registrarse con la dirección de la cuenta de Resend. El plan gratuito tiene un límite diario de envíos: no repitas el seed de demo sin necesidad.

Comprobación: en el panel de Resend (*Emails*) aparece el envío cuando se acepta una solicitud de una cuenta con una dirección real, y el enlace del correo abre la web del entorno, no `localhost`.

## Cuentas y accesos

- Los proyectos de **Vercel** (*scope* `marcsanz-dev`), **Render** (`rentit-api`) y **Supabase** están en las cuentas personales de Marc, la persona de DevOps del Sprint 1. El plan Hobby de Vercel es de **una sola persona** (no se pueden invitar miembros).
- Si un día hace falta tocar algo y Marc no está, cualquier admin del repo puede:
  - lanzar o repetir un despliegue desde *Actions* (*Run workflow*);
  - en una emergencia, montarlo todo de nuevo en sus propias cuentas siguiendo esta guía (~45 min) y cambiar los secretos de GitHub.
- En Render y en Supabase, si el plan gratuito permite invitar a otra persona al *workspace* u organización, invita a la persona de DevOps del sprint siguiente.
- `VERCEL_TOKEN` tiene **alcance limitado** (solo el *scope* `marcsanz-dev`) y **caduca a los 90 días** (finales de enero de 2027). Si caduca antes de acabar el curso, se crea otro y se sustituye el secreto.
- Al cambiar de DevOps en cada sprint, el traspaso es esta guía más acceso a los paneles si se puede. Las claves nunca se pasan por WhatsApp.

## Datos en producción

- **No ejecutes nunca `npm run db:seed` contra producción.** El seed de desarrollo crea `admin@rentit.test` con una contraseña que está en el repo, que es público.
- Las previews usan el mismo backend y la misma BD que producción (ADR 0001 §4): prueba con cuentas de prueba, nunca con los datos de la demo. Esto sigue siendo así: **preproducción no tiene previews**, solo el despliegue de `staging`.

### Datos de demo (#97)

Para que la demo no salga vacía, el seed `backend/prisma/seed-demo.ts` crea en producción 3 cuentas y los objetos de ejemplo de `backend/prisma/demoData.ts` (varias categorías y barrios, uno de ellos pausado). Los mismos objetos los crea `npm run db:seed` en local, a nombre de `ana` y `bruno`.

| Cuenta | Objetos |
|---|---|
| `laura@demo.rentit.test` | Gràcia: taladro, escalera, carro de la compra y una tienda de campaña **pausada** |
| `jordi@demo.rentit.test` | Poblenou: proyector, altavoz, bici y máquina de palomitas |
| `marta@demo.rentit.test` | Sant Andreu: cortacésped, hidrolimpiadora, silla de bebé y paddle surf |

Además, para enseñar la demanda de fechas del calendario (US-04.07, #311), el seed crea 6 cuentas de vecinos (`vecino1@demo.rentit.test` … `vecino6@demo.rentit.test`; en local, `@rentit.test`). Cada uno tiene una solicitud **pendiente** de la bici de jordi (bruno en local), entre 8 y 12 días después de cargar los datos, y las 6 coinciden el día 10 (mucha demanda). Al repetir el seed, las fechas se vuelven a calcular desde ese día. Se entra con laura (ana en local) para verlo.

La contraseña de todas es el secreto `DEMO_PASSWORD`, y también la de los vecinos: **no está en el repo**, tiene como mínimo 12 caracteres y el script se niega a usar la del seed de desarrollo. La persona de DevOps la comparte con el equipo en persona, nunca por WhatsApp. Desde US-11.03 la demo también tiene un admin (`admin@demo.rentit.test`) con esa contraseña: quien la sepa puede aceptar o rechazar riders en producción, así que no se comparte fuera del equipo.

**Primera vez:** en *Settings → Secrets and variables → Actions* del repo, añade estos secretos (los valores de las dos URLs son los mismos que `DATABASE_URL` y `DIRECT_URL` en Render):

| Secreto | Valor |
|---|---|
| `PROD_DATABASE_URL` | URL del pooler de Supabase (puerto 6543, con `?pgbouncer=true`) |
| `PROD_DIRECT_URL` | URL directa del pooler (puerto 5432) |
| `DEMO_PASSWORD` | La contraseña de las cuentas de la demo |

**Cargar los datos:** después de cada release a `main` que cambie las tablas o el catálogo, *Actions → «Datos de demo» → Run workflow*, rama **`main`**, y escribe `produccion` en la confirmación. Se puede repetir sin miedo: actualiza las cuentas y los objetos en lugar de duplicarlos, y no toca nada de lo que hayan creado otros usuarios. En local se puede probar con `DEMO_PASSWORD=<12+ caracteres> npm run db:seed:demo`.

### Fotos de la demo

Los datos de demo se cargan **sin fotos** (las imágenes no están en el repo). Las fotos de los objetos y de las cuentas de la demo se suben después **por la API de la app**, con el mismo flujo que el navegador (pedir la URL de subida, `PUT` al bucket y confirmar), con `backend/scripts/subir-fotos-demo.mjs` (Node 22, sin dependencias). Hace falta el bucket de fotos configurado (paso 6) y los datos de demo cargados.

```bash
# 1. Comprobación (dry-run): dice qué subiría, no sube nada
RENTIT_DEMO_PASSWORD=<contraseña de las cuentas de demo> \
RENTIT_FOTOS_OBJETOS=<carpeta con las fotos de objetos> \
RENTIT_FOTOS_PERFILES=<carpeta con las fotos de perfil> \
  node backend/scripts/subir-fotos-demo.mjs

# 2. Subida de verdad
RENTIT_DEMO_PASSWORD=… RENTIT_FOTOS_OBJETOS=… RENTIT_FOTOS_PERFILES=… \
  node backend/scripts/subir-fotos-demo.mjs --subir
```

| Entrada | Qué hace |
|---|---|
| `RENTIT_DEMO_PASSWORD` | **Obligatoria.** La contraseña de las cuentas de demo del entorno (`STAGING_DEMO_PASSWORD` en preproducción, `DEMO_PASSWORD` en producción). El script no la lleva: se pasa por entorno y no se escribe en el repo |
| `RENTIT_ENTORNO` | Sin ponerla, el script apunta a **preproducción** (`rentit-api-staging.onrender.com`). Con `RENTIT_ENTORNO=produccion`, a la API de producción |
| `RENTIT_FOTOS_OBJETOS` | Carpeta con las fotos de los objetos: un `.jpg` por foto, llamado `<cuenta> · <título del objeto>.jpg` (con `(1)`, `(2)` si hay varias). Sin ella, `final/objetos` junto al script |
| `RENTIT_FOTOS_PERFILES` | Carpeta con las fotos de perfil: `<cuenta>.jpg` (por ejemplo, `laura.jpg`). Sin ella, `final/perfiles` junto al script |
| *(sin opción)* | Dry-run: inicia sesión con cada cuenta de demo y dice lo que subiría |
| `--subir` | Sube las fotos que faltan |
| `--revisar` | No sube nada: lista cada cuenta con su rol, si es rider y sus reservas, para ver cómo ha quedado tras cargar los datos de demo |

El script se salta los objetos y los perfiles que **ya tienen foto**, así que se puede repetir. Sale con error si alguna cuenta no entra o si falta un objeto en «Mis objetos» (por ejemplo, porque no se han cargado los datos de demo). Cuidado en producción: son las cuentas y los objetos reales de la demo, así que se prueba antes en preproducción.

Las fotos de los objetos que no tienen la cuenta delante (las del Sprint 3 y las de TR-13) se llaman solo `<título del objeto>.jpg`, en la misma carpeta.

#### Fotos de la entrega y la devolución (TR-13, #885)

La API no deja subir fotos del estado a un alquiler ya terminado. Por eso el seed de la demo crea las filas de `foto_estado` de los alquileres recién devueltos (`DEMO_RECENT_RETURNS` en `backend/prisma/demoData.ts`) con **claves fijas**, `reservas/demo/<alquiler>/entrega/1.jpg` y `…/devolucion/1.jpg`, y `backend/scripts/subir-fotos-estado-demo.mjs` sube los bytes a esas claves **directamente al bucket**, con la API de S3. Se lanza después de «Datos de demo», desde `backend/` (usa `@aws-sdk/client-s3`, que ya es del backend):

```bash
# Dry-run: dice qué subiría (con Supabase Storage, S3_FORCE_PATH_STYLE=true, como en el backend)
S3_ENDPOINT=… S3_REGION=… S3_BUCKET=… S3_ACCESS_KEY_ID=… S3_SECRET_ACCESS_KEY=… S3_FORCE_PATH_STYLE=true \
RENTIT_FOTOS_ESTADO=<carpeta> node scripts/subir-fotos-estado-demo.mjs
# Subida de verdad
… node scripts/subir-fotos-estado-demo.mjs --subir
```

- Las variables `S3_*` son las mismas que las del backend del entorno (staging o producción, paso 6). Las pone quien lo ejecuta y no se guardan en ningún sitio.
- La carpeta tiene una foto por clave: `<alquiler> · entrega.jpg` y `<alquiler> · devolucion.jpg` (por ejemplo, `guitarra-laura · devolucion.jpg`).
- Se salta las claves que ya tienen fichero en el bucket, así que se puede repetir. Con `--reemplazar` las vuelve a subir (en producción, cambia lo que ve la demo en ese momento).

## Armario: la IP del cliente (US-05.07)

<!-- Bug #873: resultado de la comprobación en preproducción. Generado con asistencia de IA – revisado por Alex, 15/12/2026 -->
<!-- Tarea #772: comprobación post-despliegue de req.ip. Generado con asistencia de IA – revisado por Alex, 14/12/2026 -->
El límite de intentos de la pantalla del armario (`POST /api/armarios/:pickupPointId/abrir`, tabla `intento_armario`) va **por IP y armario**: tras 5 códigos equivocados en 10 minutos, esa IP recibe 429 en ese armario. La IP es `req.ip`, que con `app.set('trust proxy', 1)` (`backend/src/app.ts`) es la última de `X-Forwarded-For`: la que añade el proxy de Render. Eso solo es cierto si entre el cliente y Express hay **un solo** proxy. Si Render pusiera otro salto delante, `req.ip` sería la de ese proxy, igual para todo el mundo, y los 5 fallos de una persona dejarían el armario bloqueado para todas.

> **Resultado en preproducción (15/12/2026, bug #873):** caso de la tercera fila de la tabla de abajo. Dos intentos en el armario de Can Fabra dejaron `10.24.108.138` y `10.28.129.132` (IP privadas distintas en cada petición) y ninguno `203.0.113.7`: no se puede falsear la IP, pero hay más de un salto y el límite por IP y armario apenas frena. Mientras se arregla (#873), la defensa real del armario es la entropía del código (32⁸ combinaciones, 30 min de vida; ver ADR 0006). Limitación conocida para la entrega.

**Después de desplegar en preproducción y en producción una versión con US-05.07** (y si Render cambia algo de su red), comprueba:

1. Tu IP pública: `curl -s https://api64.ipify.org` (puede salir IPv6; con `https://api.ipify.org`, la IPv4).
2. Un intento fallido en un armario que no se use en ese momento (cuenta como 1 fallo de tu IP y se borra a los 10 minutos):
   ```bash
   curl -s -X POST <API_URL>/armarios/a1c0a1e0-5b01-4d6a-9e10-0000000000a5/abrir \
     -H 'Content-Type: application/json' -d '{"code":"AAAAAAAA"}'
   ```
   → `{"error":"Este código no es válido.","field":"code"}` (el id es el de «Biblioteca Ignasi Iglésias - Can Fabra»).
3. Lo mismo con una IP falsa en la cabecera: añade `-H 'X-Forwarded-For: 203.0.113.7'`.
4. En el *SQL Editor* de Supabase de ese entorno:
   ```sql
   SELECT ip, creado_en FROM intento_armario ORDER BY creado_en DESC LIMIT 5;
   ```
   Las dos filas nuevas tienen que llevar **tu IP del paso 1**, y ninguna `203.0.113.7`.

| Resultado | Qué significa | Qué hacer |
|---|---|---|
| Tu IP en las dos filas | Correcto: un solo proxy y la cabecera del cliente no cuenta | Nada |
| Una IP privada (`10.…`, `172.16-31.…`, `192.168.…`) o de Render, y desde otra red (los datos del móvil) sale la misma | Hay más de un salto: todos los clientes comparten IP y el límite por IP y armario se compartiría | Cambiar `trust proxy` al número de saltos en `backend/src/app.ts` (zona sensible: PR con aprobación). Nunca `true`: el cliente podría falsear su IP con la cabecera |
| `203.0.113.7` en la fila del paso 3 | Se confía en la cabecera del cliente: cualquiera se salta el límite cambiando de IP falsa | Lo mismo: revisar `trust proxy` |

## Problemas conocidos

| Síntoma | Causa | Qué hacer |
|---|---|---|
| La primera petición tarda ~1 min | Render free se duerme tras 15 min sin tráfico | Abrir `/api/health` unos minutos antes de la demo |
| `P1001: Can't reach database server` en Render | Se ha puesto la conexión directa (IPv6) | Usar las URLs del **pooler** (paso 1) |
| `prepared statement already exists` | Falta `?pgbouncer=true` en `DATABASE_URL` | Añadirlo |
| Error de CORS en el navegador | La URL de Vercel no está en `CORS_ORIGINS` o no encaja con `CORS_PREVIEW_PATTERN` | Revisar el paso 4 |
| 404 al recargar una ruta | Falta `frontend/vercel.json` | Ya está en el repo; comprueba que Root Directory sea `frontend` |
| Sale el formulario de tarjeta simulado en vez del de Stripe | Falta `VITE_STRIPE_PUBLISHABLE_KEY` en Vercel (se lee al compilar) | Ponerla y volver a desplegar (paso 7) |
| El pago responde «La pasarela de pago no responde» | `STRIPE_SECRET_KEY` mal puesta en Render o Stripe caído | Revisar la clave (`sk_test_…`) y los logs de Render |
| Los correos enlazan a `http://localhost:5173` | Falta `APP_URL` en Render | Ponerla (paso 8) y redesplegar |
| No llega ningún correo | Falta `RESEND_API_KEY` en Render, o el dominio de `MAIL_FROM` no está verificado y el destino no es la cuenta de Resend | Revisar el paso 8 y el panel de Resend |
| Todo el mundo recibe `429` («Demasiados intentos») | Los contadores por IP agrupan a toda la red compartida (la universidad), o `trust proxy` no ve la IP real | Subir `AUTH_RATE_LIMIT_MAX` y `AUTH_SIGNUP_RATE_LIMIT_MAX` en Render y comprobar `req.ip` (ver el paso 2) |
| Supabase en pausa | Más de 7 días sin actividad (plan gratuito) | *Restore* en el panel de Supabase |
| El workflow de `staging` tarda o falla en «Esperar a que la API de preproducción responda» | Render free también duerme `rentit-api-staging` y el primer arranque tarda | Se espera hasta unos 18 min en el peor caso; si sigue en rojo, mira los logs en Render y repite con *Re-run jobs* |
| El job «Migraciones y datos de demo» no sale | Falta algún secreto `STAGING_*` del Environment `staging`, o el workflow se lanzó desde otra rama (el Environment solo admite `staging`) | Con un secreto o variable `STAGING_*` ausente el job «Render (preproducción)» o «Build (preproducción)» ya queda en rojo con el nombre que falta. Revisa la tabla de la sección de preproducción |
