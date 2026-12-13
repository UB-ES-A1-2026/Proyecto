# Testing en Rentit

Estrategia de pruebas, convenciones de los tests end-to-end y casos de prueba de aceptación de las user stories.

- **Tareas:** T19 (#99), T21 (#101), T22 (#102), T25 (#105)
- **Responsable:** Francesc (QA, Sprint 0)
- **Relacionado:** [README · Tests](../README.md#tests) (cómo ejecutarlos), [CONTRIBUTING.md](../CONTRIBUTING.md) (Definition of Done)

> Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 20/10/2026.
> Casos de prueba puestos al día con el flujo del Sprint 2 y casos de US-08.02 (#426): generado con asistencia de IA (Claude) – revisado por Alex Matos, 24/11/2026.
> Casos de US-05.03 (#656): generado con asistencia de IA (Claude) – pendiente de revisar por Kai.

## 1. Estrategia

Probamos en tres niveles. Cuanto más abajo, más tests, más rápidos y más concretos; cuanto más arriba, menos tests pero más cercanos a lo que hace el usuario.

| Nivel | Herramienta | Dónde | Qué comprueba | Quién lo escribe |
|---|---|---|---|---|
| Unitarios y de API (backend) | Vitest + Supertest | `backend/tests/` | Services y endpoints, contra la BD `rentit_test` | BE, junto con el código |
| Unitarios (frontend) | Vitest + Testing Library | `frontend/tests/` | Páginas, componentes y servicios, con la API simulada | FE, junto con el código |
| End-to-end | Playwright | `e2e/tests/` | La aplicación completa en un navegador real, siguiendo los criterios de aceptación | QA |
| Smoke | Playwright (tag `@smoke`) | `e2e/tests/smoke.spec.ts` | Que la aplicación arranca y el flujo básico (registro + login) funciona | QA |

Reglas generales (de [AGENTS.md](../AGENTS.md)):

- Cada función de service, endpoint o componente nuevo tiene **al menos un test**.
- Cada bug arreglado tiene un test que lo reproduce.
- Si un test falla, se arregla el código, no el test, salvo que el comportamiento haya cambiado a propósito.
- Cada criterio de aceptación de una user story tiene **un caso de prueba** (sección 4) y, si es posible, **un test e2e** que lo automatiza.

## 2. Cómo se ejecutan

Los comandos completos están en el [README](../README.md#tests). Resumen:

| Tests | Desde | Comando | Necesita en marcha |
|---|---|---|---|
| Backend | `backend/` | `npm test` (con cobertura: `npm run test:coverage`) | PostgreSQL |
| Frontend | `frontend/` | `npm test` (con cobertura: `npm run test:coverage`) | Nada |
| End-to-end | `e2e/` | `npx playwright test` | PostgreSQL con el seed, backend y frontend |
| Smoke | `e2e/` | `npm run test:smoke` | PostgreSQL con el seed, backend y frontend |

`npm run test:smoke` ejecuta solo los tests marcados con `@smoke`, en Chromium. Sirve para comprobar rápido que todo arranca.

En el CI (#19, `.github/workflows/ci.yml`) se ejecutan **todos** los tests e2e, no solo el smoke: tardan menos de un minuto. Van contra una BD temporal del CI con el seed, el backend compilado y el build del frontend.

## 3. Tests end-to-end: convenciones

### Organización

- Un archivo por user story en `e2e/tests/`: `registro.spec.ts`, `login.spec.ts`, `logout.spec.ts`.
- En la cabecera del archivo, la user story y su issue: `US-01.1 Registro (issue #45)`.
- **Un test por criterio de aceptación**, con un comentario `// Criterio N` encima. Si un criterio tiene varios casos (por ejemplo, distintos errores), se separan en `3a`, `3b`…
- Títulos de los tests en español y describiendo el comportamiento esperado: `'con datos válidos se crea la cuenta y se accede a la página inicial'`.

### Cómo encontrar elementos

- Buscar los elementos como los ve el usuario, no por clases CSS:
  - Campos: `page.getByLabel('Correo electrónico')`.
  - Botones y enlaces: `page.getByRole('button', { name: 'Crear cuenta' })`.
- `getByLabel('Contraseña', { exact: true })`: sin `exact`, también encuentra el botón «Mostrar contraseña».
- Si hay dos elementos con el mismo nombre (en la home hay dos enlaces «Iniciar sesión»), acotar la búsqueda: `page.getByRole('navigation', { name: 'Principal' }).getByRole('link', …)`.

### Qué comprobar

- **El resultado, no solo la URL.** Tras un login, además de la URL, comprobar que aparece «Mi perfil».
- **El error en el campo correcto.** Comprobar el texto del error y que el campo tiene `aria-invalid="true"`, no solo que hay algún error en la página.
- **Que la comprobación puede fallar.** Si un test no puede fallar nunca, no prueba nada. Ejemplo: para comprobar que el token deja de valer tras el logout, primero se comprueba que funciona (200) y después que ya no (401).

### Datos de prueba

- Para iniciar sesión se usan los usuarios del seed (`ana@rentit.test` / `Rentit2026`), así que antes hay que ejecutar `npm run db:seed` en `backend/`.
- Lo que crea un test (por ejemplo, un usuario nuevo) lleva datos únicos en cada ejecución (`uniqueUser()`), para que se pueda repetir sin chocar con datos de ejecuciones anteriores.
- Los tests se ejecutan **uno a uno** (`workers: 1` en `playwright.config.ts`). Van contra los servidores de desarrollo, y con varios navegadores a la vez la API tarda demasiado en responder y los tests fallan por timeout.
- Ningún test depende de que otro se haya ejecutado antes.

### Cuando un test falla

1. `npx playwright show-report`: muestra el paso que ha fallado, el error y una captura.
2. `npx playwright test --ui`: permite ejecutar el test paso a paso y ver la página en cada momento.
3. Comprobar a mano en el navegador si el fallo es de la aplicación o del test.

El primer test justo después de arrancar el frontend con `npm run dev` puede tardar más de lo normal (Vite prepara las páginas la primera vez). Si falla solo esa vez por tiempo, vuelve a ejecutarlo.

## 4. Casos de prueba de aceptación

Cada caso corresponde a un criterio de aceptación del backlog. La columna **Test e2e** indica el test de Playwright que lo automatiza; el caso también se puede seguir a mano en la demo.

**Datos comunes:** BD con el seed cargado (`npm run db:seed`). Usuario existente: `ana@rentit.test` / `Rentit2026`.

### US-01.1 Registro (#45) · T21 (#101)

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-REG-01 | 1. Se muestran los campos del formulario | Sin sesión iniciada | 1. Ir a `/registro` | Se ven los campos «Nombre de usuario», «Correo electrónico» y «Contraseña» y el botón «Crear cuenta» | `registro.spec.ts` · criterio 1 |
| CP-REG-02 | 2. Registro con datos válidos | Sin sesión iniciada; el correo no está registrado | 1. Ir a `/registro` 2. Escribir un nombre de usuario nuevo (p. ej. `usuario_nuevo`), un correo nuevo y la contraseña `Rentit2026` 3. Pulsar «Crear cuenta» | Se crea la cuenta, se muestra la página inicial con «Hola, <usuario>» y la cabecera muestra «Mi perfil» | `registro.spec.ts` · criterio 2 |
| CP-REG-03 | 3. Falta un dato obligatorio | Sin sesión iniciada | 1. Ir a `/registro` 2. Escribir solo el nombre de usuario 3. Pulsar «Crear cuenta» | No se crea la cuenta; se sigue en `/registro` y bajo el correo y la contraseña aparece «El campo "…" no está correctamente introducido, prueba a revisarlo.» | `registro.spec.ts` · criterio 3a |
| CP-REG-04 | 3. Correo ya registrado | Sin sesión iniciada | 1. Ir a `/registro` 2. Escribir un nombre de usuario nuevo, el correo `ana@rentit.test` y la contraseña `Rentit2026` 3. Pulsar «Crear cuenta» | No se crea la cuenta; se sigue en `/registro` y bajo el correo aparece el mensaje de error | `registro.spec.ts` · criterio 3b |
| CP-REG-05 | 4. Mostrar / ocultar contraseña | Sin sesión iniciada | 1. Ir a `/registro` 2. Escribir una contraseña 3. Pulsar «Mostrar» 4. Pulsar «Ocultar» | En el paso 2 la contraseña se ve oculta; en el 3 se ve el texto; en el 4 vuelve a ocultarse | `registro.spec.ts` · criterio 4 |

### US-01.2 Inicio de sesión (#46) · T22 (#102)

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-LOG-01 | 1. Se muestran los campos del formulario | Sin sesión iniciada | 1. Ir a `/login` | Se ven los campos «Correo electrónico» y «Contraseña» y el botón «Iniciar sesión» | `login.spec.ts` · criterio 1 |
| CP-LOG-02 | 2. Vuelve a la página en la que estaba (página privada) | Sin sesión iniciada | 1. Ir a `/perfil` (redirige a `/login`) 2. Iniciar sesión con `ana@rentit.test` / `Rentit2026` | Se vuelve a `/perfil` con la sesión iniciada | `login.spec.ts` · criterio 2 (página privada) |
| CP-LOG-03 | 2. Vuelve a la página en la que estaba (inicio) | Sin sesión iniciada | 1. Ir a `/` 2. Pulsar «Iniciar sesión» en la cabecera 3. Iniciar sesión con `ana@rentit.test` / `Rentit2026` | Se vuelve a `/` con «Hola, ana» y la cabecera muestra «Mi perfil» | `login.spec.ts` · criterio 2 (página inicial) |
| CP-LOG-04 | 3. Contraseña incorrecta | Sin sesión iniciada | 1. Ir a `/login` 2. Escribir `ana@rentit.test` y una contraseña incorrecta 3. Pulsar «Iniciar sesión» | No se inicia sesión; bajo la contraseña aparece «El campo "contraseña" no es correcto, revísalo.» | `login.spec.ts` · criterio 3a |
| CP-LOG-05 | 3. Correo que no existe | Sin sesión iniciada | 1. Ir a `/login` 2. Escribir `noexiste@rentit.test` y cualquier contraseña 3. Pulsar «Iniciar sesión» | No se inicia sesión; bajo el correo aparece «El campo "correo electrónico" no es correcto, revísalo.» | `login.spec.ts` · criterio 3b |
| CP-LOG-06 | 3. Campos vacíos | Sin sesión iniciada | 1. Ir a `/login` 2. Pulsar «Iniciar sesión» sin escribir nada | No se inicia sesión; aparecen los errores del correo y de la contraseña | `login.spec.ts` · criterio 3c |
| CP-LOG-07 | 4. Mostrar / ocultar contraseña | Sin sesión iniciada | 1. Ir a `/login` 2. Escribir una contraseña 3. Pulsar «Mostrar» 4. Pulsar «Ocultar» | En el paso 2 la contraseña se ve oculta; en el 3 se ve el texto; en el 4 vuelve a ocultarse | `login.spec.ts` · criterio 4 |
| CP-LOG-08 | 2. Vuelve a la página en la que estaba (búsqueda, #224) | Sin sesión iniciada | 1. Ir a `/buscar?q=taladro` 2. Pulsar «Iniciar sesión» en la cabecera 3. Iniciar sesión con `ana@rentit.test` / `Rentit2026` | Se vuelve a `/buscar?q=taladro` con la sesión iniciada | `login.spec.ts` · criterio 2 (búsqueda) |

### US-01.3 Cerrar sesión (#47) · T25 (#105)

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-OUT-01 | 1. Hay un botón «Cerrar sesión» | Sesión iniciada como `ana@rentit.test` | 1. Ir a «Mi perfil» | Se ve el botón «Cerrar sesión» | `logout.spec.ts` · criterio 1 |
| CP-OUT-02 | 2. Cerrar sesión redirige y deja de estar autenticado | Sesión iniciada | 1. En «Mi perfil», pulsar «Cerrar sesión» | Se va a `/login`; la cabecera muestra «Iniciar sesión» y «Crear cuenta» en lugar de «Mi perfil» | `logout.spec.ts` · criterio 2 |
| CP-OUT-03 | 3. Las rutas privadas dejan de ser accesibles | Sesión iniciada | 1. En «Mi perfil», pulsar «Cerrar sesión» 2. Escribir en la barra de direcciones `/perfil` | Se redirige a `/login` | `logout.spec.ts` · criterio 3 |
| CP-OUT-04 | 4. El token anterior deja de ser válido | Sesión iniciada; token copiado (en DevTools › Application › Local Storage › `rentit.session`) | 1. En «Mi perfil», pulsar «Cerrar sesión» 2. Llamar a `GET /api/usuarios/me` con `Authorization: Bearer <token copiado>` | La API responde `401` | `logout.spec.ts` · criterio 4 |
| CP-OUT-05 | 5. El botón «atrás» no muestra contenido privado | Sesión iniciada | 1. Ir a «Mi perfil» 2. Ir a «Mis objetos» 3. Volver a «Mi perfil» y pulsar «Cerrar sesión» 4. Pulsar «atrás» en el navegador | No se ve contenido privado: se redirige a `/login` | `logout.spec.ts` · criterio 5 |

### TR-08 Página de ayuda (#89)

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-AYU-01 | 1. La página `/ayuda` está publicada | Sin sesión iniciada | 1. Ir a `/` 2. Pulsar el icono de ayuda de la cabecera | Se abre `/ayuda` con el título «Ayuda» | `ayuda.spec.ts` · criterio 1 |
| CP-AYU-02 | 2. Explica los flujos entregados | — | 1. Ir a `/ayuda` 2. Pulsar cada entrada del índice «En esta página» | Hay una sección con pasos numerados para cada flujo entregado (crear una cuenta, iniciar sesión, ver tu perfil, cerrar sesión, buscar, filtrar, ver la ficha, solicitar un alquiler, consultar y responder solicitudes, y publicar, editar, pausar y retirar un objeto), y el índice lleva a cada una | `ayuda.spec.ts` · criterio 2 |
| CP-AYU-03 | 3. Se actualiza en cada sprint | Antes de la demo | 1. Comparar las secciones con las historias del sprint que están en `develop` | Cada flujo entregado tiene su sección; si falta, se añade a la página y a `DELIVERED_FLOWS` de `ayuda.spec.ts` | Revisión manual |

### Smoke test · T19 (#99)

| ID | Qué comprueba | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|
| CP-SMK-01 | La API está en marcha | `GET /api/health` | `200` con `{ "status": "ok" }` | `smoke.spec.ts` |
| CP-SMK-02 | La página inicial carga | Ir a `/` | Se ve el título «Rentit» y no hay errores de JavaScript | `smoke.spec.ts` |
| CP-SMK-03 | Flujo básico de registro y login | 1. Registrarse con un usuario nuevo 2. Cerrar sesión 3. Iniciar sesión con ese usuario | Tras el registro y tras el login se ve «Hola, <usuario>» | `smoke.spec.ts` |

### US-03.01 Buscar objetos (#56) · S1-T14 (#116)

Objetos del seed (`backend/prisma/demoData.ts`): «Taladro percutor Bosch» (publicado) y «Tienda de campaña para 4 personas» (pausado).

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-BUS-01 | 1. Se puede escribir el nombre de un objeto | Seed cargado | 1. Ir a `/` | Se ven el campo «¿Qué quieres alquilar?» y el botón «Buscar» | `buscar-objetos.spec.ts` · criterio 1 |
| CP-BUS-02 | 2. Buscar muestra los anuncios relacionados | Seed cargado | 1. Escribir `taladro` 2. Pulsar «Buscar» 3. Pulsar el anuncio | Se va a `/buscar?q=taladro` con «Resultados para «taladro»»; sale «Taladro percutor Bosch» y ningún anuncio sin «taladro» en el nombre. El anuncio lleva a `/objetos/<id>` | `buscar-objetos.spec.ts` · criterio 2 |
| CP-BUS-03 | 3. Sin texto no pasa nada | — | 1. Dejar el campo vacío (o solo espacios) 2. Pulsar «Buscar» | La página y la URL no cambian | `buscar-objetos.spec.ts` · criterio 3 |
| CP-BUS-04 | 4. Sin resultados | — | 1. Buscar `xyzzy-no-existe` | Se muestra «No hemos encontrado ningún objeto para «xyzzy-no-existe».» | `buscar-objetos.spec.ts` · criterio 4 |
| CP-BUS-05 | (Estado) No salen pausados ni retirados | Seed cargado | 1. Buscar `tienda` | No sale «Tienda de campaña para 4 personas» (pausado) y se muestra el mensaje de sin resultados. Los retirados los cubre el test de API de #114 | `buscar-objetos.spec.ts` · estado |

### US-03.03 Ver un objeto (#58) · S1-T37 (#175)

Se llega a la ficha desde la búsqueda de `taladro` (US-03.01): «Taladro percutor Bosch» es de ana, cuesta 6 €/día y está publicado.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-VER-01 | 1. Abrir un anuncio desde los resultados | Seed cargado | 1. Ir a `/buscar?q=taladro` 2. Pulsar «Taladro percutor Bosch» | Se abre `/objetos/<id>` con el título del objeto | `ver-objeto.spec.ts` · criterio 1 |
| CP-VER-02 | 2. La ficha muestra los datos del objeto | Seed cargado | 1. Abrir la ficha | Se ven la descripción, «6,00 € / día» y «Disponible» en el panel lateral, y las fotos con sus miniaturas (o «Este objeto no tiene fotos.» si no tiene) | `ver-objeto.spec.ts` · criterio 2 |
| CP-VER-03 | 3. Información pública del propietario | — | 1. Abrir la ficha | Se ve «Publicado por ana» y en la ficha no aparece ningún correo | `ver-objeto.spec.ts` · criterio 3 |
| CP-VER-04 | 4. Alquilar con sesión | Sesión de bruno | 1. Abrir la ficha 2. Ir a `/objetos/<id>/solicitar` | En la ficha, el panel muestra las dos fechas y «Solicitar alquiler» desactivado, sin botón «Alquilar» (US-04.01). La URL antigua redirige a la ficha | `ver-objeto.spec.ts` · criterio 4a |
| CP-VER-05 | 4. «Alquilar» sin sesión | Sin sesión | 1. Abrir la ficha 2. Pulsar «Alquilar» | Se va a `/login`; tras iniciar sesión se vuelve a la ficha, con las fechas en el panel | `ver-objeto.spec.ts` · criterio 4b |
| CP-VER-06 | 4. El propietario no alquila su objeto | Sesión de ana | 1. Abrir la ficha | Se ve «Este anuncio es tuyo.», sin botón «Alquilar» ni fechas | `ver-objeto.spec.ts` · criterio 4c |
| CP-VER-07 | (Errores) Objeto que no existe | — | 1. Ir a `/objetos/00000000-0000-4000-8000-000000000000` | Se ve «No hemos encontrado este objeto» y el enlace «Volver al inicio» | `ver-objeto.spec.ts` · errores |

### US-02.02 Editar un objeto (#51) · S1-T33 (#171)

Se edita la «Hidrolimpiadora Kärcher» de ana (8 €/día, fianza 50 €), que no usa ningún otro e2e. Cada test la deja como estaba al terminar. Del criterio 2, la disponibilidad se cambia con «Pausar» y «Reanudar» en «Mis objetos» (US-02.04), igual que «Disponible ya» o «Pausado» al publicar. Añadir fotos se comprueba en los unitarios (`editItem.test.tsx`). Borrar fotos queda para el Sprint 2 (decisión de Marc, 03/11).

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-EDI-01 | 1. Elegir un objeto propio y pulsar «Editar» | Sesión de ana | 1. «Mis objetos» 2. «Editar» en la hidrolimpiadora | Se abre «Editar objeto» con su nombre, descripción, precio y fianza actuales | `editar-objeto.spec.ts` · criterio 1 |
| CP-EDI-02 | 2. Se pueden modificar los campos | Como CP-EDI-01 | 1. Abrir la edición | Nombre, descripción, precio por día y fianza son editables. La disponibilidad se cambia con pausar y reanudar (CP-PAU) | `editar-objeto.spec.ts` · criterio 2 |
| CP-EDI-03 | 3. Guardar con valores válidos | Como CP-EDI-01 | 1. Cambiar el nombre y el precio a `11,50` 2. «Guardar» 3. Recargar | Tras recargar, la lista y el formulario muestran el nombre y el precio nuevos | `editar-objeto.spec.ts` · criterio 3 |
| CP-EDI-04 | 4. Campo erróneo | Como CP-EDI-01 | 1. Precio `-5` 2. «Guardar» 3. Recargar | Sale el error del precio con el campo marcado. Tras recargar, sigue a 8 € | `editar-objeto.spec.ts` · criterio 4 |
| CP-EDI-05 | (Permisos) No propietario | Sesión de bruno | 1. «Mis objetos» 2. `PATCH /api/objetos/<id>` con el token de bruno | La hidrolimpiadora no aparece en sus objetos y la API responde `403` | `editar-objeto.spec.ts` · permisos |
| CP-EDI-06 | 2. Añadir fotografías | Como CP-EDI-01, con un almacenamiento S3 configurado | 1. Elegir una foto en «Añadir fotografías» 2. «Guardar» | Sale «Los cambios se han guardado.» y la foto queda en el objeto | Manual: el CI no tiene almacenamiento. Tests de componente en `editItem.test.tsx` |

### US-04.02 Consultar mis solicitudes (#61) · S1-T38 (#176)

Solicitudes del seed (`DEMO_RESERVATIONS` en `backend/prisma/demoData.ts`, #210): bruno pide a ana la escalera (aceptada), y ana pide a bruno el proyector (pendiente) y el altavoz (rechazada). Las pendientes del taladro y del carro son para los e2e de aceptar y rechazar, y estos tests no las usan. Para cancelar (US-04.05, #308) hay tres más: bruno tiene pagadas la tabla de paddle de ana (a 12 días: gratis) y la silla de coche de ana (a 4 días: penalización del 35 %), que no usa el seguimiento (US-05.02), y bruno canceló la tienda de ana (a 6 días: 5,60 € para ana y 10,40 € devueltos a bruno), que sale «Cancelada» a los dos.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-MSO-01 | 1. La lista muestra objeto, fechas y estado | Sesión de bruno | 1. Pulsar «Mis solicitudes» en la cabecera | En «Enviadas» sale la escalera, con sus fechas y «Aceptada» | `mis-solicitudes.spec.ts` · criterio 1 |
| CP-MSO-02 | 2. Estados «Pendiente», «Aceptada» y «Rechazada» | Sesión de ana | 1. Ir a «Mis solicitudes» | Proyector «Pendiente» y altavoz «Rechazada» en «Enviadas», y escalera «Aceptada» en «Recibidas» | `mis-solicitudes.spec.ts` · criterio 2 |
| CP-MSO-03 | 3. Abrir el detalle | Sesión de ana | 1. Pulsar la solicitud del proyector | Se despliega con el enlace al objeto, «Fecha: …» (es de un solo día), «Alquiler: 12,00 € · Entrega: … · Total: …», «Entrega por rider · …», «Estado: Pendiente» y «Propietario: bruno» | `mis-solicitudes.spec.ts` · criterio 3 |
| CP-MSO-04 | 4. Sin solicitudes | Usuario recién registrado | 1. Ir a «Mis solicitudes» | «No tienes solicitudes abiertas» en «Enviadas» y «Todavía no has recibido solicitudes.» en «Recibidas» | `mis-solicitudes.spec.ts` · criterio 4 |
| CP-MSO-05 | (Recibidas) El propietario ve las que le llegan | Sesión de ana | 1. Abrir la solicitud de la escalera en «Recibidas» | Sale «Solicitada por: bruno», y la escalera no aparece en «Enviadas» | `mis-solicitudes.spec.ts` · recibidas |
| CP-MSO-06 | (Acceso) Sin sesión | Sin sesión | 1. Ir a `/mis-solicitudes` | Se redirige a `/login` | `mis-solicitudes.spec.ts` · acceso |

### US-04.01 Solicitar un alquiler (#60) · S1-T21 (#122)

bruno solicita el «Cortacésped eléctrico» de ana (9 €/día). Las fechas son aleatorias, dentro de 1 a 2 años, para poder repetir los tests. La «Escalera de aluminio» de ana tiene en el seed (#210) una solicitud aceptada para dentro de 14 y 15 días, así que esas fechas están ocupadas. Las fechas se eligen en el panel lateral de la ficha; el resumen y el pago están en la página «Confirmar y pagar» (US-07.01).

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-SOL-01 | 1. Elegir fechas de inicio y fin | Sesión de bruno | 1. Buscar `cortacésped` y abrir la ficha 2. Escribir inicio y fin en el panel, con formato `dd/mm/aaaa` | Quedan las dos fechas elegidas, sin error | `solicitar-alquiler.spec.ts` · criterio 1 |
| CP-SOL-01b | 1. Elegir fechas en el calendario | Como CP-SOL-01 | 1. Avanzar con «Mes siguiente» 2. Pulsar el día 10 3. Pulsar el día 12 4. «Solicitar alquiler» › «Recoger en casa del propietario» › «Continuar» 5. Volver con «Atrás» del navegador | Los campos muestran las fechas pulsadas y el 11 queda dentro del rango, con el precio de 3 días. «Tu solicitud» en «Confirmar y pagar» las enseña y al volver con «Atrás» se conservan | `solicitar-alquiler.spec.ts` · criterio 1 |
| CP-SOL-01c | 1. Los días pasados no se pueden elegir | Como CP-SOL-01 | 1. Mirar el mes actual en el calendario | Hoy se puede pulsar; ayer (si es del mismo mes) está desactivado, y «Mes anterior» también | `solicitar-alquiler.spec.ts` · criterio 1 |
| CP-SOL-02 | 1. El fin no puede ser anterior al inicio | Como CP-SOL-01 | 1. Escribir un fin anterior al inicio (en el calendario no se puede) | «La fecha de fin no puede ser anterior a la fecha de inicio.» y «Solicitar alquiler» desactivado | `solicitar-alquiler.spec.ts` · criterio 1 |
| CP-SOL-03 | 2. Se muestra el precio del periodo | Como CP-SOL-01 | 1. Elegir 3 días | «3 días × 9,00 € = 27,00 €» (las dos fechas cuentan) | `solicitar-alquiler.spec.ts` · criterio 2 |
| CP-SOL-04 | 3. Con fechas disponibles se puede solicitar | Como CP-SOL-01 | 1. Fechas libres del cortacésped 2. Fechas de la escalera dentro de 13 y 14 días | En el paso 1, «Solicitar alquiler» está activo. En el 2 sale «El objeto no está disponible en esas fechas.» y el botón está desactivado | `solicitar-alquiler.spec.ts` · criterio 3 |
| CP-SOL-05 | 4. Resumen antes de enviar | Fechas libres | 1. «Solicitar alquiler» 2. Elegir «Recoger en casa del propietario» › «Continuar» | Se abre la página «Confirmar y pagar» (`/objetos/<id>/solicitar?inicio=…&fin=…`, US-07.01). En «Tu solicitud»: el objeto, «Desde», «Hasta», «Importe del alquiler (3 días)», 27,00 € como total y «Total con fianza 87,00 €» aparte. Sale «Bloquearemos 27,00 € en tu tarjeta…», el formulario de tarjeta, «Volver a Cortacésped eléctrico» y «Confirmar y enviar solicitud». Todavía no se ha creado ninguna solicitud | `solicitar-alquiler.spec.ts` · criterio 4 |
| CP-SOL-06 | 5. Confirmar crea la solicitud «Pendiente» | CP-SOL-05 | 1. Tarjeta `4242 4242 4242 4242`, caducidad `12/30`, CVC `123` 2. «Confirmar y enviar solicitud» | Se va a «Mis solicitudes» y en «Enviadas» sale el cortacésped «Pendiente». bruno tiene una solicitud enviada más | `solicitar-alquiler.spec.ts` · criterio 5 |
| CP-SOL-07 | (Permisos) No se puede alquilar un objeto propio | Sesión de ana | 1. Abrir la ficha del cortacésped 2. `POST /api/reservas` con el token de ana | «Este anuncio es tuyo.», sin botón «Alquilar» ni fechas, y la API responde `403` | `solicitar-alquiler.spec.ts` · permisos |

### US-02.04 Pausar un objeto (#53) · S1-T35 (#173)

Se pausa la «Tabla de paddle surf hinchable» de ana. Al terminar cada test se reanuda por la API si ha quedado pausada, para que los e2e de buscar y filtrar la sigan viendo.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-PAU-01 | 1. Un objeto pausado no aparece en la búsqueda | Sesión de ana | 1. «Mis objetos» 2. «Pausar» en la tabla de paddle 3. Con la sesión de bruno, buscar `paddle` | Sale «El anuncio se ha pausado: no aparecerá en las búsquedas hasta que lo reanudes.». bruno ve «No hemos encontrado ningún objeto para «paddle».» | `pausar-objeto.spec.ts` · criterio 1 |
| CP-PAU-02 | 1. …pero sigue en «Mis objetos» | CP-PAU-01 hecho | 1. Recargar «Mis objetos» | La tabla sigue en la lista como «Pausado», con «No aparece en las búsquedas hasta que lo reanudes» y el botón «Reanudar» | `pausar-objeto.spec.ts` · criterio 1 |
| CP-PAU-03 | (Reanudar) Vuelve a aparecer | CP-PAU-01 hecho | 1. «Reanudar» 2. Con la sesión de bruno, buscar `paddle` | Sale «El anuncio se ha reanudado y vuelve a aparecer en las búsquedas.», la fila vuelve a «Publicado» y bruno la encuentra | `pausar-objeto.spec.ts` · reanudar |
| CP-PAU-04 | (Permisos) Un no propietario no puede pausarlo | Sesión de bruno | 1. «Mis objetos» 2. `POST /api/objetos/<id>/pausar` con el token de bruno | No le sale el botón «Pausar» de la tabla, la API responde `403` y sigue publicada | `pausar-objeto.spec.ts` · permisos |

### US-02.03 Retirar un objeto (#52) · S1-T34 (#172)

Retirar no se puede deshacer, así que solo se retira de verdad la «Máquina de palomitas» de bruno, que no usa ningún otro e2e. `npm run db:seed` la vuelve a dejar publicada. La «Silla de coche para bebé» de ana se usa para cancelar la ventana y para los permisos (tiene una reserva pagada para US-04.05, que no impide nada de esto), y la «Escalera de aluminio» tiene en el seed (#210) una solicitud aceptada.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-RET-01 | 1. Elegir un anuncio propio y pulsar «Retirar anuncio» | Sesión de ana | 1. «Mis objetos» 2. «Retirar anuncio» en la silla | Se abre el diálogo «¿Seguro que quieres retirar «Silla de coche para bebé»?» con «Retirar anuncio» y «Cancelar» | `retirar-objeto.spec.ts` · criterio 1 |
| CP-RET-02 | 2. Confirmar retira el anuncio | Sesión de bruno, con la máquina de palomitas publicada | 1. «Retirar anuncio» en la máquina de palomitas 2. Confirmar 3. Con la sesión de ana, buscar `palomitas` y abrir su ficha | Sale «El anuncio se ha retirado.» y la fila queda como «Retirado», sin acciones. ana no la encuentra en la búsqueda y la ficha muestra «No hemos encontrado este objeto», sin «Alquilar» | `retirar-objeto.spec.ts` · criterio 2 |
| CP-RET-03 | 3. Cancelar no cambia nada | Como CP-RET-01 | 1. «Cancelar» en el diálogo 2. Buscar `silla` | La silla sigue «Publicado» y sale en la búsqueda | `retirar-objeto.spec.ts` · criterio 3 |
| CP-RET-04 | 4. Un no propietario no puede retirarlo | Sesión de bruno | 1. Abrir la ficha de la silla 2. `POST /api/objetos/<id>/retirar` con el token de bruno | En la ficha no hay «Retirar anuncio», la API responde `403` y la silla sigue publicada | `retirar-objeto.spec.ts` · criterio 4 |
| CP-RET-05 | (Supuesto de #110) Con reservas activas no se retira | Sesión de ana | 1. «Retirar anuncio» en la escalera 2. Confirmar | El diálogo muestra «No puedes retirar un objeto con reservas activas.» y la escalera sigue publicada | `retirar-objeto.spec.ts` · reservas activas |

### US-04.03 Aceptar una solicitud (#62) · S1-T39 (#177)

Solicitudes del seed (#210). bruno ha pedido a ana el taladro (pendiente: se acepta en el criterio 2), la escalera (ya aceptada) y el carro (pendiente). ana ha pedido a bruno el proyector (pendiente). El criterio 2 cambia la BD: en local, vuelve a ejecutar `npm run db:seed` antes de repetirlo.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-ACE-01 | 1. El propietario ve objeto, quién lo pide, fechas y estado | Sesión de bruno | 1. «Mis solicitudes» 2. Abrir el proyector en «Recibidas» | Se ven el enlace al objeto, «Solicitada por: ana», las fechas, «Estado: Pendiente» y el botón «Aceptar» | `aceptar-solicitud.spec.ts` · criterio 1 |
| CP-ACE-02 | 2. Aceptar una solicitud «Pendiente» | Sesión de ana | 1. Abrir el taladro en «Recibidas» 2. Pulsar «Aceptar» | Sale «Has aceptado la solicitud. Se ha cobrado el alquiler.» y pasa a «Pagada» (US-07.01: al aceptar se cobra lo bloqueado). bruno la ve «Pagada» en «Enviadas» | `aceptar-solicitud.spec.ts` · criterio 2 |
| CP-ACE-03 | 3. Una aceptada no se puede volver a aceptar ni rechazar | Sesión de ana | 1. Abrir la escalera (aceptada) 2. Llamar a `POST /api/reservas/:id/aceptar` y `/rechazar` | No hay botones. La API responde `409` y sigue «Aceptada» | `aceptar-solicitud.spec.ts` · criterio 3 |
| CP-ACE-04 | (Permisos) Solo el propietario acepta | — | 1. `POST /api/reservas/<id del carro>/aceptar` con el token de bruno | `403`, y la solicitud sigue «Pendiente» | `aceptar-solicitud.spec.ts` · permisos |

### US-02.01 Publicar un objeto (#50) · S1-T5 (#107)

Se publica sin fotos, porque la subida va a S3 y en el CI no hay almacenamiento (las fotos son opcionales). Cada anuncio lleva un nombre único («Lijadora e2e <n>») para poder repetir los tests.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-PUB-01 | 1. Se ven los campos del anuncio | Sesión de ana | 1. En «Mis objetos», «Publicar un objeto» | Se va a `/objetos/nuevo` y se ven Nombre, Descripción, Fotografías, Precio por día, Disponibilidad y «Publicar» | `publicar-objeto.spec.ts` · criterio 1 |
| CP-PUB-02 | 2. Se puede elegir la categoría | Sesión de ana | 1. Abrir «Categoría» | Están las 8 categorías de la migración y se puede elegir una | `publicar-objeto.spec.ts` · criterio 2 |
| CP-PUB-03 | 3. Publicar con datos válidos | Sesión de ana | 1. Rellenar nombre, descripción, «Herramientas y bricolaje», `7,50`, fianza `20` y «Sants» 2. «Publicar» | Se va a la ficha con esos datos («7,50 € / día», «Fianza: 20,00 €», «Disponible»…) y el objeto sale en la búsqueda | `publicar-objeto.spec.ts` · criterio 3 |
| CP-PUB-04 | 4. El anuncio es de quien lo crea | Sesión de ana | 1. Publicar 2. Abrir la ficha con la sesión de bruno | ana ve «Publicado por ana» y «Este anuncio es tuyo.». bruno ve «Publicado por ana» y las fechas en el panel | `publicar-objeto.spec.ts` · criterio 4 |
| CP-PUB-05 | 5. Campo erróneo (precio) | Sesión de ana | 1. Todo válido salvo el precio `0` 2. «Publicar» | No se publica (sigue en `/objetos/nuevo` y no sale en la búsqueda) y bajo el precio sale «El campo "precio" no es correcto, revísalo.» | `publicar-objeto.spec.ts` · criterio 5a |
| CP-PUB-06 | 5. Campo obligatorio vacío | Sesión de ana | 1. Nombre vacío 2. «Publicar» | No se publica y bajo el nombre sale «El campo "nombre" no es correcto, revísalo.» | `publicar-objeto.spec.ts` · criterio 5b |
| CP-PUB-07 | (Acceso) Sin sesión | Sin sesión | 1. Ir a `/objetos/nuevo` | Se redirige a `/login` | `publicar-objeto.spec.ts` · acceso |

### US-04.04 Rechazar una solicitud (#63) · S1-T40 (#178)

Solicitudes del seed (#210). bruno ha pedido a ana el carro (pendiente: se rechaza en el criterio 2). ana ha pedido a bruno el altavoz (ya rechazada) y el proyector (pendiente). El criterio 2 cambia la BD: en local, vuelve a ejecutar `npm run db:seed` antes de repetirlo.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-REC-01 | 1. El propietario ve objeto, quién lo pide, fechas y estado | Sesión de bruno | 1. «Mis solicitudes» 2. Abrir el proyector en «Recibidas» | Se ven el enlace al objeto, «Solicitada por: ana», las fechas, «Estado: Pendiente» y el botón «Rechazar» | `rechazar-solicitud.spec.ts` · criterio 1 |
| CP-REC-02 | 2. Rechazar una solicitud «Pendiente» | Sesión de ana | 1. Abrir el carro en «Recibidas» 2. Pulsar «Rechazar» | Sale «Has rechazado la solicitud.» y pasa a «Rechazada». bruno la ve «Rechazada» en «Enviadas» | `rechazar-solicitud.spec.ts` · criterio 2 |
| CP-REC-03 | 3. Una rechazada no se puede volver a aceptar ni rechazar | Sesión de bruno | 1. Abrir el altavoz (rechazada) en «Recibidas» 2. Llamar a la API de aceptar y de rechazar | No hay botones. La API responde `409` y sigue «Rechazada» | `rechazar-solicitud.spec.ts` · criterio 3 |
| CP-REC-04 | (Permisos) Solo el propietario rechaza | — | 1. `POST /api/reservas/<id del proyector>/rechazar` con el token de ana | `403`, y la solicitud sigue «Pendiente» | `rechazar-solicitud.spec.ts` · permisos |

### US-03.02 Filtrar objetos (#57) · S1-T36 (#174)

Objetos del seed (`backend/prisma/demoData.ts`). En Deporte están la bicicleta (10 €/día) y la tabla de paddle (15 €). Hasta 4 €/día hay tres objetos publicados. En Sant Andreu, cuatro.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-FIL-01 | 1. Los filtros se ven en la búsqueda | Página de resultados, en escritorio | 1. Ir a `/buscar?q=taladro` | Sin abrir nada, a la izquierda de los resultados se ven «Categoría», «Precio máximo (€/día)» y «Barrio». El botón «Filtros» no sale | `filtrar-objetos.spec.ts` · criterio 1 |
| CP-FIL-02 | 2-3. Filtrar por categoría | Seed cargado | 1. Elegir «Deporte» 2. «Aplicar filtros» | Solo salen la bicicleta y la tabla de paddle, las dos de «Deporte» | `filtrar-objetos.spec.ts` · criterios 2 y 3 |
| CP-FIL-03 | 2-3. Filtrar por precio máximo | Seed cargado | 1. Precio máximo `4` 2. «Aplicar filtros» | Solo salen objetos de 4 €/día o menos, incluido el de 4 € | `filtrar-objetos.spec.ts` · criterios 2 y 3 |
| CP-FIL-04 | 2-3. Filtrar por ubicación | Seed cargado | 1. Elegir «Sant Andreu» en la lista «Barrio» 2. «Aplicar filtros» | Salen los 4 objetos de Sant Andreu y ninguno de otro barrio | `filtrar-objetos.spec.ts` · criterios 2 y 3 |
| CP-FIL-05 | 4. Varios filtros a la vez | Seed cargado | 1. «Deporte» y precio máximo `10` 2. «Aplicar filtros» 3. Quitar el chip «Hasta 10 €/día» | En el paso 2 solo sale la bicicleta y hay dos chips. En el 3 vuelve la tabla de paddle, queda un chip, se mantiene la categoría y el campo de precio se vacía | `filtrar-objetos.spec.ts` · criterio 4 |
| CP-FIL-06 | 5. Limpiar filtros | `/buscar?q=taladro` con precio máximo `2` (sin resultados) | 1. Pulsar «Limpiar filtros» | Se vuelve a `/buscar?q=taladro` y sale otra vez el taladro | `filtrar-objetos.spec.ts` · criterio 5 |
| CP-FIL-07 | (Validación) Precio máximo no válido | — | 1. Precio máximo `-5` 2. «Aplicar filtros» | No cambia la URL. Bajo el campo sale «El campo "precio máximo" no es correcto, revísalo.» | `filtrar-objetos.spec.ts` · validación |
| CP-FIL-08 | 5. Limpiar filtros desde el panel | `/buscar?q=taladro&maxPrice=10`, en escritorio | 1. Pulsar «Limpiar filtros» en el panel | Se vuelve a `/buscar?q=taladro` y el campo de precio se vacía | `filtrar-objetos.spec.ts` · criterio 5 |
| CP-FIL-09 | 1. En móvil, los filtros se abren con su botón | Página de resultados, a 390 px | 1. Pulsar «Filtros» 2. Precio máximo `10` 3. «Aplicar filtros» 4. «Limpiar filtros» junto a los chips | En el paso 1 se abre el panel. En el 3 se cierra y el botón dice «Filtros (1)». En el 4 se vuelve a `/buscar?q=taladro` | `filtrar-objetos.spec.ts` · en móvil |
| CP-FIL-10 | (Móvil) Sin scroll horizontal | Página de resultados, a 390 px | 1. Ir a `/buscar?q=taladro` | La página no se desplaza en horizontal | `filtrar-objetos.spec.ts` · en móvil |

### US-04.07 Ver la demanda de cada fecha en el calendario (#303) · S2-T33 (#313)

Datos del seed (`DEMO_DEMAND_REQUESTS` en `backend/prisma/demoData.ts`): la bicicleta de montaña de bruno tiene seis solicitudes pendientes; ana ve 1 el día +8, 6 el +10 y 4 el +11. Las de vecino1 no cuentan para sí mismo. La escalera de ana tiene los días +14 y +15 reservados por bruno.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-DEM-01 | 1. Color y etiqueta accesible por nivel | Seed cargado; sesión de ana | 1. Abrir la bicicleta 2. Revisar +8, +10, +11 y +13 | Los días tienen sus clases y aria-label según 1, 6, 4 y 0 solicitudes; los cuatro colores son distintos | `demanda-calendario.spec.ts` · criterio 1 |
| CP-DEM-02 | 2. Leyenda | Seed cargado; sesión de ana | 1. Abrir la bicicleta | Se muestran, en orden, «Libre», «Poca demanda (1–2)», «Demanda media (3–5)», «Mucha demanda (6 o más)» y «Reservado» | `demanda-calendario.spec.ts` · criterio 2 |
| CP-DEM-03 | 3. Detalle al señalar o elegir un día | Seed cargado; sesión de ana | 1. Señalar +10 y +8 2. Pulsar +13 | Se muestran los respectivos números; al elegir +13 aparece «Ninguna solicitud para este día» y se rellena «Fecha de inicio» | `demanda-calendario.spec.ts` · criterio 3 |
| CP-DEM-04 | 4. Solicitudes coincidentes con las fechas | Seed cargado; sesión de ana | 1. Elegir +10 a +11 2. Elegir +8 a +8 3. Elegir +13 a +13 | Los avisos cuentan 6 (sin duplicar solicitudes) y 1; con +13 no hay aviso y «Solicitar alquiler» está activo | `demanda-calendario.spec.ts` · criterio 4 |
| CP-DEM-05 | 5. No revelar la identidad de quienes solicitan | Seed cargado; sesión de ana | 1. Abrir la bicicleta 2. Consultar la demanda por API entre +8 y +12 | La ficha no menciona vecinos; la respuesta solo tiene `days`, `pendingRequests` y `bookedDays`, y cada día solo `date` y `pendingRequests`, sin correo ni id de usuario | `demanda-calendario.spec.ts` · criterio 5 |
| CP-DEM-06 | Las solicitudes propias no cuentan | Seed cargado; sesión de vecino1 | 1. Abrir la bicicleta 2. Revisar +8 y +10 | +8 está libre y +10 tiene 5 solicitudes (`has-demand-2`) | `demanda-calendario.spec.ts` · propias |
| CP-DEM-07 | Error al cargar la demanda | Sesión de ana | 1. Hacer que la API de demanda responda `500` 2. Abrir la bicicleta 3. Pulsar +13 | Se muestra el error, no hay leyenda ni colores, y el día sigue rellenando la fecha de inicio | `demanda-calendario.spec.ts` · error |
| CP-DEM-08 | Días reservados | Seed cargado; sesión de bruno | 1. Abrir la escalera 2. Revisar +14, +15 y +13 | +14 y +15 tienen «Reservado», `is-booked` y están desactivados; +13 está activo | `demanda-calendario.spec.ts` · días reservados |
| CP-DEM-09 | El propietario no alquila su objeto | Seed cargado; sesión de bruno | 1. Abrir su bicicleta | Se ve «Este anuncio es tuyo.», sin calendario ni leyenda | `demanda-calendario.spec.ts` · permisos |

### US-10.03 Solicitar ser rider (#304) · S2-T36 (#316)

**Datos comunes:** BD con el seed cargado. Usuarios: `carla@rentit.test` (rider pendiente), `dani@rentit.test` (rider aceptado), `ana@rentit.test` y `bruno@rentit.test` (cuentas normales). Contraseña: `Rentit2026`.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-RID-01 | 1. Una persona sin sesión puede abrir «Hazte rider» | Sin sesión | 1. Comprobar que «Principal» no tiene «Hazte rider» 2. Pulsar «Crear cuenta» y, debajo del formulario, «Hazte rider» | Se abre `/hazte-rider` con el título, la información de la solicitud y el botón «Enviar solicitud» | `hazte-rider.spec.ts` · criterio 1a |
| CP-RID-02 | 1. Una cuenta normal no ve el enlace ni el formulario | Sesión de ana | 1. Comprobar la cabecera 2. Ir a `/hazte-rider` | No hay enlace «Hazte rider» y la ruta vuelve a `/` | `hazte-rider.spec.ts` · criterio 1b |
| CP-RID-03 | 2. Se muestran todos los campos y opciones del cuestionario | Sin sesión | 1. Ir a `/hazte-rider` | Hay campos de cuenta, teléfono y zona; 5 vehículos, 7 días, 3 franjas, aceptación de condiciones y «Enviar solicitud» | `hazte-rider.spec.ts` · criterio 2a |
| CP-RID-04 | 2. Enviar el formulario vacío valida todos los campos | Sin sesión | 1. Ir a `/hazte-rider` 2. Pulsar «Enviar solicitud» | Cada campo tiene su mensaje y `aria-invalid="true"`; el foco queda en «Nombre de usuario» y no se muestra la confirmación | `hazte-rider.spec.ts` · criterio 2b |
| CP-RID-05 | 2. Se valida el teléfono y la contraseña | Sin sesión | 1. Completar el formulario, excepto el teléfono `12345` y la contraseña `corta` 2. Enviar | Solo teléfono y contraseña quedan inválidos y muestran sus errores | `hazte-rider.spec.ts` · criterio 2c |
| CP-RID-06 | 2. No se puede reutilizar un correo registrado | Sin sesión; ana existe en el seed | 1. Completar el formulario con `ana@rentit.test` 2. Enviar | El correo queda inválido con «Ya existe una cuenta con este correo.» | `hazte-rider.spec.ts` · criterio 2d |
| CP-RID-07 | 3. Una solicitud válida crea una cuenta rider pendiente | Sin sesión; nombre y correo únicos | 1. Completar y enviar el formulario 2. Pulsar «Iniciar sesión» 3. Iniciar sesión 4. Consultar el login de la API | Se muestra «Solicitud enviada», el correo se rellena en login, la home indica «Pendiente de revisión» y la API devuelve `isRider: true`, `riderStatus: "pending"` | `hazte-rider.spec.ts` · criterio 3 |
| CP-RID-08 | 4. El rider pendiente no ve ni abre «Trabajos» | Sesión de carla | 1. Iniciar sesión 2. Ir a `/trabajos` | En la home ve «Tu solicitud para ser rider» y «Pendiente de revisión»; `/trabajos` vuelve a `/` | `hazte-rider.spec.ts` · criterio 4a |
| CP-RID-09 | 4. El rider aceptado ve «Trabajos» | Sesión de dani | 1. Iniciar sesión | Se abre `/trabajos`, la cabecera enlaza a «Trabajos» y se ve ese título | `hazte-rider.spec.ts` · criterio 4b |
| CP-RID-10 | 5. El rider no puede solicitar ni publicar desde la web | Sesión de dani | 1. Revisar la cabecera 2. Ir a `/buscar?q=taladro`, `/objetos/nuevo` y `/mis-objetos` | No ve «Mis objetos» ni «Mis solicitudes»; cada ruta lleva a `/trabajos` | `hazte-rider.spec.ts` · criterio 5a |
| CP-RID-11 | 5. La API bloquea solicitudes y publicaciones para riders | Seed cargado; token de carla, dani y bruno | 1. Buscar el cortacésped y una categoría 2. Crear la misma reserva válida con bruno (con la tarjeta de prueba, `ctoken_simulado`, y recogida en casa) y un objeto con un modo de entrega 3. Enviar reserva y objeto con los tokens de carla y dani | La reserva de bruno responde `201`; los POST de riders responden `403` y `{ "error": "Las cuentas de rider no pueden solicitar ni publicar objetos." }` | `hazte-rider.spec.ts` · criterio 5b |
| CP-RID-12 | 4. Una cuenta rider rechazada no ve trabajos y ve el motivo | eva, rechazada en el seed con motivo | 1. Iniciar sesión con esa cuenta | No ve «Trabajos»; ve «Solicitud rechazada» y «Motivo: Zona sin cobertura de reparto por ahora.» | `admin-riders.spec.ts` · eva (US-11.03, #319) |

### US-07.01 Registrar un pago (#72) · S2-T12 (#287)

Se usan bruno, ana y el «Cortacésped eléctrico» del seed (9 €/día, fianza de 60 €); las fechas de cada solicitud son aleatorias, a 3–4 años, para poder repetir los tests.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-PAG-01 | 2 y 3. Resumen y condiciones del pago | Sesión de bruno | 1. Elegir 3 días en la ficha y la recogida en casa, y continuar a «Confirmar y pagar» | El resumen muestra el objeto, fechas, 27,00 €, fianza retenida de 60 € y total de 87,00 €. Se explica el bloqueo, la aceptación de ana y las tarjetas de prueba | `registrar-pago.spec.ts` · criterios 2 y 3 |
| CP-PAG-02 | 5. Tarjeta rechazada | Sesión de bruno | 1. Pagar un día con `4000 0000 0000 0002` | Sale «Tu tarjeta ha sido rechazada.», la página conserva las fechas, el botón vuelve a estar activo y no se crea una solicitud | `registrar-pago.spec.ts` · criterio 5 |
| CP-PAG-03 | 5. Validación de tarjeta | Sesión de bruno | 1. Enviar `1234 5678 9012 3456`, `01/20` y CVC `12` | Los tres campos quedan inválidos; no se envía `POST /api/reservas` ni se crea solicitud | `registrar-pago.spec.ts` · validación |
| CP-PAG-04 | 1 y 4. Pago aceptado y reserva pagada al aceptar | Sesión de bruno | 1. Pagar con `4242 4242 4242 4242` 2. Aceptar con el token de ana | Se muestra «Solicitud enviada. Hemos bloqueado el importe hasta que ana responda.». El número de tarjeta no llega a la API; la reserva pasa de `pending` a `paid` | `registrar-pago.spec.ts` · criterios 1 y 4 |
| CP-PAG-05 | 8. No se puede aceptar dos veces | Sesión de bruno | 1. Pagar con `4242 4242 4242 4242` 2. Ana acepta dos veces | La primera respuesta es `200`; la segunda, `409` con `{"error":"Esta solicitud ya no está pendiente."}`. La reserva sigue `paid` | `registrar-pago.spec.ts` · criterio 8 |

C6 (rechazar libera el bloqueo): cubierto por `rechazar-solicitud.spec.ts`. C7 (fianza el día antes): **Pendiente de e2e**; depende de la fecha real y lo cubren los unitarios del backend.

### US-01.4 Perfil público (#48) · S2-T40 (#336)

Datos del seed (`backend/prisma/demoSeed.ts`): ana tiene bio y publica el taladro; su tienda de campaña está pausada. Nadie tiene foto ni valoraciones. Los casos que editan usan una cuenta nueva, así que no cambian la BD del seed. Sin S3 (en local y en el CI) no se pueden subir fotos: en CP-PER-09 el test simula el almacenamiento. El acceso desde las valoraciones se probará cuando existan (US-08.01 y US-08.02).

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-PER-01 | 1. Se llega al perfil desde la ficha del objeto | Seed cargado | 1. Ir a `/buscar?q=taladro` y abrir el taladro 2. En «Publicado por», pulsar «ana» 3. En «Objetos publicados», pulsar el taladro | En el paso 2 se va a `/usuarios/<id>` con el nombre, la bio, «Todavía sin valoraciones», «Miembro desde …» y el taladro, sin la tienda de campaña (pausada). En el 3 se abre la ficha del taladro | `perfil-publico.spec.ts` · criterio 1 |
| CP-PER-02 | 2. Con otra cuenta no se puede editar | Sesión de bruno | 1. Abrir el perfil de ana desde la ficha del taladro | Se ve el perfil, pero no salen «Editar perfil», «Tu perfil · así lo ven los demás», «Publicar un objeto» ni `ana@rentit.test` | `perfil-publico.spec.ts` · criterio 2 (otra cuenta) |
| CP-PER-03 | 2. Sin sesión el perfil se ve, pero no se edita | Sin sesión iniciada | 1. Abrir el perfil de ana desde la ficha del taladro | Lo mismo que en CP-PER-02 | `perfil-publico.spec.ts` · criterio 2 (sin sesión) |
| CP-PER-04 | 2. La API solo deja editar el propio perfil | — | 1. `PATCH /api/usuarios/me` sin token 2. `PATCH /api/usuarios/<id de ana>` con el token de bruno | 1: `401`. 2: `404` (no hay ninguna ruta para editar a otra persona). La bio de ana no cambia | `perfil-publico.spec.ts` · criterio 2 (API) |
| CP-PER-05 | 3. «Mi perfil» lleva al perfil propio; el correo solo lo ve su dueño | Sesión de ana | 1. Pulsar «Mi perfil» 2. Ir a `/perfil` | En el paso 1 se va a `/usuarios/<id>` con «Tu perfil · así lo ven los demás», «Editar perfil» y `ana@rentit.test` («solo lo ves tú»). En el 2 se llega al mismo perfil | `perfil-publico.spec.ts` · criterio 3 |
| CP-PER-06 | Editar la bio | Cuenta nueva con sesión | 1. «Mi perfil» › «Editar perfil» 2. Escribir una bio 3. Pulsar «Guardar» 4. Recargar la página | El contador cambia (n/500). Se cierra la ventana, sale «Perfil actualizado.» y la bio nueva, que sigue ahí al recargar | `perfil-publico.spec.ts` · editar la bio |
| CP-PER-07 | (Validación) Bio de más de 500 caracteres | Cuenta nueva con sesión | 1. «Editar perfil» 2. Escribir 501 caracteres 3. `PATCH /api/usuarios/me` con 501 caracteres | En el paso 2 el campo se queda en 500 (500/500); si se quita ese límite y se pulsa «Guardar», sale «El campo "bio" no es correcto, revísalo.» y no se envía. En el 3, `400` con ese mensaje y `field: "bio"` | `perfil-publico.spec.ts` · bio de más de 500 |
| CP-PER-08 | (Validación) Foto que no es JPG, PNG o WebP, o de más de 5 MB | Cuenta nueva con sesión | 1. «Editar perfil» 2. Elegir un GIF 3. `POST /api/usuarios/me/foto/subida` con un `size` de 6 MB | En el paso 2 sale «Solo se pueden subir fotos JPG, PNG o WebP.» sin llamar a la API. En el 3, `400` «La foto no puede ocupar más de 5 MB.» | `perfil-publico.spec.ts` · foto no válida |
| CP-PER-09 | Cambiar la foto y la bio | Cuenta nueva con sesión; almacenamiento simulado (sin S3) | 1. «Editar perfil» 2. Elegir un PNG y escribir una bio 3. Pulsar «Guardar» | Se cierra la ventana, sale «Perfil actualizado.» y el perfil muestra la bio nueva y la foto en lugar de la inicial | `perfil-publico.spec.ts` · foto y bio |
| CP-PER-10 | (Error) El usuario no existe | — | 1. Ir a `/usuarios/00000000-0000-4000-8000-000000000000` y a `/usuarios/xyz` 2. Pulsar «Volver al inicio» | En el paso 1 sale «No hemos encontrado este usuario.». En el 2 se vuelve a `/` | `perfil-publico.spec.ts` · usuario que no existe |

### US-05.01 Elegir modo y hora de entrega (#66) · S2-T8 (#283)

Antes de cada ejecución, vuelve a ejecutar `npm run db:seed` en `backend/`: los e2e de aceptar y rechazar solicitudes cambian la BD. Las solicitudes nuevas de esta suite usan fechas aleatorias de 3 a 4 años en el futuro y solo se crean para el «Cortacésped eléctrico» y la «Silla de coche para bebé». El «Carro de la compra plegable» solo se usa para consultar sus modos y comprobar el rechazo de la API; no se confirma ninguna solicitud para ese objeto.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-ENT-01 | 1. Publicar sin modos | Sesión de ana | 1. Rellenar el anuncio 2. No marcar ningún modo 3. Pulsar «Publicar» | Sale «Elige al menos un modo de entrega.» y no se envía ningún `POST` | `modo-entrega.spec.ts` · criterio 1 |
| CP-ENT-02 | 1. Recogida en casa requiere dirección | Sesión de ana | 1. Rellenar el anuncio 2. Marcar solo «Recoger en casa del propietario» 3. Dejar la dirección vacía 4. Publicar | Sale `El campo "dirección" no es correcto, revísalo.` | `modo-entrega.spec.ts` · criterio 1 |
| CP-ENT-03 | 1. Solo punto de recogida | Sesión de ana | 1. Publicar un anuncio único con solo «Punto de recogida» 2. Consultarlo en la API | No aparece el campo «Dirección», se muestra «Solo punto de recogida: no hace falta tu dirección.» y la API devuelve `homeDelivery: false`, `riderDelivery: false`, `pickupPointDelivery: true` | `modo-entrega.spec.ts` · criterio 1 |
| CP-ENT-04 | 1. Editar requiere mantener algún modo | Sesión de ana | 1. Crear un anuncio de punto de recogida 2. Editarlo 3. Desmarcar el modo 4. Guardar | Sale «Elige al menos un modo de entrega.» | `modo-entrega.spec.ts` · criterio 1 |
| CP-ENT-05 | 2. Solo se ofrecen los modos del objeto | Sesión de bruno; «Cortacésped eléctrico» y «Carro de la compra plegable» de ana | 1. Abrir la entrega de cada objeto, sin confirmar solicitudes | El Cortacésped ofrece solo recogida en casa; el Carro solo ofrece punto de recogida | `modo-entrega.spec.ts` · criterio 2 |
| CP-ENT-06 | Validar que se elija un modo | Sesión de bruno; Cortacésped | 1. Elegir fechas 2. Pulsar «Continuar» sin elegir un modo | Sale «Elige un modo de entrega.» | `modo-entrega.spec.ts` · validación |
| CP-ENT-07 | 2. La API valida el modo ofrecido | Sesión de bruno | 1. `POST /api/reservas` con `home` para el Carro 2. Repetir para el Cortacésped | El Carro responde `400` y «Este objeto no ofrece ese modo de entrega.»; el Cortacésped responde `201` | `modo-entrega.spec.ts` · criterio 2 |
| CP-ENT-08 | 3. Rider, hora, dirección, barrio y coste | Sesión de bruno; Silla | 1. Elegir rider y continuar sin completar los campos 2. Elegir la franja 09:00 – 11:00, dirección y Gràcia 3. Continuar y pagar con `4242 4242 4242 4242` en «Confirmar y pagar» | Se ven los tres errores; hay franjas de dos horas; la tarifa es `3`, `5` o `7 €`, el total suma alquiler y entrega y la tarjeta muestra hora, coste y desglose | `modo-entrega.spec.ts` · criterio 3 |
| CP-ENT-09 | 4. La dirección del propietario depende del estado | Sesión de bruno | 1. Solicitar el Cortacésped con fechas únicas 2. Abrir la solicitud pendiente 3. Abrir la Escalera aceptada del seed 4. Consultar el objeto del Cortacésped por API | La pendiente solo muestra el aviso de dirección; la aceptada muestra la dirección de ana; la API del Cortacésped no expone la dirección | `modo-entrega.spec.ts` · criterio 4 |
| CP-ENT-10 | 5. Elegir punto de recogida | Sesión de bruno; Silla | 1. Elegir «Punto de recogida» 2. Continuar sin elegir punto 3. Elegir uno, continuar y pagar con `4242 4242 4242 4242` en «Confirmar y pagar» | Se muestran varios puntos; sin elección sale «Elige un punto de recogida.»; el seleccionado aparece en el resumen y en la tarjeta | `modo-entrega.spec.ts` · criterio 5 |
| CP-ENT-11 | 6. El propietario ve la solicitud rider sin la dirección de entrega | Sesión de ana; Taladro del seed | 1. Abrir la solicitud recibida | Se ven «Entrega por rider», la hora, el coste y el barrio Poblenou; no se ve la dirección de entrega | `modo-entrega.spec.ts` · criterio 6 |
| — | Lo ve el rider (US-10.01) | Sesión del rider | Ver CP-TRA-02 | El rider ve en «Trabajos» el objeto, los barrios de recogida y entrega, la franja y la tarifa, sin direcciones | `trabajos-rider.spec.ts` |

### US-08.01 Valorar un alquiler (#74) · S2-T22 (#297)

Datos del seed: ana tiene una solicitud finalizada y sin valorar de la «Máquina de palomitas» de bruno, y una solicitud pendiente del «Proyector Full HD» de bruno. Los tests que publican una valoración (CP-VAL-06 y CP-VUS-01) cambian la BD; en local, ejecuta `npm run db:seed` en `backend/` antes de repetirlo.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-VAL-01 | 1, 2 y 3. Abrir el formulario, elegir estrellas y cancelar | Sesión de ana; seed cargado | 1. Abrir la tarjeta de la «Máquina de palomitas» en «Enviadas» 2. Pulsar «Valorar» 3. Elegir 4 estrellas 4. Pulsar «Cancelar» | Se muestra «Valorar el alquiler», las 5 puntuaciones y el comentario; queda marcada «4 estrellas: Bien». Se vuelve a `/mis-solicitudes` y la solicitud sigue sin `myRating` | `valorar-alquiler.spec.ts` · criterios 1–3 |
| CP-VAL-02 | 4 y 5. Publicar sin puntuación | Sesión de ana; valoración sin publicar | 1. Abrir la valoración de la palomitas 2. Escribir un comentario 3. Pulsar «Publicar» sin estrellas | No se publica; se muestra «Elige una puntuación de 1 a 5 estrellas.», el grupo tiene `aria-invalid="true"`, el foco queda en la primera estrella y la API sigue sin `myRating` | `valorar-alquiler.spec.ts` · criterios 4–5 |
| CP-VAL-03 | 5. La API valida puntuación y comentario | Solicitud finalizada de ana, sin valorar | 1. Enviar `POST /api/reservas/<id>/valoracion` sin `score` 2. Enviar un comentario de 1001 caracteres | Ambas peticiones responden `400`, con `field: "score"` y `field: "comment"` respectivamente; no se crea `myRating` | `valorar-alquiler.spec.ts` · criterio 5 (API) |
| CP-VAL-04 | 7. Solo las dos personas del alquiler pueden valorar | Sesión de bruno; solicitud finalizada que pidió ana | 1. Abrir la palomitas en «Recibidas» 2. Valorar por la API con el token de dani, que no participa | bruno (propietario) ve «Valorar a ana» (US-08.02); la API responde a dani `403` con «Solo quien ha participado en este alquiler puede valorarlo.» | `valorar-alquiler.spec.ts` · criterio 7 |
| CP-VAL-05 | Solo se puede valorar un alquiler finalizado | Sesión de ana; solicitud pendiente del proyector | 1. Abrir el proyector en «Enviadas» 2. Ir a su ruta de valoración 3. Enviar la valoración por la API | No aparece el enlace «Valorar» y se muestra «Solo se puede valorar un alquiler finalizado.»; la API responde `409` con ese mismo error | `valorar-alquiler.spec.ts` · estado no finalizado |
| CP-VAL-06 | 6 y 8. Publicar y evitar una valoración duplicada | Sesión de ana; solicitud finalizada de la palomitas, sin valorar | 1. Elegir 4 estrellas, escribir un comentario único y publicar 2. Reabrir la ruta y enviar otro `POST` | Se muestra «Valoración publicada.» y la tarjeta muestra «Tu valoración», «4 de 5 estrellas» y el comentario entre «»; `myRating` contiene la puntuación y el comentario. Ya no hay enlace ni botón «Publicar»; el acceso directo avisa «Ya has valorado este alquiler.» y el segundo `POST` responde `409` con ese error. **Cambia la BD** | `valorar-alquiler.spec.ts` · criterios 6 y 8 |

### US-08.02 Valorar un usuario (#75) · S2-T24 (#299)

Datos del seed: los mismos que en US-08.01. bruno es el propietario de la «Máquina de palomitas», alquilada por ana y «Finalizada». CP-VUS-01 publica una valoración y cambia la BD; en local, ejecuta `npm run db:seed` en `backend/` antes de repetirlo.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-VUS-01 | 1 a 7. El propietario valora al inquilino | Sesión de bruno; palomitas «Finalizada» y sin valorar por bruno | 1. «Mis solicitudes» › abrir la palomitas en «Recibidas» › «Valorar a ana» 2. Escribir en «¿Cómo ha dejado el objeto?» y pulsar «Publicar» sin estrellas 3. Elegir 5 estrellas y «Publicar» 4. Entrar como ana y abrir la palomitas en «Enviadas» 5. bruno vuelve a enviar `POST /api/reservas/<id>/valoracion` | 1: se va a `/mis-solicitudes/<id>/valorar` con «Valorar a ana». 2: «Elige una puntuación de 1 a 5 estrellas.» y no se publica. 3: vuelve a `/mis-solicitudes` con «Valoración publicada.»; la tarjeta muestra «Tu valoración» y el comentario entre «», y ya no sale «Valorar a ana». 4: ana ve «Valoración recibida» con «5 de 5 estrellas» y el comentario. 5: `409` «Ya has valorado este alquiler.». **Cambia la BD** | `valorar-alquiler.spec.ts` · US-08.02 |
| CP-VUS-02 | (Error) Nadie de fuera puede valorar | Alquiler finalizado de la palomitas | Ver CP-VAL-04 | `403` «Solo quien ha participado en este alquiler puede valorarlo.» | `valorar-alquiler.spec.ts` · criterio 7 |

### US-05.02 Seguimiento del estado de la entrega (#67) · S2-T16 (#291)

Datos del seed: la «Hidrolimpiadora Kärcher» de ana, alquilada por bruno, va con rider y dani ya asignado; el «Cortacésped eléctrico» de ana, alquilado por bruno, se recoge en el domicilio del propietario; la «Bicicleta de montaña talla M» de bruno, alquilada por ana, se recoge en un punto de recogida. CP-SEG-04 a 08 avanzan esas entregas: van en orden, sin reintentos, y antes de repetirlos hay que volver a ejecutar `npm run db:seed`. El enlace para valorar el alquiler finalizado lo prueban los e2e de US-08.01 y US-08.02 (`valorar-alquiler.spec.ts`).

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-SEG-01 | 6. Solo una lista de estados con fecha y hora | Sesión de bruno | 1. «Mis solicitudes» › Hidrolimpiadora › «Ver entrega» | Se abre `/entregas/<id>` con «Entrega por rider · Franja 09:00–11:00», los pasos Asignada, Recogida, En camino y Entregada, la hora de «Asignada», el código de entrega y ningún mapa | `seguimiento-entrega.spec.ts` · criterio 6 |
| CP-SEG-02 | (Error) Solo la ven las personas de la reserva y su rider | Sesión de vecino1 | 1. Abrir `/entregas/<id>` de la Hidrolimpiadora 2. `GET /api/entregas/<id>` | Sale «No hemos encontrado esta entrega.»; la API responde `403` «Solo las personas de esta reserva y su rider pueden ver la entrega.», y `404` con un id que no existe | `seguimiento-entrega.spec.ts` · otra cuenta |
| CP-SEG-03 | 1. Solo el rider avanza, y en orden | Tokens de dani y bruno | 1. dani pide pasar de «Asignada» a «En camino» 2. bruno intenta avanzarla o marcarla como recibida 3. bruno intenta devolverla | 1: `409` «La entrega no puede pasar a ese estado: los estados van en orden.». 2: `403` y `409` «Con rider, la entrega la marca el rider con tu código.». 3: `409` «Solo puedes marcar «He devuelto el objeto» con el alquiler en curso.». La entrega sigue «Asignada» | `seguimiento-entrega.spec.ts` · API |
| CP-SEG-04 | 1 y 2. El rider avanza y los demás lo ven sin recargar | bruno y ana con el seguimiento abierto; sesión de dani | 1. dani pulsa «Marcar como Recogida» 2. Pulsa «Marcar como En camino» | Cada paso queda como estado actual con su hora, y bruno y ana lo ven en menos de 10 s sin recargar. Solo bruno ve el código | `seguimiento-entrega.spec.ts` · con rider |
| CP-SEG-05 | 3. Marcar «Entregada» exige el código correcto | Entrega «En camino» | 1. dani escribe `123` 2. Un código de 6 cifras incorrecto 3. El código que ve bruno | 1: «Escribe las 6 cifras del código de entrega.». 2: «El código no es correcto. Te quedan 4 intentos.» y sigue «En camino». 3: pasa a «En curso», bruno lo ve sin recargar y deja de ver el código. Repetir el código da `409` | `seguimiento-entrega.spec.ts` · código |
| CP-SEG-06 | 5. Devolver el objeto | Hidrolimpiadora «En curso»; sesión de bruno | 1. «He devuelto el objeto» › «Sí, lo he devuelto» | Sale «Alquiler finalizado.», «Finalizada» con su hora y la tarjeta de «Mis solicitudes» en «Finalizada» | `seguimiento-entrega.spec.ts` · devolución |
| CP-SEG-07 | 4. Sin rider: «Ya tengo el objeto» | Cortacésped (domicilio); sesión de bruno | 1. «Ya tengo el objeto» › «Cancelar» 2. Otra vez › «Sí, ya lo tengo» 3. «He devuelto el objeto» › «Sí, lo he devuelto» | «He devuelto el objeto» no sale antes de tiempo. 1: no cambia nada. 2: pasa a «En curso». 3: «Alquiler finalizado.» | `seguimiento-entrega.spec.ts` · domicilio |
| CP-SEG-08 | 4 y 2. Punto de recogida | Bicicleta; bruno (propietario) con el seguimiento abierto; sesión de ana | 1. ana pulsa «Ya tengo el objeto» › «Sí, ya lo tengo» | bruno no tiene ese botón; pasa a «En curso» y bruno lo ve sin recargar | `seguimiento-entrega.spec.ts` · punto de recogida |
| — | 5. Valorar al finalizar | Alquiler «Finalizada» (la palomitas del seed) | Ver CP-VAL-01 (arrendatario, «Valorar») y CP-VUS-01 (propietario, «Valorar a <usuario>») | Sale el enlace para valorar | `valorar-alquiler.spec.ts` |

### US-11.03 Aceptar o rechazar solicitudes de rider (#305) · S2-T39 (#319)

Datos del seed: `admin@rentit.test` es el admin; carla tiene la solicitud pendiente, dani es rider aceptado y eva está rechazada con el motivo «Zona sin cobertura de reparto por ahora.». carla no se toca, porque `hazte-rider.spec.ts` la necesita pendiente: los casos que aceptan o rechazan crean antes su propio rider con datos únicos (`POST /api/riders`), y CP-ADM-07 crea su propio objeto. Por eso estos e2e se pueden repetir sin volver a cargar el seed.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-ADM-01 | 1. Solo el admin | Sesiones de ana y del admin | 1. ana abre `/admin/solicitudes` 2. `GET /api/admin/riders` con el token de ana y sin token 3. Entrar como admin | ana no ve «Panel» y vuelve al inicio; la API responde `403` y `401`. El admin entra directamente en `/admin`, con «Resumen», «Objetos», «Riders activos» y «Solicitudes» | `admin-riders.spec.ts` · criterio 1 |
| CP-ADM-02 | 2. Pendientes con el cuestionario | Rider nuevo pendiente | 1. «Solicitudes» 2. Desplegar la del rider nuevo | Filtro «Pendientes» marcado; carla (la más antigua) sale antes que el rider nuevo, con su zona, «Bici», la fecha y «Pendiente de revisión». Al desplegar: correo, teléfono, zona, vehículo, días, franjas, cuándo aceptó las condiciones, «Aceptar» y «Rechazar» | `admin-riders.spec.ts` · criterio 2 |
| CP-ADM-03 | 3 y 5. Aceptar | Rider nuevo pendiente | 1. «Aceptar» 2. Filtro «Aceptadas» 3. «Riders activos» | «Has aceptado a <nombre>: ya puede hacer entregas.»; sale de «Pendientes» y en «Aceptadas» pone «Aceptada el … por admin». Su cuenta pasa a `riderStatus: approved` y sale en «Riders activos» con su zona, junto a dani | `admin-riders.spec.ts` · aceptar |
| CP-ADM-04 | 3. Rechazar con motivo | Rider nuevo pendiente | 1. «Rechazar» 2. Escribir el motivo › «Rechazar solicitud» 3. Filtro «Rechazadas» 4. Entrar con esa cuenta | «Has rechazado la solicitud de <nombre>.»; en «Rechazadas», «Motivo: …» y «Rechazada el … por admin». La persona ve «Solicitud rechazada» y su motivo | `admin-riders.spec.ts` · rechazar |
| CP-ADM-05 | 3. El motivo del seed | Sesión de eva | 1. Iniciar sesión | Ve «Solicitud rechazada» y «Motivo: Zona sin cobertura de reparto por ahora.», sin «Trabajos» (cierra CP-RID-12) | `admin-riders.spec.ts` · eva |
| CP-ADM-06 | 4. Ya revisada | Rider nuevo pendiente, desplegado en el panel | 1. Otro admin la acepta por la API 2. Pulsar «Aceptar» en el panel 3. Volver a aceptarla o rechazarla por la API | Sale «Esta solicitud ya se ha revisado.» y desaparece de «Pendientes». La API responde `409` con ese mensaje en los dos casos | `admin-riders.spec.ts` · criterio 4 |
| CP-ADM-07 | 6. Retirar un objeto con motivo | Objeto nuevo de ana (creado por la API) | 1. «Objetos» › buscarlo › «Retirar» 2. «Anuncio falso o engañoso» y detalles › «Retirar anuncio» 3. ana abre «Mis objetos» | ««<objeto>» se ha retirado de Rentit.» y ya no sale en la lista; ana ve «Rentit ha retirado este anuncio. Motivo: Anuncio falso o engañoso. <detalles>» | `admin-riders.spec.ts` · criterio 6 |
| CP-ADM-08 | Sin pendientes | La lista simulada vacía (carla siempre está pendiente en el seed) | 1. «Solicitudes» | «Pendientes · 0» y «No hay solicitudes pendientes.» | `admin-riders.spec.ts` · sin pendientes |

### US-04.05 Cancelar una reserva con penalización (#64) · S2-T30 (#310)

Datos del seed (#308), que solo usa este e2e: la «Silla de coche para bebé» de ana, pagada por bruno, empieza dentro de 4 días (35 % de 8 €); la «Tabla de paddle surf hinchable» de ana, pagada por bruno, dentro de 12 (sin compensación, 30 €); la «Tienda de campaña para 4 personas» de ana ya está cancelada por bruno con el 35 %, y ana tiene pendiente el «Proyector Full HD» de bruno. El tramo del 100 % no está en el seed: CP-CAN-08 crea por la API una reserva pagada de la tabla de paddle para mañana. CP-CAN-05 a 08 cancelan reservas: van en orden, sin reintentos, y antes de repetirlos hay que volver a ejecutar `npm run db:seed` (si una ejecución se quedó a medias, `npx prisma migrate reset --force` en `backend/`: BD limpia, como en el CI). Repetir el seed puede dejar copias canceladas de estas reservas con las mismas fechas, así que el e2e busca cada tarjeta por su reserva.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-CAN-01 | 1. Quién puede cancelar | Sesiones de bruno y ana | 1. bruno abre la silla («Enviadas») y el proyector pendiente («Recibidas») 2. ana abre el proyector («Enviadas») › «Cancelar solicitud» › «Volver» 3. ana abre la tabla de paddle («Recibidas») | bruno tiene «Cancelar reserva» en la silla y, en la pendiente, solo «Rechazar». ana ve «¿Cancelar la solicitud?» sin compensación ni reembolso y «Volver» la deja «Pendiente»; como propietaria puede cancelar la tabla | `cancelar-reserva.spec.ts` · criterio 1 |
| CP-CAN-02 | 2 y 3. La ventana avisa del 35 % | Sesión de bruno | 1. Silla › «Cancelar reserva» 2. «Volver» | «¿Cancelar la reserva?», «Faltan 4 días para el inicio: compensarás a ana con el 35 % del alquiler (2,80 €) por las molestias.» y «Te devolvemos 5,20 €. Recuperas la fianza entera.». Con «Volver» sigue «Pagada» | `cancelar-reserva.spec.ts` · criterios 2 y 3 |
| CP-CAN-03 | (Error) Ya cancelada, finalizada y solo sus dos personas | Tienda cancelada del seed | 1. bruno y ana abren la tienda 2. `POST /api/reservas/<id>/cancelar` de la tienda (bruno), de las palomitas finalizadas (ana), de la silla con vecino1 y del proyector pendiente con bruno | bruno ve «La cancelaste tú el … Compensación a ana por las molestias: 5,60 € (35 %). Te hemos devuelto 10,40 €.» y ana «La canceló bruno el … Recibes 5,60 € (35 %)…», sin botón para cancelar. La API responde `409` «Esta reserva ya no se puede cancelar.» (tienda y palomitas), `403` «Solo el arrendatario o el propietario pueden cancelar esta reserva.» y `409` | `cancelar-reserva.spec.ts` · errores |
| CP-CAN-04 | 5. Aviso al solicitar con menos de 3 días | Sesión de bruno | 1. Cortacésped › fechas de mañana › «Solicitar alquiler» › «Recoger en casa del propietario» › «Continuar» 2. Lo mismo dentro de 20 días | En «Confirmar y pagar» del paso 1 sale «Empieza en menos de 3 días: si cancelas una vez aceptada, compensarás al propietario con el alquiler completo por las molestias.»; en el 2 no sale. No se envía ninguna solicitud | `cancelar-reserva.spec.ts` · criterio 5 |
| CP-CAN-05 | (Error) Falla la cancelación | Sesión de ana; la API simulada responde `502` | 1. Tabla de paddle («Recibidas») › «Cancelar reserva» › confirmar | Sale «No se ha podido cancelar. Inténtalo de nuevo.» y la reserva sigue «Pagada» | `cancelar-reserva.spec.ts` · errores |
| CP-CAN-06 | 4 y 6. Cancela el arrendatario con el 35 % | Sesión de bruno | 1. Silla › «Cancelar reserva» › confirmar 2. `/entregas/<id>` de la silla 3. ana abre «Mis solicitudes» 4. Días ocupados de la silla (`GET /api/objetos/<id>/demanda`) | bruno ve «La cancelaste tú el … Compensación a ana por las molestias: 2,80 € (35 %). Te hemos devuelto 5,20 €.»; el seguimiento dice «Este alquiler se ha cancelado: ya no hay ninguna entrega que hacer.»; ana ve «La canceló bruno el … Recibes 2,80 € (35 %) como compensación por las molestias.». Esos días dejan de estar ocupados | `cancelar-reserva.spec.ts` · arrendatario |
| CP-CAN-07 | 3 y 4. Cancela el propietario sin penalización | Sesión de ana | 1. Tabla de paddle («Recibidas») › «Cancelar reserva» › confirmar 2. bruno abre «Mis solicitudes» | La ventana no habla de compensación: «A bruno se le devuelve todo lo que pagó (30,00 €) y recupera su fianza.». ana ve «La cancelaste tú el …»; bruno, «La canceló ana el … Te hemos devuelto 30,00 €.» | `cancelar-reserva.spec.ts` · propietario sin penalización |
| CP-CAN-08 | 3 y 4. Cancela el propietario con menos de 3 días | Reserva pagada de la tabla de paddle para mañana (creada por la API) | 1. ana › «Recibidas» › «Cancelar reserva» › confirmar 2. bruno abre «Mis solicitudes» | La ventana dice «…la compensación a bruno por las molestias, el 100 % del alquiler (15,00 €), quedará registrada a tu cargo; de momento no se cobra.» y «A bruno se le devuelve todo lo que pagó (15,00 €) y recupera su fianza.». ana ve «… A bruno se le ha devuelto todo (15,00 €). La compensación por las molestias, 15,00 € (100 %), queda registrada a tu cargo; de momento no se cobra.»; bruno, «La canceló ana el … Te hemos devuelto todo lo que pagaste (15,00 €). La compensación por las molestias, 15,00 € (100 %), queda registrada a cargo de ana; de momento no se cobra.» | `cancelar-reserva.spec.ts` · propietario con el 100 % |

### US-10.01 Rider acepta entregas disponibles (#78) · S2-T19 (#294)

Datos del seed para los e2e: dos trabajos disponibles de ana, solicitados por vecino5 y vecino6, pagados, con rider y sin rider asignado: la «Máquina de coser Singer» (Sants → Gràcia, «Lo antes posible», mañana) y la «Barbacoa de carbón portátil» (Les Corts → Poblenou, 17:00-19:00, pasado mañana). Riders aceptados: `dani@rentit.test` y `oscar@rentit.test` (para «dos riders aceptan el mismo»); `carla@rentit.test` sigue pendiente. La «Hidrolimpiadora Kärcher» ya es de dani y sale en su «Mis trabajos». Los casos de la API están en `backend/tests/api/riderJobs.test.ts`.

Los trabajos del seed solo se leen (CP-TRA-02 y CP-TRA-06): ningún caso los acepta. Los casos que aceptan (CP-TRA-03 a 05) crean antes sus propios trabajos por la API: vecino6 solicita la Singer o vecino5 la Barbacoa (al revés que en el seed, para que repetir el seed nunca toque estas reservas), con rider, una fecha libre de dentro de 3 o 4 años y una dirección de entrega única («Carrer de la Prova e2e, <id>»), y ana la acepta, con lo que queda pagada. Por eso estos e2e se pueden repetir sin volver a cargar el seed. Los errores y las listas vacías se simulan interceptando la API (`page.route`).

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-TRA-01 | (Error) Solo los riders aceptados | Sesión de ana (no es rider) | 1. Mirar la cabecera 2. Abrir `/trabajos` 3. `GET /api/trabajos`, `GET /api/trabajos/mios` y `POST /api/trabajos/<id>/aceptar` con el token de ana y sin token | No ve «Trabajos» y `/trabajos` vuelve al inicio. La API responde `403` «Solo los riders aceptados pueden ver los trabajos.» y `401` sin token; con el token de dani, `200` | `trabajos-rider.spec.ts` · no es rider |
| CP-TRA-02 | 1 y 2. Cada trabajo con objeto, inicio, destino, fecha y franja y tarifa | Seed cargado; sesión de dani | 1. Iniciar sesión 2. Mirar «Disponibles» | dani y oscar reciben los dos trabajos del seed. Al entrar, dani llega a `/trabajos` con «Disponibles (n)» elegida; los trabajos van agrupados por día, la Singer antes que la Barbacoa. Singer: «Recogida Sants», «Entrega Gràcia», «Lo antes posible», «Tarifa 5,00 €» y «Aceptar». Barbacoa: «Recogida Les Corts», «Entrega Poblenou», «De 17:00 a 19:00», «Tarifa 7,00 €». Ninguna dirección | `trabajos-rider.spec.ts` · criterios 1 y 2 |
| CP-TRA-03 | 3. Aceptar un trabajo | Trabajo nuevo de la Singer (11:00-13:00, a Gràcia); oscar con la lista abierta; sesión de dani | 1. dani pulsa «Aceptar» en el trabajo 2. «Mis trabajos» 3. oscar recarga la lista | «Has aceptado «Máquina de coser Singer». Lo tienes en Mis trabajos, con las direcciones.»; el trabajo sale de la lista, «Disponibles» baja en 1 y dani sigue en `/trabajos`. En «Mis trabajos»: «Asignada», «Recogida Carrer de Sants, 140, 2º 1ª (Sants)», la dirección de entrega completa con «(Gràcia)», la franja, la tarifa y «Ver seguimiento» a `/entregas/<id>`. oscar ya no lo ve. **Cambia la BD** | `trabajos-rider.spec.ts` · aceptar uno |
| CP-TRA-04 | 3. Cada trabajo por separado, varios seguidos | Dos trabajos nuevos el mismo día: Singer «Lo antes posible» y Barbacoa 09:00-11:00; sesión de dani | 1. «Aceptar» en la Singer 2. «Aceptar» en la Barbacoa 3. «Mis trabajos» | En ese día, la Singer va antes que la Barbacoa. Tras el primero, aviso de la Singer y sigue en la lista con «Aceptar» en la Barbacoa; tras el segundo, aviso de la Barbacoa y «Disponibles» ha bajado en 2. Los dos salen en «Mis trabajos» como «Asignada», con sus direcciones. **Cambia la BD** | `trabajos-rider.spec.ts` · varios seguidos |
| CP-TRA-05 | 4. Dos riders aceptan el mismo | Trabajo nuevo de la Barbacoa; dani y oscar con la lista abierta | 1. oscar pulsa «Aceptar» 2. dani, sin recargar, pulsa «Aceptar» en el mismo 3. dani lo vuelve a pedir por la API | oscar ve «Has aceptado…». dani ve «Barbacoa de carbón portátil: Ya asignado a otro rider.» y el trabajo desaparece de su lista. Es de oscar y no sale en «Mis trabajos» de dani; la API responde a dani `409` «Ya asignado a otro rider.». **Cambia la BD** | `trabajos-rider.spec.ts` · dos riders |
| CP-TRA-06 | (Error) Falla al aceptar | Trabajo de la Singer del seed; la API de aceptar simulada con un error `500` | 1. dani pulsa «Aceptar» | «No se ha podido aceptar el trabajo. Inténtalo de nuevo.» y el trabajo sigue en la lista con «Aceptar» activo | `trabajos-rider.spec.ts` · falla al aceptar |
| CP-TRA-07 | (Error) Falla la carga | La primera carga de `GET /api/trabajos` simulada con un error `500` | 1. dani inicia sesión 2. «Reintentar» | «No se han podido cargar los trabajos.» con «Reintentar»; al pulsarlo se cargan los trabajos | `trabajos-rider.spec.ts` · falla la carga |
| CP-TRA-08 | Sin trabajos | Las dos listas simuladas vacías (en el seed siempre hay trabajos) | 1. dani inicia sesión 2. «Mis trabajos» | «Disponibles (0)» y «No hay trabajos disponibles ahora mismo.»; en «Mis trabajos (0)», «Todavía no has aceptado ningún trabajo.» | `trabajos-rider.spec.ts` · sin trabajos |

### US-09.02 Fotos del estado antes de entregar el objeto (#77) · S3-T24 (#511)

Los casos CP-FEN-01 a CP-FEN-05 crean por la API una reserva nueva del «Cortacésped eléctrico»: bruno la solicita con una fecha aleatoria de dentro de 6 a 7 años y ana la acepta; si recibe `409`, reintentan con otra fecha hasta cinco veces. Los casos que consultan fotos usan solo la reserva del seed que empieza antes entre las reservas `paid`, `in_progress` y `finished` de bruno para el cortacésped. Sin S3, la API responde `503` a las subidas: CP-FEN-03 simula la API de fotos y el bucket, y CP-FEN-05 simula el error de subida; las demás reglas se prueban contra la API real. Así, los tests se pueden repetir sin reseed.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-FEN-01 | 1. La propietaria ve cómo subir las fotos | Reserva nueva aceptada y pagada; sesión de ana | 1. Abrir «Ver entrega» | «Fotos de la entrega», `0 de 5`, la introducción y la pista de formatos; «Subir fotos» y «Confirmar fotos» activos | `fotos-entrega.spec.ts` · entrega nueva |
| CP-FEN-02 | Decisión. Sin confirmar, el arrendatario no puede marcar que tiene el objeto | Reserva nueva aceptada y pagada; sesión de bruno | 1. Abrir «Ver entrega» 2. `POST /api/entregas/<id>/recibida` | No hay bloque de fotos; sale el texto de espera y «Ya tengo el objeto» está desactivado. La API responde `409` «El propietario todavía no ha subido las fotos del estado.» | `fotos-entrega.spec.ts` · espera |
| CP-FEN-03 | 2. Subir, quitar y confirmar de 1 a 5 fotos | Reserva nueva aceptada y pagada; API de fotos y bucket simulados | 1. Subir dos PNG 2. Quitar la primera 3. Elegir cinco PNG más 4. Confirmar | Se muestran las fotos y su hora; las peticiones siguen `subida, foto, subida, foto`. Solo se añaden cuatro más; sale el error de máximo. Tras confirmar una vez, las fotos quedan bloqueadas y aparece la fecha de confirmación | `fotos-entrega.spec.ts` · subida simulada |
| CP-FEN-04 | 3. Sin fotos o con un formato no admitido | Reserva nueva aceptada y pagada; sesión de ana | 1. Confirmar sin fotos 2. Elegir un GIF 3. Probar confirmación, formato y tamaño por API | «Sube al menos una foto.» sin diálogo; el GIF muestra su nombre y no genera una petición de subida. La API devuelve `400` para la confirmación vacía, el GIF y una foto de más de 5 MB | `fotos-entrega.spec.ts` · errores de formato |
| CP-FEN-05 | (Error) Falla la subida | Reserva nueva aceptada y pagada; la subida simulada devuelve `503` | 1. Elegir `mesa.png` 2. Reintentar 3. Quitar el fichero | El error de la API sale en la fila; «Reintentar» provoca una segunda petición y «Quitar mesa.png» deja la lista vacía | `fotos-entrega.spec.ts` · subida fallida |
| CP-FEN-06 | 4. Las fotos confirmadas no se pueden cambiar | Reserva pagada del seed con fotos confirmadas; sesión de ana | 1. Abrir «Ver entrega» 2. Consultar y modificar por API | Se ve «Foto 1», su hora y «Confirmadas el …», sin controles de edición ni contador. `GET` responde `canEdit: false`; subir, borrar y confirmar responden `409` | `fotos-entrega.spec.ts` · propietaria |
| CP-FEN-07 | 5. El arrendatario ve las fotos confirmadas | Reserva pagada del seed con fotos confirmadas; sesión de bruno | 1. Abrir «Ver entrega» 2. Consultar fotos e intentar subir por API | Sale «Confirmadas por ana el …» y «Foto 1», sin controles de edición; «Ya tengo el objeto» está activo y no se pulsa. `GET` responde con fotos y `canEdit: false`; la subida responde `403` | `fotos-entrega.spec.ts` · arrendatario |
| CP-FEN-08 | Permisos. Solo las personas de la reserva pueden consultar las fotos | Reserva del seed de la Hidrolimpiadora con dani asignado y reserva del cortacésped | 1. `GET` de fotos como dani 2. `GET` del cortacésped como vecino1 3. Consultarlo como ana | dani recibe `403` por ser rider; vecino1 recibe `403` por no participar en la entrega; ana recibe `200` | `fotos-entrega.spec.ts` · permisos |

### US-09.01 Abrir una incidencia como propietario (#76) · S3-T25 (#512)

La carpa plegable del seed permite probar el alquiler «En curso» de ana con bruno y el último caso cambia la BD: hay que repetir `npm run db:seed` antes de repetirlo. El alquiler fuera de plazo se crea por API con el cortacésped de ana y una fecha aleatoria dentro de 6 a 7 años. El aviso a bruno se compara de forma relativa con los avisos que ya tenía.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-INC-01 | 1. Solo el propietario puede abrirla en «En curso» | Seed cargado; carpa de ana alquilada por bruno | 1. Consultar la carpa por API 2. Abrir «Recibidas» como ana 3. Abrir «Enviadas» como bruno en otro contexto | Ana la ve «En curso» con «Abrir incidencia»; bruno la ve «En curso» sin botón | `abrir-incidencia.spec.ts` · criterio 1 |
| CP-INC-02 | 2. Valida tipo y descripción | Sesión de ana; carpa sin incidencia | 1. Enviar el formulario vacío 2. Elegir «Retraso en la devolución» y escribir espacios 3. Cancelar 4. Probar las mismas reglas por API | Salen los dos errores con foco y sin diálogo; después solo el error de descripción; cancelar vuelve al botón; la API responde `400` con `field: 'type'` o `'description'` y la incidencia sigue nula | `abrir-incidencia.spec.ts` · criterio 2 |
| CP-INC-03 | Permisos y plazo | Sesión de ana y bruno; alquiler pagado fuera de plazo creado por API | 1. Bruno intenta abrir la carpa 2. Ana intenta abrir el alquiler nuevo con `{}` 3. Consultar «Mis solicitudes» de ana | Bruno recibe `403`; la API de fuera de plazo recibe `409` y no crea nada; el alquiler nuevo tiene `canOpenIncident: false` | `abrir-incidencia.spec.ts` · permisos |
| CP-INC-04 | Error al abrir | Error 500 interceptado solo para el POST de la carpa | 1. Rellenar «Daño» y descripción 2. Confirmar | Sale «No se ha podido abrir la incidencia. Inténtalo de nuevo.» y el botón sigue activo; «Volver» cierra el diálogo y la API sigue con `incident: null` | `abrir-incidencia.spec.ts` · error |
| CP-INC-05 | 3, 4 y 6. Abre, fija la fianza retenida y avisa | Antes guarda los avisos de bruno; sesión de ana | 1. Elegir «Daño» y una descripción única 2. Revisar y confirmar el diálogo 3. Reabrir la tarjeta 4. Consultar API y duplicado 5. Consultar la campana de bruno en otro contexto | Sale «Incidencia abierta · Daño» y «Fianza: Retenida», el botón desaparece, la API tiene `type: 'damage'` y `canOpenIncident: false`, el duplicado recibe `409`; el aviso relativo aparece primero y en la pantalla lleva a «Enviadas» | `abrir-incidencia.spec.ts` · criterios 3, 4 y 6 |
| CP-INC-06 | 5. La incidencia sale en el panel del admin, con sus fotos | — | — | La incidencia se cubre desde el panel del admin y en el detalle aparecen sus fotos. | `resolver-incidencia.spec.ts` · criterios 1 y 2 |

### US-11.04 Resolver una incidencia desde el panel (#450) · S3-T30 (#517)

Datos del seed: la «Máquina de palomitas» fue devuelta ayer y tiene la fianza cobrada y una incidencia abierta con una foto de entrega sin URL. La de la carpa puede aparecer si antes se ejecutó el spec de US-09.01; el último test resuelve las palomitas de verdad con «Dar la fianza al propietario». En local, `npm run db:seed` antes de repetirlo.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-RIN-01 | 1. La lista y los permisos | Admin y cuentas sin permiso; seed cargado | 1. Consultar la lista por API 2. Entrar por `/admin` como admin 3. Abrir «Incidencias» 4. Consultarla como bruno y vecino1 y abrirla como bruno | Las palomitas tienen bruno, ana, `damage` y `open`; abiertas primero y dentro de cada estado de más nueva a más antigua. El menú muestra las abiertas, el subtítulo y las filas salen de la API, con bruno, ana, Daño, fecha y Abierta. Las API de bruno y vecino1 dan `403` y bruno vuelve a `/` | `resolver-incidencia.spec.ts` · criterio 1 |
| CP-RIN-02 | 2. Ver descripción y fotos | Incidencia abierta del seed | 1. Consultar su detalle por API 2. Abrirla en el panel 3. Comprobar radios y volver | Sale Abierta · Daño · fecha, propietario y arrendatario, descripción, foto no disponible con pie de entrega y de devolución (la palomitas tiene las dos desde la US-09.03) y los dos radios; «Volver a Incidencias» vuelve a la lista | `resolver-incidencia.spec.ts` · criterio 2 (real) |
| CP-RIN-03 | 2. Fotos simuladas | Ruta del detalle y del bucket simuladas | 1. Interceptar el detalle con dos URLs 2. Interceptar el bucket con un PNG de 1 px | Aparecen las imágenes de entrega y devolución con sus `src`, pie de devolución con fecha y hora, y desaparecen «Foto no disponible» y «Sin foto de la devolución.» | `resolver-incidencia.spec.ts` · criterio 2 (simulado) |
| CP-RIN-04 | 5. Validar decisión y comentario | Incidencia abierta | 1. Resolver sin datos 2. Elegir propietario y escribir espacios 3. Enviar decisiones y comentarios inválidos por API 4. Consultar como bruno | Sin nada salen los dos alerts y el foco va al primer radio; solo espacios deja el error y el foco en Comentario. Sin decisión, espacios y 1001 caracteres dan `400`; bruno da `403`; la incidencia sigue abierta | `resolver-incidencia.spec.ts` · criterio 5 |
| CP-RIN-05 | (Error) Falla la pasarela | POST interceptado con `502` | 1. Elegir propietario y comentario 2. Confirmar 3. Cancelar | La ventana muestra la decisión y el comentario; el alert del texto de la API sale dentro y «Resolver incidencia» sigue activo. Cancelar devuelve el detalle a Abierta y la API sigue abierta | `resolver-incidencia.spec.ts` · error |
| CP-RIN-06 | 3 y 4. Resolver y avisar | Incidencia abierta del seed; la BD se cambia una vez | 1. Confirmar «Dar la fianza al propietario» con comentario único 2. Consultar panel y API 3. Consultar las dos notificaciones 4. Abrir la campana de ana | Sale «Incidencia resuelta.», estado resuelto, decisión y comentario, desaparece el formulario y la fila queda Resuelta. La API queda resuelta, la reserva cobrada y repetir da `409`; ana y bruno reciben un aviso sin leer con el texto correspondiente | `resolver-incidencia.spec.ts` · criterios 3 y 4 |

### US-05.04 Ofrecer otra entrega si ningún rider la acepta (#306) · S3-T31 (#518)

Los casos no usan las reservas de demo. Cada uno crea por la API cuentas nuevas (`prop_<número>` y `arr_<número>`): el propietario publica un objeto propio con entrega por rider, el arrendatario lo pide para mañana (Europe/Madrid, franja 17:00-19:00, con rider) y el propietario lo acepta, de forma que queda pagada, sin rider y dentro de las 24 h del aviso. Al acabar, el admin retira el objeto y la solicitud se cancela, por lo que los tests se pueden repetir sin `db:seed` (solo hace falta para los riders dani y oscar, el admin y los puntos de recogida). La campana de notificaciones todavía no está en la web (US-06.03): los avisos se comprueban en la API (`GET /notificaciones`).

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-OFE-01 | 1. El propietario ve el aviso en «Recibidas» | Solicitud pagada para mañana con entrega por rider y sin rider; sesión del propietario | 1. Abrir «Mis solicitudes» → «Recibidas» y desplegar la tarjeta | La tarjeta lleva la etiqueta «Sin rider», el aviso «Ningún rider ha aceptado la entrega» y el botón «Ofrecer otra entrega». La línea de tiempo «Estado de la entrega» tiene 4 pasos («Buscando rider» completado, «Sin rider», «Otra entrega», «Elegida») y el paso actual es «Sin rider» | `ofrecer-otra-entrega.spec.ts` · aviso y línea de tiempo |
| CP-OFE-02 | 1. El propietario recibe la notificación | Misma solicitud sin rider | 1. Consultar `GET /notificaciones` del propietario 2. Volver a consultarla 3. Consultarla como arrendatario | La notificación «Ningún rider ha aceptado la entrega de …» aparece en la primera lectura, una sola vez tras la segunda, y el arrendatario no la recibe | `ofrecer-otra-entrega.spec.ts` · notificación una sola vez |
| CP-OFE-03 | 1. El aviso sale a partir de 24 h antes del inicio | Solicitud pagada con rider que empieza dentro de 5 días; sesión del propietario | 1. Desplegar la tarjeta en «Recibidas» 2. Consultar sus notificaciones | La tarjeta sale «Pagada», sin aviso, sin «Ofrecer otra entrega» y sin etiqueta «Sin rider»; no hay notificación | `ofrecer-otra-entrega.spec.ts` · inicio a más de 24 h |
| CP-OFE-04 | 2. Marcar «Recoger en casa del propietario», «Punto de recogida» o los dos | Solicitud sin rider; sesión del propietario | 1. Pulsar «Ofrecer otra entrega» 2. Desmarcar los dos modos 3. Marcar cada combinación | Sale el grupo «Ofrece a … otra forma de entrega» con solo dos casillas (el rider no se ofrece), las dos activas. Se puede marcar solo «Recoger en casa del propietario», solo «Punto de recogida» o los dos | `ofrecer-otra-entrega.spec.ts` · marcar modos |
| CP-OFE-05 | 3. Sin ningún modo no se envía | Solicitud sin rider; sesión del propietario con el formulario abierto y sin ningún modo | 1. Pulsar «Enviar a …» 2. Marcar «Punto de recogida» | Sale «Elige al menos un modo de entrega.» con la casilla `aria-invalid`; el formulario sigue abierto, sin «Esperando a que…», sin ninguna petición a `/otra-entrega/ofrecer` y con `deliveryOffer` nulo. Al marcar un modo, el error desaparece | `ofrecer-otra-entrega.spec.ts` · sin ningún modo |
| CP-OFE-06 | 3. La API rechaza lo mismo | Solicitud sin rider; token del propietario | 1. `POST /reservas/<id>/otra-entrega/ofrecer` con `modes` vacío, `['rider']`, `['home', 'home']` y sin `modes` | Cada petición responde `400` «Elige al menos un modo de entrega.» y la oferta sigue nula | `ofrecer-otra-entrega.spec.ts` · la API rechaza |
| CP-OFE-07 | (Error) Objeto sin dirección | Solicitud sin rider en un objeto al que el propietario ha quitado la dirección (solo punto de recogida) | 1. Pulsar «Ofrecer otra entrega» 2. Enviar 3. Pedir `home` por la API en otra solicitud igual | «Recoger en casa del propietario» sale desactivado y sin marcar, con «Añade tu dirección en "Editar" para ofrecer este modo.»; «Punto de recogida» está activo. Se envía solo ese modo (`['pickup_point']`) y sale «Esperando a que…». La API responde `400` con el mismo aviso para `home` | `ofrecer-otra-entrega.spec.ts` · sin dirección |
| CP-OFE-08 | 4. Enviar con los dos modos | Solicitud sin rider; sesión del propietario | 1. Marcar los dos modos 2. Pulsar «Enviar a <arrendatario>» 3. Recargar «Recibidas» | «Esperando a que <arrendatario> elija la entrega.» con los dos modos ofrecidos; desaparece «Ofrecer otra entrega», la etiqueta pasa a «Esperando elección» y el paso actual es «Otra entrega». Sigue igual tras recargar y la API guarda `['home', 'pickup_point']`. **Cambia la BD** | `ofrecer-otra-entrega.spec.ts` · enviar con los dos modos |
| CP-OFE-09 | 4. Enviar solo «Punto de recogida» | Solicitud sin rider; sesión del propietario | 1. Desmarcar «Recoger en casa del propietario» y marcar «Punto de recogida» 2. Enviar | «Esperando a que…» y solo «Punto de recogida» como modo ofrecido. **Cambia la BD** | `ofrecer-otra-entrega.spec.ts` · enviar solo punto de recogida |
| CP-OFE-10 | 4. La entrega deja de salir en «Trabajos» | Solicitud sin rider, visible en `GET /trabajos` de dani | 1. Comprobar que el trabajo está disponible 2. El propietario envía la oferta 3. Consultar de nuevo los trabajos y probar a aceptarlo como dani | Antes aparece en los trabajos; después ya no, y dani recibe `409` al aceptarlo. **Cambia la BD** | `ofrecer-otra-entrega.spec.ts` · deja de salir en «Trabajos» |
| CP-OFE-11 | 4. El arrendatario recibe los modos ofrecidos | Solicitud sin rider; el arrendatario solo tiene el aviso «Han aceptado tu solicitud» | 1. El propietario envía la oferta con los dos modos 2. Consultar las notificaciones y las reservas del arrendatario | Le llega «<propietario> te ofrece otra entrega para <objeto>» y su solicitud en «Enviadas» lleva `deliveryOffer.modes` = `['home', 'pickup_point']`. **Cambia la BD** | `ofrecer-otra-entrega.spec.ts` · el arrendatario recibe los modos |
| CP-OFE-12 | 5. Si un rider ya la había aceptado, no cambia nada | Solicitud sin rider; sesión del propietario con el formulario abierto | 1. dani acepta el trabajo por la API 2. El propietario pulsa «Enviar a …» 3. Reintentar la oferta por la API | Sale la alerta «Un rider acaba de aceptar la entrega. Ya no hace falta cambiarla.» y no aparece «Esperando a que…». La solicitud sigue con rider (`delivery.mode` = `rider`), sin oferta, y el arrendatario no recibe aviso. La API responde `409` con ese texto. **Cambia la BD** | `ofrecer-otra-entrega.spec.ts` · un rider ya la había aceptado |
| CP-OFE-13 | (Error) Solo el propietario de esa solicitud | Solicitud sin rider; sesiones del arrendatario y de un usuario ajeno | 1. El arrendatario abre «Enviadas» y despliega la tarjeta 2. Ofrecer por la API como arrendatario, como usuario ajeno y sin sesión | El arrendatario no ve «Ofrecer otra entrega» ni el aviso «Ningún rider ha aceptado la entrega». La API responde `403` al arrendatario, `403` al usuario ajeno y `401` sin sesión; la oferta sigue nula | `ofrecer-otra-entrega.spec.ts` · solo el propietario |

### US-05.05 Elegir la otra entrega que ofrece el propietario (#446) · S3-T32 (#519)

Los casos no usan las reservas de demo. Cada uno crea por la API cuentas nuevas (`prop_<número>` y `arr_<número>`): el propietario publica un objeto propio con entrega por rider, el arrendatario lo pide para mañana (Europe/Madrid, franja 17:00-19:00, con rider y tarjeta simulada), el propietario lo acepta (pagada, sin rider, con la tarifa del rider de 5,00 € cobrada) y ofrece otra entrega (US-05.04) con los modos que pida cada caso. Al acabar, el admin retira el objeto y la solicitud se cancela, por lo que los tests se pueden repetir sin `db:seed` (solo hace falta para el admin, el rider dani y los puntos de recogida). La campana de notificaciones todavía no está en la web (US-06.03): los avisos se comprueban en la API (`GET /notificaciones`). El criterio 6 (cancelación automática si no elige antes del inicio) depende de la hora y no se puede probar desde el navegador: lo cubren los tests de la API (`backend/tests/api/deliveryChoice.test.ts`), y CP-ELE-17 lo deja anotado.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-ELE-01 | 1. Ve «Elige otra entrega» en «Enviadas» | Oferta de los dos modos enviada; sesión del arrendatario | 1. Abrir «Mis solicitudes» → «Enviadas» y desplegar la tarjeta | La tarjeta lleva la etiqueta «Elige otra entrega», el texto «Ningún rider ha aceptado tu entrega. <propietario> te ofrece otra forma de recibir el objeto.» y el botón «Elegir otra entrega». La línea de tiempo tiene 4 pasos y el actual es «Otra entrega» | `elegir-otra-entrega.spec.ts` · «Elige otra entrega» en «Enviadas» |
| CP-ELE-02 | 1. Recibe la notificación | Oferta de los dos modos enviada | 1. Consultar `GET /notificaciones` del arrendatario 2. Consultar sus reservas | Está «<propietario> te ofrece otra entrega para <objeto>». La solicitud llega con `canChooseDelivery: true` y `deliveryOffer.modes` = `['home', 'pickup_point']` | `elegir-otra-entrega.spec.ts` · notificación de la oferta |
| CP-ELE-03 | 2. Solo puede elegir entre los modos ofrecidos (los dos) | Oferta de los dos modos; sesión del arrendatario | 1. Pulsar «Elegir otra entrega» | Sale el grupo «Elige cómo recibir…» con solo dos opciones («Recoger en casa del propietario» y «Punto de recogida»), ninguna marcada; no hay opción de rider y la pista «<propietario> te ofrece estas opciones.» avisa de «Te devolvemos los 5,00…» | `elegir-otra-entrega.spec.ts` · los dos modos |
| CP-ELE-04 | 2. Solo ofrece «Punto de recogida» | Oferta solo de punto de recogida; sesión del arrendatario | 1. Abrir el formulario 2. Pedir `mode: 'home'` por la API | Hay una sola opción, «Punto de recogida», ya marcada, y no sale «Recoger en casa del propietario». La API responde `400` y la entrega sigue por `rider` | `elegir-otra-entrega.spec.ts` · solo punto de recogida |
| CP-ELE-05 | 2. Solo ofrece «Recoger en casa del propietario» | Oferta solo de casa; sesión del arrendatario | 1. Abrir el formulario | Hay una sola opción, «Recoger en casa del propietario», ya marcada; no sale «Punto de recogida» ni la lista «Puntos cercanos» | `elegir-otra-entrega.spec.ts` · solo en casa |
| CP-ELE-06 | 3. Sin modo no se envía | Oferta de los dos modos; formulario abierto sin elegir | 1. Pulsar «Confirmar entrega» 2. Elegir un modo | Sale «Elige un modo de entrega.» con la opción `aria-invalid`, sin ninguna petición a `/otra-entrega/elegir` y con la entrega todavía por `rider`. Al elegir un modo, el error desaparece | `elegir-otra-entrega.spec.ts` · sin modo |
| CP-ELE-07 | 3. «Punto de recogida» sin punto | Oferta de los dos modos; formulario abierto | 1. Elegir «Punto de recogida» 2. Pulsar «Confirmar entrega» 3. Elegir un punto | Salen los «Puntos cercanos». Sin punto sale «Elige un punto de recogida.» con el primer punto `aria-invalid`, sin petición y con la entrega todavía por `rider`. Al elegir un punto, el error desaparece | `elegir-otra-entrega.spec.ts` · punto sin elegir |
| CP-ELE-08 | 3. Los puntos solo salen con «Punto de recogida» | Oferta de los dos modos; formulario abierto | 1. Mirar sin elegir 2. Elegir «Punto de recogida» 3. Elegir «Recoger en casa del propietario» | «Puntos cercanos» no sale al principio, sale con «Punto de recogida» y desaparece con «Recoger en casa del propietario» | `elegir-otra-entrega.spec.ts` · puntos solo con ese modo |
| CP-ELE-09 | 4. Confirmar un punto de recogida | Oferta de los dos modos; formulario abierto | 1. Elegir «Punto de recogida» y el primer punto 2. Pulsar «Confirmar entrega» 3. Pulsar «Ver entrega» | Resumen «Entrega confirmada» con «Entrega: Punto de recogida · <punto>» y «Reembolso: Te hemos devuelto 5,00 € de la entrega por rider.»; ya no hay «Elegir otra entrega», etiqueta ni errores. La API guarda `pickup_point`, el punto y `canChooseDelivery: false`. «Ver entrega» abre `/entregas/<id>` con «Entrega de <objeto>» y el modo nuevo, no «Entrega por rider». **Cambia la BD** | `elegir-otra-entrega.spec.ts` · confirmar punto de recogida |
| CP-ELE-10 | 4. Confirmar «Recoger en casa del propietario» | Oferta de los dos modos; formulario abierto | 1. Elegir «Recoger en casa del propietario» 2. Confirmar 3. Recargar «Enviadas» 4. Pulsar «Ver entrega» | El resumen dice «Entrega: Recoger en casa del propietario» con el reembolso; la API guarda `home` y sigue así al recargar. «Ver entrega» muestra ese modo y no «Entrega por rider». **Cambia la BD** | `elegir-otra-entrega.spec.ts` · confirmar en casa |
| CP-ELE-11 | 4. Objeto sin «Punto de recogida» activado | Objeto sin ese modo, con oferta solo de punto de recogida | 1. Abrir el formulario 2. `GET /reservas/<id>/otra-entrega/puntos` 3. Elegir el primer punto y confirmar 4. Recargar | Salen los «Puntos cercanos» (vienen de la oferta, no del objeto) y la API de puntos responde `200`. El resumen dice «Punto de recogida · <punto>» con el reembolso, la API guarda `pickup_point` y el punto, y tras recargar sigue igual. **Cambia la BD** | `elegir-otra-entrega.spec.ts` · objeto sin punto activado |
| CP-ELE-12 | 4. El reembolso se conserva al recargar | Oferta de los dos modos; formulario abierto | 1. Elegir «Recoger en casa del propietario» y confirmar 2. Recargar «Enviadas» | El resumen dice el reembolso exacto («Te hemos devuelto 5,00 € de la entrega por rider.») antes y después de recargar. **Cambia la BD** | `elegir-otra-entrega.spec.ts` · reembolso al recargar |
| CP-ELE-13 | 5. El propietario recibe el modo elegido (punto de recogida) | Oferta de los dos modos; sin avisos «ha elegido» en el propietario | 1. El arrendatario elige un punto y confirma 2. Consultar las notificaciones del propietario 3. El propietario abre «Recibidas» | Llega «<arrendatario> ha elegido el punto de recogida <punto> para <objeto>.». En «Recibidas», «<arrendatario> ha elegido Punto de recogida», sin «Ofrecer otra entrega» ni «Esperando a que…», y el último paso de la línea de tiempo («Elegida») | `elegir-otra-entrega.spec.ts` · aviso al propietario (punto) |
| CP-ELE-14 | 5. El propietario recibe el modo elegido (en casa) | Oferta de los dos modos | 1. El arrendatario elige «Recoger en casa del propietario» y confirma 2. Consultar las notificaciones del propietario 3. El propietario abre «Recibidas» | Llega «<arrendatario> ha elegido recogida en tu domicilio para <objeto>.» y «Recibidas» dice «<arrendatario> ha elegido Recoger en casa del propietario» | `elegir-otra-entrega.spec.ts` · aviso al propietario (en casa) |
| CP-ELE-15 | (Error) Solo el arrendatario de esa solicitud | Oferta de los dos modos; sesiones del propietario y de un usuario ajeno | 1. El propietario abre «Recibidas» 2. `POST /otra-entrega/elegir` como propietario, como usuario ajeno y sin sesión | El propietario ve «Esperando a que…» y ningún «Elegir otra entrega». La API responde `403`, `403` y `401`, y la entrega sigue por `rider` | `elegir-otra-entrega.spec.ts` · solo el arrendatario |
| CP-ELE-16 | 1 y 4. Lo mismo en pantalla ancha | Oferta de los dos modos; ventana de 1440 px (lista y detalle) | 1. Abrir «Mis solicitudes» 2. Desplegar la fila y, en «Solicitud elegida», pulsar «Elegir otra entrega» 3. Elegir «Recoger en casa del propietario» y confirmar | La etiqueta «Elige otra entrega» sale una sola vez (en la fila). El detalle muestra el resumen con el reembolso y la API guarda `home`. **Cambia la BD** | `elegir-otra-entrega.spec.ts` · pantalla ancha |
| CP-ELE-17 | 6. Si no elige antes del inicio, la reserva se cancela sola con devolución completa | Oferta enviada y sin elegir al llegar el inicio | No se prueba en e2e: depende de la hora y no se puede cambiar desde el navegador | Se cancela sola y se le devuelve el alquiler, la tarifa del rider y la fianza, sin penalización. Lo cubren los tests de la API | Solo API · `backend/tests/api/deliveryChoice.test.ts` |

### US-09.03 Fotos del estado al recibir el objeto devuelto (#448) · S3-T27 (#514)

Datos del seed: la «Máquina de palomitas» es de bruno, está alquilada por ana, finalizada y tiene confirmadas las fotos de entrega y devolución; el «Cortacésped eléctrico» es de ana, está alquilado por bruno, pagado y todavía no devuelto. Los tests 1, 2 y la pantalla del 4 simulan la API de las fotos y el bucket; las comprobaciones reales usan la API sin cambiar la devolución.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-FDE-01 | 1, 2 y 3 | Bruno propietario; palomitas finalizada; API y bucket simulados | 1. Abrir `/entregas/<id>` 2. Comprobar los dos bloques 3. Subir dos PNG 4. Quitar la primera 5. Confirmar la restante | Sale «Fotos de la devolución» con `0 de 5`, la fecha límite, «Subir fotos» y «Fotos de la entrega» confirmada al lado. Tras subir son `2 de 5`, luego `1 de 5` al quitar. Las peticiones POST son `subida, foto, subida, foto`; el DELETE se hace aparte. «Confirmar fotos» abre «¿Confirmas esta foto? Después ya no se pueden cambiar» y al confirmar sale «Fotos confirmadas.» y `Confirmadas el …`, sin controles | `fotos-devolucion.spec.ts` · criterios 1, 2 y 3 |
| CP-FDE-02 | (Error) | Bruno propietario; devolución editable y vacía; API y bucket simulados | 1. Pulsar «Confirmar fotos» sin fotos 2. Elegir `vuelta.gif` | Sale «Sube al menos una foto.» sin diálogo. Luego sale ««vuelta.gif»: Solo se pueden subir fotos JPG, PNG o WebP.». Solo hubo peticiones `GET` | `fotos-devolucion.spec.ts` · error |
| CP-FDE-03 | 4 | Palomitas real confirmada | 1. Bruno abre el seguimiento y intenta subir 2. Ana abre otro contexto y consulta la API | Bruno ve «Confirmadas el …», `Foto 1`, hora y ningún control de edición. La subida responde 409 con «Las fotos ya están confirmadas y no se pueden cambiar.». Ana ve «Confirmadas por bruno el …» en devolución y entrega, sin subir; la API devuelve una foto, confirmación y `canEdit: false`. Su subida responde 403 | `fotos-devolucion.spec.ts` · criterio 4 |
| CP-FDE-04 | 5 | Ana; cortacésped no devuelto; pantalla simulada fuera de plazo | 1. Ana pide la subida por API 2. Bruno abre la pantalla simulada a 72 h de `returnedAt` | La API responde 409 «Las fotos de la devolución se suben en las 48 h siguientes a la devolución.». La pantalla muestra «El plazo para subir las fotos terminó el dd/mm/aaaa, hh:mm.» sin «Subir fotos» ni «Confirmar fotos» | `fotos-devolucion.spec.ts` · criterio 5 |
| CP-FDE-05 | 5 | — | Pasan las 48 h desde una devolución real | La API no deja subir. | **Cubierto por** `backend/tests/api/returnPhotos.test.ts` (el seed no tiene ninguna devolución de hace más de 48 h). |

### US-09.05 Marcar que el objeto ha vuelto en buen estado (#460) · S3-T29 (#516)

La trona del seed de ana, alquilada por bruno y devuelta ayer con la fianza cobrada, permite probar los criterios de «Ha vuelto en buen estado». Los casos que no se pueden usan la carpa, las palomitas de bruno y un alquiler pagado nuevo creado por API; el último test cambia la BD y debe repetirse con `npm run db:seed`.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-BUE-01 | 1. Solo el propietario puede marcarlo en plazo | Seed cargado; trona de ana alquilada por bruno | 1. Consultar la trona por API 2. Abrir «Recibidas» como ana 3. Abrir «Enviadas» como bruno en otro contexto | Ana la ve «Finalizada» con `Fianza: Retenida`, «Ha vuelto en buen estado» y «Abrir incidencia»; bruno la ve con la fianza retenida y sin botones | `buen-estado.spec.ts` · criterio 1 |
| CP-BUE-02 | 4. Permisos y casos que no se pueden | Sesiones de ana y bruno; carpa, palomitas y alquiler pagado nuevo | 1. Bruno marca la trona 2. Ana marca la carpa y el alquiler nuevo 3. Bruno marca las palomitas 4. Consultar UUID y texto no UUID 5. Consultar pantallas y volver a consultar la trona | Bruno recibe `403`; los casos inválidos reciben `409` con el texto acordado; los identificadores reciben `404`; la carpa sigue «En curso» sin botón y la trona sigue `collected` con `canMarkGoodCondition: true` | `buen-estado.spec.ts` · criterio 4 y permisos |
| CP-BUE-03 | Error al liberar | Error 502 interceptado solo para el POST de la trona | 1. Abrir la ventana y pulsar «Volver» 2. Volver a abrir y confirmar con la ruta simulada | La ventana muestra las fechas y el texto; «Volver» conserva «Fianza: Retenida»; el alert muestra «No se ha podido liberar la fianza. Inténtalo de nuevo.» y confirmar sigue activo; la API sigue retenida | `buen-estado.spec.ts` · error |
| CP-BUE-04 | 2 y 3. Libera, impide la incidencia y avisa | Antes guarda los avisos de bruno; última ejecución que cambia la BD | 1. Ana confirma en la ventana 2. Reabrir «Mis solicitudes» 3. Consultar API y repetir buen estado e incidencia 4. Consultar la campana de bruno en otro contexto | La tarjeta pasa a `Fianza: Devuelta`, desaparecen los dos botones, la API devuelve `returned`, `canMarkGoodCondition: false` y `canOpenIncident: false`; ambos POST reciben `409`; el aviso relativo y en pantalla contiene el texto acordado | `buen-estado.spec.ts` · criterios 2 y 3 |
| CP-BUE-05 | 4. Pasadas las 48 h no se puede | Alquiler devuelto hace más de 48 h con fianza | 1. Consultar el POST para ese alquiler | Responde `409` con el texto acordado y no cambia la fianza | **Cubierto por** `backend/tests/api/goodCondition.test.ts` porque el seed no tiene ningún alquiler devuelto hace más de 48 h con fianza |

### US-06.01 Enviar un mensaje (#69) · S3-T33 (#520)

Datos de la conversación: el «Taladro percutor Bosch» de ana es el objeto de demo por el que pregunta bruno. El id de su conversación se obtiene abriendo esa conversación por la API como bruno. Los tests usan textos únicos y solo comprueban esos mensajes, así que se pueden repetir sin volver a cargar el seed. Ejecutar el seed sí vuelve a borrar los mensajes de prueba y restaura los tres mensajes de demostración.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-MSG-01 | 1. Abrir desde la ficha | Sesión de bruno o sin sesión; ana en el objeto propio | 1. Bruno abre la ficha del taladro y pulsa «Enviar mensaje a ana» 2. Repetir sin sesión y volver desde el login 3. Ana abre su ficha y abre el objeto propio por API | Bruno llega a `/mensajes/<id>` y ve «ana» y el primer mensaje; sin sesión vuelve a la ficha tras iniciar sesión; ana no tiene botón y el API devuelve `403` con «No puedes enviarte mensajes a ti mismo.» | `enviar-mensaje.spec.ts` · criterio 1 desde la ficha |
| CP-MSG-02 | 1. Abrir desde una solicitud | Bruno tiene una solicitud del taladro | 1. Desplegar la solicitud en «Enviadas» 2. Pulsar «Enviar mensaje a ana» 3. Abrir por API con el id de la reserva como ana y como vecino1 | Abre la misma conversación del demo; ana recibe exactamente `{ id }`; vecino1 recibe `404` «No hemos encontrado esta reserva.» | `enviar-mensaje.spec.ts` · criterio 1 desde una solicitud |
| CP-MSG-03 | 2, 3 y 5. Ver conversación y permisos | Ana consulta sus datos; bruno consulta la misma conversación | 1. Consultar la conversación por API 2. Abrirla como ana y como bruno 3. Comprobar el campo vacío 4. Probarlo también como vecino1 | Ana ve el taladro, bruno como otra persona y los tres mensajes demo en orden con autor, clase, hora y fecha; el campo existe y «Enviar» está desactivado vacío o con espacios; bruno ve «ana» y su primer mensaje como suyo | `enviar-mensaje.spec.ts` · criterios 2, 3 y 5 |
| CP-MSG-04 | 4. Enviar mensajes | Sesión de bruno | 1. Escribir un texto único y pulsar «Enviar» 2. Escribir otro y pulsar Enter 3. Consultar por API como ana 4. Abrir como ana 5. Intentar escribir 1001 caracteres y llamar al API con espacios y 1001 | Ambos textos aparecen una vez en orden y borran el campo; ana los ve como de bruno; el aviso de 1001 desactiva «Enviar» y el API devuelve los JSON completos de error para texto vacío y demasiado largo | `enviar-mensaje.spec.ts` · criterio 4 |
| CP-MSG-05 | 6. Solo participan dos usuarios | Vecino1 y usuario sin sesión | 1. `GET` y `POST` de la conversación como vecino1 2. Consultar un id inexistente 3. Abrir la pantalla como vecino1 y sin sesión | Vecino1 recibe `404` para leer y enviar y no aparece ningún mensaje demo ni campo; la conversación inexistente devuelve el mismo `404`; sin sesión se redirige a `/login` | `enviar-mensaje.spec.ts` · criterio 6 |
| CP-MSG-06 | (Error) Reintentar un envío | Falla simulada del `POST` de mensajes | 1. Bruno escribe un texto único 2. Mantener fallando el POST 3. Desactivar el fallo y pulsar «Reintentar» 4. Consultar por API | El primer intento muestra la alerta, «Sin enviar», conserva el texto y ofrece «Reintentar»; al reintentar muestra hora, vacía el campo y el texto queda guardado exactamente una vez | `enviar-mensaje.spec.ts` · error |

### US-11.01 Bloquear a un usuario desde el panel (#80) · S3-T28 (#515)

Bloquear es destructivo y ningún caso bloquea a un usuario del seed: cada caso que bloquea crea antes por la API una cuenta nueva (`bloqueo_<número>`) con datos únicos y bloquea solo esa, así que los tests se pueden repetir sin `db:seed`. El seed solo tiene un admin y la API no permite crear otro: «no se puede bloquear a otro admin» no se prueba en e2e y lo cubren los tests de API del backend (#486); CP-BLO-06 comprueba el caso de uno mismo, que usa el mismo botón oculto (`canBlock`).

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-BLO-01 | 1. El panel tiene la sección «Usuarios» con la lista y la búsqueda por nombre o correo | Seed cargado; cuenta nueva activa; sesión de admin | 1. Entrar en `/admin` y mirar el menú «Administración» 2. Abrir «Usuarios» 3. Buscar por el nombre de la cuenta 4. Buscar por su correo en mayúsculas 5. Buscar un nombre que no existe 6. Repetir las búsquedas por la API (`busqueda`) | El menú tiene «Resumen», «Usuarios», «Objetos», «Riders activos» y «Solicitudes». La tabla tiene las columnas «Usuario», «Correo electrónico», «Fecha de alta» y «Estado»; la cuenta nueva sale con su correo y «Activo» y nacho sale «Bloqueado». Por nombre y por correo (sin distinguir mayúsculas) sale solo esa cuenta; sin coincidencias sale «No hay usuarios que coincidan con la búsqueda.». La API devuelve solo esa cuenta con cada búsqueda y más usuarios sin filtro | `bloquear-usuario.spec.ts` · sección «Usuarios» y búsqueda |
| CP-BLO-02 | 2. Bloquear con motivo y confirmar | Cuenta nueva activa; sesión de admin en `/admin/usuarios` filtrada por esa cuenta | 1. Pulsar «Bloquear a …» 2. Escribir el motivo 3. Pulsar «Bloquear» en el diálogo «¿Bloquear a …?» 4. Recargar la página y volver a buscar la cuenta | Sale «Usuario bloqueado.», el diálogo se cierra y se sigue en `/admin/usuarios`. La fila pasa a «Bloqueado», sin «Activo» y sin el botón. Tras recargar sigue «Bloqueado»; la API la devuelve con `status: 'blocked'` y `canBlock: false`. **Cambia la BD** (solo la cuenta nueva) | `bloquear-usuario.spec.ts` · bloquear con motivo |
| CP-BLO-03 | 3. El usuario bloqueado pierde sus sesiones y ve que su cuenta está bloqueada | Cuenta nueva con la sesión abierta en su navegador (otro contexto) y un token de API válido; sesión de admin | 1. El admin bloquea la cuenta desde el panel 2. La cuenta consulta `GET /api/usuarios/me/objetos` con su token anterior 3. En su navegador abre `/mis-solicitudes` 4. Vuelve a iniciar sesión con su correo y contraseña 5. Repite el login por la API | Antes de bloquear, la API responde `200`. Después responde `401` y el navegador de la cuenta la lleva a `/login`, sin el enlace «Mi perfil». Al entrar de nuevo sale «Tu cuenta está bloqueada. Contacta con el administrador.», sigue en `/login` y sin «Mi perfil»; el login por la API responde `403`. **Cambia la BD** (solo la cuenta nueva) | `bloquear-usuario.spec.ts` · pierde las sesiones |
| CP-BLO-04 | 4. Su perfil y sus objetos dejan de verse | Cuenta nueva con un objeto publicado («Objeto bloqueo e2e …»); sin sesión | 1. Abrir su perfil, la ficha del objeto y el catálogo con su título 2. El admin bloquea la cuenta por la API 3. Repetir las tres páginas y las consultas por API | Antes de bloquear se ve el perfil con su nombre, la ficha y el objeto en los resultados. Después, el perfil muestra «No hemos encontrado este usuario.» (la API responde `404`); la ficha muestra «No hemos encontrado este objeto» (`404` con ese error); la búsqueda no lista el objeto y `GET /api/objetos?q=` devuelve cero. **Cambia la BD** (solo la cuenta nueva) | `bloquear-usuario.spec.ts` · perfil y objetos |
| CP-BLO-05 | 5. Sin motivo no se bloquea | Cuenta nueva activa; sesión de admin con el diálogo «¿Bloquear a …?» abierto | 1. Pulsar «Bloquear» con el motivo vacío 2. Repetir con solo espacios 3. Pulsar «Cancelar» 4. Enviar `{ reason: '  ' }` a la API | Con ambos sale «Explica el motivo del bloqueo.» con el campo `aria-invalid` y el diálogo sigue abierto, sin «Usuario bloqueado.». Tras cancelar, la fila sigue «Activo» y con su botón. La API responde `400` con el mismo texto, la cuenta sigue `active` y todavía puede iniciar sesión (`200`) | `bloquear-usuario.spec.ts` · sin motivo |
| CP-BLO-06 | 6. Un admin no se puede bloquear a sí mismo ni a otro admin | Cuenta nueva activa; sesión de admin | 1. Buscar la cuenta nueva y ver su botón 2. Buscar `admin@rentit.test` 3. Intentar bloquearse por la API | La cuenta nueva tiene «Bloquear a …»; la fila «admin (tú)» no tiene ningún botón y la API la da con `canBlock: false`. La API responde `403` «No puedes bloquearte a ti mismo.» y el admin sigue `active` y con la sesión abierta. Bloquear a otro admin no se prueba aquí (solo hay un admin): lo cubre la API del backend (#486) | `bloquear-usuario.spec.ts` · un admin no puede bloquearse |

### US-03.05 Ver la foto de quien publica en la ficha de un objeto (#453) · S3-T36 (#523)

Datos: el «Taladro percutor Bosch» del seed pertenece a ana y estos casos son solo de lectura. Nadie tiene foto de perfil en el seed y el entorno local/CI no tiene S3, así que la foto se simula en los tests de presentación.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-FPU-01 | 1. Con foto de perfil | Taladro del seed; `owner.photo` y la imagen simulados | 1. Abrir la ficha del taladro | «Publicado por ana» sale con la foto de ana en un círculo con `border-radius: 50%` y `overflow: hidden`; no aparece la inicial | `foto-en-la-ficha.spec.ts` · criterio 1 |
| CP-FPU-02 | 2. Sin foto de perfil | Taladro del seed con `owner.photo: null` | 1. Abrir la ficha del taladro | En «Publicado por ana», el círculo muestra `A`, tiene `border-radius: 50%` y no contiene ninguna imagen | `foto-en-la-ficha.spec.ts` · criterio 2 |
| CP-FPU-03 | (Error) La foto no carga | Taladro del seed; `owner.photo` simulada y su petición responde `404` | 1. Abrir la ficha del taladro | Sale `A` en el círculo y nunca una imagen rota | `foto-en-la-ficha.spec.ts` · error |
| CP-FPU-04 | 3. Datos públicos del propietario | Seed cargado | 1. Consultar `GET /api/objetos/<id>` | `owner` contiene exactamente `id`, `photo` y `username`; `photo` es `null` o texto; el JSON no incluye `email` ni `@rentit.test` | `foto-en-la-ficha.spec.ts` · criterio 3 |
| CP-FPU-05 | 4. Enlace al perfil público | Seed cargado | 1. Abrir la ficha 2. Pulsar «ana» | Se navega a `/usuarios/<owner.id>` y aparece el `h1` «ana» | `foto-en-la-ficha.spec.ts` · criterio 4 |

### US-06.04 Correo cuando mi solicitud se acepta, se entrega o se devuelve (#447) · S3-T35 (#522)

En local, en los tests y en el CI no hay `RESEND_API_KEY`: no se envía nada y solo sale una línea en el log con el tipo de correo y el usuario, nunca la dirección. Con clave tampoco se envía a dominios reservados como `@rentit.test`: sale `(no enviado: dominio reservado)` en el log. Para ver un correo de verdad hace falta una clave de prueba de Resend y una cuenta cuyo correo sea el de la cuenta de Resend, tal como se indica en el ADR 0007.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-COR-01 | 1. Al aceptar una solicitud, llega al arrendatario | Seed cargado; sesión de ana; bruno tiene pendiente «Taladro percutor Bosch» | 1. Iniciar sesión como `ana@rentit.test` / `Rentit2026` 2. Aceptar por `POST /api/reservas/<id>/aceptar` la solicitud pendiente de bruno del Taladro | La solicitud queda aceptada y pagada. En el correo recibido por bruno, el destinatario es bruno, el asunto es exactamente «Han aceptado tu solicitud de Taladro percutor Bosch», aparece «Hola, bruno.», «Objeto: Taladro percutor Bosch», «Fechas:» con las fechas reales de la solicitud en el formato «del <día inicial> al <día final> de <mes> de <año>» (sin fijar unas fechas distintas a las de la reserva) y el botón «Ver solicitud». En local sale exactamente `Correo «accepted» para bruno (no enviado: falta RESEND_API_KEY)` | Manual (no tiene pantalla). API: `backend/tests/api/reservationEmails.test.ts` y `backend/tests/services/emailService.test.ts` |
| CP-COR-02 | 2. «Ya tengo el objeto» avisa al propietario | Seed cargado; sesión de bruno; su reserva pagada del «Cortacésped eléctrico» está en domicilio | 1. Iniciar sesión como `bruno@rentit.test` / `Rentit2026` 2. Ejecutar `POST /api/entregas/<id>/recibida` | La entrega pasa a «En curso». En el correo recibido por ana, el destinatario es ana, el asunto es exactamente «bruno ya tiene tu Cortacésped eléctrico», aparece «Hola, ana.», «Objeto: Cortacésped eléctrico», «Fechas:» con las fechas reales de la solicitud en el formato indicado (sin fijar unas fechas distintas a las de la reserva) y el botón «Ver solicitud». En local sale exactamente `Correo «received» para ana (no enviado: falta RESEND_API_KEY)` | Manual (no tiene pantalla). API: `backend/tests/api/reservationEmails.test.ts` y `backend/tests/services/emailService.test.ts` |
| CP-COR-03 | 2. La entrega por rider avisa al propietario | Seed cargado; sesión de bruno para ver el código y sesión de dani como rider asignado de la «Hidrolimpiadora Kärcher» | 1. Iniciar sesión como bruno y ejecutar `GET /api/entregas/<id>` 2. Copiar el código de entrega 3. Iniciar sesión como `dani@rentit.test` / `Rentit2026` 4. Ejecutar `POST /api/entregas/<id>/estado` con `{"status":"picked_up"}` 5. Repetir con `{"status":"on_the_way"}` 6. Repetir con `{"status":"delivered","code":"<código>"}` | La entrega queda «Entregada» y la reserva pasa a «En curso». En el correo recibido por ana, el destinatario es ana, el asunto es exactamente «bruno ya tiene tu Hidrolimpiadora Kärcher», aparece «Hola, ana.», «Objeto: Hidrolimpiadora Kärcher», «Fechas:» con las fechas reales de la solicitud en el formato indicado (sin fijar unas fechas distintas a las de la reserva) y el botón «Ver solicitud». En local sale exactamente `Correo «received» para ana (no enviado: falta RESEND_API_KEY)` | Manual (no tiene pantalla). API: `backend/tests/api/reservationEmails.test.ts` y `backend/tests/services/emailService.test.ts` |
| CP-COR-04 | 3. «He devuelto el objeto» avisa al propietario | Seed cargado; sesión de bruno; su reserva del «Cortacésped eléctrico» ya está «En curso» | 1. Iniciar sesión como `bruno@rentit.test` / `Rentit2026` 2. Ejecutar `POST /api/entregas/<id>/devuelta` | La reserva pasa a «Finalizada». En el correo recibido por ana, el destinatario es ana, el asunto es exactamente «bruno ha devuelto tu Cortacésped eléctrico», aparece «Hola, ana.», «Objeto: Cortacésped eléctrico», «Fechas:» con las fechas reales de la solicitud en el formato indicado (sin fijar unas fechas distintas a las de la reserva) y el botón «Ver solicitud». En local sale exactamente `Correo «returned» para ana (no enviado: falta RESEND_API_KEY)` | Manual (no tiene pantalla). API: `backend/tests/api/reservationEmails.test.ts` y `backend/tests/services/emailService.test.ts` |
| CP-COR-05 | 4. «Ver solicitud» vuelve a la solicitud | Sin sesión o con la sesión del destinatario; el enlace pertenece a una solicitud real del seed | 1. Pulsar «Ver solicitud» en el correo 2. Sin sesión, iniciar sesión cuando se redirija 3. Volver a la URL exacta generada por el correo | Para una solicitud de bruno: el enlace es `{APP_URL}/mis-solicitudes?pestana=enviadas&solicitud=<id>`. Para una solicitud de ana como propietaria: es `{APP_URL}/mis-solicitudes?pestana=recibidas&solicitud=<id>`. Si hace falta iniciar sesión, se pasa por `/login` y se vuelve a esa URL. La página abre esa solicitud: **Pendiente de US-06.03** (ya está en develop; en esta rama todavía no) | Manual (no tiene pantalla). API: `backend/tests/api/reservationEmails.test.ts` y `backend/tests/services/emailService.test.ts` |
| CP-COR-06 | 5. Si falla el correo, la acción termina igual | Backend con clave solo en esa sesión: `RESEND_API_KEY=re_invalida`; cuenta nueva con dominio no reservado | 1. Registrar por API la cuenta `cor4992` con el correo `cor06-4992@rentit-pruebas.es` y la contraseña `Rentit2026` 2. Con esa cuenta, pedir por `POST /api/reservas` el Taladro a ana para un día dentro de 6 a 7 años, entrega en domicilio y `confirmationTokenId: 'ctoken_simulado'`; si da `409`, cambiar las fechas 3. Iniciar sesión como ana y aceptar por `POST /api/reservas/<id>/aceptar` | La solicitud queda aceptada y pagada aunque falle el correo. En el correo fallido, el destinatario sería `cor06-4992@rentit-pruebas.es`, el asunto sería «Han aceptado tu solicitud de Taladro percutor Bosch», aparecerían «Hola, cor4992.», «Objeto: Taladro percutor Bosch», «Fechas:» con las fechas reales de la nueva solicitud en el formato indicado y el botón «Ver solicitud». En el log sale exactamente `No se ha podido enviar el correo «accepted»: Resend no ha enviado el correo: API key is invalid`. El aviso en la campana es **Pendiente de US-06.03** (ya está en develop; en esta rama todavía no) | Manual (no tiene pantalla). API: `backend/tests/api/reservationEmails.test.ts` y `backend/tests/services/emailService.test.ts`; dominios reservados: `backend/tests/services/mailGateway.test.ts` |

### US-06.02 Consultar mensajes (#70) · S3-T34 (#521)

Datos de la conversación: la demo es el «Taladro percutor Bosch» de ana, por el que pregunta bruno, con tres mensajes del más antiguo al más reciente. vecino2 no tiene ninguna conversación. Cada comparación de pantalla se hace con la respuesta de `GET /api/conversaciones` obtenida justo antes para esa persona. CP-CNV-05 escribe en la BD con textos únicos y se ejecuta aparte sin reintentos, así que se puede repetir.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-CNV-01 | 1. Abrir la lista desde la cabecera | Bruno con sesión o sin sesión | 1. Pulsar «Mensajes» como bruno 2. Sin sesión entrar en `/mensajes` y iniciar sesión como bruno | `/mensajes` muestra «Mensajes», el enlace tiene `aria-current="page"` y exactamente una fila con el taladro; el invitado vuelve a `/mensajes` tras iniciar sesión | `consultar-mensajes.spec.ts` · criterio 1 |
| CP-CNV-02 | 2. La otra persona y el objeto aparecen según quien mira | Sesiones de bruno y ana | 1. Consultar las listas por API como bruno y ana 2. Comparar bruno y ana en pantallas separadas | Ana y bruno reciben la misma conversación con ids iguales, pero `otherUser` cambia a ana o bruno; ambas listas muestran el taladro y las filas coinciden con la API en orden y contenido | `consultar-mensajes.spec.ts` · criterio 2 |
| CP-CNV-03 | 3 y 4. Abrir mensajes en orden antiguo-reciente | Sesión de bruno | 1. Consultar el detalle de la conversación demo 2. Abrir su fila desde «Mensajes» 3. Pulsar «Volver a Mensajes» | Los tres mensajes de demo están exactamente en orden de API y las fechas no van hacia atrás; la página muestra `h1` «ana», el mismo texto en el mismo orden y vuelve a `/mensajes` | `consultar-mensajes.spec.ts` · criterios 3 y 4 |
| CP-CNV-04 | 5. Solo se ven las conversaciones propias | Sesión de vecino2 | 1. Consultar por API su lista y la conversación demo 2. Abrir «Mensajes» y el detalle demo | La lista es `[]`, el detalle ajeno da `404` con «No hemos encontrado esta conversación.» y la pantalla muestra el texto vacío, cero filas, el título de no encontrada, ningún mensaje ni campo y el enlace de vuelta | `consultar-mensajes.spec.ts` · criterio 5 |
| CP-CNV-05 | 2, 4 y 5. Cambios nuevos mantienen el orden y los permisos | Vecino3, ana y bruno en contextos separados | 1. Vecino3 abre el taladro y escribe un texto único 2. Comparar listas de ana, vecino3 y bruno 3. Ana abre y recarga tras la respuesta de bruno 4. Bruno abre otra conversación en otro contexto | La nueva conversación queda primera para ana y única para vecino3; bruno no la tiene. La respuesta nueva hace que la demo quede primera para ana con su último mensaje; ana abre esa demo y ve la respuesta; bruno no ve la nueva y ve `Tú: <respuesta>` en la demo. CP-CNV-05 cambia la BD y tiene `retries: 0` | `consultar-mensajes.spec.ts` · cambia la BD |

### US-02.06 Guardar un objeto en favoritos (#55) · S3-T51 (#606)

Datos: bruno tiene en el seed tres favoritos de ana (la «Escalera de aluminio de 3 peldaños», el «Cortacésped eléctrico» y la «Tienda de campaña para 4 personas», pausada). Los tests guardan y quitan el «Taladro percutor Bosch» de ana como vecino2, que no tiene favoritos, y antes de cada test lo dejan sin guardar por la API: el spec se puede repetir sin volver a cargar el seed.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-FAV-01 | 1 y 2. Guardar y quitar desde la tarjeta | Sesión de vecino2; el taladro sin guardar | 1. Buscar «taladro» 2. Pulsar «Guardar en favoritos» en su tarjeta 3. Recargar 4. Pulsar «Quitar de favoritos» | El corazón se rellena al momento y la API lo devuelve en `GET /api/usuarios/me/favoritos/ids`; sigue relleno al recargar; al quitarlo vuelve a «Guardar en favoritos» y desaparece de la lista | `guardar-favorito.spec.ts` · criterios 1 y 2, tarjeta |
| CP-FAV-02 | 1 y 2. Guardar desde la ficha | Sesión de vecino2 | 1. Abrir la ficha del taladro 2. Pulsar el corazón junto al título 3. Volver a «Buscar» | Se rellena y queda guardado; en la tarjeta de «Buscar» también sale relleno | `guardar-favorito.spec.ts` · criterios 1 y 2, ficha |
| CP-FAV-03 | 1. Sin corazón en lo propio | Sesión de ana | 1. Buscar «taladro» 2. Abrir su ficha | Ni la tarjeta ni la ficha de su propio objeto tienen corazón | `guardar-favorito.spec.ts` · criterio 1, objetos propios |
| CP-FAV-04 | 3. Sin sesión | Sin sesión | 1. Abrir la ficha del taladro 2. Pulsar «Guardar en favoritos» 3. Iniciar sesión como vecino2 | Lleva a `/login`; al iniciar sesión vuelve a la ficha con el corazón relleno y el objeto guardado, sin volver a pulsar | `guardar-favorito.spec.ts` · criterio 3 |
| CP-FAV-05 | 4. Privados | Bruno con sus favoritos del seed | 1. `GET /api/usuarios/me/favoritos/ids` como bruno y como vecino2 2. `GET /api/objetos/<id>` de la escalera 3. La lista sin sesión | Bruno ve la escalera y vecino2 no; la ficha no dice nada de favoritos; sin sesión, `401` | `guardar-favorito.spec.ts` · criterio 4 |
| CP-FAV-06 | (Supuesto) Riders | Sesión de dani (rider aceptado) | 1. Abrir la ficha del taladro 2. `PUT /api/objetos/<id>/favorito` con su token | No sale el corazón; la API responde `403` «Las cuentas de rider no pueden guardar favoritos.» | `guardar-favorito.spec.ts` · rider |
| CP-FAV-07 | (Error) Falla al guardar | Sesión de vecino2; guardar y quitar fallan (simulado) | 1. Abrir la ficha del taladro 2. Pulsar «Guardar en favoritos» | Avisa «No se ha podido guardar. Inténtalo de nuevo.» y el corazón vuelve a estar vacío; el objeto no queda guardado | `guardar-favorito.spec.ts` · error |

### US-10.02 Ver las entregas que ya he hecho (#79) · S3-T52 (#612)

Datos: en el seed, dani (rider aceptado) tiene seis entregas hechas (`DEMO_RIDER_DELIVERIES`), con fechas relativas al día del seed y entregadas a las 10:00 UTC del día de inicio; oscar es rider aceptado sin ninguna; carla es rider pendiente y ana no es rider. Otros specs pueden terminar más entregas de dani o asignarle trabajos, así que los tests buscan las seis del seed en orden dentro de la lista y comparan el resto con `GET /api/trabajos/hechos`. El reloj de la página se fija para que «Hoy» no cambie a medianoche. Ningún test cambia datos (el error se simula): el spec se puede repetir sin volver a cargar el seed.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-HEC-01 | 1 y 2. «Hechas» con su número y las entregas en orden | Sesión de dani; seed cargado | 1. Pulsar «Trabajos» en la cabecera 2. Pulsar «Hechas» | Va a `/trabajos/hechas`. La pestaña dice «Hechas (n)», con n igual al número de entregas de la API (6 con el seed recién cargado). Las seis del seed salen en su orden, y todas de la más reciente a la más antigua, cada una en la lista de su día de entrega. Cada una muestra el objeto, la insignia «Entregada», «Recogida» y «Entrega» con los barrios, «{franja} · Entregada a las HH:MM» en hora de España y «Tarifa X €». La API no devuelve direcciones | `entregas-hechas.spec.ts` · criterios 1 y 2 |
| CP-HEC-02 | Flujo, paso 3. Ver el seguimiento | Sesión de dani | 1. En «Hechas», pulsar «Ver seguimiento» en la más reciente | Abre `/entregas/<id>` con «Entrega de {objeto}» y el paso «Entregada» hecho | `entregas-hechas.spec.ts` · ver seguimiento |
| CP-HEC-03 | 3. «Mis trabajos» sin las entregadas | Sesión de dani | 1. Pulsar «Trabajos» en la cabecera 2. Pulsar «Mis trabajos» 3. Pulsar «Hechas» | Ninguna entrega de «Hechas» sale en «Mis trabajos» ni en `GET /api/trabajos/mios`; las que le quedan sí salen, y las hechas sí salen en «Hechas»; las dos pestañas llevan el número de la API. Con el seed recién cargado dani no tiene trabajos pendientes: el caso con pendientes lo cubre `backend/tests/api/riderDoneJobs.test.ts` | `entregas-hechas.spec.ts` · criterio 3 |
| CP-HEC-04 | 4. Sin entregas | Sesión de oscar | 1. Pulsar «Trabajos» en la cabecera 2. Pulsar «Hechas» | «Hechas (0)» y «Todavía no has hecho ninguna entrega.»; la API devuelve `{ "jobs": [] }` | `entregas-hechas.spec.ts` · criterio 4 |
| CP-HEC-05 | (Error) Falla la carga | Sesión de dani; `GET /api/trabajos/hechos` responde 500 (simulado) | 1. Abrir `/trabajos/hechas` 2. Pulsar «Reintentar» cuando la API vuelva a responder | Avisa «No hemos podido cargar tus entregas. Inténtalo de nuevo más tarde.» sin lista; al reintentar sale la lista con su número | `entregas-hechas.spec.ts` · error |
| CP-HEC-06 | (Error) Solo riders aceptados | Sesiones de ana (no rider) y carla (pendiente); sin sesión | 1. Mirar la cabecera 2. Abrir `/trabajos/hechas` 3. `GET /api/trabajos/hechos` con su token y sin token | No tienen «Trabajos» en la cabecera y vuelven al inicio; la API responde `403` «Solo los riders aceptados pueden ver los trabajos.» y, sin sesión, `401` con su error | `entregas-hechas.spec.ts` · solo riders aceptados |

### US-02.05 Elegir en qué franjas acepto entregas por rider (#54) · S3-T63 (#638)

Datos: sesión de ana. Los objetos de prueba se publican **pausados y en Sarrià**, con un título único, para no cambiar los recuentos de los e2e de buscar, filtrar y distancia; los de editar se crean por la API. El criterio 4 usa el taladro del seed (de ana, con «Entrega por rider»), que existe desde antes de la historia y ningún e2e cambia su entrega; el test solo lo lee. El spec se puede repetir sin volver a cargar el seed.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-FRA-01 | 1. Salen las seis franjas marcadas | Sesión de ana | 1. «Publicar un objeto» 2. Marcar «Entrega por rider» 3. Desmarcar 13:00-15:00, quitar el rider y volver a marcarlo | Antes de marcar el rider no está «Franjas en que puedes entregar»; al marcarlo salen sus seis casillas, todas marcadas. Al quitar el rider se esconden y al volver salen como estaban (sin 13:00-15:00) | `franjas-rider.spec.ts` · criterio 1 |
| CP-FRA-02 | 2. Publicar sin franjas | Sesión de ana | 1. Rellenar el anuncio con rider y dirección 2. Desmarcar las seis franjas 3. Pulsar «Publicar» | Sale «Elige al menos una franja de entrega.» en las franjas, el foco va a 09:00-11:00, la URL sigue en `/objetos/nuevo` y no se envía ningún `POST` | `franjas-rider.spec.ts` · criterio 2 |
| CP-FRA-03 | 3. La ficha muestra las franjas al publicar | Sesión de ana | 1. Rellenar el anuncio con rider 2. Dejar 19:00-21:00, 09:00-11:00 y 17:00-19:00 3. Publicar | Va a la ficha, que dice «Entrega por rider: de 09:00 a 11:00 y de 17:00 a 21:00»; la API devuelve `riderSlots` ordenadas: `["09:00-11:00", "17:00-19:00", "19:00-21:00"]` | `franjas-rider.spec.ts` · criterio 3 |
| CP-FRA-04 | 3. La ficha muestra las franjas al editar | Sesión de ana; objeto suyo con 09:00-11:00, 17:00-19:00 y 19:00-21:00 | 1. «Mis objetos» → «Editar» 2. Marcar 11:00-13:00 3. «Guardar» 4. Abrir la ficha | La ventana enseña el rider marcado y las tres franjas guardadas. Al guardar se cierra, la API devuelve las cuatro y la ficha dice «Entrega por rider: de 09:00 a 13:00 y de 17:00 a 21:00» | `franjas-rider.spec.ts` · criterio 3 |
| CP-FRA-05 | 2. Guardar sin franjas | Sesión de ana; objeto suyo con 15:00-17:00 | 1. «Mis objetos» → «Editar» 2. Desmarcar la franja 3. «Guardar» | Sale «Elige al menos una franja de entrega.», la ventana sigue abierta, no se envía ningún `PATCH` y la API sigue devolviendo `["15:00-17:00"]` | `franjas-rider.spec.ts` · criterio 2 |
| CP-FRA-06 | 4. Los objetos de antes aceptan todas | Sesión de ana; seed cargado | 1. Abrir la ficha del taladro 2. «Mis objetos» → «Editar» en el taladro 3. «Cancelar» | La API devuelve las seis franjas, la ficha dice «Entrega por rider: de 09:00 a 21:00» y la ventana de editar sale con las seis marcadas | `franjas-rider.spec.ts` · criterio 4 |

### US-11.02 Ver los alquileres y el dinero movido en el Resumen (#81) · S3-T66 (#644)

Solo lectura y con la sesión de `admin@rentit.test`, que al iniciar sesión entra directo en `/admin` («Resumen»). Otros specs crean y cambian reservas, así que las cifras se comparan con `GET /api/admin/resumen` en el momento del test y no con números fijos. Que la API cuente bien contra la BD (pagadas, en curso y finalizadas; sin canceladas ni pendientes; solo el precio del alquiler, sin tarifa del rider ni fianza; admin bloqueado `401`) lo cubren los tests de API del backend (`adminSummary.test.ts`, #636). Los casos de error y de cero se simulan, porque el seed siempre tiene alquileres.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-RES-01 | 1 y 2. Las tres cifras, que cuadran con las reservas | Seed cargado; sesión de admin | 1. Iniciar sesión como admin 2. Mirar las tarjetas del Resumen 3. Consultar `GET /api/admin/resumen` | «Alquileres» con la pista «Desde el inicio», «Alquileres en curso» con «Ahora mismo» y «Volumen alquilado» con «Sin entregas ni fianzas». Los números son los de la API (el volumen en euros: con el seed recién cargado, `11`, `1` y `176,00 €`), ninguna tarjeta se queda cargando y, con el seed, ninguna sale a cero | `cifras-resumen.spec.ts` · CP-RES-01 |
| CP-RES-02 | 1. Junto a las de siempre | Sesión de admin en `/admin` | 1. Leer las etiquetas de las tarjetas en orden 2. Buscar enlaces con cada etiqueta nueva | Orden: «Objetos publicados», «Riders activos», «Solicitudes pendientes», «Alquileres», «Alquileres en curso», «Volumen alquilado». Las tres nuevas no son enlaces (no tienen sección propia); «Objetos publicados» sí | `cifras-resumen.spec.ts` · CP-RES-02 |
| CP-RES-03 | 3. Se ven bien en el móvil | Pantalla de 390 × 844; sesión de admin | 1. Abrir el Resumen 2. Desplazar hasta cada tarjeta nueva | Cada tarjeta se ve entera y su número cabe dentro; van una debajo de otra con el mismo ancho y la página no se desplaza en horizontal | `cifras-resumen.spec.ts` · CP-RES-03 |
| CP-RES-04 | (Error) Falla la carga | `GET /api/admin/resumen` responde `500` (simulado); sesión de admin | 1. Abrir el Resumen | Las tres tarjetas muestran «—» con «No se han podido contar» (las dos primeras) y «No se ha podido calcular» (el volumen). «Objetos publicados» sigue mostrando su número y el menú «Administración» sigue ahí: no se cierra la sesión | `cifras-resumen.spec.ts` · CP-RES-04 |
| CP-RES-05 | (Error) Solo el admin | Sesión de ana | 1. Mirar la cabecera 2. Abrir `/admin` 3. Consultar `GET /api/admin/resumen` con su token y sin token | No tiene el enlace «Panel» y `/admin` la devuelve al inicio. La API responde `403` «Solo un admin puede ver el resumen del panel.» y, sin sesión, `401` | `cifras-resumen.spec.ts` · CP-RES-05 |
| CP-RES-06 | (Error) Sin alquileres | La API devuelve `{ rentals: 0, rentalsInProgress: 0, rentalVolume: "0.00" }` (simulado); sesión de admin | 1. Abrir el Resumen | Las tres tarjetas muestran `0`, `0` y `0,00 €` con sus pistas de siempre | `cifras-resumen.spec.ts` · CP-RES-06 |
| CP-RES-07 | 3. En el escritorio, tres columnas | Pantalla de 1280 × 800; sesión de admin | 1. Abrir el Resumen 2. Mirar dónde queda cada tarjeta nueva | «Alquileres» empieza debajo de «Objetos publicados» y alineada con ella; «Alquileres en curso» y «Volumen alquilado» van en su misma fila, a su derecha | `cifras-resumen.spec.ts` · CP-RES-07 |

### US-03.08 Filtrar los objetos por distancia a un barrio (#589) · S3-T70 (#654)

En «Buscar» (`/buscar`), sin sesión. Otros specs publican objetos en Sants, Gràcia y Poblenou, así que lo que sale se compara con `GET /api/objetos` en el momento del test. Del seed: Sants tiene objetos, Les Corts está a 2,2 km y Gràcia a 4,5 km; El Raval no tiene ninguno a 3 km o menos.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-DIS-01 | 1. Barrio en lista y Distancia | Seed cargado | 1. Abrir `/buscar` 2. Mirar el panel de filtros | «Barrio» es una lista que empieza en «Todos» y tiene Sants, Les Corts, Gràcia y El Raval. «Distancia» tiene «Solo este barrio» (elegida), «Hasta 1 km», «Hasta 3 km» y «Hasta 5 km» | `filtrar-distancia.spec.ts` · CP-DIS-01 |
| CP-DIS-02 | 2. Solo lo de dentro, del más cercano al más lejano | Seed cargado | 1. Elegir Sants y «Hasta 3 km» 2. «Aplicar filtros» 3. Cambiar a «Hasta 5 km» y aplicar | La URL lleva `neighborhood=Sants&maxDistanceKm=3`. Salen los objetos de la API, en su orden y con su total: todos a 3 km o menos, de menos a más, con Les Corts y sin Gràcia. Con 5 km entra Gràcia, detrás de Les Corts | `filtrar-distancia.spec.ts` · CP-DIS-02 |
| CP-DIS-03 | 3. Cada tarjeta dice a cuántos km está | Sants y «Hasta 3 km» aplicados | 1. Leer cada tarjeta 2. Cambiar a «Solo este barrio» y aplicar | Cada tarjeta dice «{barrio} · a {X} km» con la distancia de la API, o «Sants · en este barrio» si es del mismo barrio (p. ej. «Les Corts · a 2,2 km»). Con «Solo este barrio» solo salen los de Sants y ninguna tarjeta lleva distancia | `filtrar-distancia.spec.ts` · CP-DIS-03 |
| CP-DIS-04 | 4. (Error) Distancia sin barrio | «Barrio» en «Todos» | 1. Elegir «Hasta 3 km» 2. «Aplicar filtros» 3. Elegir Sants y aplicar | Sale «Elige un barrio para filtrar por distancia.» en el panel, «Barrio» queda marcado como no válido, la URL no cambia y no se busca nada con distancia. Al elegir Sants se aplica y el error desaparece | `filtrar-distancia.spec.ts` · CP-DIS-04 |
| CP-DIS-05 | (Error) Sin resultados | Seed cargado | 1. Precio máximo 0.01, El Raval y «Hasta 3 km» 2. «Aplicar filtros» | La API da 0 y sale el aviso de siempre: «No hay objetos que cumplan estos filtros.», sin tarjetas | `filtrar-distancia.spec.ts` · CP-DIS-05 |
| CP-DIS-06 | (Al terminar) Limpiar quita la distancia | Sants y «Hasta 1 km» aplicados | 1. Mirar los filtros activos 2. Pulsar «Limpiar filtros» del panel | El filtro activo dice «Sants · hasta 1 km». Al limpiar, la URL ya no lleva barrio ni distancia, no queda ningún filtro activo, «Barrio» vuelve a «Todos» y «Distancia» a «Solo este barrio» | `filtrar-distancia.spec.ts` · CP-DIS-06 |
| CP-DIS-07 | (Móvil) Se lee entera | Pantalla de 390 × 844 | 1. Abrir «Filtros» 2. Elegir Sants y «Hasta 3 km» y aplicar 3. Ir a una tarjeta de Les Corts | El botón dice «Filtros (1)», la tarjeta se ve con «Les Corts · a 2,2 km» sin cortar y la página no se desplaza en horizontal | `filtrar-distancia.spec.ts` · CP-DIS-07 |
| CP-DIS-08 | 1 y 3. El filtro en la URL | Seed cargado | 1. Abrir `/buscar?neighborhood=Sants&maxDistanceKm=3` | El panel ya tiene «Sants» y «Hasta 3 km», el filtro activo dice «Sants · hasta 3 km» y salen los objetos de la API en su orden, con la distancia en la tarjeta | `filtrar-distancia.spec.ts` · CP-DIS-08 |

### US-02.07 Ver mis objetos favoritos (#588) · S3-T77 (#664)

Del seed: bruno tiene tres favoritos de ana (la «Escalera de aluminio de 3 peldaños», el «Cortacésped eléctrico» y la «Tienda de campaña para 4 personas», pausada); con él solo se lee. vecino4 no usa favoritos en ningún otro e2e: antes de cada test se le vacían, y lo que se guarda o se publica se deshace al acabar.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-MFA-01 | 1. Desde «Mi perfil», del último guardado al primero | Sesión de bruno | 1. Pulsar «Mi perfil» 2. Pulsar «Mis favoritos» | Lleva a `/favoritos` con el título «Mis favoritos». Las tarjetas son las de `GET /api/usuarios/me/favoritos`, en su orden (de `savedAt` más reciente a más antiguo), con la escalera y la tienda | `mis-favoritos.spec.ts` · CP-MFA-01 |
| CP-MFA-02 | 2. Abrir la ficha | Sesión de bruno, en `/favoritos` | 1. Pulsar la escalera | Se abre `/objetos/<id>` con el título de la escalera | `mis-favoritos.spec.ts` · CP-MFA-02 |
| CP-MFA-03 | 3. Quitar el corazón | vecino4 con la escalera guardada | 1. Abrir `/favoritos` 2. Pulsar «Quitar de favoritos» en la escalera | La tarjeta desaparece sin recargar la página, se anuncia «Se ha quitado «…» de tus favoritos.» y la API ya no la devuelve | `mis-favoritos.spec.ts` · CP-MFA-03 |
| CP-MFA-04 | 4. (Error) Sin favoritos | vecino4 sin favoritos | 1. Abrir `/favoritos` | «Todavía no tienes favoritos. Pulsa el corazón de un objeto para guardarlo aquí.», sin tarjetas y con «Buscar objetos» a `/buscar` | `mis-favoritos.spec.ts` · CP-MFA-04 |
| CP-MFA-05 | 4. Pausados y retirados | ana publica un objeto, vecino4 lo guarda y el admin lo retira; bruno con la tienda pausada | 1. Abrir `/favoritos` como vecino4 2. Abrir `/favoritos` como bruno | El retirado no sale (ni en la API ni en la lista: a vecino4 le sale el aviso). La tienda sale con «Pausado» y «Ahora no se puede alquilar.», sin enlace a la ficha | `mis-favoritos.spec.ts` · CP-MFA-05 |
| CP-MFA-06 | (Error) Sin sesión | Sin sesión | 1. Abrir `/favoritos` 2. `GET /api/usuarios/me/favoritos` sin token | Lleva al login y la API responde `401` | `mis-favoritos.spec.ts` · CP-MFA-06 |

### US-07.02 Ver el historial de mis pagos (#73) · S3-T85 (#685)

Con bruno solo se lee. En el seed tiene varios pagos cobrados y la «Tienda de campaña para 4 personas» cancelada con penalización. Lo esperado sale de `GET /api/usuarios/me/pagos` en cada ejecución, no de cifras fijas.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-PAG-01 | 1. «Mis pagos», del más reciente al más antiguo | Sesión de bruno | 1. «Mi perfil» 2. «Mis pagos» | Lleva a `/mis-pagos`, con los pagos de la API en su orden (`paidAt` descendente) | `mis-pagos.spec.ts` · CP-PAG-01 |
| CP-PAG-02 | 2. Datos de cada pago | Sesión de bruno | 1. Abrir «Mis pagos» | Cada tarjeta dice el objeto, el estado, las fechas, la fecha del pago, «Alquiler», «Entrega», «Total» y la fianza con su estado | `mis-pagos.spec.ts` · CP-PAG-02 |
| CP-PAG-03 | 3. Canceladas | Sesión de bruno | 1. Abrir «Mis pagos» | La tienda cancelada dice «Penalización» y «Reembolso»; las demás no | `mis-pagos.spec.ts` · CP-PAG-03 |
| CP-PAG-04 | Flujo: abrir la solicitud | Sesión de bruno | 1. Pulsar la tarjeta de la tienda | `/mis-solicitudes?pestana=enviadas&solicitud=<id>` con esa solicitud abierta en «Enviadas» | `mis-pagos.spec.ts` · CP-PAG-04 |
| CP-PAG-05 | 4. (Error) Sin pagos | Cuenta recién registrada | 1. «Mi perfil» → «Mis pagos» | «Todavía no has hecho ningún pago.», sin tarjetas y con «Buscar objetos» a `/buscar` | `mis-pagos.spec.ts` · CP-PAG-05 |
| CP-PAG-06 | (Error) Sin sesión y fallo de carga | Sin sesión; después, bruno con la API simulada en `500` | 1. `GET /api/usuarios/me/pagos` sin token 2. Abrir `/mis-pagos` 3. Entrar, abrir con el fallo y «Reintentar» | `401` y lleva al login. Con el fallo, «No hemos podido cargar tus pagos. Inténtalo de nuevo más tarde.»; al reintentar salen los pagos | `mis-pagos.spec.ts` · CP-PAG-06 |

### US-05.03 Dejar el objeto en el armario del punto de recogida (#68) · S3-T71 (#656)

Datos: la «Nevera portátil de 24 litros» de ana, pagada por bruno a 5 días (3 días a 6 €), en el punto de recogida «Mercat de Sant Antoni» y con las fotos de la entrega confirmadas. Es el único alquiler del seed en ese punto, así que sus 4 taquillas empiezan libres, y no la usa ningún otro e2e. Sin S3 no se pueden subir fotos por la API, así que no se puede crear otra reserva con las fotos confirmadas. Por eso:
- De CP-ARM-01 a CP-ARM-07 no dejan nada dentro: cada uno empieza soltando por la API la taquilla que hubiera, y se pueden repetir sin volver a cargar el seed. Los errores sin fotos y en domicilio usan reservas nuevas de dentro de 6 a 7 años.
- CP-ARM-04 (sin taquillas libres) se simula: llenar las 4 taquillas pediría 4 reservas con fotos en el mismo punto.
- CP-ARM-08 a CP-ARM-10 dejan la nevera dentro y la cancelan. Van al final y sin reintentos, porque gastan la nevera: antes de repetir el fichero, `npm run db:seed`. CP-ARM-09 y CP-ARM-10 la dejan dentro por la API si hace falta, así que se pueden lanzar solos. CP-ARM-09 simula la respuesta de «Ya tengo el objeto», porque de verdad dejaría la nevera en curso y ya no se podría cancelar; el backend lo cubren sus tests de API (#646).

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-ARM-01 | 1 y 2. Pedir una taquilla desde «Ver entrega» | Sesión de ana; la nevera sin taquilla | 1. «Mis solicitudes» › «Recibidas» › nevera › «Ver entrega» 2. Pulsar «Dejar en el armario» 3. Recargar 4. Pedirla otra vez con `POST /api/entregas/<id>/taquilla` | Sale el bloque «Armario del punto de recogida» con «Dejar en el armario» activo. Al pulsarlo: «Deja Nevera portátil de 24 litros en la taquilla 1 de Mercat de Sant Antoni.» (la libre de número más bajo), la dirección del punto y «Te la guardamos hasta las HH:MM. Si no la usas, se libera sola.», con la hora de `expiresAt` en hora de España, 2 horas después de `assignedAt`. La entrega sigue `pending` y la reserva `paid`. Al recargar y al pedirla otra vez sale la misma taquilla | `dejar-armario.spec.ts` · criterios 1 y 2 |
| CP-ARM-02 | Al terminar. bruno no ve una taquilla solo pedida | ana tiene la taquilla pedida (por la API) | 1. bruno abre la entrega 2. `GET /api/entregas/<id>` como bruno | Ni bloque del armario, ni la palabra «taquilla», ni el paso «En el armario»; sigue teniendo «Ya tengo el objeto». La API le devuelve `locker: null` | `dejar-armario.spec.ts` · bruno no la ve |
| CP-ARM-03 | Soltar la taquilla | Sesión de ana con la taquilla pedida | 1. Pulsar «Ya no lo dejaré en el armario» 2. `DELETE /api/entregas/<id>/taquilla` otra vez | «Hemos liberado la taquilla n.», vuelve «Dejar en el armario» y la API devuelve `locker: null`. La segunda vez, `409` «Ya no tienes ninguna taquilla guardada: han pasado 2 horas. Pide otra.» | `dejar-armario.spec.ts` · soltarla |
| CP-ARM-04 | 4. Sin taquillas libres | Sesión de ana; `POST /api/entregas/<id>/taquilla` responde `409` (simulado) | 1. Pulsar «Dejar en el armario» | Sale «No quedan taquillas libres en Mercat de Sant Antoni. Inténtalo más tarde.», unido al botón con `aria-describedby`. El botón sigue activo, no aparece ninguna taquilla ni el paso «En el armario» y la entrega sigue `pending` | `dejar-armario.spec.ts` · criterio 4 (simulado) |
| CP-ARM-05 | (Error) Sin fotos y fuera del punto de recogida | Dos reservas pagadas nuevas de vecino1 a ana (por la API): la nevera en el Mercat de Sant Antoni, sin fotos, y el «Cortacésped eléctrico» en domicilio | 1. ana abre la de la nevera 2. `POST …/taquilla` de las dos 3. ana abre la del cortacésped | En la nevera, «Dejar en el armario» está desactivado con «Primero sube las fotos del estado del objeto.», y la API responde `409` con ese texto. El cortacésped no tiene bloque del armario y la API responde `409` «El armario solo está en las entregas en un punto de recogida.» | `dejar-armario.spec.ts` · errores |
| CP-ARM-06 | (Error) Solo el propietario | La nevera sin taquilla | 1. `POST …/taquilla` como bruno y como vecino1 2. bruno abre la entrega | bruno recibe `403` «Solo el propietario puede dejar el objeto en el armario.» y vecino1, `403`. No se asigna nada, y bruno no ve el bloque ni «Dejar en el armario» | `dejar-armario.spec.ts` · solo el propietario |
| CP-ARM-07 | Móvil | ana con una pantalla de 390 × 844 | 1. Abrir la entrega 2. «Dejar en el armario» 3. «Ya lo he dejado» › «Cancelar» 4. «Ya no lo dejaré en el armario» | En ningún paso hay scroll horizontal; los botones y la ventana de confirmación se ven enteros | `dejar-armario.spec.ts` · móvil |
| CP-ARM-08 | 3 y Al terminar. Dejarlo y avisar a bruno | Sesión de ana; bruno con la entrega abierta en otra sesión | 1. «Dejar en el armario» › «Ya lo he dejado» › «Cancelar» 2. «Ya lo he dejado» › «Sí, ya lo he dejado» 3. bruno mira su entrega sin recargar y abre el aviso desde la campana 4. `POST` y `DELETE …/taquilla` como ana | La ventana pregunta «¿Has dejado el objeto en la taquilla n? No se puede deshacer» y dice que bruno recibirá un aviso; con «Cancelar» no se deja nada. Al confirmar: «Listo. Hemos avisado a bruno para que lo recoja.» y el paso «En el armario · taquilla n» con fecha y hora; los botones del armario desaparecen y la entrega sigue `pending` con la reserva `paid`. bruno ve el mismo paso en menos de 10 s sin recargar y tiene un aviso nuevo sin leer, «Nevera portátil de 24 litros ya está en el armario de Mercat de Sant Antoni» (ana no lo recibe), que lleva a `/entregas/<id>`, donde ve «Recógela en: Mercat de Sant Antoni, Carrer del Comte d'Urgell, 1» y «Ya tengo el objeto». La API responde `409` «El objeto ya está en el armario.» al pedirla y «El objeto ya está en el armario: ya no se puede cambiar.» al soltarla | `dejar-armario.spec.ts` · criterio 3 (cambia la BD) |
| CP-ARM-09 | «Ya tengo el objeto» con el objeto dentro | La nevera dentro (CP-ARM-08 o por la API); la respuesta de `POST …/recibida` se simula | 1. bruno › «Ya tengo el objeto» › «Sí, ya lo tengo» | Se llama a `POST /api/entregas/<id>/recibida`; sale «Alquiler: En curso», el paso actual es «En curso» y desaparecen el paso «En el armario» y el botón | `dejar-armario.spec.ts` · «Ya tengo el objeto» (simulado) |
| CP-ARM-10 | Cancelar con el objeto dentro y sacarlo | La nevera dentro (CP-ARM-08 o por la API) | 1. bruno › «Enviadas» › nevera › «Cancelar reserva» › confirmar 2. bruno abre la entrega 3. ana › «Recibidas» › nevera › «Ver entrega» 4. «Ya lo he recogido» › «Sí, ya lo he recogido» 5. ana vuelve a «Recibidas» | La ventana aplica la penalización de US-04.05 (a 5 días, el 35 % de 18 €: 6,30 €). bruno ve «La cancelaste tú el …», y su entrega, «Este alquiler se ha cancelado: ya no hay ninguna entrega que hacer.» sin taquilla (`locker: null`). La tarjeta de ana está «Cancelada», con `lockerToCollect: true` y «Ver entrega»; la entrega muestra «Recoger del armario» con «Nevera portátil de 24 litros sigue en la taquilla n de Mercat de Sant Antoni.» y la dirección. La ventana pregunta «¿Has recogido el objeto de la taquilla n? No se puede deshacer»; al confirmar sale «Listo. La taquilla n ya está libre.», el bloque desaparece, la API devuelve `locker: null` y `lockerToCollect: false`, y la tarjeta ya no lleva «Ver entrega» | `dejar-armario.spec.ts` · cancelar (cambia la BD) |

### US-05.06 Elegir la hora de entrega solo entre las franjas del propietario (#587) · S3-T86 (#689)

Del seed se usa el «Altavoz Bluetooth JBL» de bruno, que solo se entrega por rider de 17:00 a 21:00, con ana y en fechas lejanas. CP-HOR-06 publica un objeto propio y lo retira al acabar.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-HOR-01 | 1. Solo las franjas del propietario | Sesión de ana; altavoz, otro día | 1. Elegir fecha 2. «Solicitar alquiler» 3. «Entrega por rider» | «Hora de entrega» ofrece solo 17:00 – 19:00 y 19:00 – 21:00, sin «Lo antes posible» | `franjas-solicitud.spec.ts` · CP-HOR-01 |
| CP-HOR-02 | 2. «Lo antes posible» solo con la franja en curso | Sesión de ana; altavoz, hoy | 1. Los mismos pasos empezando hoy | «Lo antes posible» sale solo entre las 17:00 y las 21:00 (hora de España), y las franjas son las de la API. Sin franjas, el aviso | `franjas-solicitud.spec.ts` · CP-HOR-02 |
| CP-HOR-03 | 3. (Error) Sin franjas ese día | La API responde sin franjas (simulado: las horas ya empezadas las prueba `ownerRiderSlots.test.ts`) | 1. «Entrega por rider» 2. Elegir punto de recogida | «El propietario no entrega por rider a ninguna hora que quede libre ese día. Elige otra forma de entrega o cambia las fechas.», sin campo de hora y «Continuar» desactivado; con otro modo se puede seguir | `franjas-solicitud.spec.ts` · CP-HOR-03 |
| CP-HOR-04 | 4. (Error) La API rechaza la franja | Token de ana | 1. `POST /api/reservas` del altavoz con 09:00-11:00 | `400` «Esa hora de entrega no está disponible.» en `slot` | `franjas-solicitud.spec.ts` · CP-HOR-04 |
| CP-HOR-05 | Flujo y «Al terminar» | Sesión de ana | 1. Elegir 17:00 – 19:00, dirección y barrio 2. «Continuar» 3. Pagar con `4242 4242 4242 4242` | «Confirmar y pagar» dice «Entrega por rider · 17:00 – 19:00» y la solicitud se envía | `franjas-solicitud.spec.ts` · CP-HOR-05 |
| CP-HOR-06 | (Error) La franja deja de valer | Objeto propio de bruno con 17:00-19:00 | 1. ana llega a «Confirmar y pagar» 2. bruno cambia a 19:00-21:00 3. ana confirma 4. «Cambiar la entrega» | «Esa hora de entrega no está disponible.»; vuelve al paso «Entrega» con el error en «Hora de entrega», la dirección guardada y solo 19:00 – 21:00 | `franjas-solicitud.spec.ts` · CP-HOR-06 |

### US-05.08 Devolver el objeto en el armario del punto de recogida (#592) · S3-T83 (#683)

Del seed se usa la «Hamaca de playa plegable» de bruno, en curso con ana y con entrega en el Mercat de la Barceloneta. Es el único alquiler del seed en ese punto, así que sus 4 taquillas están libres, y ningún otro e2e la usa. Los casos van en orden y el último finaliza el alquiler: para repetirlos hay que volver a ejecutar `db:seed`. Si no, el spec lo dice al empezar.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-DEV-01 | 1. Ve «Devolver en el armario» | Sesión de ana, hamaca «En curso» | 1. «Mis solicitudes» → «Enviadas» → hamaca → «Ver entrega» | En «Armario del punto de recogida»: «Devuelve el objeto en una taquilla del punto de recogida y bruno lo recogerá cuando quiera.» y el botón «Devolver en el armario» activo | `devolver-armario.spec.ts` · CP-DEV-01 |
| CP-DEV-02 | (Error) Solo el arrendatario | Sesión de bruno | 1. Abrir la entrega de la hamaca 2. `POST /api/entregas/:id/taquilla` como bruno | No ve «Devolver en el armario» y la API responde `403` «Solo el arrendatario puede devolver el objeto en el armario.» | `devolver-armario.spec.ts` · CP-DEV-02 |
| CP-DEV-03 | 2. Se asigna una taquilla libre | Sesión de ana | 1. «Devolver en el armario» 2. «Ya no lo dejaré en el armario» | «Deja Hamaca de playa plegable en la taquilla N de Mercat de la Barceloneta.» (N de 1 a 4) y «Te la guardamos hasta las HH:MM.». Al soltarla, «Hemos liberado la taquilla N.» y vuelve el botón | `devolver-armario.spec.ts` · CP-DEV-03 |
| CP-DEV-04 | (Error) Sin taquillas libres | Sesión de ana; la API responde `409` (simulada: el seed solo tiene este alquiler en el punto; el 409 real lo prueba `lockerReturn.test.ts`) | 1. «Devolver en el armario» | «No quedan taquillas libres en Mercat de la Barceloneta. Inténtalo más tarde.», sin taquilla asignada y con el botón | `devolver-armario.spec.ts` · CP-DEV-04 |
| CP-DEV-05 | 3. «Devuelto en el armario» y aviso | Sesión de ana | 1. «Devolver en el armario» 2. «Ya lo he dejado» 3. «Sí, ya lo he dejado» | La ventana dice que bruno recibirá un aviso y que el alquiler seguirá «En curso». Después: «Listo. Hemos avisado a bruno para que lo recoja.», el paso actual «Devuelto en el armario · esperando a bruno» y «Taquilla N de Mercat de la Barceloneta, …». bruno tiene la notificación «ana ha dejado Hamaca de playa plegable en el armario de Mercat de la Barceloneta» | `devolver-armario.spec.ts` · CP-DEV-05 |
| CP-DEV-06 | Al terminar: el propietario lo recoge | Sesión de bruno, hamaca en la taquilla | 1. Abrir la entrega 2. «Ya lo he recogido» 3. «Sí, ya lo he recogido» | «Hamaca de playa plegable está en la taquilla N de Mercat de la Barceloneta.» y el paso «Devuelto en el armario · taquilla N». Después: «Listo. El alquiler ha finalizado y la taquilla N ya está libre.», «Finalizada (hecho)» y la reserva `finished` | `devolver-armario.spec.ts` · CP-DEV-06 |

### US-10.04 Ver cuánto he ganado por semana y por mes (#595) · S3-T87 (#698)

Datos: para entregar con rider hacen falta las fotos del estado (US-09.02), que sin S3 (local y CI) no se pueden subir. Por eso las sumas se comprueban con las entregas hechas de dani (seis en el seed, 32 €; otros specs pueden terminar más), calculando lo esperado desde `GET /api/trabajos/hechos`. El caso a cero usa un rider nuevo con un trabajo aceptado sin entregar, sobre un objeto propio que el admin retira al acabar. No se cambia nada del seed y el spec se puede repetir sin volver a cargarlo. Los límites de la semana (lunes), del mes (día 1) y la hora de Madrid los cubren los tests del backend (#605).

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-GAN-01 | 1, 2 y 3. Las cifras suman la tarifa de las entregas terminadas | Sesión de dani; seed cargado | 1. Consultar `GET /api/trabajos/hechos` y `GET /api/trabajos/ganancias` 2. Pulsar «Trabajos» en la cabecera 3. Pulsar «Hechas» | La API da la suma de las tarifas y el número de entregas de la semana (de lunes a domingo), del mes, del total y de cada mes, según el día de la entrega en Madrid. Arriba de la lista salen «Esta semana», «Este mes» y «Total» con esos euros y entregas, y «Por meses» con «Mes», «Entregas» y «Ganado» | `ganancias.spec.ts` · suman la tarifa |
| CP-GAN-02 | (Error) Sin entregas. 3. Solo cuentan las terminadas | Rider nuevo con un trabajo aceptado sin entregar | 1. Consultar `GET /api/trabajos/ganancias` 2. Abrir «Trabajos» → «Hechas» | Las tres cifras salen a 0 € y «0 entregas», `byMonth` es `[]`, no hay «Por meses» ni tabla y abajo sale «Todavía no has hecho ninguna entrega.» | `ganancias.spec.ts` · sin entregas terminadas |
| CP-GAN-03 | 2. «Por meses», del más reciente al más antiguo | Sesión de dani; `GET /api/trabajos/ganancias` simulado con tres meses de dos años | 1. Abrir «Trabajos» → «Hechas» | Cada cifra muestra sus euros y entregas («1 entrega» en singular) y la tabla tiene una fila por mes en el orden de la respuesta, como «Diciembre de 2026», con sus entregas y lo ganado | `ganancias.spec.ts` · cada mes |
| CP-GAN-04 | (Error) Falla la carga | Sesión de dani; `GET /api/trabajos/ganancias` responde 500 (simulado) | 1. Abrir «Trabajos» → «Hechas» | Avisa «No hemos podido cargar tus ganancias.» sin cifras, y la lista de entregas hechas se sigue viendo | `ganancias.spec.ts` · error |
| CP-GAN-05 | (Error) Solo riders aceptados | Sesión de ana (no rider); sin sesión | 1. `GET /api/trabajos/ganancias` con su token y sin token | `403` «Solo los riders aceptados pueden ver los trabajos.» y, sin sesión, `401` con su error | `ganancias.spec.ts` · rider aceptado |

### US-11.07 Ver los alquileres por semana en un gráfico (#596) · S3-T88 (#699)

<!-- Generado con asistencia de IA (Claude) – pendiente de revisar por Kai. -->

Datos: el gráfico cuenta los alquileres de toda la BD, así que ningún test espera cifras fijas: la web se compara con `GET /api/admin/resumen/semanas` y los cambios se miden como diferencia antes/después. El criterio 2 usa dos cuentas nuevas y un objeto propio con título único; al acabar cancela sus reservas y retira el objeto. «Sin alquileres», el fallo de la API y las cifras fijas del criterio 3 se simulan. El spec se puede repetir sin volver a cargar el seed.

| ID | Criterio | Precondición | Pasos | Resultado esperado | Test e2e |
|---|---|---|---|---|---|
| CP-GRA-01 | 1. Las últimas 8 semanas | Sesión de admin; seed cargado | 1. Pulsar «Panel» en la cabecera | El Resumen tiene «Alquileres por semana» con 8 barras, de lunes consecutivos y la última la semana de hoy. Debajo de cada una «d/m», encima su número, igual que en la API, y el total | `grafico-semanal.spec.ts` · criterio 1 |
| CP-GRA-02 | 2. Cada cifra cuadra con las reservas | Sesión de admin; propietario, arrendatario y objeto nuevos | 1. Pedir el objeto para hoy 2. Aceptar (queda pagada) 3. Pedir y aceptar otra para la semana que viene 4. Cancelar la de hoy | Pendiente no cuenta; pagada suma 1 solo en la semana en curso; la de la semana que viene no entra; cancelada deja de contar. La web enseña las mismas cifras | `grafico-semanal.spec.ts` · criterio 2 |
| CP-GRA-03 | 3. El número sin color ni ratón | Sesión de admin; móvil (375 px); respuesta simulada con cifras fijas | 1. Abrir el Resumen 2. Pulsar «Ver las cifras en una tabla» | Las 8 cifras se ven escritas sobre las barras, sin desplazamiento horizontal; la descripción del gráfico resume el total y la semana con más; la tabla da «Del d/m al d/m» (la última «(esta semana)») y su cifra | `grafico-semanal.spec.ts` · criterio 3 |
| CP-GRA-04 | 4. Sin alquileres | Sesión de admin; las 8 semanas a 0 (simulado) | 1. Abrir el Resumen | «Todavía no hay alquileres.», sin gráfico ni tabla | `grafico-semanal.spec.ts` · criterio 4 |
| CP-GRA-05 | (Error) Falla la carga | Sesión de admin; la API responde 500 (simulado) | 1. Abrir el Resumen | El panel dice «No hemos podido cargar el gráfico.» y las tarjetas del Resumen siguen | `grafico-semanal.spec.ts` · error |
| CP-GRA-06 | (Error) Solo el admin | Sin sesión; cuenta nueva sin permisos | 1. `GET /api/admin/resumen/semanas` 2. Abrir `/admin` | `401` sin sesión y `403` con la cuenta nueva, sin cifras; no tiene «Panel» y `/admin` la saca | `grafico-semanal.spec.ts` · solo el admin |

## 5. Métricas de tests

Petición del profesor en la demo del Sprint 1 (#272). Las dos métricas salen solas del CI y de GitHub; solo hace falta seguir las reglas de `AGENTS.md`.

### Cobertura de código

Qué porcentaje del código ejecutan los tests unitarios y de API (diapositiva 8 de «QA: Review, Testing, Code Analysis»). La mide Vitest con `@vitest/coverage-v8`.

- **En local:** `npm run test:coverage` en `backend/` o `frontend/`. Al final sale el resumen, y el detalle por archivo (qué líneas no se ejecutan) en `coverage/index.html`.
- **En el CI:** los jobs Backend y Frontend ejecutan `npm run test:coverage`. El job «Cobertura» pone la tabla en el resumen de la ejecución y en un comentario del PR, que se actualiza en cada push.
- **Mínimos** (`thresholds` en cada `vitest.config.ts`): el valor medido el 5/11/2026 menos 2 puntos. Si baja de ahí, el CI falla. Los mínimos **solo se suben** (lo hace QA al final de cada sprint), nunca se bajan.
- **Cobertura no es calidad:** un test sin comprobaciones también cuenta como cubierto (diapositiva 19). Por eso siguen valiendo las reglas de la sección 3 («Qué comprobar»).
- Los e2e no entran en la cobertura: comprueban los criterios de aceptación (sección 4), no líneas de código.

| Fecha | Parte | Líneas | Sentencias | Funciones | Ramas |
|---|---|---|---|---|---|
| 5/11/2026 | backend | 92,7 % | 92,7 % | 95,8 % | 93,8 % |
| 5/11/2026 | frontend | 95,7 % | 93,6 % | 96,2 % | 89,7 % |

### Bugs encontrados por tests

Cuántos bugs encuentran los tests frente a los que se encuentran a mano, en revisión o en producción.

1. Un **bug** es un fallo en código ya integrado (rama de historia, `develop` o `main`). Lo que falla durante tu propia tarea, antes de integrarla, no cuenta.
2. Todo bug se abre con la plantilla **«Bug»** (Issues → New issue → Bug), que pregunta **«¿Cómo se ha encontrado?»**.
3. El workflow «Métricas de tests» pone la etiqueta según la respuesta, cada lunes o cuando se lanza a mano (así no hay una ejecución en Actions por cada issue):

| Respuesta | Etiqueta |
|---|---|
| Un test automático en local (unitario, de API o e2e) | `hallado-por-test` |
| El CI de un PR | `hallado-por-ci` |
| Revisión de código | `hallado-en-revision` |
| Probando a mano | `hallado-a-mano` |
| En producción o en la demo | `hallado-en-produccion` |
| Sin responder | `hallado-sin-indicar` |

4. El arreglo va en `bugfix/US-XX.YY-<nº>-<desc>` (o `hotfix/US-XX.YY-<nº>-<desc>` si ya está en `main`), con el código de la historia afectada, con `Closes #<nº>` y **el test que reproduce el bug**. El check «Test del arreglo» falla si falta alguna de las dos cosas. Así cada bug deja un test que impide que vuelva.
5. Además, el informe cuenta las ejecuciones del CI en PRs en las que falló un paso de tests: son fallos que el CI paró antes de integrarlos.

### Informe para la demo

Actions → **«Métricas de tests»** → *Run workflow* (también se ejecuta cada lunes). El resumen de la ejecución tiene la cobertura de `develop`, la tabla de bugs por sprint y origen, la lista de bugs encontrados por tests y los fallos parados por el CI. Es lo que se enseña en la demo y lo que se copia a la plantilla del sprint.

En local: `node .github/scripts/bugs.mjs informe` (con `gh` autenticado).

## 6. Pendiente

Nada por ahora (24/11/2026):
- **Smoke test en el CI:** ya se ejecuta. El job «Smoke test (preproducción)» de `.github/workflows/deploy-backend.yml` lanza `npm run test:smoke` contra preproducción después de cada despliegue de `staging` (US-12.03, T5 #280).
- **E2E del perfil:** ya existe. `perfil-publico.spec.ts` prueba editar la bio y la foto (CP-PER-06 a CP-PER-09).
