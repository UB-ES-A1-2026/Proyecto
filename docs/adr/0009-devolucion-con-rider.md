# ADR 0009 · Devolución con rider: tabla `devolucion_rider`

- **Estado:** Aceptado (14/12/2026).
- **Fecha:** 14/12/2026
- **Responsable:** Alex (tarea #770 de US-05.10, #733)
- **Relacionado:** [ADR 0003](0003-pagos-y-fianza.md) (cobros de mejor esfuerzo y fianza 48 h), [ADR 0006](0006-armario-qr.md) (corrige su idea de `sentido = vuelta`), US-05.08 (#592, devolver en el armario), US-10.05 (#734, el lado del rider), [`docs/modelo-datos.md`](../modelo-datos.md#devolución-con-rider-sprint-3--us-0510--733--tarea-770)

> Generado con asistencia de IA – revisado por Alex, 14/12/2026.

## Contexto

US-05.10 deja al arrendatario, con el alquiler «En curso» y entrega por rider, pedir un rider que recoja el objeto en su casa y se lo lleve al propietario. US-10.05 es la otra mitad: el rider la acepta, la recoge, la entrega con el código del propietario y se cobra la tarifa. Las dos historias comparten el modelo de datos, que sale con esta.

Lo que condiciona el diseño:

1. **Una reserva tiene una sola `entrega`** (`reserva_id` único, `Reservation.delivery Delivery?`), y casi todo el backend la trata como un solo objeto.
2. **La devolución en armario (US-05.08) no creó una segunda `entrega`**: usó un tramo `vuelta` en `uso_taquilla`. La ADR 0006 proponía una `entrega` con `sentido = vuelta`, que nunca se implementó.
3. **Todo lo que pasa después de devolver sale de `entrega.devuelta_en`**: la fianza a 48 h (`depositRepository.findReturnedDepositsToRelease`), el plazo de las incidencias (`incidentService.isWithinIncidentWindow`) y las fotos de la devolución (`statePhotoService.returnDeadline`).
4. **El id de `/entregas/:id` y `/trabajos/:id` es el de la reserva.**

## Opciones

| Opción | A favor | En contra |
|---|---|---|
| **A. Columna `sentido` en `entrega` y quitar el `UNIQUE` de `reserva_id`** (dos filas por reserva, la idea de la ADR 0006) | Un solo modelo para la ida y la vuelta; los trabajos del rider saldrían «gratis». | `Reservation.delivery` pasaría a ser una lista: **~130 referencias en 25 ficheros** (`riderJobRepository`, `deliveryTrackingRepository`, `lockerRepository`, `noRiderRepository`, `riderJobService`, el seed…). Las 9 escrituras `delivery.updateMany({ where: { reservationId } })` y el SQL de `claimJob` cambiarían las dos filas a la vez. `/entregas/:id` y `/trabajos/:id` dejarían de identificar un trabajo. Los CHECK de `entrega` (p. ej. `devuelta_en` solo con `entregada`) y `uso_taquilla.entrega_id` perderían sentido. 53 ficheros de tests de backend y 21 specs e2e usan `delivery`. |
| **B. Tabla nueva `devolucion_rider` (`RiderReturn`), 0..1 por reserva** | No cambia ninguna consulta existente. Sigue el precedente de US-05.08: la vuelta va aparte y escribe `entrega.devuelta_en` al terminar. Los CHECK actuales no cambian. | Los trabajos del rider (US-10.05) tienen que leer dos tablas. Repite unas cuantas columnas de `entrega` (estado, rider, código, horas). |
| **C. 12 columnas `vuelta_*` en `entrega`** | Tampoco rompe consultas. | Mezcla dos máquinas de estado en una fila y obliga a una segunda relación con el rider en la misma tabla; los CHECK se duplican con nombres distintos. |

## Decisión

**Opción B.** Migración única `crea_devolucion_rider` (la usa también US-10.05, que no tiene migración propia).

1. **Columnas.** `reserva_id` único; `direccion_recogida` y `barrio_recogida` copiados de la ida (`direccion_destino`, `barrio_destino`); `tarifa` (la de la ida); `estado` con el enum existente `estado_entrega`, donde `pendiente` es «Buscando rider»; `rider_id`; `codigo` e `intentos_codigo`; la hora de cada paso (`solicitada_en` … `entregada_en`); `referencia_cobro` única. Detalle en `docs/modelo-datos.md`.
2. **Reglas en la BD** (CHECK a mano en la migración, como en `entrega`): tarifa positiva, código de 6 cifras, de 0 a 5 intentos, `rider_id` nulo justo cuando está `pendiente`, `asignada_en` con el rider y `entregada_en` justo cuando está `entregada`.
3. **Cancelar antes de que la acepte un rider es borrarla** (`DELETE … WHERE rider_id IS NULL AND estado = 'pendiente'`). No queda historial que valga la pena y el `UNIQUE` deja volver a pedirla. Una vez aceptada, ni se cancela ni se puede marcar «He devuelto el objeto»: la termina el rider.
4. **Carreras.** Pedirla lee la reserva «En curso» con `FOR SHARE`; «He devuelto el objeto» la pasa a finalizada y borra la vuelta pendiente en la misma transacción. Así una de las dos espera a la otra y nunca queda una petición en un alquiler finalizado. Cancelar y aceptar a la vez se ordenan con el bloqueo de la fila: la que llega tarde recibe 409.
5. **`entrega.devuelta_en` sigue siendo la fuente de verdad.** Al entregarla, US-10.05 finaliza la reserva y escribe ese campo, como «He devuelto el objeto»; la fianza, las incidencias y las fotos no cambian.
6. **Cobro al entregar, no al pedir.** Lo paga el arrendatario con la tarjeta del alquiler cuando el rider entrega el objeto (US-10.05, de mejor esfuerzo como la fianza, ADR 0003). Esta historia no cobra nada, así que cancelar no obliga a reembolsar.
7. **Avisos.** El enum `tipo_notificacion` no cambia: se usa `estado_entrega`, que ya lleva a `/entregas/:id`. El tiempo real es el evento `entrega.estado` de siempre con `leg: 'return'`.

**Corrección de la ADR 0006.** La devolución no es una `entrega` con `sentido = vuelta`: en armario es un tramo `vuelta` de `uso_taquilla` (US-05.08) y con rider es una fila de `devolucion_rider` (esta ADR).

## Consecuencias

- **Ninguna consulta de la ida cambia**: `Reservation.delivery` sigue siendo uno y los tests y e2e existentes no se tocan. El seguimiento (`GET /api/entregas/:id`) añade `returnRequest` y `returnTrip`.
- **US-10.05 lee dos tablas** para los trabajos del rider («Disponibles», «Mis trabajos», «Hechas», ganancias) y tiene que distinguir la ida de la vuelta en sus respuestas.
- **Sin vuelta sembrada.** Una vuelta pendiente en el seed saldría en «Disponibles» de todos los riders y cambiaría sus specs, así que la demo la pide en directo y los e2e que la usan la cancelan o la terminan.
- **Si el rider acepta y no aparece**, la reserva se queda «En curso» y el arrendatario no puede cerrarla (tiene que abrir una incidencia o pedirlo al admin). Reasignar queda fuera de alcance.
- **Migración y `schema.prisma` son área sensible** (AGENTS.md): se revisan en el PR de #770.
