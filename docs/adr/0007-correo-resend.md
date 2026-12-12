# ADR 0007 · Correo electrónico con Resend

- **Estado:** Aceptado (01/12/2026).
- **Fecha:** 01/12/2026
- **Responsable:** Alex (tarea #472 de US-06.04, #447)
- **Relacionado:** [ADR 0003](0003-pagos-y-fianza.md) (misma idea de clave opcional y pasarela simulada), [ADR 0004](0004-tiempo-real.md) (el aviso en la campana), US-06.03 (campana), US-06.04 (#447), wireframe en [`docs/wireframes/US-06.04-correos/`](../wireframes/US-06.04-correos/index.html)

> Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026.

## Contexto

US-06.04 pide un correo cuando una solicitud se acepta (al arrendatario), se entrega y se devuelve (al propietario), para enterarse sin tener Rentit abierto. El correo lleva el objeto, las fechas y un enlace «Ver solicitud»; nunca direcciones ni datos de pago. Si el envío falla, la acción se completa igual y el aviso sigue saliendo en la campana.

Condiciones del proyecto: coste cero, repositorio público (ningún secreto en el código), backend en Render gratuito, tests y CI que **nunca** envíen correos de verdad y seis personas con poco tiempo.

## Opciones

| Opción | A favor | En contra |
|---|---|---|
| **A. Resend** (API HTTP, SDK `resend`) | Plan gratuito suficiente para el curso. Una sola llamada HTTP, sin servidor SMTP ni puertos. SDK pequeño y con tipos. Panel para ver los envíos en la demo. | Dependencia de un tercero. Para escribir a cualquier dirección hay que **verificar un dominio**; sin él, solo entrega a la dirección de la cuenta de Resend. |
| **B. nodemailer + SMTP** (por ejemplo Gmail) | Sin cuenta nueva si ya hay un buzón. | Render gratuito puede bloquear los puertos SMTP salientes. Contraseñas de aplicación de una cuenta personal en las variables de entorno. Gmail limita y puede marcar como spam. |
| **C. Otros (SendGrid, Mailgun, Brevo, Supabase)** | Planes gratuitos parecidos. | Registros más largos y planes gratuitos con más restricciones o que se retiran; ningún beneficio frente a A para tres correos. |

## Decisión

**Resend (opción A)**, con la dependencia `resend` fijada en `6.41.0` (sin `^`, como `stripe`).

1. **Selección, como en el ADR 0003.** Si existe `RESEND_API_KEY` (debe empezar por `re_`) se envía con Resend; si no, una pasarela de log que **no envía nada** y deja una línea con el tipo de correo y el usuario (nunca la dirección ni la clave). Local, tests y CI no tienen clave: no envían nunca. `vitest.config.ts` la vacía aunque haya una en `backend/.env`. Con clave, tampoco se envía a dominios reservados (`.test`, `.example`, `.invalid`, `localhost` y `example.com/.net/.org`), como los de las cuentas de demo (`@demo.rentit.test`) y los e2e: rebotarían y bajarían la reputación del dominio en Resend. Quedan en el log igual que sin clave.
2. **Variables** (solo en `backend/src/config/env.ts`): `RESEND_API_KEY` (opcional), `MAIL_FROM` (por defecto `Rentit <onboarding@resend.dev>`) y `APP_URL` (por defecto `http://localhost:5173`, origen HTTP o HTTPS sin barra final; es la base del enlace «Ver solicitud»).
3. **Capas.** `services/reservationEmails.ts` construye los tres correos (funciones puras, con todo lo escrito por usuarios escapado en el HTML); `services/emailService.ts` (`sendReservationEmail`) lee la reserva por `repositories/reservationEmailRepository.ts`, construye y envía; `mailGateway.ts` elige entre `logMailGateway.ts` y `resendMailGateway.ts`. Solo este último importa `resend`.
4. **Dónde se llama.** Después de guardar la acción, junto al aviso en tiempo real: al aceptar (`acceptReservation`), en «Ya tengo el objeto» (`confirmReceived`), cuando el rider marca la entrega como entregada (`advanceDelivery`, con el mismo correo «ya tiene tu objeto» al propietario, porque con rider el arrendatario nunca pulsa «Ya tengo el objeto») y en «He devuelto el objeto» (`confirmReturned`). Nada más.
5. **Un fallo nunca bloquea la acción.** `sendReservationEmail` captura cualquier error (lectura, construcción o envío; un `error` devuelto por Resend cuenta como fallo) y lo registra con `console.error` solo con el mensaje, sin la clave ni el contenido. No se reintenta.

## Consecuencias

- **Dominio verificado.** Con `onboarding@resend.dev` y sin dominio verificado, Resend **solo entrega a la dirección de la cuenta propietaria**. Para que los correos lleguen a cualquier usuario, alguien del equipo tiene que verificar un dominio en Resend (registros DNS) y poner `MAIL_FROM` con una dirección de ese dominio. Hasta entonces, en demo hay que registrarse con esa dirección.
- **Plan gratuito.** Tiene un límite diario y mensual de envíos y de dominios; sobra para el curso, pero un pico (por ejemplo, el seed de demo repetido) podría agotarlo y los correos fallarían en silencio (solo en el log).
- **Secretos.** `RESEND_API_KEY` se guarda en Render, en producción y en staging (cuentas separadas, como el resto), nunca en el repositorio. `APP_URL` en Render debe ser la web de cada entorno (`https://rentit-staging.vercel.app` en staging, la de producción en producción), o los enlaces apuntarían a `localhost`. Sin `RESEND_API_KEY`, el backend arranca igual y en producción avisa en el log.
- **Latencia.** El envío se espera antes de responder (unos cientos de milisegundos con Resend), con un límite de 5 s: el SDK no corta la petición por su cuenta, así que pasado ese tiempo se registra «tiempo agotado» y la acción responde igual; a cambio, los tests son deterministas y no hay trabajo en segundo plano que perder cuando Render duerme el proceso.
- **Sin cola ni reintentos.** Un correo que falla se pierde; el aviso de la campana es la fuente fiable. Si hiciera falta fiabilidad, habría que guardar los envíos pendientes en la BD, lo que queda fuera de esta historia.
- **Privacidad.** El correo lleva el nombre de usuario, el título del objeto y las fechas, nunca direcciones, código de entrega ni importes.
