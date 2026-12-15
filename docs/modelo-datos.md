# Modelo de datos

Diagrama entidad-relación inicial de Rentit (TR-05 · #86, tarea #98). Es **independiente del stack**: los tipos son genéricos y se traducirán a las migraciones cuando esté decidido el framework y la base de datos.

Siguiendo el diseño emergente que pide la asignatura, en cada sprint solo se crean las tablas que necesitan sus historias (ver la última sección). El diagrama completo sirve de guía para que las tablas encajen entre sí.

> Generado con asistencia de IA (Claude) – revisado por Marc Sanz.

## Diagrama ER

```mermaid
erDiagram
  USUARIO ||--o{ SESION : "inicia"
  USUARIO ||--o| SOLICITUD_RIDER : "solicita ser rider"
  USUARIO |o--o{ SOLICITUD_RIDER : "revisa (admin)"
  USUARIO ||--o{ OBJETO : "publica"
  OBJETO ||--o| RETIRADA_OBJETO : "retira (admin)"
  USUARIO ||--o{ RETIRADA_OBJETO : "retira (admin)"
  USUARIO ||--o| BLOQUEO_USUARIO : "es bloqueado"
  USUARIO ||--o{ BLOQUEO_USUARIO : "bloquea (admin)"
  CATEGORIA ||--o{ OBJETO : "clasifica"
  OBJETO ||--o{ FOTO_OBJETO : "tiene"
  USUARIO ||--o{ RESERVA : "solicita (arrendatario)"
  OBJETO ||--o{ RESERVA : "es reservado en"
  RESERVA ||--o| PAGO : "se paga con"
  RESERVA ||--o| CANCELACION : "se cancela con"
  USUARIO ||--o{ CANCELACION : "cancela"
  RESERVA ||--o| ENTREGA : "se entrega con"
  USUARIO |o--o{ ENTREGA : "reparte (rider)"
  PUNTO_RECOGIDA |o--o{ ENTREGA : "se usa en"
  RESERVA ||--o| DEVOLUCION_RIDER : "se devuelve con (US-05.10)"
  USUARIO |o--o{ DEVOLUCION_RIDER : "la lleva (rider)"
  RESERVA ||--o{ FOTO_ESTADO : "check-in / check-out"
  RESERVA ||--o{ VALORACION : "se valora en"
  USUARIO ||--o{ VALORACION : "escribe"
  USUARIO ||--o{ VALORACION : "recibe"
  RESERVA ||--o| INCIDENCIA : "puede tener"
  RESERVA ||--o{ AMPLIACION : "se amplía con"
  OBJETO ||--o{ CONVERSACION : "se habla de"
  USUARIO ||--o{ CONVERSACION : "pregunta (interesado)"
  CONVERSACION ||--o{ MENSAJE : "contiene"
  USUARIO ||--o{ MENSAJE : "envía"
  USUARIO ||--o{ NOTIFICACION : "recibe"
  USUARIO ||--o{ VERIFICACION_IDENTIDAD : "pide"
  USUARIO |o--o{ VERIFICACION_IDENTIDAD : "revisa (admin)"

  USUARIO {
    id id PK
    texto nombre_usuario UK
    texto email UK
    texto password_hash
    texto foto_url
    texto bio
    enum rol "usuario | admin"
    booleano es_rider
    booleano verificado
    enum estado "activo | bloqueado"
    fecha_hora creado_en
    fecha_hora actualizado_en
  }
  SESION {
    id id PK
    id usuario_id FK
    texto token_hash UK
    fecha_hora creada_en
    fecha_hora expira_en
    fecha_hora revocada_en "null = activa"
  }
  SOLICITUD_RIDER {
    id id PK
    id usuario_id FK,UK
    texto telefono
    texto zona
    enum vehiculo "a_pie | bici | patinete | moto | coche"
    enum_array dias "lunes … domingo, al menos uno"
    enum_array franjas "manana | tarde | noche, al menos una"
    fecha_hora condiciones_aceptadas_en
    enum estado "pendiente | aceptada | rechazada"
    fecha_hora creada_en
    id revisada_por_id FK "admin que la resolvió, null si pendiente"
    fecha_hora revisada_en "null = pendiente"
    texto motivo_rechazo "opcional, solo si rechazada"
  }
  CATEGORIA {
    id id PK
    texto nombre UK
  }
  OBJETO {
    id id PK
    id propietario_id FK
    id categoria_id FK
    texto titulo
    texto descripcion
    decimal precio_dia
    decimal fianza
    texto barrio "de la lista fija de barrios de Barcelona"
    texto direccion "null; obligatoria con entrega_domicilio o entrega_rider"
    decimal latitud
    decimal longitud
    booleano entrega_domicilio
    booleano entrega_rider
    booleano entrega_punto_recogida
    texto_lista franjas_rider "las seis franjas de 2 h por defecto"
    enum estado "publicado | pausado | retirado"
    fecha_hora creado_en
    fecha_hora actualizado_en
  }
  FOTO_OBJETO {
    id id PK
    id objeto_id FK
    texto clave "clave del fichero en el bucket (ADR 0002)"
    entero orden
  }
  RESERVA {
    id id PK
    id objeto_id FK
    id arrendatario_id FK
    fecha fecha_inicio
    fecha fecha_fin
    decimal precio_total
    enum modo_entrega "domicilio | rider | punto_recogida"
    enum estado "pendiente | aceptada | rechazada | cancelada | pagada | en_curso | finalizada | caducada"
    fecha_hora caduca_en "solo en las pendientes"
    enum motivo_cancelacion "objeto_retirado | entrega_sin_elegir, opcional, solo si cancelada por el sistema"
    fecha_hora creada_en
    fecha_hora actualizada_en
  }
  RETIRADA_OBJETO {
    id id PK
    id objeto_id FK,UK
    id admin_id FK
    enum motivo "posible_estafa | prohibido | enganoso | otro"
    texto detalles "≤ 500, obligatorio si motivo = otro"
    fecha_hora retirado_en
  }
  BLOQUEO_USUARIO {
    id id PK
    id usuario_id FK,UK
    id admin_id FK
    texto motivo "1-500, no en blanco"
    fecha_hora bloqueado_en
  }
  PAGO {
    id id PK
    id reserva_id FK,UK
    decimal importe_alquiler
    decimal importe_entrega
    decimal importe_fianza
    enum estado "autorizado | pagado | liberado | reembolsado"
    enum estado_fianza "pendiente | retenida | liberada | ejecutada | cobrada | devuelta, null sin fianza"
    texto referencia_alquiler UK
    texto referencia_fianza UK
    fecha_hora pagado_en "null hasta cobrarlo (bug #743)"
    fecha_hora creado_en
    fecha_hora actualizado_en
  }
  CANCELACION {
    id id PK
    id reserva_id FK,UK
    id cancelada_por FK "arrendatario o propietario"
    fecha_hora cancelada_en
    entero porcentaje "0 | 35 | 100"
    decimal penalizacion "% del precio del alquiler"
    decimal reembolso "lo devuelto al arrendatario"
  }
  PUNTO_RECOGIDA {
    id id PK
    texto nombre
    texto direccion
    texto barrio
    decimal latitud
    decimal longitud
  }
  ENTREGA {
    id id PK
    id reserva_id FK,UK
    id punto_recogida_id FK "null si no es punto"
    texto franja "null = lo antes posible (solo rider)"
    texto direccion_destino "solo rider"
    texto barrio_destino "solo rider"
    decimal tarifa "solo rider"
    enum estado "pendiente | asignada | recogida | en_camino | entregada"
    id rider_id FK "null sin rider"
    texto codigo_entrega "6 cifras, solo rider"
    entero intentos_codigo "0 a 5"
    fecha_hora asignada_en
    fecha_hora recogida_en
    fecha_hora en_camino_en
    fecha_hora entregada_en
    fecha_hora devuelta_en
    lista modos_ofrecidos "otra entrega: domicilio | punto_recogida; vacia = sin oferta"
    fecha_hora oferta_en "cuando se ofrecio; null = sin oferta"
    fecha_hora aviso_sin_rider_en "cuando se aviso al propietario"
    fecha_hora creada_en
  }
  DEVOLUCION_RIDER {
    id id PK
    id reserva_id FK,UK
    texto direccion_recogida "la direccion_destino de la ida"
    texto barrio_recogida "el barrio_destino de la ida"
    decimal tarifa "la de la ida, > 0"
    enum estado "pendiente | asignada | recogida | en_camino | entregada"
    id rider_id FK "null justo mientras es pendiente"
    texto codigo "6 cifras, solo lo ve el propietario"
    entero intentos_codigo "0 a 5"
    fecha_hora solicitada_en
    fecha_hora asignada_en
    fecha_hora recogida_en
    fecha_hora en_camino_en
    fecha_hora entregada_en
    texto referencia_cobro UK "PaymentIntent de la tarifa (US-10.05)"
  }
  FOTO_ESTADO {
    id id PK
    id reserva_id FK
    id subida_por FK
    enum fase "entrega | devolucion"
    texto clave UK "clave del fichero en el bucket (ADR 0002)"
    entero orden "1 a 5 por fase (CHECK)"
    fecha_hora creada_en
    fecha_hora confirmada_en "null hasta «Confirmar fotos»"
  }
  VALORACION {
    id id PK
    id reserva_id FK "UK con autor_id"
    id autor_id FK
    id valorado_id FK
    enum tipo "alquiler | usuario"
    entero puntuacion "1 a 5 (CHECK)"
    texto comentario "opcional, hasta 1000"
    fecha_hora creada_en
  }
  INCIDENCIA {
    id id PK
    id reserva_id FK,UK
    id abierta_por FK
    enum tipo "danio | retraso_devolucion | no_devolucion"
    texto descripcion "1 a 2000, no vacía (CHECK)"
    enum estado "abierta | resuelta"
    fecha_hora creada_en
    enum decision "devolver_arrendatario | dar_propietario, null abierta"
    texto comentario_resolucion "1 a 1000, no vacío (CHECK)"
    id resuelta_por FK
    fecha_hora resuelta_en
  }
  CONVERSACION {
    id id PK
    id objeto_id FK "UK con interesado_id"
    id interesado_id FK "el propietario es el del objeto"
    fecha_hora creada_en
  }
  MENSAJE {
    id id PK
    id conversacion_id FK
    id autor_id FK
    texto contenido "1-1000, no en blanco"
    fecha_hora enviado_en
  }
  NOTIFICACION {
    id id PK
    id usuario_id FK
    enum tipo
    texto mensaje
    id reserva_id FK "opcional"
    booleano leida
    fecha_hora creada_en
  }
  FAVORITO {
    id usuario_id PK "FK, PK con objeto_id"
    id objeto_id PK "FK"
    fecha_hora creado_en
  }
  AMPLIACION {
    id id PK
    id reserva_id FK
    fecha fecha_fin_anterior
    fecha fecha_fin_nueva "mayor que la anterior (CHECK)"
    decimal importe "mayor que 0 (CHECK)"
    enum estado "pendiente | aceptada | rechazada | caducada"
    texto referencia_pago UK "opcional"
    fecha_hora caduca_en
    fecha_hora respondida_en "opcional"
    fecha_hora creada_en
  }
```

## Tabla `usuario` (Sprint 0 · #18)

Es la única tabla que necesita el Sprint 0 (registro, inicio y cierre de sesión), junto con `sesion`.

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `id` | id (entero autoincremental o UUID) | sí | PK | Identificador |
| `nombre_usuario` | texto (3-30) | sí | único, sin distinguir mayúsculas (índice único sobre `lower(nombre_usuario)`, bug #741) | US-01.1: campo «nombre de usuario» |
| `email` | texto (≤ 255) | sí | único, guardado en minúsculas | US-01.1 / US-01.2: login por correo |
| `password_hash` | texto | sí | nunca la contraseña en claro (bcrypt o argon2) | Seguridad |
| `foto_url` | texto | no | | US-01.4 perfil público (S2) |
| `bio` | texto (≤ 500) | no | | US-01.4 perfil público (S2) |
| `rol` | enum `usuario`, `admin` | sí | por defecto `usuario` | US-11.01 panel admin (S3) |
| `es_rider` | booleano | sí | por defecto `false` | US-10.01 riders (S2) |
| `verificado` | booleano | sí | por defecto `false` | US-01.5 verificación: lo pone a `true` el admin al aprobar (US-11.06); ver la tabla `verificacion_identidad` |
| `estado` | enum `activo`, `bloqueado` | sí | por defecto `activo` | Bloqueo desde el panel admin |
| `creado_en` | fecha y hora | sí | por defecto «ahora» | Auditoría |
| `actualizado_en` | fecha y hora | sí | se actualiza al modificar | Auditoría |

Reglas que deben cumplir los endpoints:
- El registro rechaza un `email` o `nombre_usuario` ya existente (criterio de US-01.1). El nombre se compara sin distinguir mayúsculas: si existe «Ana», «ana» ya está en uso (bug #741). Se compara con `lower(nombre_usuario) = lower(…)`, igual que el índice, y no con `ILIKE`, para que «_» y «%» no hagan de comodín («ana_1» no choca con «anax1»).
- La contraseña tiene como mínimo 8 caracteres (criterio de Jira para US-01) y se guarda solo como hash.
- Los campos de S2/S3 se pueden añadir más adelante con una migración nueva; están aquí para que el diseño no cambie de forma.

## Tabla `sesion` (Sprint 0 · #26 y #103)

Permite que el **cierre de sesión invalide la sesión de verdad** (criterio de US-01.3), tanto si usamos cookies de sesión como tokens.

| Campo | Tipo | Restricciones | Para qué |
|---|---|---|---|
| `id` | id | PK | |
| `usuario_id` | id | FK → `usuario.id`, borrado en cascada | Dueño de la sesión |
| `token_hash` | texto | único | Hash del token o del id de sesión (nunca el valor en claro) |
| `creada_en` | fecha y hora | | |
| `expira_en` | fecha y hora | | Caducidad (por ejemplo, 7 días) |
| `revocada_en` | fecha y hora | null = activa | El logout la rellena; una sesión revocada o caducada da 401 |

Si el stack usa JWT sin estado, esta tabla funciona como lista de tokens revocados (guardando el `jti`).

## Fotos: se guarda la clave, no la URL

`foto_objeto.clave` y `foto_estado.clave` guardan la **clave del fichero en el bucket** (por ejemplo, `objetos/<idObjeto>/<uuid>.jpg`), no una URL. Las URLs para ver las fotos son prefirmadas y caducan, así que el backend las genera cada vez que se piden (ver [ADR 0002](adr/0002-almacenamiento-imagenes.md)). Antes se llamaban `url`; se cambió el nombre en la revisión del spike SP-03 (#149), antes de crear las migraciones.

## Tablas `categoria`, `objeto` y `foto_objeto` (Sprint 1 · #9)

Se crean en la migración `crea_categoria_objeto_y_foto_objeto` como parte de TR-05 (#86), para que estén en `develop` antes que las historias que las usan (US-02.x, US-03.x, US-04.x). Lo que no se ve en el diagrama:

| Decisión | Por qué |
|---|---|
| Las **categorías iniciales** las inserta la migración, no el seed | En producción solo se ejecutan las migraciones (`docs/despliegue.md`). Para cambiarlas: una migración nueva. Los tests las conservan (`resetDb()` no vacía `categoria`). |
| `latitud` y `longitud` son **opcionales** | El mapa y la búsqueda por distancia son «si da tiempo» (US-03.04); en el Sprint 1 la ubicación es el `barrio`. |
| `fianza` vale 0 por defecto | El propietario puede no pedir fianza. |
| `CHECK` en la BD: `precio_dia > 0`, `fianza >= 0` y `orden` de 1 a 5 | El backend también lo valida, pero así la BD nunca guarda datos imposibles. El `orden` único por objeto y entre 1 y 5 limita a 5 las fotos (ADR 0002). |
| Un usuario o una categoría con objetos **no se pueden borrar** | Un objeto se retira (`estado = retirado`), no se borra: las reservas lo necesitarán. Las fotos sí se borran con su objeto. |

En Prisma, los modelos son `Category`, `Item` e `ItemPhoto` (en inglés, como dice `AGENTS.md`), y el enum `ItemStatus` vale `published`, `paused` o `withdrawn`.

## Tabla `reserva` (Sprint 1 · #120)

Se crea en la migración `crea_reserva` como parte de TR-05 (#86), para que esté en `develop` antes que las historias que la usan (US-04.01 a US-04.04). Lo que no se ve en el diagrama:

| Decisión | Por qué |
|---|---|
| `modo_entrega` es **opcional en la BD** | Las reservas del Sprint 1 no lo tienen. Desde US-05.01 (Sprint 2) la API lo exige al solicitar y lo guarda junto con su `entrega` (ver más abajo). |
| `fecha_inicio` y `fecha_fin` son `DATE`, **sin hora** | El alquiler va por días y así no depende de la zona horaria. Las dos fechas cuentan: del 4 al 6 son 3 días. |
| `precio_total` se guarda en la reserva | Si el propietario cambia el precio después, la solicitud conserva el importe que vio el arrendatario. |
| `CHECK` en la BD: `fecha_fin >= fecha_inicio` y `precio_total > 0` | El backend también lo valida, pero así la BD nunca guarda datos imposibles. |
| Un objeto o un usuario con reservas **no se pueden borrar** | Las reservas son el historial de los alquileres. |

En Prisma, el modelo es `Reservation`, y los enums son `ReservationStatus` (`pending`, `accepted`, `rejected`, `cancelled`, `paid`, `in_progress`, `finished`) y `DeliveryMode` (`home`, `rider`, `pickup_point`).

## Tabla `solicitud_rider` (Sprint 2 · #314)

Se crea en la migración `crea_solicitud_rider` como parte de US-10.03 (#304, «Solicitar ser rider»). Guarda las respuestas del cuestionario de «Hazte rider». La cuenta de rider es un `usuario` con `es_rider = true` (se crea junto con la solicitud, en una sola transacción), y su solicitud empieza en `pendiente`. US-11.03 (#305) la acepta o la rechaza; los campos de esa revisión (quién, cuándo y el motivo) los añade la migración `revision_solicitud_rider` (#317).

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `id` | UUID | sí | PK | Identificador |
| `usuario_id` | UUID | sí | FK → `usuario.id`, único, borrado restringido | Una sola solicitud por cuenta |
| `telefono` | texto (≤ 20) | sí | | Teléfono español normalizado (9 dígitos, sin prefijo ni espacios) |
| `zona` | texto (≤ 100) | sí | | Zona en la que quiere repartir |
| `vehiculo` | enum `a_pie`, `bici`, `patinete`, `moto`, `coche` | sí | | Vehículo con el que reparte |
| `dias` | array de enum `dia_semana` (`lunes` … `domingo`) | sí | no vacío (`CHECK`) | Días en que puede repartir |
| `franjas` | array de enum `franja_rider` (`manana`, `tarde`, `noche`) | sí | no vacío (`CHECK`) | Franjas en que puede repartir: mañana 9–14 h, tarde 14–20 h, noche 20–23 h |
| `condiciones_aceptadas_en` | fecha y hora | sí | | Cuándo aceptó las condiciones |
| `estado` | enum `pendiente`, `aceptada`, `rechazada` | sí | por defecto `pendiente` | Estado de la revisión |
| `creada_en` | fecha y hora | sí | por defecto «ahora» | Orden de revisión: de la más antigua a la más nueva |
| `revisada_por_id` | UUID | no | FK → `usuario.id`, borrado restringido | Admin que la resolvió (`null` mientras está pendiente) |
| `revisada_en` | fecha y hora | no | `CHECK` | Cuándo se resolvió (`null` mientras está pendiente) |
| `motivo_rechazo` | texto (≤ 500) | no | `CHECK`: solo si `estado = rechazada` | Motivo opcional que verá la persona |

| Decisión | Por qué |
|---|---|
| Se reutiliza `usuario.es_rider` | Vale `true` en toda cuenta de rider, sea cual sea el estado de su solicitud. Que pueda repartir lo dice `solicitud_rider.estado = aceptada`. Una cuenta con `es_rider` no puede solicitar ni publicar objetos. |
| `dias` y `franjas` son arrays de enums de Postgres | Son listas cortas y cerradas que se leen siempre juntas con la solicitud; una tabla aparte no aporta nada. El backend rechaza repetidos. |
| Revisión coherente (`CHECK`) | `pendiente` si y solo si `revisada_en` y `revisada_por_id` son `null`; una solicitud resuelta siempre tiene `revisada_en`. El revisor solo puede faltar en las resueltas anteriores a la migración (datos de ejemplo), a las que se les dio como fecha de revisión la de creación. |
| Resolver es una transición única | El backend actualiza con `WHERE estado = 'pendiente'`: si dos admins resuelven a la vez, solo uno lo consigue y el otro recibe un 409. |
| Un usuario con solicitud, o que haya revisado alguna, **no se puede borrar** | La solicitud es el historial de la revisión. |

En Prisma, el modelo es `RiderApplication` y los enums son `RiderVehicle` (`on_foot`, `bike`, `scooter`, `motorbike`, `car`), `RiderApplicationStatus` (`pending`, `approved`, `rejected`), `RiderWeekday` (`monday` … `sunday`) y `RiderSlot` (`morning`, `afternoon`, `night`).

## Tabla `pago` (Sprint 2 · #284)

Se crea en la migración `crea_pago` como parte de US-07.01 (#72, tarea T9), con el flujo acordado en #72: **solicitar es pagar**. Al solicitar se bloquea el total en la tarjeta sin cobrarlo; al aceptar se cobra, y si la solicitud se rechaza, se cancela o caduca, se libera.

| Momento | `reserva.estado` | `pago.estado` | Quién |
|---|---|---|---|
| Solicitar (`POST /api/reservas`) | `pendiente`, con `caduca_en` = ahora + 48 h | `autorizado` (importe bloqueado) | T9 (#284) |
| Aceptar | `pagada` | `pagado` (se cobra y se guarda `pagado_en`, bug #743) | Alex |
| Rechazar o cancelar antes de aceptar | `rechazada` o `cancelada` | `liberado` | Alex (#343 y #308) |
| Pasan 48 h sin respuesta (se comprueba al consultar) | `caducada` | `liberado` | T10 (#285) |
| Cancelar después de pagar | `cancelada` | `reembolsado` (todo o en parte; ver `cancelacion`) | T28 (#308) |

Lo que no se ve en el diagrama:

| Decisión | Por qué |
|---|---|
| `reserva_id` es **único** | Una reserva tiene como mucho un pago: la BD impide **registrar** dos pagos de la misma reserva. Que no se bloquee dinero de más lo evita el backend: comprueba los conflictos antes de llamar a la pasarela y, si la reserva no se llega a guardar, suelta el bloqueo. |
| Los importes se **copian** de la reserva y del objeto al solicitar | Si el propietario cambia la fianza después, el pago conserva lo que se bloqueó. |
| `importe_entrega` vale 0 por defecto | Con recogida no hay coste, y hasta que la tabla `entrega` (US-05.01) esté en `develop` tampoco. El importe bloqueado es el total: alquiler + entrega. |
| `estado_fianza` empieza en `pendiente`, o es `null` | La fianza se retiene (alquiler de 1 día) o se cobra (más largo) el día antes de empezar (T10; el límite era de 6 días hasta US-09.01, ver el ADR 0003). Si es menor de 0,50 €, el mínimo que Stripe puede retener, no hay fianza y el estado es `null`. Un `CHECK` lo garantiza. 48 h después de «He devuelto el objeto» y sin incidencia abierta (US-09.01), la retenida pasa a `liberada` y la cobrada a `devuelta`, en la misma transacción que la llamada a Stripe (#402); una `ejecutada` no se toca. |
| Dos referencias, `referencia_alquiler` y `referencia_fianza`, **únicas** | En Stripe el alquiler y la fianza son dos PaymentIntent distintos, y hacen falta los dos para liberar o reembolsar. Que sean únicas permite encontrar el pago desde un webhook. En los datos de demo valen `null`: son pagos **sin pasarela**, y la T10 no debe llamar a Stripe con ellos: al aceptar o rechazar una solicitud de demo, el pago pasa a «pagado» o «liberado» sin llamar a la pasarela (#343). |
| `CHECK` en la BD: `importe_alquiler > 0` y los demás `>= 0` | El backend también lo valida, pero así la BD nunca guarda datos imposibles. |
| `pagado_en`: cuándo se cobró (bug #743, migración `pago_pagado_en`) | `creado_en` es cuándo se solicitó y se bloqueó el importe; el cobro llega al aceptar, hasta 48 h después. Se guarda en la misma transacción que pasa el pago a `pagado` y se deshace si el cobro falla. Es `null` mientras está `autorizado` o si se `libera` sin cobrar; un `reembolsado` conserva la de su cobro. Los cobrados antes de la columna se rellenaron con la fecha del aviso «solicitud aceptada» al arrendatario (se crea justo después de cobrar) o, si no lo hay, con `creado_en`, y nunca antes de `creado_en`. |
| Una reserva con pago **no se puede borrar** | El pago es el historial de lo que se bloqueó y se cobró. |
| Las reservas `aceptada` del flujo antiguo **no se tocan** | No tienen pago; cualquiera de las dos partes puede cancelarlas. |

En Prisma, el modelo es `Payment`, y los enums son `PaymentStatus` (`authorized`, `paid`, `released`, `refunded`) y `DepositStatus` (`pending`, `held`, `released`, `charged`, `collected`, `returned`). La reserva tiene el estado nuevo `expired` y el campo `expiresAt`.

**Pasarela** (`backend/src/services/paymentGateway.ts`): de momento simulada; la T10 la cambia por Stripe con las mismas firmas. Los importes van siempre en céntimos enteros (`toCents`, desde el `Decimal`):
- `authorize(amountCents, confirmationTokenId, metadata)` → `{ reference }`, o `PaymentDeclinedError` si el banco lo rechaza. En la simulada, el token `ctoken_declined` se rechaza y cualquier otro se acepta.
- `capture(reference)`, `release(reference)` y `refund(reference, amountCents?)`.

**`POST /api/reservas`** pide ahora `confirmationTokenId`, el token del formulario de pago de Stripe. Hasta la T11 (#286), el frontend envía uno simulado (`ctoken_simulado`). Errores nuevos: 400 sin token y 402 tarjeta rechazada, los dos con `field: "confirmationTokenId"`. Los 409 de siempre se comprueban antes de bloquear nada. La reserva devuelve también `deposit`, `deliveryAmount` y `expiresAt` (solo si está pendiente; si no, `null`). El antiguo `POST /api/reservas/:id/pago` ya no existe.

## Tablas `punto_recogida` y `entrega`, y `objeto.direccion` (Sprint 2 · US-05.01 · #281)

Se crean en la migración `crea_punto_recogida_y_entrega`, en la tarea de backend de la primera historia que las usa (US-05.01). Siguen `AGENTS.md`: tablas y columnas en español, modelos en inglés (`PickupPoint`, `Delivery`).

| Decisión | Por qué |
|---|---|
| **`objeto.direccion`** (opcional, ≤ 200) | La dirección exacta del propietario. La API exige que exista si el objeto ofrece recogida en su domicilio o rider, pero la BD la deja opcional porque los objetos antiguos no la tienen. **Nunca sale en la API pública**: solo la ve su propietario y, con recogida en domicilio, el arrendatario cuando la solicitud está aceptada, pagada, en curso o finalizada. El rider la ve al aceptar el trabajo (US-10.01). |
| **`objeto.barrio` se elige de una lista fija** de barrios de Barcelona (`GET /api/barrios`) | Con el centro aproximado de cada barrio se calcula la distancia sin geocodificar nada (ADR 0005). La lista vive en el backend (`services/neighborhoods.ts`), no en la BD; los objetos antiguos con el barrio escrito a mano siguen funcionando (con la tarifa más alta). |
| Los **puntos de recogida** los inserta la migración | Son lugares públicos (bibliotecas, mercados y centros cívicos), datos de referencia como las categorías: existen también en producción y `resetDb()` no los vacía. Llevan coordenadas exactas, porque son públicos. Para cambiarlos: una migración nueva. |
| `entrega` es **0..1 por reserva** (`reserva_id` único) | Cada solicitud nueva crea su entrega en la misma transacción que la reserva. Las reservas anteriores a US-05.01 no tienen entrega ni `modo_entrega`. |
| `franja` vale `HH:MM-HH:MM` o `NULL` («Lo antes posible») | Solo tiene sentido con rider. Las franjas son de 2 h, de 9:00 a 21:00, del día de inicio. `CHECK` de formato en la BD. |
| `direccion_destino`, `barrio_destino` y `tarifa` solo se rellenan con rider | El arrendatario escribe la dirección y el barrio de entrega; la **tarifa la calcula el servidor**: distancia en línea recta entre los centros de los dos barrios × 1,3, redondeada a 1 decimal (la que se muestra), hasta 2 km 3,00 €, de 2 a 5 km 5,00 € y más de 5 km 7,00 €. `CHECK (tarifa > 0)` cuando no es `NULL`. |
| `reserva.precio_total` **sigue siendo solo el alquiler** | La tarifa vive en `entrega.tarifa`; el pago (US-07.01) suma las dos cosas. |
| La entrega y el punto de recogida **no se pueden borrar** si hay reservas | `ON DELETE RESTRICT`: las reservas son historial. |

`estado`, `rider_id`, `codigo_entrega`, `intentos_codigo` y la hora de cada paso los añade US-05.02 (#288) con la migración `seguimiento_entrega` (ver la sección siguiente). `rider_id` iba a ser de US-10.01 (#292), pero lo crea US-05.02 porque lo necesita para los permisos; US-10.01 solo lo rellena al aceptar el trabajo. `sentido` (ida y vuelta) y `hora_programada` quedan sustituidos por `franja`.

## Seguimiento de la entrega (Sprint 2 · US-05.02 · #288)

Columnas nuevas de `entrega`, en la migración `seguimiento_entrega`. Es solo una máquina de estados, sin mapa (#67).

**Estados y quién hace cada paso:**

| Modo | Pasos | Quién |
|---|---|---|
| Rider | `pendiente` → `asignada` | US-10.01: el rider acepta el trabajo y se guarda en `rider_id`. |
| Rider | `asignada` → `recogida` → `en_camino` | El rider de la entrega, en orden. |
| Rider | `en_camino` → `entregada` | El rider, con el código de 6 cifras que le enseña el arrendatario. |
| Domicilio o punto de recogida | `pendiente` → `entregada` | El arrendatario, con «Ya tengo el objeto». |

Al llegar a `entregada`, la reserva pasa de `pagada` a `en_curso` en la misma transacción. Con «He devuelto el objeto» (o, en un punto de recogida, al dejarlo en la taquilla de la vuelta, bug #738), el arrendatario la pasa de `en_curso` a `finalizada` y se guarda `devuelta_en`: a partir de ahí, las dos personas pueden valorarla (US-08.01 y US-08.02).

| Decisión | Por qué |
|---|---|
| Una columna con la hora de cada paso, no una tabla de historial | Los estados son pocos y fijos, y no se puede volver atrás: el seguimiento sale en una sola consulta. |
| El seguimiento empieza con la reserva `pagada` | Lo dice la historia: «despliega una reserva pagada y pulsa "Ver entrega"». |
| Cada paso cambia solo si la entrega sigue en el estado anterior (`updateMany` con el estado de partida) | No se puede saltar ni volver atrás un estado, ni con un doble clic ni con dos peticiones a la vez. |
| `codigo_entrega`: 6 cifras con `node:crypto`, al crear una entrega con rider | No se puede adivinar. Solo lo ve el arrendatario, y deja de salir al entregarse (es de un solo uso). |
| `intentos_codigo`: como mucho 5 | Con 6 cifras hay un millón de códigos: sin límite, se podrían probar todos. Al quinto fallo, el código queda bloqueado. |
| El arrendatario puede generar un código nuevo antes de la entrega | Si el código se bloquea, la entrega no se queda «En camino» para siempre: el código nuevo sustituye al anterior y vuelve a dar 5 intentos. |
| `CHECK` en la BD | El código son 6 cifras; los intentos, de 0 a 5; `entregada` siempre tiene `entregada_en` (y al revés); y `devuelta_en` solo con la entrega `entregada`. |
| `rider_id` con `ON DELETE RESTRICT` | Las entregas son historial, como las reservas. |

En Prisma, los campos nuevos son `status` (enum `DeliveryStatus`: `pending`, `assigned`, `picked_up`, `on_the_way`, `delivered`), `riderId`, `deliveryCode`, `codeAttempts`, `assignedAt`, `pickedUpAt`, `onTheWayAt`, `deliveredAt` y `returnedAt`.

**API** (`:id` es el de la reserva, como en US-10.01). Todas con sesión:
- `GET /api/entregas/:id`: `{ reservationId, role, item, startDate, endDate, reservationStatus, mode, slot, renter, owner, pickupAddress, status, steps, returnedAt, rider, deliveryCode }`.
  - `role`: quién lo mira (`renter`, `owner` o `rider`), para saber qué botones enseñar.
  - `item` es `{ id, title }`; `renter`, `owner` y `rider` son `{ id, username }` (`rider`, `null` sin rider).
  - `slot`: con rider, `"HH:MM-HH:MM"` o `"asap"`, como en US-05.01; sin rider, `null`.
  - `pickupAddress`: solo al arrendatario y sin rider: la dirección del objeto (domicilio) o «nombre, dirección» del punto de recogida. A los demás, `null`.
  - `steps` son los pasos del modo en orden, cada uno con su hora (`at`) o `null`.
  - `deliveryCode` solo sale al arrendatario, con rider y antes de entregarse.
- `POST /api/entregas/:id/estado`, el rider: `{ "status": "picked_up" | "on_the_way" | "delivered", "code"?: "123456" }`. El estado tiene que ser exactamente el siguiente; `delivered` necesita el código.
- `POST /api/entregas/:id/recibida`, el arrendatario: «Ya tengo el objeto» (domicilio o punto de recogida).
- `POST /api/entregas/:id/devuelta`, el arrendatario: «He devuelto el objeto».
- `POST /api/entregas/:id/codigo`, el arrendatario: código nuevo, con rider y antes de entregarse. El anterior deja de valer y los intentos vuelven a 0.

Las cinco devuelven el seguimiento actualizado. Errores:
- **400**: estado desconocido (`field: "status"`); código que no son 6 cifras (`field: "code"`, no cuenta como intento); código incorrecto (`field: "code"`, cuenta y dice cuántos intentos quedan).
- **401**: sin sesión.
- **403**: no es de la reserva ni su rider, o la acción no le toca (por ejemplo, el arrendatario no avanza los pasos del rider).
- **404**: la reserva no existe o no tiene entrega (las anteriores a US-05.01).
- **409**: no es el paso siguiente, la reserva no está pagada, «He devuelto» sin estar en curso, «Ya tengo el objeto» con rider, el código bloqueado, o un código nuevo sin rider o con la entrega ya hecha.

**Tiempo real:** después de guardar cada cambio, el service avisa con el canal de T14 (`publish`, ver `docs/arquitectura.md`) a las dos personas de la reserva y a su rider, si lo hay. El evento es `entrega.estado` con `{ reservationId, status, at }`: `status` es el nuevo estado de la entrega o `finished` al devolver el objeto. Nunca lleva el código: el frontend, al recibirlo, vuelve a pedir el `GET`. Si el cambio se rechaza, no se avisa a nadie.

**Datos de demo:** tres reservas pagadas, una de cada modo, con la entrega pendiente: la «Bicicleta de montaña talla M» (punto de recogida), el «Cortacésped eléctrico» (domicilio) y la «Hidrolimpiadora Kärcher» (rider). La de rider ya tiene asignado el rider aceptado de la demo (dani en el seed de desarrollo y pau en el de producción), con `assignDemoRider`, como si hubiera aceptado el trabajo (US-10.01). Repetir el seed deja el seguimiento otra vez al principio.

## Tabla `valoracion` (Sprint 2 · #295 y #298)

Se crea en la migración `crea_valoracion` (US-08.01). Una sola tabla para las dos valoraciones de un alquiler: el arrendatario valora el alquiler (`tipo = alquiler`, US-08.01) y el propietario valora al arrendatario (`tipo = usuario`, US-08.02).

| Decisión | Por qué |
|---|---|
| Clave única `(reserva_id, autor_id)` | Cada persona valora un alquiler una sola vez. Lo impide la BD, así que también funciona con un doble clic. |
| `valorado_id` es la otra parte: el propietario cuando valora el arrendatario, y el arrendatario cuando valora el propietario | La valoración va siempre a una persona: así se puede calcular la media de lo que ha recibido cada usuario. |
| El `tipo` lo decide el backend por la sesión, no lo envía el frontend | Nadie puede valorar con un tipo que no le toca. |
| `CHECK` en la BD: `puntuacion` entre 1 y 5 y `autor_id <> valorado_id` | El backend también lo valida, pero así la BD nunca guarda una puntuación imposible ni una valoración a uno mismo. |
| Solo se valora un alquiler `finalizada` | Lo comprueba el backend (409): la BD no sabe en qué estado estaba la reserva al valorarla. |
| `Restrict` con la reserva y los usuarios | Las valoraciones son historial, como las reservas. |

En Prisma, el modelo es `Rating` y el enum `RatingType` (`rental`, `user`).

**API:**
- `POST /api/reservas/:id/valoracion`, con sesión, y el cuerpo `{ "score": 1-5, "comment"?: "…" }`. Sirve para las dos partes: si quien valora es el arrendatario, se guarda con `type: "rental"`; si es el propietario, con `type: "user"`. Devuelve **201** con `{ id, reservationId, type, score, comment, createdAt }`. Errores:
  - **400** con `field: "score"` o `field: "comment"`;
  - **401** sin sesión;
  - **403** si no has participado en el alquiler («Solo quien ha participado en este alquiler puede valorarlo.»);
  - **404** si el alquiler no existe;
  - **409** si no está finalizado o ya lo has valorado.
- `GET /api/usuarios/me/reservas`: cada reserva lleva dos valoraciones, cada una `{ score, comment, createdAt }` o `null`:
  - `myRating`: la que ha escrito el usuario. Con `status: "finished"` y `myRating: null`, el frontend enseña «Valorar».
  - `receivedRating`: la que le ha puesto la otra parte.

**Media de un usuario:** `getUserRating(userId)` de `ratingService` devuelve `{ average, count }` con todas las valoraciones que ha **recibido**, como propietario y como arrendatario. `average` va redondeada a un decimal, y es `null` si no tiene ninguna. La calcula la BD con `AVG` y `COUNT` sobre el índice de `valorado_id`. Es el campo `rating` del perfil público (US-01.4): `profileService` la llama al montar el perfil.

## Tabla `retirada_objeto` y `reserva.motivo_cancelacion` (Sprint 2 · #317)

Las crea la migración `retirada_objeto_por_admin` como parte de US-11.03 (#305): el admin retira un objeto indicando un motivo. Guarda quién lo retiró, por qué y cuándo; el propietario lo ve en «Mis objetos». Un objeto que retira su propietario (US-02.03) **no** tiene fila aquí.

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `id` | UUID | sí | PK | Identificador |
| `objeto_id` | UUID | sí | FK → `objeto.id`, único, borrado restringido | Una sola retirada por objeto |
| `admin_id` | UUID | sí | FK → `usuario.id`, borrado restringido | Admin que lo retiró |
| `motivo` | enum `motivo_retirada`: `posible_estafa`, `prohibido`, `enganoso`, `otro` | sí | | Motivo que ve el propietario |
| `detalles` | texto (≤ 500) | no | `CHECK`: obligatorio y no en blanco si `motivo = otro` | Explicación para el propietario |
| `retirado_en` | fecha y hora | sí | por defecto «ahora» | Cuándo se retiró |

Además, `reserva` gana la columna `motivo_cancelacion` (enum `motivo_cancelacion`, `objeto_retirado` y, desde US-05.05, `entrega_sin_elegir`; opcional, `null` en el resto de reservas) para que las dos partes sepan por qué se canceló una reserva sin que nadie la cancelase.

| Decisión | Por qué |
|---|---|
| **Reservas activas al retirar un objeto** | Retirar es atómico (una transacción): el objeto pasa a `retirado`, se guarda la retirada y las reservas `pendiente` y `aceptada` del objeto pasan a `cancelada` con `motivo_cancelacion = objeto_retirado`. El pago de las `pendiente` pasa a `liberado` y, ya confirmada la transacción, se suelta su bloqueo en la tarjeta (si Stripe no responde, la retirada vale igual y el bloqueo caduca solo; los pagos de demo no llaman a la pasarela). Las `pagada`, `en_curso` y `finalizada` **no se tocan**: ya tienen pago, entrega o historial detrás y su cierre, y el reembolso, se resuelven con cancelación y penalización (US-04.05) y las incidencias. Esto difiere de la retirada por el propietario (US-02.03), que se bloquea si hay reservas activas: el admin retira por moderación y no puede esperar a que se resuelvan. |
| La retirada es una transición única | El backend actualiza el objeto con `WHERE estado <> 'retirado'`: si dos admins retiran a la vez, solo uno lo consigue y el otro recibe un 409. |
| `retirada_objeto` es historial | Un objeto o un admin con retirada **no se pueden borrar**. |
| El propietario no ve qué admin fue | La API de «Mis objetos» devuelve solo `motivo`, `detalles` y `retirado_en`, nunca el `admin_id`. |

En Prisma, los modelos son `ItemModeration` y los enums `WithdrawalReason` (`scam`, `prohibited`, `misleading`, `other`) y `CancellationReason` (`item_withdrawn`).

## Tabla `cancelacion` (Sprint 2 · #308)

Se crea en la migración `crea_cancelacion` como parte de US-04.05 (#64, tarea T28). Una fila por reserva cancelada: quién la canceló, cuándo y qué penalización y reembolso se aplicaron. Está en una **tabla aparte**, no en columnas de `reserva`, para no chocar con las historias que también modifican `reserva` (T9, T13 y T37).

Quién puede cancelar qué, y lo que pasa con el dinero:

| Reserva | Quién cancela | Penalización | `pago.estado` | Fianza |
|---|---|---|---|---|
| `pendiente` (importe bloqueado) | Solo el arrendatario (el propietario la rechaza) | Ninguna | `liberado` (se suelta el bloqueo) | No se toca |
| `aceptada` del flujo anterior (sin pago) | Cualquiera de los dos | Ninguna | Sin pago | Sin fianza |
| `pagada` | Cualquiera de los dos | % del precio del alquiler según los días que faltan | `reembolsado` si se devuelve algo | `retenida` → `liberada`; `cobrada` → `devuelta`; `pendiente` → `liberada` |
| `rechazada`, `caducada`, `cancelada`, `en_curso`, `finalizada` | Nadie | | | |

Los días que faltan se cuentan desde hoy hasta `fecha_inicio` con la fecha de España. **Menos de 3 días: 100 %; de 3 a 7: 35 %; 8 o más: 0 %** (sin fianza ni entrega). La recibe la otra persona:
- Cancela el **arrendatario** de una reserva pagada: se le devuelve `importe_alquiler + importe_entrega − penalización`. La entrega se devuelve **siempre entera**.
- Cancela el **propietario**: se le devuelve todo al arrendatario y la penalización **solo se registra** a su cargo, no se cobra (decisión de Alex en #308, que cierra el «pendiente de decidir» de AGENTS.md).

| Decisión | Por qué |
|---|---|
| `reserva_id` es **único** | Una reserva se cancela una vez; la BD lo garantiza aunque dos personas cancelen a la vez (el backend bloquea la reserva y la segunda recibe `409`). |
| Se guarda una fila también si cancelar es **gratis** (`porcentaje = 0`, importes a 0) | Así las dos personas ven siempre quién canceló y cuándo. |
| `cancelada_por` es el arrendatario o el propietario | No hay otra forma de cancelar: la retirada de un objeto por el admin (US-11.03) usa su propio campo. |
| `reembolso` es lo devuelto **al arrendatario** | Con la penalización a cargo del propietario, es todo lo pagado. Si no hay pago, vale `0.00`. |
| `CHECK` en la BD: `porcentaje IN (0, 35, 100)`, `penalizacion >= 0` y `reembolso >= 0` | El backend también lo valida, pero así la BD nunca guarda datos imposibles. |
| Una reserva o un usuario con cancelación **no se pueden borrar** | Es el historial de lo que se devolvió y se debe. |
| Las **fechas quedan libres** | `cancelada` no está entre los estados que ocupan las fechas (`aceptada`, `pagada` y `en_curso`). |

En Prisma, el modelo es `Cancellation` (`reservationId`, `cancelledById`, `cancelledAt`, `penaltyPercent`, `penaltyAmount`, `refundAmount`).

**API** (con sesión; solo el arrendatario o el propietario; `403` si no es de la reserva, `404` si no existe):
- `GET /api/reservas/:id/cancelacion` → lo que costaría cancelar hoy, desde la posición de quien pregunta, calculado con la misma función que al cancelar:
  ```json
  { "daysUntilStart": 5, "penaltyPercent": 35, "penaltyAmount": "7.00",
    "refundAmount": "13.00", "free": false, "releasesHold": false }
  ```
  `free` es `true` en una pendiente o una aceptada sin pago; `releasesHold`, en una pendiente con el importe bloqueado. `refundAmount` es lo que recibe el arrendatario.
- `POST /api/reservas/:id/cancelar` (sin cuerpo) → la reserva, con la forma de «Mis solicitudes», en `cancelled` y con `cancellation`.
- Los dos responden `409 { "error": "Esta reserva ya no se puede cancelar." }` si el estado no lo permite (también si el propietario cancela una pendiente) y, el POST, `502 { "error": "No se ha podido cancelar. Inténtalo de nuevo." }` si falla la pasarela: **todo se deshace** y la reserva no cambia.
- En las reservas de «Mis solicitudes» (y en las que devuelven aceptar y rechazar) hay un campo nuevo, `cancellation`: `null` salvo en las canceladas, donde vale `{ "by": { "id", "username" }, "at", "penaltyPercent", "penaltyAmount", "refundAmount" }`.

Al cancelar se avisa en tiempo real (`entrega.estado` con `status: "cancelled"`, como en el seguimiento de US-05.02) al arrendatario, al propietario y, si ya había aceptado el trabajo, al rider. El seguimiento de una reserva cancelada lo dice y no deja hacer nada más (#406).

Antes de cancelar se caducan las solicitudes pendientes vencidas del usuario (#343), así que una pendiente que ya venció da `409`. Las llamadas a la pasarela se hacen dentro de la transacción, antes de confirmar: primero la fianza (soltar un bloqueo se puede repetir sin riesgo) y, lo último, el reembolso del alquiler.

**Pagada cuyo inicio pasó sin entrega (bug #736):** con el inicio ya pasado no se puede cancelar (`409`), así que una reserva `pagada` en la que nadie entregó el objeto (ningún rider aceptó o no lo recogió, o el propietario no lo dejó en el armario) se quedaba pagada para siempre. Ahora se cancela sola, como la cancelación automática de US-05.05: si va **por rider o a un punto de recogida**, está `pagada`, su `fecha_inicio` es anterior a hoy en España (el propio día de inicio aún se puede entregar) y la entrega sigue `pendiente` (ningún rider la aceptó) o, por rider, `asignada` **sin fotos de la entrega confirmadas** por el propietario (`foto_estado` de la fase `entrega` con `confirmada_en`; sin ellas el rider no puede marcar «Recogido», así que el objeto no pudo salir), pasa a `cancelada` **sin motivo** (`motivo_cancelacion` `NULL`), sin fila en `cancelacion` y con todo devuelto: alquiler y tarifa en un solo reembolso y la fianza según su estado (igual que `entrega_sin_elegir`). No se cancelan las que tienen una otra entrega sin elegir (eso es US-05.05, con su aviso) ni las de punto de recogida en las que el propietario dejó el objeto en la taquilla de la ida (sí entregó); si solo había una taquilla guardada y vacía, se suelta. **Límite conocido:** con **recogida en casa del propietario** no se cancela nunca sola, porque la entrega solo cambia cuando el arrendatario pulsa «Ya tengo el objeto»: quien recibe el objeto en mano y no lo marca se quedaría el objeto y el reembolso. Ahí el arrendatario tiene la incidencia y el admin. Lo mismo con **rider `asignada` y las fotos de la entrega confirmadas**: «Recogido» lo marca el rider, no el propietario, y un rider (o una segunda cuenta de rider del propio arrendatario) podría llevarse el objeto sin marcarlo; como no se sabe si cambió de manos, no se cancela sola (review de #795). Lo hacen `GET /api/notificaciones` y `GET /api/usuarios/me/reservas` de cualquiera de las dos partes, con la misma transacción bloqueada y vuelta a comprobar: el reembolso y los avisos salen una sola vez y, si la pasarela falla, no cambia nada y la siguiente lectura lo reintenta. Avisa a los dos en la campana con el tipo `solicitud_cancelada` («Se ha cancelado tu solicitud de {objeto} porque no se entregó antes del inicio. Te hemos devuelto todo.» y, al propietario, «Se ha cancelado la solicitud de {objeto} de {arrendatario} porque no se entregó antes del inicio.») y en tiempo real a los dos y al rider, si había aceptado. <!-- Bug #736: cancelación automática sin entrega. Generado con asistencia de IA – revisado por Alex, 14/12/2026 -->

**Datos de demo:** `DEMO_RESERVATIONS` incluye, dos pagadas que jordi alquila a marta (bruno a ana en local) y que solo usa cancelar: la «Tabla de paddle surf hinchable» a 12 días (cancelar es gratis) y la «Silla de coche para bebé» a 4 días (penalización del 35 %), y una ya **cancelada** por bruno con su fila de `cancelacion` («Tienda de campaña»: 35 % de 16 € = 5,60 € para ana, 10,40 € devueltos a bruno). Repetir el seed rehace las cancelaciones.

## Trabajos del rider (Sprint 2 · US-10.01 · #292)

No añade tablas ni columnas: usa `entrega.rider_id`, `estado` y `asignada_en` de US-05.02. Un **trabajo** es una reserva `pagada` con `modo_entrega = rider`, su entrega `pendiente` y sin `rider_id`, y `fecha_inicio` de hoy en adelante (hoy en España). Solo los riders con la solicitud `aceptada` ven y aceptan trabajos, y nunca los suyos (su objeto o su reserva).

**API** (con sesión; `:id` es el de la reserva, como en `/entregas/:id`):
- `GET /api/trabajos`: `{ jobs: [{ id, item: { id, title }, startDate, slot, fee, pickupNeighborhood, deliveryNeighborhood }] }`, sin direcciones. Por `startDate`; el mismo día, `"asap"` primero y luego por franja.
- `POST /api/trabajos/:id/aceptar`, sin cuerpo: `{ job }` como en «mios», con `status: "assigned"`. Guarda `rider_id`, pasa la entrega a `asignada` y guarda `asignada_en`. Avisa con `entrega.estado` (como US-05.02) al arrendatario, al propietario y al rider. Aceptar otra vez uno propio devuelve `200` sin cambiar nada.
- `GET /api/trabajos/mios`: los del rider que aún no ha entregado, con `pickupAddress` (`objeto.direccion`), `deliveryAddress` y `status` de la entrega. Por `startDate`. Sin las reservas canceladas ni, desde US-10.02 (#604), las entregadas.
- `GET /api/trabajos/hechos` (US-10.02, #604): las entregas del rider en estado `entregada` (`entrega.entregada_en`), de la más reciente a la más antigua. Misma forma que la lista de trabajos más `deliveredAt`, sin direcciones.
- `GET /api/trabajos/ganancias` (US-10.04, #605): `{ week, month, total, byMonth }`, cada cifra como `{ amount: "12.00", deliveries: 3 }` y `byMonth` como `[{ month: "2026-12", amount, deliveries }]`, del mes más reciente al más antiguo. Suma `entrega.tarifa` de sus entregas `entregada`, por el día de `entrega.entregada_en` en hora de Madrid; la semana va de lunes a domingo. No guarda nada: se calcula en cada consulta.

Errores: **401** sin sesión; **403** «Solo los riders aceptados pueden ver los trabajos.» a cualquier otra cuenta; **404** si la reserva no existe, el id no es válido o no es un trabajo de rider (no va con rider, nunca se pagó o es del propio rider); **409** «Ya asignado a otro rider.» si otro rider se ha adelantado o ya no está disponible (cancelada o ya empezada).

| Decisión | Por qué |
|---|---|
| Aceptar es un solo `UPDATE` condicional (`rider_id IS NULL`, entrega `pendiente`, reserva pagada, con rider y sin empezar) que bloquea la reserva con `FOR SHARE` | Si dos riders aceptan a la vez, PostgreSQL vuelve a comprobar la condición al desbloquear la fila: solo uno cambia algo y el otro recibe el `409`. Una cancelación a la vez espera al `UPDATE`. |
| Sin direcciones hasta aceptar | Lo dice la historia (#78): hasta entonces, solo los barrios. |

**Datos de demo:** dos trabajos disponibles (`DEMO_RIDER_JOBS`) sobre objetos que no usa ningún otro e2e: la «Máquina de coser Singer» (Sants → Gràcia, «Lo antes posible», mañana) y la «Barbacoa de carbón portátil» (Les Corts → Poblenou, 17:00-19:00, pasado mañana), de ana en local (marta en producción), solicitadas por vecino5 y vecino6. Hay un segundo rider aceptado para el caso de dos riders con el mismo trabajo: oscar en local (con dani) y ona en producción (con pau). Repetir el seed los deja otra vez sin rider.

## Tabla `notificacion` (Sprint 3 · US-06.03 · #71)

Se crea en la migración `crea_notificacion` como parte de US-06.03 (#71, tarea S3-T7 #466). Una fila por aviso de la campana.

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `id` | `uuid` | sí | PK | |
| `usuario_id` | `uuid` | sí | FK → `usuario`, se borra con él | Quién lo recibe |
| `tipo` | enum `tipo_notificacion` | sí | `solicitud_recibida`, `solicitud_aceptada`, `solicitud_rechazada`, `solicitud_cancelada`, `estado_entrega`, `valoracion_recibida`, `incidencia_abierta` (US-09.01), `entrega_sin_rider`, `otra_entrega_ofrecida` (US-05.04), `entrega_elegida`, `entrega_sin_elegir` (US-05.05), `incidencia_resuelta` (US-11.04), `fianza_liberada` (US-09.05), `ampliacion_solicitada` (US-04.06), `ampliacion_aceptada`, `ampliacion_rechazada` (US-04.10), `verificacion_pedida` (US-01.5), `verificacion_aprobada`, `verificacion_rechazada` (US-11.06) | Qué ha pasado; decide a qué pantalla lleva |
| `mensaje` | `varchar(300)` | sí | | El texto que se ve, ya montado (p. ej. «Han aceptado tu solicitud de Taladro percutor Bosch») |
| `reserva_id` | `uuid` | no | FK → `reserva`, se borra con ella | La solicitud de la que habla |
| `leida` | `boolean` | sí | por defecto `false` | Resaltada y contada en la campana mientras es `false` |
| `creada_en` | `timestamp` | sí | por defecto ahora; índice con `usuario_id` | Orden de la lista |

**Qué genera una notificación** (lo dice la historia; nadie recibe aviso de lo que acaba de hacer él mismo):

| Acción | Recibe | Texto |
|---|---|---|
| Solicitar (`POST /api/reservas`) | Propietario | «{arrendatario} te ha enviado una solicitud de {objeto}» |
| Aceptar | Arrendatario | «Han aceptado tu solicitud de {objeto}» |
| Rechazar, o aceptar otra con fechas solapadas | Arrendatario | «Han rechazado tu solicitud de {objeto}» |
| Cancelar | La otra parte | «{quien cancela} ha cancelado la solicitud de {objeto}» |
| El rider acepta, recoge, va de camino o entrega | Los dos | «Un rider ha aceptado la entrega de…», «El rider ha recogido…», «… va de camino», «Se ha entregado…» |
| «Ya tengo el objeto» / «He devuelto el objeto» | Propietario | «{arrendatario} ya tiene tu {objeto}» / «{arrendatario} ha devuelto tu {objeto}» (los mismos que los correos de US-06.04) |
| Valorar | Quien recibe la valoración | «{autor} te ha valorado por el alquiler de {objeto}» |
| Abrir una incidencia (US-09.01) | Arrendatario | «{propietario} ha abierto una incidencia en el alquiler de {objeto}» |
| Un admin resuelve una incidencia (US-11.04) | Los dos | «Incidencia de {objeto} resuelta: …» con la decisión y el comentario (ver la tabla `incidencia`) |
| Pasan 24 h sin que ningún rider acepte la entrega (US-05.04) | Propietario | «Ningún rider ha aceptado la entrega de {objeto}» (`entrega_sin_rider`) |
| El propietario ofrece otra entrega (US-05.04) | Arrendatario | «{propietario} te ofrece otra entrega para {objeto}» (`otra_entrega_ofrecida`) |
| El arrendatario elige la otra entrega (US-05.05) | Propietario | «{arrendatario} ha elegido {recogida en tu domicilio / el punto de recogida {punto}} para {objeto}.» (`entrega_elegida`) |
| Cancelación automática por no elegir la otra entrega (US-05.05) | Los dos | Arrendatario: «Se ha cancelado tu solicitud de {objeto} porque no elegiste la entrega.» y, si había pago, « Te hemos devuelto todo.»; propietario: «Se ha cancelado la solicitud de {objeto} porque {arrendatario} no ha elegido la entrega.» (`entrega_sin_elegir`) |
| Pedir un rider para devolver el objeto (US-05.10) | Propietario | «{arrendatario} ha pedido un rider para devolverte {objeto}» (`estado_entrega`) |
| «Ya no necesito rider» (US-05.10) | Propietario | «{arrendatario} ya no necesita rider para devolver {objeto}» (`estado_entrega`) |
| «Ha vuelto en buen estado» (US-09.05) | Arrendatario | «{propietario} ha confirmado que {objeto} ha vuelto en buen estado. Tu fianza está liberada.» o, si estaba cobrada, «… Te hemos devuelto la fianza.» |
| Pedir la verificación de identidad (US-01.5) | Todos los admins activos | «{usuario} ha pedido verificar su identidad» (`verificacion_pedida`, lleva a `/admin/verificaciones`) |
| Un admin aprueba o rechaza la verificación (US-11.06) | Quien la pidió | `verificacion_aprobada` / `verificacion_rechazada`, con el motivo; llevan a `/perfil` |

Las historias del Sprint 3 que avisan (US-05.04, US-05.05, US-09.01, US-09.05 y US-11.04) añaden su tipo al enum y llaman a `notify()` de `notificationService` con sus textos.

**API** (con sesión; cada usuario solo ve y toca las suyas):
- `GET /api/notificaciones`: `{ unreadCount, notifications: [{ id, type, message, read, createdAt, reservationId, link }] }`, de la más reciente a la más antigua, como mucho las 50 últimas. `unreadCount` cuenta todas las no leídas. `link` es la pantalla a la que lleva: `/entregas/:id` si es de la entrega; `/mis-solicitudes?pestana=enviadas|recibidas&solicitud=:id` (la pestaña de quien la recibe) si es de una solicitud; `/mis-solicitudes` si no tiene reserva.
- `PATCH /api/notificaciones/:id/leida`, sin cuerpo: **204**, también si ya estaba leída. **404** «No existe esa notificación.» si no existe, es de otro usuario o el id no es válido.
- Tiempo real (ADR 0004): al crearse, se publica `notificacion.nueva` con `{ unreadCount, notification }` (el mismo formato que la lista) solo a quien la recibe, por `GET /api/eventos/stream`.

| Decisión | Por qué |
|---|---|
| `link` no se guarda: lo calcula la API con `tipo` y `reserva_id` | Así la BD no guarda rutas del frontend; si cambian, solo cambia `notificationService`. |
| Se crean después de guardar la acción y si fallan no la hacen fallar | El aviso es secundario: aceptar, cancelar o valorar no puede fallar porque no se guarde la notificación (se registra en el log). Lo mismo pedirá US-06.04 para los correos. |
| El mensaje se guarda ya montado | Es el texto del momento: si el objeto cambia de nombre después, el aviso sigue diciendo lo que pasó. |

**Datos de demo:** `upsertDemoNotifications` crea los avisos de las solicitudes de `DEMO_RESERVATIONS`, con los mismos textos que la API: las pendientes y aceptadas sin leer, y el resto leídas. Repetir el seed los vuelve a dejar igual.

## Tabla `foto_estado` (Sprint 3 · US-09.02 · #454)

Fotos del estado del objeto, en la migración `fotos_estado`. El propietario las sube en «Entrega de {objeto}» (el seguimiento de US-05.02) antes de que el objeto salga de sus manos, para tener pruebas si vuelve dañado (US-09.01). Con la fase `devolucion` (US-09.03, #448, tarea #455) puede subir otras cuando se lo devuelven, para compararlas; estas son opcionales.

| Columna | Qué guarda |
|---|---|
| `reserva_id` | La reserva (`ON DELETE RESTRICT`: son pruebas de una posible incidencia). |
| `subida_por` | Quién la subió: siempre el propietario del objeto. |
| `fase` | `entrega` (antes de entregar) o `devolucion` (al recibirlo de vuelta). |
| `clave` | Clave del fichero en el bucket, única, como `foto_objeto.clave` (ADR 0002). Las subidas van a `reservas/<id>/<fase>/<uuid>.<ext>`. |
| `orden` | De 1 a 5 (`CHECK`), único por reserva y fase: como mucho 5 fotos por fase. |
| `confirmada_en` | `null` mientras se pueden quitar fotos. Al pulsar «Confirmar fotos» se rellena en todas las de la fase a la vez, y desde entonces no se pueden cambiar. |

En Prisma es `StatePhoto` (`reservationId`, `uploadedById`, `phase`, `key`, `order`, `createdAt`, `confirmedAt`) con el enum `StatePhotoPhase` (`delivery`, `return`).

**API** (con sesión; `:id` es el de la reserva, como en `/entregas/:id`; `:fase` es `entrega` o `devolucion`):
- `GET /api/entregas/:id/fotos`: `{ delivery: { photos: [{ id, order, url, createdAt }], confirmedAt, canEdit }, return: { …lo mismo, editableUntil } }`. `editableUntil` es hasta cuándo puede cambiarlas quien mira (48 h desde la devolución), o `null` si ahora no puede. La ven el propietario y el arrendatario, no el rider; el arrendatario, solo las fotos ya confirmadas. `url` es la URL de lectura (1 h) o `null` sin almacenamiento. `canEdit` dice si quien mira puede subir, quitar o confirmar ahora.
- `POST /api/entregas/:id/fotos/:fase/subida` con `{ contentType, size }`: `{ key, uploadUrl, expiresIn }`, como la subida de las fotos de un objeto.
- `POST /api/entregas/:id/fotos/:fase` con `{ key }`: comprueba el fichero subido (tipo real, tamaño) y guarda la foto con el siguiente orden libre.
- `DELETE /api/entregas/:id/fotos/:fase/:fotoId`: quita una foto sin confirmar (también del bucket).
- `POST /api/entregas/:id/fotos/:fase/confirmar`: «Confirmar fotos». Devuelve lo mismo que el `GET`.

Solo el propietario cambia las fotos. Las de la **entrega**, con la reserva `aceptada` o `pagada` y la entrega `pendiente` o `asignada` (antes de que el rider la recoja o de «Ya tengo el objeto»). Las de la **devolución**, con la reserva `finalizada` y en las 48 h siguientes a `devuelta_en`: con una incidencia abierta se pueden subir (son sus pruebas), pero no con la fianza ya liberada, devuelta o ejecutada (decisión del 02/12); sin fianza, sí. Errores: **400** sin fotos al confirmar («Sube al menos una foto.»), tipo o tamaño no válidos, o clave de otra carpeta; **403** a quien no es el propietario («Solo el propietario puede subir las fotos del estado.») o, en el `GET`, al rider y a cualquier otra persona; **404** reserva, fase o foto que no existe; **409** fotos ya confirmadas, el objeto ya ha salido («Las fotos de la entrega se suben antes de entregar el objeto.»), fuera del plazo de la devolución («Las fotos de la devolución se suben en las 48 h siguientes a la devolución.»), con la fianza resuelta («La fianza ya está resuelta: no se pueden subir más fotos de la devolución.») o ya hay 5.

**Obligatorias (decisión del 27/11, aceptada por Kai en la revisión de #459):** sin las fotos de la entrega confirmadas, «Ya tengo el objeto» (`POST /api/entregas/:id/recibida`) y el paso del rider a `picked_up` responden **409** «El propietario todavía no ha subido las fotos del estado.». Para avisarlo antes de pulsar, `GET /api/entregas/:id` devuelve `deliveryPhotosConfirmed` a las tres personas (también al rider, que no ve las fotos). Si una foto se guarda justo después de «Confirmar fotos», se deshace (también del bucket) con **409**: si no, quedaría sin confirmar y ya no se podría quitar.

Al desplegarlo, las reservas pagadas que ya existan con la entrega pendiente necesitan que su propietario suba las fotos antes de entregar: hay que decirlo en la release.

| Decisión | Por qué |
|---|---|
| Una fila por foto, con `confirmada_en` en cada una | Las fotos de una fase se confirman juntas con un solo `UPDATE … WHERE confirmada_en IS NULL`: con un doble clic, el segundo no cambia nada. |
| La clave la decide el backend | Como en las fotos de los objetos (ADR 0002): el cliente no puede escribir en otra carpeta. |
| `orden` único por reserva y fase | Si se guardan dos fotos a la vez, el índice para a la segunda (409) en lugar de pasar de 5. |

**Datos de demo:** la bici, el cortacésped y la hidrolimpiadora pagadas (las del seguimiento) tienen las fotos de la entrega confirmadas desde el día antes, con las claves de las fotos del propio objeto para que se vean imágenes reales (en local, una clave de ejemplo sin imagen). La «Tabla de paddle surf hinchable» de marta (ana en local), pagada por jordi, no tiene fotos: sirve para enseñar cómo se suben. Repetir el seed vuelve a dejarlas así.

## Tabla `incidencia` y fianza retenida 48 h (Sprint 3 · US-09.01 · #456)

Migración `incidencias`. El propietario abre una incidencia desde «Mis solicitudes» → «Recibidas» con el alquiler `en_curso` o `finalizada` hace menos de 48 h.

| Columna | Qué guarda |
|---|---|
| `reserva_id` | La reserva, **única**: una incidencia por alquiler, como prevé el diagrama. `ON DELETE RESTRICT`. |
| `abierta_por` | Quién la abrió: el propietario (la del arrendatario es US-09.04). |
| `tipo` | `danio`, `retraso_devolucion` o `no_devolucion` («Daño», «Retraso en la devolución», «No devolución»). |
| `descripcion` | De 1 a 2000 caracteres, sin espacios en los extremos; `CHECK` de que no está en blanco. |
| `estado` | `abierta` al crearla; `resuelta` la pone el admin (US-11.04). |
| `decision`, `comentario_resolucion`, `resuelta_por`, `resuelta_en` | La resolución del admin (US-11.04, #457, migración `resolucion_incidencia`): `devolver_arrendatario` o `dar_propietario`, un comentario de 1 a 1000 caracteres, quién y cuándo. Un `CHECK` obliga a que una resuelta tenga las cuatro y una abierta, ninguna. |

En Prisma es `Incident` (`reservationId`, `openedById`, `type`, `description`, `status`, `createdAt`) con los enums `IncidentType` (`damage`, `late_return`, `no_return`) e `IncidentStatus` (`open`, `resolved`).

**Fianza (cambio del 28/11, decidido por Marc):** «He devuelto el objeto» ya no libera la fianza. Se queda como esté (`retenida`, `cobrada` o `pendiente`) 48 h, el plazo para abrir una incidencia. Pasadas las 48 h sin incidencia abierta, al leer «Mis solicitudes» se libera o se devuelve (`releaseReturnedDeposits`), como la retención del día antes. Con una incidencia abierta no se libera. Con «Ha vuelto en buen estado» (US-09.05, #477) el propietario la libera antes: `POST /api/reservas/:id/buen-estado`, sin cuerpo, con el alquiler `finalizada` hace menos de 48 h, sin incidencia y con la fianza `pendiente`, `retenida` o `cobrada`. Responde 200 con la solicitud como en «Mis solicitudes»; **403** a quien no es el propietario, **404**, **409** si ya no se puede y **502** si falla Stripe (no cambia nada). «Mis solicitudes» lleva `canMarkGoodCondition`, con la misma regla. Después de liberarla avisa al arrendatario en la campana (tipo `fianza_liberada`, migración `aviso_buen_estado`); si el aviso no se guarda, la fianza sigue liberada. Ver el ADR 0003.

**API** (con sesión; `:id` es el de la reserva):
- `POST /api/reservas/:id/incidencia` con `{ type: "damage" | "late_return" | "no_return", description }`: `201` con `{ id, type, description, status, createdAt }`.
- `GET /api/usuarios/me/reservas`: cada solicitud lleva `incident` (`{ id, type, status, createdAt }` o `null`), `canOpenIncident` (solo el propietario, sin incidencia, en plazo y con la fianza sin liberar: las mismas reglas que el `POST`) y `depositStatus` (`held` es «Retenida»).

Errores: **400** sin tipo o con uno desconocido («Elige el tipo de incidencia.», `field: "type"`) o descripción vacía o de más de 2000 («El campo "descripción" no es correcto, revísalo.», `field: "description"`); **401** sin sesión; **403** a quien no es el propietario; **404** si el alquiler no existe; **409** si ya tiene incidencia o está fuera de plazo (antes de empezar, más de 48 h después de devolverlo o con la fianza ya liberada).

| Decisión | Por qué |
|---|---|
| Liberar la fianza y abrir una incidencia bloquean la misma fila de `pago` (`SELECT … FOR UPDATE`) | Si las dos cosas pasan a la vez, una espera a la otra: nunca se libera una fianza con una incidencia recién abierta, ni se abre una incidencia sobre una fianza ya liberada. |
| Sin tarea programada | Como la retención del día antes: se comprueba al leer «Mis solicitudes» (de cualquiera de las dos personas). |

**Resolver (US-11.04, #457).** Solo un admin (`assertAdmin` en el servicio); si no, **403** «Solo un admin puede ver y resolver las incidencias.».
- `GET /api/admin/incidencias`: `{ incidents: [{ id, item, owner, renter, type, createdAt, status }] }`, las abiertas primero y, dentro de cada estado, la más nueva arriba.
- `GET /api/admin/incidencias/:id`: además, `description`, `photos: { delivery, return }` (`{ id, url, createdAt }`; `url` es `null` sin almacenamiento) y `resolution` (`{ decision, comment, resolvedAt }` o `null`).
- `POST /api/admin/incidencias/:id/resolver` con `{ decision: "refund_renter" | "pay_owner", comment }`: devuelve el detalle actualizado. Errores: **400** («Elige qué pasa con la fianza.», «Explica la decisión.»), **404**, **409** «Esta incidencia ya está resuelta.» y **502** «No se ha podido mover la fianza. Inténtalo de nuevo.» (no cambia nada).

| Fianza | Devolver al arrendatario | Dar al propietario |
|---|---|---|
| `retenida` | Se suelta: `liberada` | Se cobra lo bloqueado: `ejecutada` |
| `cobrada` | Se reembolsa: `devuelta` | Ya está cobrada: `ejecutada` |
| `pendiente` (no se llegó a retener) | `liberada` | Se cobra ahora con la tarjeta del alquiler: `ejecutada` |
| Sin fianza, o ya liberada, devuelta o ejecutada | No cambia | No cambia |

Todo va en una transacción que bloquea la misma fila de `pago`: o se resuelve y se mueve la fianza, o no cambia nada; si dos admins resuelven a la vez, gana uno. Como en el resto de la app, «dar la fianza al propietario» la cobra y queda registrada como `ejecutada`; no hay una transferencia al propietario (Stripe en modo de prueba). Los pagos de demo, sin referencia, no llaman a la pasarela.

**Aviso al resolver (campana, US-06.03; migración `aviso_incidencia_resuelta`):** después de resolverla y mover la fianza, las dos personas reciben un aviso de tipo `incidencia_resuelta` con la decisión y el comentario del admin. Si el aviso falla, la resolución no se deshace. Si la pasarela falla (502) o ya estaba resuelta (409), no se avisa a nadie. El mensaje cabe en `mensaje` (300 caracteres): si el comentario es largo, se recorta con «…».

| Decisión | Propietario | Arrendatario |
|---|---|---|
| `devolver_arrendatario` | «Incidencia de {objeto} resuelta: la fianza se devuelve a {arrendatario}. «{comentario}»» | «Incidencia de {objeto} resuelta: te devolvemos la fianza. «{comentario}»» |
| `dar_propietario` | «Incidencia de {objeto} resuelta: la fianza es para ti. «{comentario}»» | «Incidencia de {objeto} resuelta: la fianza es para {propietario}. «{comentario}»» |

**Aviso al arrendatario (US-06.03, 08/12):** al abrirse, el arrendatario recibe en la campana «{propietario} ha abierto una incidencia en el alquiler de {objeto}» (tipo `incidencia_abierta`, migración `aviso_incidencia`), que lleva a «Mis solicitudes» → «Enviadas» con ese alquiler. Se crea después de guardar la incidencia y, si no se puede guardar, la incidencia se abre igual. **Datos de demo:** no hacen falta datos nuevos: en la demo, jordi marca «Ya tengo el objeto» del cortacésped (queda «En curso») y marta abre la incidencia desde «Recibidas». Para resolver, la «Máquina de palomitas» finalizada de jordi (bruno en local), alquilada por laura (ana en local), está devuelta desde ayer y con una incidencia abierta y la fianza cobrada; repetir el seed la vuelve a abrir.

## Otra entrega si ningún rider acepta (Sprint 3 · US-05.04 · #479)

Tres columnas nuevas de `entrega` y dos tipos nuevos de `tipo_notificacion`, en la migración `otra_entrega`. No hay tabla nueva.

| Campo | Tipo | Obligatorio | Para qué |
|---|---|---|---|
| `modos_ofrecidos` | `modo_entrega[]` | no, por defecto vacío | Los modos que el propietario ofrece en lugar del rider: `domicilio` («Recoger en casa del propietario») y/o `punto_recogida`. Vacío = no hay oferta. Nunca `rider`. |
| `oferta_en` | `timestamp` | no | Cuándo los ofreció. No nulo = espera a que el arrendatario elija (US-05.05, #446) y el trabajo ya no sale en «Trabajos». |
| `aviso_sin_rider_en` | `timestamp` | no | Cuándo se avisó al propietario de que ningún rider aceptó. Solo se avisa una vez por entrega. |

En Prisma: `offeredModes`, `offeredAt` y `noRiderNoticeAt`; y `delivery_no_rider` y `delivery_offered` en `NotificationType`. US-05.05 leerá `modos_ofrecidos` para enseñar solo esos modos al arrendatario y, al elegir uno, cambiará `reserva.modo_entrega` y conservará la oferta (`modos_ofrecidos` y `oferta_en`): «oferta y modo ≠ rider» significa «ya elegida».

**Cuándo una solicitud está «sin rider»:** reserva `aceptada` o `pagada`, con `modo_entrega = rider`, sin `entrega.rider_id`, sin `oferta_en` y con inicio **hoy o mañana** (fecha de España). El inicio es un día entero (`DATE`), así que «a 24 h» se cuenta desde las 00:00 del día anterior, y a partir del propio día de inicio ya no hay tiempo de aceptar el trabajo… pero sigue pudiéndose ofrecer otra entrega ese día.

**API** (con sesión):
- Aviso: no hay tarea programada (el backend duerme en Render), así que se detecta al leer. `GET /api/notificaciones` y `GET /api/usuarios/me/reservas` crean, para las solicitudes del propietario que lo necesiten, el aviso «Ningún rider ha aceptado la entrega de {objeto}». Se marca `aviso_sin_rider_en` con un `UPDATE` condicional (`IS NULL`): solo quien lo consigue avisa, así dos lecturas a la vez crean un solo aviso. Si falla, se registra en el log y la lectura sigue.
- `GET /api/usuarios/me/reservas`: todas las solicitudes llevan `deliveryOffer`: `{ modes: ["home" | "pickup_point"], offeredAt }` o `null`. Las de `received` llevan además `noRider` (cumple las condiciones de arriba), `canOfferDelivery` (`noRider`; el propietario es quien las lee) y `canOfferHome` (el objeto tiene dirección).
- `POST /api/reservas/:id/otra-entrega/ofrecer`, solo el propietario, con `{ "modes": ["home", "pickup_point"] }`. Devuelve **200** con la solicitud como sale en `received` (con `deliveryOffer`, `noRider: false`) y avisa al arrendatario. Errores:
  - **400** «Elige al menos un modo de entrega.» (`field: "modes"`): vacío, no es una lista, repetidos o con otro modo (también `rider`);
  - **400** «Añade tu dirección en "Editar" para ofrecer este modo.» (`field: "modes"`): con `home` y el objeto sin dirección;
  - **401** sin sesión; **403** si no es el propietario; **404** si no existe o el id no es válido;
  - **409** «Un rider acaba de aceptar la entrega. Ya no hace falta cambiarla.» si ya hay rider; **409** «Ya has ofrecido otra entrega. Espera a que el arrendatario elija.» si ya se ofreció; **409** «Esta solicitud ya no necesita otra entrega.» en el resto (cancelada, no es por rider, ya empezó o aún faltan más de 24 h).
- Riders: una entrega con `oferta_en` no sale en `GET /api/trabajos` y `POST /api/trabajos/:id/aceptar` da el **409** de siempre («Ya asignado a otro rider.»).

| Decisión | Por qué |
|---|---|
| Ofrecer y aceptar el trabajo son sentencias `UPDATE` condicionales sobre la misma fila (`rider_id IS NULL AND oferta_en IS NULL`) | Si el propietario ofrece y un rider acepta a la vez, PostgreSQL vuelve a comprobar la condición al obtener el bloqueo: gana uno y el otro recibe el 409. Nunca hay rider y oferta a la vez. |
| `modos_ofrecidos` es un array de `modo_entrega`, no una tabla | Son como mucho dos valores y siempre se leen juntos con la entrega. |
| `oferta_en` y `modos_ofrecidos` juntos | `oferta_en` dice que hay oferta (US-05.05 no la borra al elegir, para que el propietario vea qué se eligió); el aviso va aparte para que ofrecer no repita el aviso. |

**Datos de demo:** los trabajos de `DEMO_RIDER_JOBS` empiezan mañana y no tienen rider, así que cumplen las condiciones: al abrir la campana o «Mis solicitudes» el propietario recibe el aviso. Repetir el seed borra la oferta y el aviso (y su notificación), y vuelven a salir.

## Elegir la otra entrega (Sprint 3 · US-05.05 · #480)

La migración `elegir_otra_entrega` solo añade valores a tres enums; no hay tabla ni columna nueva: `motivo_cancelacion.entrega_sin_elegir` y `tipo_notificacion.entrega_elegida` y `entrega_sin_elegir`. En Prisma: `CancellationReason.delivery_not_chosen` y `NotificationType.delivery_chosen` y `delivery_not_chosen`.

**Elegir** (`POST /api/reservas/:id/otra-entrega/elegir`, solo el arrendatario; contrato en el [README](../README.md#post-reservasidotra-entregaelegir-privado-solo-el-arrendatario)). Solo con una oferta pendiente: reserva `aceptada` o `pagada`, `modo_entrega = rider`, sin rider y con `modos_ofrecidos`, y mientras no haya empezado (se puede elegir hasta el propio día de inicio). En una sola transacción, con el objeto y la reserva bloqueados (como al cancelar):
- `reserva.modo_entrega` pasa al modo elegido y la entrega se limpia (`franja`, `direccion_destino`, `barrio_destino` y `codigo_entrega` a `NULL`; `punto_recogida_id` solo con punto de recogida; `tarifa` a `NULL` salvo que se devuelva: entonces se conserva, y sale como `deliveryOffer.refundedDeliveryAmount`, nunca como tarifa de la entrega) y **se conserva la oferta** (`modos_ofrecidos` y `oferta_en`): «oferta y modo ≠ rider» significa «ya elegida», y el propietario ve qué ha elegido el arrendatario. Como el modo ya no es `rider`, no hay oferta pendiente: no se puede volver a elegir ni ofrecer, no es «sin rider», no se cancela sola por no elegir (con punto de recogida, sí si el inicio pasa sin dejar el objeto en el armario: bug #736) y el trabajo no vuelve a salir a los riders (`claimJob` exige modo rider).
- Se devuelve **toda la tarifa del rider** (`pago.importe_entrega`) como reembolso parcial del cobro del alquiler (`refund(referencia_alquiler, tarifa)`), `pago.importe_entrega` pasa a 0 y el pago sigue `pagado`; la fianza no se toca. Si la pasarela falla, se deshace todo (502) y se puede reintentar.
- Se avisa al propietario en la campana (con el nombre del punto si es de recogida).
- `GET /api/reservas/:id/otra-entrega/puntos` lista los puntos de recogida entre los que elegir (misma forma y orden que US-05.01), porque el propietario puede ofrecer ese modo aunque el objeto no lo tenga activado.

**Cancelación automática** (decisión de Marc, 02/12): si el arrendatario no ha elegido y el inicio ya ha pasado (`fecha_inicio` anterior a hoy en España), la reserva pasa a `cancelada` con `motivo_cancelacion = entrega_sin_elegir`, **sin penalización** (no se crea fila en `cancelacion`) y con todo devuelto: reembolso del alquiler y la tarifa juntos y la fianza según su estado (`retenida` se libera, de los alquileres de un día; `cobrada` se devuelve, de los más largos; `pendiente` queda `liberada`). No hay tarea programada (el backend duerme en Render): lo hace `GET /api/notificaciones` y `GET /api/usuarios/me/reservas` para cualquiera de las dos partes, igual que el aviso de «sin rider». No hace falta columna de marca: la propia transacción (con la reserva bloqueada y vuelta a comprobar) es la marca; la reserva deja de ser `aceptada` o `pagada` y la segunda lectura no encuentra nada, así que el reembolso y los avisos salen una sola vez. Si la pasarela falla, no cambia nada y la siguiente lectura lo reintenta. De mejor esfuerzo: nunca rompe la lectura.

`GET /api/usuarios/me/reservas`: cada solicitud lleva `canChooseDelivery`, verdadero solo para el arrendatario con la oferta sin elegir y el alquiler sin empezar. `deliveryOffer` (US-05.04) trae los modos entre los que elegir.

**Datos de demo:** `DEMO_OFFERED_DELIVERIES` (el «Proyector Epson Full HD», de ana en local y marta en producción, alquilado por vecino4): pagada, por rider, sin rider, empieza mañana y con `home` y `pickup_point` ofrecidos, con su aviso en la campana de vecino4. Repetir el seed deshace la elección o la cancelación.

## Tablas `conversacion` y `mensaje` (Sprint 3 · US-06.01 · #487)

Las crea la migración `crea_conversacion_y_mensaje`. Una conversación es entre **quien se interesa por un objeto y su propietario**; los riders no usan el chat. Se llega con «Enviar mensaje» desde la ficha del objeto o desde una reserva de «Mis solicitudes», y las dos entradas llevan **a la misma conversación**.

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `conversacion.id` | UUID | sí | PK | Identificador |
| `conversacion.objeto_id` | UUID | sí | FK → `objeto.id`, borrado restringido; único junto con `interesado_id` | Objeto del que se habla |
| `conversacion.interesado_id` | UUID | sí | FK → `usuario.id`, borrado restringido | Quien pregunta o alquila. La otra persona es el propietario del objeto |
| `conversacion.creada_en` | fecha y hora | sí | por defecto «ahora» | Cuándo se abrió |
| `mensaje.id` | UUID | sí | PK | Identificador |
| `mensaje.conversacion_id` | UUID | sí | FK → `conversacion.id`, se borra con ella; índice con `enviado_en` | Conversación |
| `mensaje.autor_id` | UUID | sí | FK → `usuario.id`, borrado restringido | Quien lo escribió |
| `mensaje.contenido` | texto (≤ 1000) | sí | `CHECK`: no en blanco | El mensaje, ya recortado |
| `mensaje.enviado_en` | fecha y hora | sí | por defecto «ahora» | Fecha que se enseña y orden |

| Decisión | Por qué |
|---|---|
| `interesado_id` en lugar de `usuario_a_id`/`usuario_b_id` y `reserva_id` (lo que preveía el diagrama) | Con a/b la misma pareja podía guardarse en los dos órdenes y duplicar la conversación. Con la reserva, la misma pareja tendría una conversación por la ficha y otra por cada reserva del mismo objeto. El propietario sale del objeto. |
| Una conversación por objeto e interesado | `UNIQUE (objeto_id, interesado_id)` y un `upsert` (`INSERT … ON CONFLICT`): si se abre dos veces a la vez, sale la misma. |
| Para quien no participa, no existe | Leer o escribir en una conversación ajena da 404 (no 403), como en el wireframe: no se dice si existe. |
| Tiempo real | Después de guardar un mensaje se publica `mensaje.nuevo` solo a la otra persona, con `{ conversationId, message }` (ADR 0004, `realtimeService`). |

**API** (con sesión; una cuenta de rider recibe 403 al abrirla):

- `POST /api/conversaciones` con `{ "itemId": "…" }` (desde la ficha) o `{ "reservationId": "…" }` (desde una reserva) → **200** `{ id }`, la conversación nueva o la que ya existía. Errores:
  - **400** «Indica el objeto o la reserva de la conversación.» sin ninguno de los dos;
  - desde la ficha, **404** «No hemos encontrado este objeto.» si no existe, no está publicado o su propietario está bloqueado, y **403** «No puedes enviarte mensajes a ti mismo.» si es tuyo;
  - desde una reserva, **404** «No hemos encontrado esta reserva.» si no participas en ella (el propietario abre la conversación con el arrendatario).
- `GET /api/conversaciones` (US-06.02, #488) → **200** `[{ id, item: { id, title }, otherUser: { id, username, photo }, lastMessage: { text, sentAt, author: { id, username } } }]`: las conversaciones en las que participas, como interesado o como propietario del objeto, de la del mensaje más reciente a la más antigua. Las que aún no tienen mensajes no salen (se crean al pulsar «Enviar mensaje», aunque no se llegue a escribir). Sin ninguna, `[]`. `otherUser.photo` es la URL firmada de su foto de perfil, o `null` (bug #619). Los mensajes se ordenan por `sentAt` y, si empatan, por `id`, igual que en la conversación, así que `lastMessage` es siempre su último mensaje.
- `GET /api/conversaciones/:id` → `{ id, item: { id, title }, otherUser: { id, username }, messages: [{ id, text, sentAt, author: { id, username } }] }`, los mensajes del más antiguo al más reciente.
- `POST /api/conversaciones/:id/mensajes` con `{ "text": "…" }` → **201** con el mensaje. Primero se comprueba que participas (si no, 404) y después el texto: **400** `field: "text"` con «Escribe un mensaje.» (vacío o en blanco) o «El mensaje puede tener como máximo 1000 caracteres.».
- Una conversación que no existe o es ajena, en cualquiera de los dos últimos: **404** «No hemos encontrado esta conversación.».

**Datos de demo:** `DEMO_CONVERSATION`: bruno pregunta a ana por el «Taladro percutor Bosch», con tres mensajes (en producción, el segundo usuario de la demo al primero). Repetir el seed borra los mensajes escritos al probar y deja otra vez los tres, con las horas contadas desde ahora.

En Prisma, los modelos son `Conversation` (relaciones `Item.conversations` y `User.conversations`) y `Message` (`User.messagesSent`).

## Tabla `bloqueo_usuario` (Sprint 3 · US-11.01 · #486)

La crea la migración `crea_bloqueo_usuario`. El admin bloquea desde el panel («Usuarios») a quien incumple las normas, con un motivo. El estado sigue en `usuario.estado` (`bloqueado`), que ya existía; esta tabla guarda quién lo bloqueó, por qué y cuándo. No se puede desbloquear (fuera del alcance de la historia).

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `id` | UUID | sí | PK | Identificador |
| `usuario_id` | UUID | sí | FK → `usuario.id`, único, borrado restringido | Un solo bloqueo por usuario |
| `admin_id` | UUID | sí | FK → `usuario.id`, borrado restringido; `CHECK` distinto de `usuario_id` | Admin que lo bloqueó |
| `motivo` | texto (≤ 500) | sí | `CHECK`: no en blanco | Por qué se bloqueó |
| `bloqueado_en` | fecha y hora | sí | por defecto «ahora» | Cuándo |

| Decisión | Por qué |
|---|---|
| El bloqueo es una transición única | El backend pasa al usuario a `bloqueado` con `WHERE estado = 'activo' AND rol = 'usuario'` y guarda el motivo en la misma transacción: si dos admins bloquean a la vez, solo uno lo consigue y el otro recibe un 409. |
| Ni a uno mismo ni a otro admin | Uno mismo lo impide también un `CHECK`; otro admin, el backend (depende del rol, que está en otra tabla). En la lista esas filas salen con `canBlock: false`. |
| Se cierran todas sus sesiones | Justo después de la transacción, con `revokeAllSessions` de `sessionService`. Además, `findValidSession` rechaza la sesión de un usuario bloqueado: si cerrarlas falla, o un login que ya estaba en marcha crea una justo después, esa sesión tampoco sirve (ni para la API ni para el canal en tiempo real). |
| Deja de verse | Su perfil público (ya desde US-01.4) y sus objetos: la búsqueda solo devuelve objetos de usuarios `activo` y la ficha de un objeto suyo da 404, como si no existiera. |
| Sus objetos no se pueden pedir | `GET /api/reservas/disponibilidad` y `POST /api/reservas` dan 404 «No hemos encontrado este objeto.» si el propietario está bloqueado, aunque se tenga la ficha abierta o el id. |
| `bloqueo_usuario` es historial | Un usuario bloqueado o el admin que bloqueó **no se pueden borrar**. |

**API** (solo admin; sin rol de admin, 403 «Solo un admin puede gestionar usuarios.», antes de validar nada):

- `GET /api/admin/usuarios?busqueda=`: todos los usuarios, del alta más reciente a la más antigua, cada uno `{ id, username, email, createdAt, status, canBlock }`. `busqueda` es opcional (recortada, hasta 100 caracteres) y busca en el nombre de usuario o el correo sin distinguir mayúsculas. Sin resultados, `[]`.
- `POST /api/admin/usuarios/:id/bloquear` con `{ "reason": "…" }` → **200** con la fila del usuario ya `blocked`. Errores:
  - **400** `field: "reason"`: «Explica el motivo del bloqueo.» (sin motivo o en blanco) o «El motivo puede tener como máximo 500 caracteres.».
  - **403**: «No puedes bloquearte a ti mismo.» o «No se puede bloquear a otro admin.».
  - **404**: «No hemos encontrado este usuario.».
  - **409**: «Este usuario ya está bloqueado.».

Al entrar, un usuario bloqueado recibe 403 «Tu cuenta está bloqueada. Contacta con el administrador.».

**Datos de demo:** nacho (`nacho@rentit.test` en local, `nacho@demo.rentit.test` en producción) ya está bloqueado por el admin con el motivo «Pedía pagos fuera de Rentit con anuncios falsos.». Para bloquear a alguien en directo, cualquiera de los vecinos (`vecino1`…`vecino6`). Repetir el seed lo deja igual.

En Prisma, el modelo es `UserBlock` (relaciones `User.block` y `User.blocksMade`).

## Tabla `verificacion_identidad` (Sprint 3 · US-01.5 · #49)

<!-- Tarea #764 (S3-T96). Generado con asistencia de IA – revisado por Alex, 14/12/2026 -->
La crea la migración `verificacion_identidad` (tarea S3-T96, #764), la única de US-01.5 y US-11.06 (#586). Una fila por petición: un usuario puede tener varias (si se la rechazan, pide otra), pero **como mucho una `pendiente`**. La revisión ya va aquí para que US-11.06 no necesite otra migración. `usuario.verificado` ya existía (Sprint 0).

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `id` | UUID | sí | PK | |
| `usuario_id` | UUID | sí | FK → `usuario.id`, borrado restringido; índice `(usuario_id, creada_en)` | Quién la pide |
| `clave_documento` | `varchar(200)` | no | `CHECK ((estado = 'pendiente') = (clave_documento IS NOT NULL))` | Clave de la foto del documento en el bucket (`verificaciones/<usuarioId>/<uuid>.<ext>`). Se pone a `null` al resolverla, cuando se borra la foto |
| `estado` | enum `estado_verificacion` (`pendiente`, `aprobada`, `rechazada`) | sí | por defecto `pendiente`; índice `(estado, creada_en)` | |
| `creada_en` | `timestamp(3)` | sí | por defecto ahora | Orden de la lista del admin (la más antigua primero) y la última del usuario |
| `revisada_por_id` | UUID | no | FK → `usuario.id`, borrado restringido; `CHECK (estado <> 'pendiente' OR revisada_por_id IS NULL)` | Admin que la resolvió (US-11.06) |
| `revisada_en` | `timestamp(3)` | no | `CHECK ((estado = 'pendiente') = (revisada_en IS NULL))` | Cuándo (US-11.06) |
| `motivo_rechazo` | `varchar(500)` | no | `CHECK ((estado = 'rechazada') = (motivo_rechazo IS NOT NULL))` y no en blanco | Lo que verá el usuario (US-11.06) |

En la misma migración, `tipo_notificacion` gana `verificacion_pedida`, `verificacion_aprobada` y `verificacion_rechazada`. En Prisma: `IdentityVerification` (`IdentityVerificationStatus` `pending | approved | rejected`), con las relaciones `User.identityVerifications` y `User.reviewedVerifications`, y `NotificationType.verification_requested`, `verification_approved` y `verification_rejected`.

| Decisión | Por qué |
|---|---|
| Una sola pendiente sin índice parcial | Prisma 6 no declara índices parciales y `migrate dev` los vería como deriva. `createPendingVerification` abre una transacción que bloquea la fila del usuario (`SELECT … FROM usuario … FOR UPDATE`), comprueba `verificado` y si ya tiene una pendiente, e inserta. Dos envíos a la vez se ejecutan uno detrás de otro: el segundo recibe 409. |
| Solo cuentas de usuario | La insignia sirve para confiar en quien publica o alquila. Un rider no hace ninguna de las dos cosas y un admin podría aprobarse a sí mismo: 403. |
| El usuario nunca vuelve a ver su foto | La API no devuelve la clave ni una URL del documento al usuario; solo los endpoints del admin (US-11.06) firman la lectura. |
| La clave la decide el backend | `verificaciones/<idUsuario>/<uuid>.<ext>`. Al confirmar solo se acepta una clave que case con `^verificaciones/<idUsuario>/<uuid>\.(jpg\|png\|webp)$`: nunca la de otro usuario ni otra carpeta. |
| Si da 409 después de subir, se borra el fichero | No se guardará nunca. Salvo si es la clave de la propia pendiente (la misma petición confirmada dos veces): ese documento es el que revisará el admin. |
| Historial | Ni quien la pidió ni el admin que la revisó se pueden borrar (`ON DELETE RESTRICT`). |

**API** (con sesión; sin token, 401; sobre `/me`, así que no se puede pedir por otro):
- `POST /api/usuarios/me/verificacion/subida` con `{ contentType, size }` → **201** `{ key, uploadUrl, expiresIn }`, como la foto de perfil. Errores, en este orden: **403** «Esta cuenta no puede pedir la verificación de identidad.»; **409** «Tu identidad ya está verificada.» o «Ya has pedido la verificación: la estamos revisando.»; **400** de `contentType` o `size` (JPG, PNG o WebP de hasta 5 MB); **503** sin almacenamiento.
- `POST /api/usuarios/me/verificacion` con `{ key }` → **201** con el perfil propio (el de `GET /api/usuarios/:id`) ya con `verification.status = "pending"`. Errores: **400** `field: "key"` «Sube una foto de tu documento.», «La clave de la foto no es válida.», «No se ha subido ninguna foto con esa clave.» o «La foto no es válida: …» (se comprueban existencia, tamaño, tipo y *magic bytes*, y se borra si no vale); **403** y **409** como arriba (se vuelven a comprobar dentro de la transacción); **503**. Después de guardar, aviso `verificacion_pedida` a todos los admins activos; si falla, la petición queda guardada.
- `GET /api/usuarios/:id` (y `PATCH /api/usuarios/me`, `POST /api/usuarios/me/foto`) ganan `verification`: `{ status, rejectionReason, requestedAt }` de la última petición, solo en el perfil propio; `null` para cualquier otra persona, sin sesión o si nunca la ha pedido.

**Datos de demo** (`upsertDemoVerifications`, idempotente; contraseña de siempre): irene pendiente (pedida ayer) y pablo rechazado hace 2 días con «La foto está borrosa y no se lee el nombre.» en los dos seeds; lucia, marcos y sofia pendientes (hace 3, 2 y 1 h) solo en `seed.ts`, para los e2e de US-11.06. Las pendientes usan la clave fija `verificaciones/demo/documento-ejemplo.jpg`, que no casa con el patrón por usuario y por eso no se borra al resolver; en staging y producción hay que subir una vez una imagen de un documento claramente falso («ESPÉCIMEN»), nunca uno real. El admin del seed tiene un aviso sin leer por cada pendiente y pablo, el de su rechazo, leído. `upsertDemoVerifiedOwner`: ana (local) / laura (producción) ya están verificadas, con una petición aprobada por el admin y sin clave. Repetir el seed deshace lo resuelto al probar.

### Revisar (US-11.06)

<!-- Tarea #767 (S3-T99). Generado con asistencia de IA – revisado por Alex, 14/12/2026 -->
Sin migración: usa esta tabla y los tipos `verificacion_aprobada` / `verificacion_rechazada`. Todo con sesión y **solo admin**: `assertAdmin` va antes de validar nada y, si no lo es (o está bloqueado), **403** «Solo un admin puede revisar las verificaciones de identidad.».

- `GET /api/admin/verificaciones` → `{ verifications: [{ id, user: { id, username }, createdAt }] }`: solo las pendientes, la más antigua primero (`creada_en`, `id`).
- `GET /api/admin/verificaciones/:id` → `{ id, user, createdAt, status, photo, reviewedAt, rejectionReason }`. `photo` es la URL firmada de lectura (`createViewUrl`) y **solo sale aquí**; `null` si ya está resuelta (no hay clave) o sin S3. **404** «No hemos encontrado esta petición.» si no existe o el id no es un UUID.
- `POST /api/admin/verificaciones/:id/aprobar` → **200** con el detalle ya `approved`. `POST …/:id/rechazar` con `{ reason }` (se recorta) → **200** con el detalle `rejected`. **400** `field: "reason"` «Explica el motivo del rechazo.» (sin motivo, no es texto o en blanco) y «El motivo puede tener como máximo 500 caracteres.»; **409** «Esta petición ya está resuelta.».

| Decisión | Por qué |
|---|---|
| Transición única | `UPDATE … WHERE estado = 'pendiente'` en una transacción (como `resolveIfPending` de US-11.03): si dos admins la resuelven a la vez, gana uno y el otro recibe 409 sin avisar a nadie. Aprobar pone `usuario.verificado = true` en la misma transacción; rechazar no lo toca. Las dos dejan `clave_documento = NULL`, `revisada_por_id` y `revisada_en`. |
| Borrado de la foto | Después de la transacción y sin hacer fallar la resolución (`deleteQuietly`), **solo** si la clave casa con `^verificaciones/<usuarioId>/<uuid>\.(jpg\|png\|webp)$`. La clave fija del seed (`verificaciones/demo/documento-ejemplo.jpg`) no casa y no se borra, para que repetir el seed vuelva a enseñarla. |
| Avisos | Con `notify()` después de la transacción; si falla, no se deshace. «Tu identidad está verificada» o «No hemos podido verificar tu identidad: {motivo}», los dos con enlace a `/perfil`. `mensaje` es `varchar(300)`: si el motivo no cabe, se recorta por caracteres con «…» (como el comentario de US-11.04); el motivo completo lo ve el usuario en su perfil. |
| Tras rechazar | El usuario puede volver a pedirla (US-01.5 crea otra fila). Una vez aprobada no se quita: no hay «Desverificar». |

**Insignia «Verificado»:** `GET /api/usuarios/:id` gana `verified: boolean` (de `usuario.verificado`, para cualquiera) y `GET /api/objetos/:id` gana `owner.verified`. No cambian la búsqueda ni las tarjetas.

**Datos de demo:** ana (desarrollo) / laura (producción), la dueña de casi todos los objetos, ya está verificada: `verificado = true` y una fila `aprobada` revisada por el admin, sin clave (`upsertDemoVerifiedOwner`, de #764). Repetir el seed la deja igual.

## Tabla `favorito` (Sprint 3 · US-02.06 · #597)

La crea la migración `crea_favorito`. Un usuario guarda en favoritos los objetos que le interesan desde el corazón de la ficha y de las tarjetas (US-02.06); «Mis favoritos» (US-02.07) los lista. Es **privada**: nadie más ve quién ha guardado qué.

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `usuario_id` | UUID | sí | PK junto con `objeto_id`; FK → `usuario.id`, se borra con él; índice con `creado_en` | Quien lo guarda |
| `objeto_id` | UUID | sí | PK junto con `usuario_id`; FK → `objeto.id`, se borra con él | Objeto guardado |
| `creado_en` | fecha y hora | sí | por defecto «ahora» | Orden de «Mis favoritos», del último guardado al primero |

| Decisión | Por qué |
|---|---|
| Clave primaria (usuario, objeto) | Una fila por pareja: guardarlo otra vez no duplica nada (`upsert`) ni cambia la fecha. |
| Borrado en cascada | El favorito no es historial. Los objetos y los usuarios no se borran (se retiran o se bloquean), pero si alguno desapareciera, el favorito sobraría. |
| Pausado sí, retirado no | Un objeto pausado se puede guardar porque su ficha se sigue viendo. Uno retirado o de un usuario bloqueado da 404, como en la ficha. Quitar un favorito siempre se puede. |
| Ni riders ni el propio objeto | Las cuentas de rider no alquilan (US-10.03) y no tiene sentido guardar lo que es tuyo. |

**API** (con sesión; sin ella, 401):

- `PUT /api/objetos/:id/favorito` → **204** sin cuerpo, también si ya estaba guardado. Errores:
  - **403** «Las cuentas de rider no pueden guardar favoritos.» o «No puedes guardar tus propios objetos en favoritos.».
  - **404** «No hemos encontrado este objeto.»: no existe, está retirado o su propietario está bloqueado.
- `DELETE /api/objetos/:id/favorito` → **204**, también si no estaba guardado. **404** solo si el id no es de ningún objeto.
- `GET /api/usuarios/me/favoritos/ids` → `{ "itemIds": ["…"] }`, del último guardado al primero. El frontend lo usa para pintar el corazón relleno.
- `GET /api/usuarios/me/favoritos` (US-02.07, #600) → `{ "items": [{ id, title, dailyPrice, neighborhood, category: { id, name }, photo, status, savedAt }] }`, del último guardado al primero, para «Mis favoritos». Es la tarjeta de la búsqueda más `status` (`published` o `paused`) y `savedAt`. No salen los retirados ni los objetos de usuarios bloqueados.

**Datos de demo:** bruno (el segundo usuario de la demo) tiene guardados la escalera de aluminio, el cortacésped eléctrico y la tienda de campaña (pausada), en ese orden. Repetir el seed los deja igual.

En Prisma, el modelo es `Favorite` (relaciones `User.favorites` e `Item.favoritedBy`).

## `objeto.franjas_rider` (Sprint 3 · US-02.05 · #54 · tarea #620)

La añade la migración `franjas_rider_objeto`. Son las franjas en que el propietario acepta entregas por rider. Se marcan en la sección «Entrega» de «Publicar un objeto» y de «Editar objeto», solo si ofrece «Entrega por rider».

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `franjas_rider` | lista de texto | sí | por defecto las seis: `09:00-11:00`, `11:00-13:00`, `13:00-15:00`, `15:00-17:00`, `17:00-19:00` y `19:00-21:00` | Las franjas en que acepta entregas por rider |

| Decisión | Por qué |
|---|---|
| Por defecto, las seis | Al añadir la columna, los objetos que ya existían reciben el valor por defecto, así que aceptan todas las franjas (criterio 4). Sin datos que migrar a mano. |
| Una lista en el objeto y no una tabla aparte | Son como mucho seis valores fijos (los de `services/deliverySlots.ts`), siempre se leen junto al objeto y no tienen datos propios. Una tabla `franja_objeto` solo añadiría un join. |
| Las mismas franjas todos los días | Es la decisión de la historia, para que sea pequeña. |
| Se guardan aunque no haya rider | Si el propietario quita «Entrega por rider» y la vuelve a marcar, salen como estaban. Solo con rider se exige al menos una. |
| Siempre ordenadas y sin repetidas | El backend las guarda en el orden del día, así la ficha y la solicitud (US-05.06, #587) no tienen que ordenarlas. |

**API** (contrato en #54):

- `POST /api/objetos`: `riderSlots` es opcional y, si no se envía, se guardan las seis. `PATCH /api/objetos/:id`: también es opcional y, si no se envía, no cambia.
- Errores, los dos con `field: "riderSlots"`:
  - **400** «Elige al menos una franja de entrega.»: con «Entrega por rider» y ninguna franja, también si se marca el rider y las guardadas están vacías.
  - **400** «El campo "franjas de entrega" no es correcto, revísalo.»: si no es una lista o trae una franja que no es de las seis.
- La ficha (`GET /api/objetos/:id`), «Mis objetos» (`GET /api/usuarios/me/objetos`) y las respuestas de publicar y editar devuelven `riderSlots`.

Cambiar las franjas no afecta a las solicitudes que ya existen. Que la solicitud solo ofrezca estas franjas es US-05.06 (#587).

En Prisma, el campo es `Item.riderSlots`.

## Cifras del Resumen del panel (Sprint 3 · US-11.02 · #81 · tarea #636)

No añade tablas ni columnas: se calcula en la consulta, sin almacén de datos aparte.

| Decisión | Por qué |
|---|---|
| Un alquiler es una reserva `pagada`, `en_curso` o `finalizada` | Es cuando se ha cobrado. Las `pendiente`, las `aceptada` sin pago del flujo antiguo, las `rechazada`, las `cancelada` (aunque se pagaran antes) y las `caducada` no cuentan. |
| El volumen es `reserva.precio_total` | Solo el alquiler. La tarifa de entrega y la fianza están en `pago` y no se suman, ni tampoco las penalizaciones o los reembolsos. |
| La suma se hace en la BD con `Decimal` | Sin floats: 0,10 + 0,20 da 0,30. |

**API** (solo admin: sin sesión, 401; un admin bloqueado ya no tiene sesión válida, así que también 401; cualquier otro usuario, 403 «Solo un admin puede ver el resumen del panel.»):

- `GET /api/admin/resumen` → `{ "rentals": 9, "rentalsInProgress": 2, "rentalVolume": "486.50" }`. `rentals` son los alquileres, `rentalsInProgress` los que están `en_curso` y `rentalVolume` la suma de su `precio_total` con 2 decimales (`"0.00"` sin ninguno).

## Buscar por distancia a un barrio (Sprint 3 · US-03.08 · #589 · tarea #631)

No añade tablas ni columnas: usa `objeto.barrio` y los centros de los barrios de `services/neighborhoods.ts` (ADR 0005).

| Decisión | Por qué |
|---|---|
| La misma distancia que la tarifa del rider | De centro a centro de barrio × 1,3 (`routeDistanceKm`), redondeada a 1 decimal. Así «a 2,2 km» en la búsqueda y la tarifa de la entrega cuadran. El límite entra: «Hasta 1 km» incluye 1,0. |
| El barrio se compara exacto | Se elige de la lista de `GET /api/barrios`. Con «contiene», «Poblenou» traía también los de «Diagonal Mar i el Front Marítim del Poblenou». |
| Se ordena en el backend, no en SQL | El orden depende de la distancia entre barrios, que no está en la BD. Se traen los objetos de los barrios cercanos (solo id, barrio y fecha), se ordenan y se pagina; después se cargan los de la página. Son pocos. |
| Los barrios escritos a mano no salen al filtrar por distancia | Sin centro no se sabe a qué distancia están. Sin distancia, un barrio que no es de la lista da 0 objetos, para que los enlaces antiguos no den error. |

**API:** `GET /api/objetos` acepta `maxDistanceKm` (`1`, `3` o `5`), junto a los filtros de siempre.

- Con `maxDistanceKm`, salen los objetos cuyo barrio está a esa distancia o menos de `neighborhood` (el propio barrio cuenta como 0), del más cercano al más lejano. Si empatan, del más nuevo al más antiguo y por id. `page` y `total` funcionan igual.
- Cada objeto lleva `distanceKm`: con 1 decimal (`0` en el mismo barrio), o `null` si no se ha pedido `maxDistanceKm`.
- Errores **400**:
  - «Elige un barrio para filtrar por distancia.» (`field: "neighborhood"`): `maxDistanceKm` sin barrio;
  - «El campo "distancia" no es correcto, revísalo.» (`field: "maxDistanceKm"`): un valor que no es 1, 3 ni 5;
  - «El campo "barrio" no es correcto, revísalo.» (`field: "neighborhood"`): con `maxDistanceKm`, un barrio que no está en la lista.

## Historial de pagos (Sprint 3 · US-07.02 · #73 · tarea #666)

Lee `pago`, `reserva`, `cancelacion` y `entrega`. Contrato de Kai en #73. El bug #743 añadió `pago.pagado_en` (ver la tabla `pago`).

`GET /api/usuarios/me/pagos` (con sesión; solo da el 401 de `requireAuth`) devuelve un array sin paginar, del cobro más reciente al más antiguo (`pago.pagado_en` desc; después `creado_en` desc e `id` para desempatar), o `[]`:

| Campo | De dónde sale |
|---|---|
| `id`, `reservationId`, `item { id, title }` | El pago, su reserva y el objeto |
| `startDate`, `endDate` | `reserva.fecha_inicio` y `fecha_fin`, `YYYY-MM-DD` |
| `paidAt` | `pago.pagado_en`, cuándo se cobró al aceptar (bug #743: antes era `creado_en`, la fecha de la solicitud) |
| `reservationStatus` | `reserva.estado`, con los valores de «Mis solicitudes» |
| `rentalAmount`, `deliveryAmount`, `totalAmount` | `importe_alquiler`, `importe_entrega` y su suma con `Decimal`, como texto con 2 decimales |
| `deposit` | `{ amount: importe_fianza, status: estado_fianza }`, o `null` sin fianza |
| `deliveryRefundAmount` | La tarifa del rider devuelta al elegir otra entrega (US-05.05), como `deliveryOffer.refundedDeliveryAmount`; si no, `null` |
| `cancellation` | Solo en las canceladas: `{ penaltyAmount: penalizacion, refundAmount: reembolso }` de `cancelacion`; sin fila (cancelada por `entrega_sin_elegir`, que lo devuelve todo), `{ "0.00", alquiler + entrega }` |

| Decisión | Por qué |
|---|---|
| Solo `pago.estado` `pagado` o `reembolsado` | `autorizado` es una solicitud pendiente (solo hay un bloqueo) y `liberado` nunca se cobró. |
| Solo las reservas en que es arrendatario | Lo que cobra como propietario no es un pago suyo. Un rider o quien no alquila recibe `[]`. |
| Solo lectura | No llama a la pasarela ni a las fianzas o la caducidad de `/usuarios/me/reservas`: enseña lo que hay en la BD. |
| Nunca `referencia_alquiler` ni `referencia_fianza` | Son ids de Stripe: no le sirven al usuario y no tienen que salir del backend. |

**Ampliaciones (US-04.10, #590; tarea #781).** Cada entrada lleva `kind`: `"rental"` (el pago del alquiler) o `"extension"` (una ampliación **aceptada**, es decir, cobrada, de una reserva suya). La entrada `extension` tiene `id` = `ampliacion.id`, `startDate`/`endDate` = los días de más (`fecha_fin_anterior` + 1 … `fecha_fin_nueva`), `paidAt` = `respondida_en`, `rentalAmount` = `totalAmount` = `importe`, `deliveryAmount` `"0.00"` y `deposit`, `deliveryRefundAmount` y `cancellation` a `null`. El pago del alquiler conserva sus fechas originales: su `endDate` es la `fecha_fin_anterior` de su primera ampliación aceptada (o `reserva.fecha_fin` si no tiene). Las pendientes, rechazadas y caducadas no salen. Todo se ordena junto por `paidAt` desc (e `id` para desempatar). Nunca `referencia_pago`. *Tarea #781: Generado con asistencia de IA – revisado por Alex, 14/12/2026.*

## Armario del punto de recogida (Sprint 3 · US-05.03 · #68 · tarea #646)

La migración `crea_taquilla_y_uso_taquilla` añade dos tablas y el enum `tramo_taquilla` (`ida`, `vuelta`). Sigue el contrato del comentario de Kai en #68 y sirve también para #591, #592 y #593.

**`taquilla`** (`Locker`): 4 por punto de recogida, numeradas del 1 al 4. Las 24 filas las crea la propia migración con UUID fijos, como los puntos, y `resetDb()` las conserva.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | UUID | Fijo, de la migración |
| `punto_recogida_id` | UUID → `punto_recogida` | Restrict |
| `numero` | SMALLINT | 1 a 4 (CHECK). Único por punto |

**`uso_taquilla`** (`LockerUse`): cada vez que una entrega usa una taquilla.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | UUID | |
| `taquilla_id` | UUID → `taquilla` | Restrict: es historial |
| `entrega_id` | UUID → `entrega` | Restrict |
| `tramo` | `tramo_taquilla` | `ida`: del propietario al arrendatario (esta historia y #591). `vuelta`: #592 y #593. En Prisma el enum `LockerLeg` es `outbound` (`ida`) e `inbound` (`vuelta`); la API lo llama `return` (ver «`locker.leg`» más abajo) |
| `asignada_en` | TIMESTAMP | Cuándo se guardó |
| `caduca_en` | TIMESTAMP | `asignada_en` + 2 h. Sin dejar nada antes, la taquilla deja de contar |
| `depositada_en` | TIMESTAMP? | «Ya lo he dejado» |
| `retirada_en` | TIMESTAMP? | Se sacó el objeto: «Ya tengo el objeto» o «Recoger del armario» |
| `liberada_en` | TIMESTAMP? | Se soltó sin dejar nada: a mano, al cancelar, al recibir sin usarla o al caducar (con la hora de `caduca_en`) |
| `activa` | BOOLEAN? | `true` mientras el uso no ha acabado; NULL cuando hay `retirada_en` o `liberada_en` |
| `codigo_hash` | TEXT? | Hash bcrypt del código para abrir la taquilla (US-05.07, #591). NULL sin código o ya usado |
| `codigo_caduca_en` | TIMESTAMP? | Hasta cuándo vale el código: 30 min desde que se pide. Va junto a `codigo_hash` (CHECK) |

| Decisión | Por qué |
|---|---|
| Únicos `(taquilla_id, activa)` y `(entrega_id, tramo, activa)` | Una taquilla solo tiene un uso activo y una entrega uno por tramo. Como en PostgreSQL dos NULL no chocan, los usos acabados no cuentan: es un índice único parcial que Prisma sí sabe representar (uno de verdad lo borraría un `migrate dev`). |
| La caducidad se aplica al pedir taquilla | Sin tareas programadas: al pedir, se liberan las caducadas del punto con `liberada_en = caduca_en`; al consultar, una caducada no se enseña ni se puede confirmar. |
| Pedir bloquea la fila del punto | Dos propietarios del mismo punto van uno detrás de otro y nunca se llevan la misma taquilla; los índices únicos lo garantizan igualmente. |
| Dejarlo no cambia estados | La entrega sigue pendiente y la reserva pagada (ADR 0006). Hasta #591, el arrendatario lo recoge con «Ya tengo el objeto», que la deja retirada (o liberada si nunca se dejó nada). |
| Cancelar con el objeto dentro se puede | Con la penalización de siempre. Cancelar libera la taquilla si estaba vacía; si el objeto está dentro, el propietario lo saca con «Recoger del armario». |
| CHECK | `retirada_en` solo con `depositada_en`; `liberada_en` nunca con `depositada_en`; `caduca_en` > `asignada_en`; `activa` coherente con las dos fechas finales. |

**API.** `:id` es el de la reserva. Ninguno lleva cuerpo y todos devuelven el seguimiento completo (`DeliveryTracking`) con `200`:

- `POST /api/entregas/:id/taquilla`: guarda la taquilla libre de número más bajo del punto, o devuelve la que ya tenía. Solo el propietario, con la reserva pagada, la entrega pendiente en un punto de recogida y las fotos de la entrega confirmadas.
- `POST /api/entregas/:id/taquilla/depositada`: «Ya lo he dejado». Avisa al arrendatario (`estado_entrega`: «{objeto} ya está en el armario de {punto}») y publica `entrega.estado` con `status: "in_locker"` (la entrega sigue en su estado; el front solo mira `reservationId` para recargar).
- `DELETE /api/entregas/:id/taquilla`: la suelta antes de dejar nada.
- `POST /api/entregas/:id/taquilla/recogida`: el propietario saca el objeto de una reserva cancelada.

Campo nuevo en `DeliveryTracking`: `locker: { number, pickupPoint: { id, name, address }, assignedAt, expiresAt, depositedAt } | null` (`id` desde US-05.07, para la URL del QR).

- El propietario lo recibe desde que la guarda hasta que se saca el objeto.
- El arrendatario lo recibe solo con el objeto dentro y la reserva sin cancelar.
- El rider, nunca.
- Una taquilla caducada o un objeto ya retirado dan `null`.

Campo nuevo en «Recibidas» (`GET /api/usuarios/me/reservas`, y la tarjeta de «Ha vuelto en buen estado»): `lockerToCollect`, `true` si la reserva está cancelada y el objeto sigue en la taquilla, hasta que el propietario lo saca. Lo pidió Kai para que «Ver entrega» de las canceladas salga solo cuando hace falta. Con US-05.08 (#650) también es `true` con el objeto ya devuelto en la taquilla de la vuelta (la reserva ya `finished` desde el bug #738, o en curso si se dejó antes), hasta que el propietario lo recoge: el nombre dice «hay algo en el armario por recoger». El front de #651 solo lo mira en las canceladas, así que no le cambia nada.

Errores (`{ error }`, sin `field`):

| Código | Mensaje | Cuándo |
|---|---|---|
| 403 | Solo el propietario puede dejar el objeto en el armario. | Lo pide el arrendatario o el rider |
| 409 | El armario solo está en las entregas en un punto de recogida. | Domicilio o rider |
| 409 | Primero sube las fotos del estado del objeto. | Sin las fotos de la entrega confirmadas |
| 409 | No quedan taquillas libres en {punto}. Inténtalo más tarde. | Las 4 ocupadas |
| 409 | El objeto ya está en el armario. | Pedir o confirmar después de dejarlo |
| 409 | El objeto ya está en el armario: ya no se puede cambiar. | Soltarla después de dejarlo |
| 409 | Ya no tienes ninguna taquilla guardada: han pasado 2 horas. Pide otra. | Confirmar o soltar sin taquilla o con ella caducada |

Además siguen los de siempre: `404`, el `403` de quien no es de la reserva, «La entrega empieza cuando la reserva está pagada.» y «La entrega no puede pasar a ese estado…» (también al recoger sin cancelar o sin nada dentro).

**Datos de demo:** la «Nevera portátil de 24 litros» de ana (laura en la demo), pagada por bruno (jordi) con entrega en el Mercat de Sant Antoni y las fotos confirmadas. Es el único alquiler en ese punto, así que tiene las 4 taquillas libres. Repetir el seed borra sus usos.

### Las franjas en la solicitud (US-05.06 · #587 · tarea #621)

No añade columnas: la solicitud lee `objeto.franjas_rider`.

- `GET /api/objetos/:id/entrega?startDate=…`: `slots` solo trae las franjas del propietario, en el orden del día. Si el alquiler empieza hoy (hora de España), sin las que ya han empezado. Campo nuevo `asap`: `true` solo si empieza hoy y la franja en curso (de 9:00 a 21:00) es una de las suyas.
- `POST /api/reservas` con una franja que el propietario no acepta → **400** `{ "error": "Esa hora de entrega no está disponible.", "field": "slot" }`. Lo mismo con `asap` si empieza hoy y la franja en curso no es suya, o si ya no hay franja en curso.
- Una franja que no es de las seis, o una suya que ya ha empezado hoy, siguen dando «Elige una hora de entrega.».

| Decisión | Por qué |
|---|---|
| Para otro día, `asap` se sigue aceptando al solicitar | Es lo que hacía US-05.01, y lo usan tests de API y e2e de otras historias. El front ya no lo ofrece, porque `asap` llega a `false`. |
| Sin franjas libres, `slots` llega vacío | El aviso «El propietario no entrega por rider a ninguna hora que quede libre ese día…» es del front. |

Demo: el «Altavoz Bluetooth JBL» de bruno solo acepta rider de 17:00 a 21:00. Repetir el seed lo deja así, y deja las seis franjas a los demás objetos.

### Devolver en el armario (Sprint 3 · US-05.08 · #592 · tarea #650)

No hay tablas nuevas: la vuelta usa `uso_taquilla` con `tramo = vuelta` y los mismos endpoints, con el cambio de Kai en #592.

- **El tramo lo da el estado de la reserva.** `paid` es la ida y solo vale para el propietario; `in_progress` es la vuelta y solo vale para el arrendatario, que pide, deja y suelta la taquilla (con la reserva ya `finished` y su objeto aún en la taquilla también es la vuelta, para responder «El objeto ya está en el armario.», bug #738). La vuelta no pide fotos, como «He devuelto el objeto». Las taquillas del punto son las mismas para los dos tramos.
- **«Ya lo he dejado» en la vuelta cuenta como devuelto** (bug #738, 14/12). En una sola transacción pone `depositada_en` y hace lo mismo que «He devuelto el objeto»: reserva `finished` y `devuelta_en` = la hora del depósito. Las 48 h de revisión, las valoraciones y la cuenta de la fianza empiezan entonces, aunque el propietario no saque el objeto. Avisa al propietario (`estado_entrega`: «{arrendatario} ha dejado {objeto} en el armario de {punto}»), le manda el correo `returned` de siempre y publica `entrega.estado` con `status: "finished"`. Con el objeto ya dentro, soltar o dejar otra vez da 409 como antes. (Hasta el bug #738 no cambiaba ningún estado y el alquiler se quedaba en curso hasta que el propietario lo sacaba.)
- **`recogida` en la vuelta:** desde US-05.09 (tarea #679), con el objeto dentro responde **409 «El objeto está en el armario: ábrelo con tu código.»** y no cambia nada: el propietario lo saca con el código del armario (ver «Código del armario en la vuelta»). Hasta entonces, con la reserva `finished` solo ponía `retirada_en` y, con la reserva aún `in_progress` (objetos dejados antes del bug #738), además la finalizaba. <!-- Tarea #679. Generado con asistencia de IA – revisado por Alex, 14/12/2026 -->
- **`locker.leg`** (`outbound` | `return`). **Ojo con los nombres:** en la BD y en Prisma el tramo de vuelta es `inbound` (`vuelta` en la columna `tramo`), pero la API lo expone como `return` (`lockerView.ts` traduce `inbound` → `return`); por eso `leg` vale `outbound` o `return` en las respuestas y `outbound` o `inbound` en el código del backend que lee `uso_taquilla`. En la vuelta, el arrendatario la ve desde que la pide; el propietario, solo con el objeto dentro; el rider, nunca; al recogerla vuelve a `null`.
- **`POST /api/entregas/:id/devuelta`** en punto de recogida da 409 «En un punto de recogida, el objeto se devuelve en el armario.». Con rider o a domicilio, igual que antes.
- **Errores nuevos:**
  - 403 «Solo el arrendatario puede devolver el objeto en el armario.» (pedir, dejar o soltar con el alquiler en curso);
  - 403 «Solo el propietario puede recoger el objeto del armario.» (`recogida`, en la ida cancelada y en la vuelta).
- **Riesgo resuelto con el bug #738:** antes, mientras el objeto estaba en el armario la reserva seguía en curso y la fianza retenida, y si el propietario no lo sacaba el alquiler no acababa nunca (la retención de la tarjeta caducaba). Ahora la cuenta de 48 h empieza al dejarlo, como con «He devuelto el objeto».

**Datos de demo:** la «Hamaca de playa plegable» de bruno (jordi en la demo), en curso desde ayer con ana (laura) y entrega en el Mercat de la Barceloneta. Es el único alquiler en ese punto. Repetir el seed borra sus taquillas y la deja otra vez en curso.

### Código del armario (Sprint 3 · US-05.07 · #591 · tarea #668)

La migración `anade_codigo_a_uso_taquilla` añade `codigo_hash` y `codigo_caduca_en` a `uso_taquilla`. Sigue el contrato del comentario de Kai en #591.

| Decisión | Por qué |
|---|---|
| Dos columnas en `uso_taquilla` y no la tabla `codigo_entrega` del ADR 0006 | Cada uso tiene una sola retirada, y `retirada_en` ya dice que el código se ha usado. |
| El código se guarda con bcrypt (`BCRYPT_ROUNDS`), no con HMAC | No hace falta un secreto nuevo en Render. El armario solo compara los códigos vigentes de sus 4 taquillas, así que el coste no se nota. |
| 8 caracteres de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, con `node:crypto` | Sin 0, O, 1 ni I, que se confunden al escribirlo. Se enseña como `XXXX-XXXX`; al abrir da igual mayúsculas, guion o espacios. |
| Se genera al pulsar «Mostrar el código», vale 30 min y el nuevo sustituye al anterior | En la BD solo queda el hash: el código en claro sale solo en esa respuesta, nunca en logs, avisos ni correos. |
| Abrir es una transacción con `UPDATE … WHERE retirada_en IS NULL` | Si llegan dos peticiones con el mismo código, solo una abre. |
| Límite de intentos en la BD (tabla `intento_armario`, `lockerAttempts.ts`) | Tras 5 fallos (cualquier 400) desde la misma IP en el mismo armario en 10 minutos, el siguiente intento da 429 hasta que el más antiguo sale de la ventana. Solo por IP y armario: no hay límite global del armario, que cualquiera podría gastar para dejar sin abrir a los demás. Al estar en la BD no se pierde al reiniciar el servidor ni depende de una sola instancia. Sin dependencias nuevas. La IP real llega con `app.set('trust proxy', 1)` (comprobación en [despliegue.md](despliegue.md#armario-la-ip-del-cliente-us-0507)). |

<!-- Tarea #772: tabla intento_armario. Generado con asistencia de IA – revisado por Alex, 14/12/2026 -->
La migración `crea_intento_armario` añade la tabla **`intento_armario`** (`LockerAttempt`), con los intentos de abrir un armario con un código:

| Columna | Tipo | Notas |
|---|---|---|
| `id` | UUID | |
| `punto_recogida_id` | UUID → `punto_recogida` | Cascade: los intentos no son historial |
| `ip` | VARCHAR(64) | `req.ip` de quien escribe el código en la pantalla del armario |
| `creado_en` | TIMESTAMP | Cuándo se intentó |

Índice `(punto_recogida_id, creado_en)`. Cada petición a `POST /api/armarios/:pickupPointId/abrir` apunta su fila **antes** de comprobar el código, dentro de una transacción con un cerrojo de la BD por IP y punto (`pg_advisory_xact_lock`): así, peticiones a la vez cuentan una detrás de otra y nunca pasan más de 5. Si la IP ya tiene 5 filas en los últimos 10 minutos, no apunta nada y responde 429 sin mirar el código. Si acierta, borra su fila: lo que queda son los fallos. Las filas de más de 10 minutos se borran al apuntar (las de esa IP y punto siempre; las de todos, de vez en cuando), así que la tabla no crece.

**API:**

- `POST /api/entregas/:id/taquilla/codigo` (sesión, sin cuerpo): en la ida (reserva pagada), solo el arrendatario y con el objeto dentro. `200` con `{ code: "K7PM-Q2XD", expiresAt, locker: { number, pickupPoint: { id, name, address } } }`.
- `GET /api/armarios` (público): `[{ id, name, address }]`, los puntos de recogida por nombre.
- `POST /api/armarios/:pickupPointId/abrir` (público) con `{ code }`: si coincide con un código vigente de ese punto, retira el objeto y hace lo mismo que «Ya tengo el objeto» (entrega `entregada`, reserva `in_progress`, aviso y correo `received` al propietario y `entrega.estado`). `200` con `{ lockerNumber, pickupPoint: { name } }`, sin datos de la reserva ni de las personas.
- `POST /api/entregas/:id/recibida` con el objeto dentro de la taquilla: `409`. Con la taquilla solo guardada, sigue igual (la libera).

| Código | Mensaje | Cuándo |
|---|---|---|
| 400 | Este código no es válido. (`field: "code"`) | Formato incorrecto, de otro punto, ya usado, caducado, sustituido o de una reserva que ya no está pagada. Siempre igual, para no dar pistas |
| 404 | Este armario no existe. | `pickupPointId` que no es un punto de recogida |
| 429 | Demasiados intentos. Espera 10 minutos y vuelve a probar. | Tras 5 fallos desde la misma IP en ese armario en 10 minutos (el 6.º intento ya es 429); mientras dura no se mira el código |
| 403 | Solo el arrendatario puede ver el código del armario. | `taquilla/codigo` pedido por el propietario o el rider |
| 409 | El objeto todavía no está en el armario. | `taquilla/codigo` sin taquilla o sin `depositada_en` |
| 409 | El objeto está en el armario: ábrelo con tu código. | `recibida` con el objeto dentro |

**Datos de demo:** la «Mochila de trekking de 40 litros» de ana (laura en la demo), pagada por bruno (jordi) con entrega en el Centre Cívic Cotxeres de Sants y ya dentro de la taquilla 1, sin código. Repetir el seed la vuelve a dejar dentro.

### Código del armario en la vuelta (Sprint 3 · US-05.09 · #593 · tarea #679)

<!-- Tarea #679. Generado con asistencia de IA – revisado por Alex, 14/12/2026 -->
**Sin migración ni endpoints nuevos:** las mismas columnas `codigo_hash` y `codigo_caduca_en` de `uso_taquilla` con `tramo = vuelta`, y los endpoints de US-05.07. Sigue el contrato de Kai en #593, con un cambio por el bug #738 (abajo). El armario no distingue ida y vuelta: lo dice el uso al que pertenece el código.

| Decisión | Por qué |
|---|---|
| **Abrir en la vuelta no finaliza el alquiler** (cambio sobre el contrato de #593) | Desde el bug #738 el alquiler ya pasa a `finished` al dejar el objeto en la taquilla, con `devuelta_en` = hora del depósito. Abrir solo pone `retirada_en` y borra el código: no cambia la reserva ni `devuelta_en`, así que las 48 h de revisión y la fianza siguen contando desde el depósito. |
| Un objeto dejado antes del arreglo (reserva aún `in_progress`) sí finaliza al abrir | En la misma transacción, reserva `finished` y `devuelta_en` = ahora, como hacía la recogida de US-05.08. `withdrawReturnAndFinish` desaparece: lo hace `withdrawReturnWithCode`. |
| El código de la vuelta se puede pedir con la reserva `finished` (y `in_progress`) | Es el estado normal mientras el objeto sigue dentro desde el #738. Con la reserva `paid` sigue siendo la ida (solo el arrendatario). |
| Mismas defensas que la ida | Hash bcrypt; límite de intentos por IP y armario en `intento_armario` con `pg_advisory_xact_lock`; caducidad de 30 min; el `UPDATE` de la retirada solo encuentra el uso si sigue dentro, sin retirar, sin caducar, del tramo `vuelta` y con el **mismo hash** que se ha comprobado (un código sustituido o ya usado no abre). Si llegan varias peticiones a la vez, solo una abre y sale un solo aviso. |
| Sin correo al abrir | La recogida de la vuelta tampoco lo mandaba; el correo `returned` ya sale al dejarlo. |

**API:**

- `POST /api/entregas/:id/taquilla/codigo` con la reserva `finished` o `in_progress`: solo el **propietario** y con el objeto devuelto dentro (uso de la vuelta con `depositada_en`). Misma respuesta que en la ida.
- `POST /api/armarios/:pickupPointId/abrir` con un código de la vuelta: retira el objeto (taquilla libre y sin código), avisa al arrendatario «{propietario} ya ha recogido {objeto}» (`estado_entrega`) y publica `entrega.estado` con `status: "finished"`. Misma respuesta `{ lockerNumber, pickupPoint: { name } }`.
- `POST /api/entregas/:id/taquilla/recogida` con el objeto en la taquilla de la vuelta: 409 (ver US-05.08). En la ida cancelada (#68) sigue igual.

| Código | Mensaje | Cuándo |
|---|---|---|
| 403 | Solo el propietario puede ver el código del armario. | `taquilla/codigo` en la vuelta, pedido por el arrendatario o el rider |
| 409 | El objeto todavía no está en el armario. | `taquilla/codigo` en curso sin taquilla o sin `depositada_en` |
| 409 | La entrega no puede pasar a ese estado: los estados van en orden. | `taquilla/codigo` con la reserva `finished` y nada dentro (ya sacado o devuelto sin armario) |
| 409 | El objeto está en el armario: ábrelo con tu código. | `recogida` con el objeto dentro de la taquilla de la vuelta |

El resto (400, 404 y 429 del armario), como en US-05.07.

**Datos de demo:** el «Saco de dormir de plumas» de ana (laura en la demo), alquilado por bruno (jordi) con entrega en la Biblioteca Poblenou - Manuel Arranz: `finished` al dejarlo hace una hora en la taquilla 1 (uso de la vuelta, sin código), con `devuelta_en` = depósito y la fianza cobrada. Es el único alquiler con taquilla en ese punto. Repetir el seed lo vuelve a dejar dentro y sin código.

## Alquileres por semana del Resumen (Sprint 3 · US-11.07 · #596 · tarea #669)

No añade tablas ni columnas: se calcula en la consulta, con un `findMany` del rango que devuelve solo `fecha_inicio` y se agrupa por semanas en el servicio.

| Decisión | Por qué |
|---|---|
| Un alquiler es una reserva `pagada`, `en_curso` o `finalizada` | Los mismos que «Alquileres» de US-11.02. Las `pendiente`, `aceptada`, `rechazada`, `cancelada` (aunque se pagaran) y `caducada` no cuentan. |
| Cuenta en la semana en que empieza (`fecha_inicio`) | Decisión al partir la historia (12/12). `fecha_inicio` es solo fecha, así que se compara con fechas, sin horas. |
| Semanas de lunes a domingo en hora de España | «Hoy» es `todayInSpain(now)`: el domingo a las 23:30 UTC ya es lunes en España y la última semana pasa a ser la nueva. |
| Siempre 8 semanas, también las que están a 0 | La última es la semana en curso, aunque no haya acabado. El front dibuja las 8 barras sin rellenar huecos. |
| El seed no cambia | Las entregas hechas del rider (US-10.02) ya caen en semanas anteriores, así que se ven varias barras. |

**API** (solo admin: sin sesión, 401; cualquier otro usuario, 403 «Solo un admin puede ver el resumen del panel.», el mismo texto que US-11.02):

- `GET /api/admin/resumen/semanas` → `{ "weeks": [{ "weekStart": "2026-10-19", "rentals": 2 }, …, { "weekStart": "2026-12-07", "rentals": 2 }] }`, de la semana más antigua a la actual. `weekStart` es el lunes (`AAAA-MM-DD`) y `rentals`, los alquileres que empiezan entre ese lunes y el domingo, los dos incluidos.

## Objetos por barrio para el mapa (Sprint 3 · US-03.04 · #59 · tarea #667)

No toca el esquema: se calcula en la consulta, agrupando `objeto` por `barrio`.

**API** (contrato en #59):

- `GET /api/objetos/mapa`: público, como `GET /api/objetos`, con los mismos filtros (`q`, `categoryId`, `maxPrice`, `neighborhood` y `maxDistanceKm`), las mismas validaciones y los mismos errores 400 con `{ error, field }`. No lleva `page`.
- Respuesta: `{ "pins": [{ "neighborhood", "lat", "lng", "count" }], "total", "unmapped" }`.
  - Un pin por cada barrio de la lista (`NEIGHBORHOOD_CENTRES`) con al menos un objeto. `lat` y `lng` son el centro del barrio, nunca datos del objeto, así que el mapa no se acerca a la dirección del propietario.
  - Orden: `count` de mayor a menor y, si empatan, por nombre.
  - `unmapped`: objetos con un barrio escrito a mano que no está en la lista; no tienen pin.
  - `total` es lo mismo que `total` de `GET /api/objetos` con esos filtros (publicados y de usuarios activos), y siempre es la suma de `count` + `unmapped`.
  - Sin resultados: `{ "pins": [], "total": 0, "unmapped": 0 }`.
- Con `maxDistanceKm` (US-03.08) salen los pins de los mismos barrios cercanos que la lista, así que el mapa y la lista cuadran.
- Desde esta tarea, `neighborhood` en `GET /api/objetos` y en el mapa es **igualdad exacta**, no «contiene»: las tarjetas de un pin se piden a `GET /api/objetos` con ese barrio y tienen que ser solo las suyas (con «contiene», «Poblenou» traía también «Diagonal Mar i el Front Marítim del Poblenou»). Es el mismo cambio que hace US-03.08 (#631).

## Incidencias que abre el arrendatario (Sprint 3 · US-09.04 · #449 · tarea #642)

La migración `tipos_incidencia_arrendatario` añade dos valores a `tipo_incidencia`. No hay tablas ni columnas nuevas: la tabla `incidencia` ya guarda quién la abre (`abierta_por`) y solo deja una por alquiler.

| Valor | En Prisma | Quién lo usa |
|---|---|---|
| `llegado_daniado` | `arrived_damaged` | El arrendatario: «Ha llegado dañado» |
| `no_llegado` | `not_arrived` | El arrendatario: «No ha llegado» |

| Decisión | Por qué |
|---|---|
| Cada parte, sus tipos | El propietario sigue con `danio`, `retraso_devolucion` y `no_devolucion` (lo que pasa con la devolución); el arrendatario, con los dos nuevos (lo que pasa con la entrega). Un tipo de la otra parte da el mismo 400 que no elegir ninguno. |
| El arrendatario, solo con el alquiler en curso | Es cuando le acaba de llegar el objeto. El propietario sigue pudiendo hasta 48 h después de la devolución. |
| Una por alquiler, la abra quien la abra | Lo impone el índice único de `reserva_id`: si dos la abren a la vez, la segunda recibe 409. |
| Mismo endpoint y misma resolución | El admin la ve y la resuelve igual en US-11.04: solo cambia el tipo. |

**API** (`POST /api/reservas/:id/incidencia`, el mismo de US-09.01):

- El arrendatario manda `{ "type": "arrived_damaged" | "not_arrived", "description": "…" }` y recibe la misma respuesta 201.
- Errores nuevos o que cambian:
  - **400** «Elige el tipo de incidencia.» (`field: "type"`) si usa un tipo de la otra parte;
  - **409** «Solo se puede abrir una incidencia con el alquiler en curso.» al arrendatario fuera de plazo;
  - **403** «Solo el propietario o el arrendatario pueden abrir una incidencia de este alquiler.» para cualquier otra persona (antes también recibía 403 el arrendatario).
- En «Enviadas», `canOpenIncident` es `true` con el alquiler en curso y sin incidencia.
- Aviso `incidencia_abierta` al propietario: «{arrendatario} ha abierto una incidencia en el alquiler de {objeto}», que lleva a «Recibidas».

**Datos de demo:** un segundo alquiler en curso: la cafetera italiana de ana (laura en la demo), que ya tiene bruno (jordi). Así bruno puede abrir la incidencia desde «Enviadas» sin tocar la carpa, que es del e2e de US-09.01. Repetir el seed borra la incidencia.

## Tabla `ampliacion` (Sprint 3 · US-04.06 · #65 · tarea #778)

> Tarea #778: tabla `ampliacion`. Generado con asistencia de IA – revisado por Alex, 14/12/2026

Se crea en la migración `crea_ampliacion`, la **única** de US-04.06 Pedir más días (#65) y US-04.10 Aceptar o rechazar una ampliación (#590). Una fila por cada vez que el arrendatario pide más días de un alquiler en curso; puede haber varias por alquiler, pero **como mucho una pendiente**.

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `id` | `uuid` | sí | PK | También es la clave de idempotencia del bloqueo en Stripe (`extension_<id>`) |
| `reserva_id` | `uuid` | sí | FK → `reserva`, `ON DELETE RESTRICT`; índice con `creada_en` | El alquiler que se amplía |
| `fecha_fin_anterior` | `date` | sí | | `reserva.fecha_fin` al pedirla |
| `fecha_fin_nueva` | `date` | sí | `CHECK` mayor que `fecha_fin_anterior` | La fecha de fin que pide el arrendatario |
| `importe` | `numeric(10,2)` | sí | `CHECK` mayor que 0 | Días de más × `objeto.precio_dia` al pedirla. Solo alquiler: sin entrega ni fianza nueva |
| `estado` | enum `estado_ampliacion` | sí | `pendiente` (por defecto), `aceptada`, `rechazada`, `caducada` | Dónde está. **El dinero se deduce de aquí**: pendiente = bloqueado, aceptada = cobrado, rechazada o caducada = liberado |
| `referencia_pago` | `text` | no | única | PaymentIntent del bloqueo, con la tarjeta guardada del alquiler. `null` si el alquiler no tiene pasarela (datos de demo o antiguos). Nunca sale en la API |
| `caduca_en` | `timestamp` | sí | | `creada_en` + 48 h: hasta cuándo puede responder el propietario |
| `respondida_en` | `timestamp` | no | | Cuándo se aceptó, se rechazó o caducó |
| `creada_en` | `timestamp` | sí | por defecto ahora | Orden: la última es la que se enseña |

| Decisión | Por qué |
|---|---|
| `pago` no cambia | `pago.reserva_id` es único y muchas consultas usan `reservation.payment` (1:1). La ampliación guarda su importe y su bloqueo en su propia fila. Al aceptarla (US-04.10) cambian `reserva.fecha_fin` y `reserva.precio_total`; mientras está pendiente, la reserva no cambia |
| Una sola pendiente por alquiler | Se garantiza al insertar con `SELECT … FROM objeto … FOR UPDATE`, como al solicitar y al aceptar, sin índice parcial (no hay precedente en las migraciones y Prisma no lo modela). Probado con dos peticiones a la vez |
| 48 h para responder | Como las solicitudes (#72). Un bloqueo fuera de sesión en Visa caduca a los ~4 días y 18 h (ADR 0003): sin plazo, el propietario podría aceptar sin bloqueo |
| Caducidad «perezosa» | Sin tarea programada, como las solicitudes (#343). Una pendiente está vencida si `caduca_en` ha pasado, si `reserva.fecha_fin` es anterior a hoy (España) o si la reserva ya no está `en_curso`. Pasa a `caducada` al leer «Mis solicitudes» (cualquiera de las dos partes) o al pedir otra, y el bloqueo se suelta de mejor esfuerzo. Sin aviso |
| Las pendientes no ocupan fechas | Como las solicitudes pendientes: no bloquean otras solicitudes ni salen en la demanda (US-04.07). Al pedirla, los días `(fecha_fin, fecha_fin_nueva]` no pueden solaparse con otra reserva `aceptada`, `pagada` o `en_curso` del objeto |
| Límite razonable | La nueva fecha de fin, como mucho a un año de hoy (lo que deja consultar la demanda), y el nuevo `precio_total` tiene que caber en `numeric(10,2)`. Si no, 400 «El periodo es demasiado largo: revisa la fecha de fin.» |
| Importe calculado en el servidor | El cuerpo solo lleva `endDate`. Días de más × `precio_dia` con `Decimal`, sin coma flotante |

**Avisos** (`tipo_notificacion`, en la misma migración): `ampliacion_solicitada` al propietario al pedirla: «{arrendatario} quiere quedarse {objeto} hasta el {fecha}» (US-04.06); `ampliacion_aceptada` y `ampliacion_rechazada` al arrendatario (los usa US-04.10). Sin correo.

**API** (`POST /api/reservas/:id/ampliacion` con `{ "endDate": "AAAA-MM-DD" }`; contrato completo en #65): solo el arrendatario de ese alquiler en curso. En `GET /api/usuarios/me/reservas` cada reserva lleva `item.dailyPrice`, `extension` (la última, sin la referencia del bloqueo) y `canRequestExtension`.

**Responder (US-04.10, #590; tarea #781):** `POST /api/reservas/:id/ampliacion/aceptar` y `/rechazar`, sin cuerpo y solo el propietario del objeto (403 «Solo el propietario del objeto puede responder a esta ampliación.»; 404 «No hemos encontrado este alquiler.»; 409 «No hay ninguna ampliación pendiente en este alquiler.»). **Aceptar** (transacción con el objeto bloqueado): si la pendiente ha vencido, pasa a `caducada` (`respondida_en` = ahora), se suelta el bloqueo y 409 «Esta ampliación ha caducado y ya no se puede aceptar.»; si otro alquiler en `aceptada`/`pagada`/`en_curso` ocupa los días de más, 409 «El objeto no está disponible en esas fechas.» (`field: endDate`) y sigue pendiente; si no, `aceptada` con `respondida_en`, `reserva.fecha_fin` = `fecha_fin_nueva` y `reserva.precio_total` += `importe` (solo si la reserva sigue `en_curso` con la fecha de fin de cuando se pidió), las solicitudes pendientes de otros que tocan los días de más pasan a `rechazada` (su `pago` a `liberado`, se suelta su bloqueo y reciben `solicitud_rechazada`) y se cobra lo bloqueado lo último (si falla, 502 y no cambia nada). **Rechazar:** `rechazada` y se suelta el bloqueo (si falla, 502 y sigue pendiente); también con una vencida. El arrendatario recibe `ampliacion_aceptada` («{propietario} ha aceptado que te quedes {objeto} hasta el {fecha}») o `ampliacion_rechazada` («{propietario} no puede ampliar el alquiler de {objeto}»); caducar no avisa. Las dos responden la reserva con la forma de «Recibidas». **Caducar** al leer «Mis solicitudes»: `caducada` si han pasado las 48 h, si `reserva.fecha_fin` es anterior a hoy (España) o si la reserva ya no está `en_curso`.

**Datos de demo:** el «Patinete eléctrico plegable» de ana (marta en la demo), en curso de bruno (jordi) de ayer a mañana, y una reserva pagada de vecino3 del día +4 al +5. Repetir el seed borra las ampliaciones del patinete y sus avisos. Para US-04.10 (tarea #781): la «Cámara réflex Canon EOS» (ampliación pendiente hasta el +3, 24 €, con el aviso sin leer de ana), el «Juego de mesa y sillas plegables» (hasta el +2, 8 €) y la «Consola Nintendo Switch con dos mandos» (alquiler que acabó ayer, ampliación hasta el +1 que caduca al leer), los tres de ana en curso de bruno; repetir el seed los deja otra vez pendientes y con la fecha de fin original.

## Devolución con rider (Sprint 3 · US-05.10 · #733 · tarea #770)

<!-- Tarea #770. Generado con asistencia de IA – revisado por Alex, 14/12/2026 -->

La migración `crea_devolucion_rider` añade la tabla `devolucion_rider` (`RiderReturn`): el viaje de vuelta cuando el arrendatario pide un rider para devolver el objeto. 0..1 por reserva. Esta historia la pide y la cancela; aceptarla, avanzar sus pasos, el código y el cobro son de US-10.05 (#734), que usa la misma tabla sin migración propia. Por qué una tabla nueva y no una segunda fila de `entrega`: [ADR 0009](adr/0009-devolucion-con-rider.md).

| Campo | Tipo | Obligatorio | Restricciones | Para qué |
|---|---|---|---|---|
| `id` | `uuid` | sí | PK | |
| `reserva_id` | `uuid` | sí | FK → `reserva` (Restrict), único | Una sola vuelta por reserva |
| `direccion_recogida`, `barrio_recogida` | `varchar(200)`, `varchar(100)` | sí | | Dónde la recoge el rider: se copian de `entrega.direccion_destino` y `barrio_destino` (la casa del arrendatario) |
| `tarifa` | `decimal(10,2)` | sí | CHECK `> 0` | La de la ida (`entrega.tarifa`, o `quoteRiderFee` si no se guardó). Se cobra al entregar (US-10.05) |
| `estado` | enum `estado_entrega` | sí | por defecto `pendiente` | El mismo enum que la ida: `pendiente` es «Buscando rider» |
| `rider_id` | `uuid` | no | FK → `usuario` (Restrict), índice; CHECK `(rider_id IS NULL) = (estado = 'pendiente')` | Quién la ha aceptado |
| `codigo` | `char(6)` | sí | CHECK 6 cifras | Lo ve solo el propietario y se lo da al rider al recibir el objeto (US-10.05) |
| `intentos_codigo` | `smallint` | sí | 0 a 5 | Como en `entrega` |
| `solicitada_en` | `timestamp` | sí | por defecto ahora | Hora de «Buscando rider» |
| `asignada_en` | `timestamp` | no | CHECK `(rider_id IS NULL) = (asignada_en IS NULL)` | Se guarda con el rider |
| `recogida_en`, `en_camino_en` | `timestamp` | no | | Hora de cada paso |
| `entregada_en` | `timestamp` | no | CHECK `(estado = 'entregada') = (entregada_en IS NOT NULL)` | Al entregarla, la reserva se finaliza y se escribe `entrega.devuelta_en` (US-10.05) |
| `referencia_cobro` | `varchar(255)` | no | único | PaymentIntent de la tarifa (US-10.05); null si es de demo o el cobro falló |

| Decisión | Por qué |
|---|---|
| Tabla nueva y no una segunda fila de `entrega` | `Reservation.delivery` dejaría de ser uno: ~130 referencias en 25 ficheros, las escrituras por `reservationId` y los CHECK de `entrega` cambiarían. Sigue el precedente de US-05.08 (la vuelta aparte). ADR 0009. |
| Cancelar = borrar | `DELETE … WHERE rider_id IS NULL AND estado = 'pendiente'`. No queda historial útil y el `UNIQUE` deja volver a pedirlo. Si un rider la acepta a la vez, el bloqueo de la fila ordena las dos y la que llega tarde recibe 409. |
| `entrega.devuelta_en` sigue siendo la fuente de verdad | La fianza a 48 h, las incidencias y las fotos de la devolución no cambian: la vuelta con rider escribe ese mismo campo al terminar. |
| Pedirla lee la reserva con `FOR SHARE` | Si a la vez el arrendatario pulsa «He devuelto el objeto», uno espera al otro y nunca queda una petición en un alquiler finalizado. |
| No se cobra nada al pedirla | Se cobra al entregar (US-10.05), así que cancelar no obliga a reembolsar. |
| El enum `tipo_notificacion` no cambia | Los avisos son `estado_entrega`, que ya lleva a `/entregas/:id`. |

**API** (`:id` es el de la reserva; contrato completo en #733):

- `GET /api/entregas/:id` añade:
  - `returnRequest: { fee, pickupAddress } | null`: solo al arrendatario, con la reserva en curso, entrega por rider y sin vuelta pedida.
  - `returnTrip: { status, steps: [{ status, at }], fee, requestedAt, rider: { id, username } | null, mine, code } | null`: a los tres. `steps` va de `pending` a `delivered`; `mine` es `true` si quien mira es el rider de la vuelta; `code`, solo al propietario y hasta entregarse. Nunca vienen los dos a la vez.
- `POST /api/entregas/:id/vuelta` (arrendatario): crea la petición con un código nuevo. **201** con el seguimiento.
- `DELETE /api/entregas/:id/vuelta` (arrendatario): la cancela si ningún rider la ha aceptado. **200** con el seguimiento.
- `POST /api/entregas/:id/devuelta` («He devuelto el objeto») cambia: con la vuelta pendiente la borra en la misma transacción que finaliza el alquiler; con un rider ya asignado, 409 y no cambia nada.
- Tiempo real: `entrega.estado` con `{ reservationId, status: "pending" | "cancelled", at, leg: "return" }` al pedir y al cancelar, al arrendatario, al propietario y al rider de la ida.

| Código | Mensaje | Cuándo |
|---|---|---|
| 403 | El de los permisos de `/entregas/:id` | Pedir o cancelar sin ser el arrendatario |
| 409 | Solo puedes pedir un rider para devolverlo con el alquiler en curso y entrega por rider. | Reserva que no está en curso o entrega que no es por rider |
| 409 | Ya has pedido un rider para devolver el objeto. | Segunda petición (también con doble clic) |
| 409 | Un rider ya ha aceptado la devolución: la marcará él al entregar el objeto. | Cancelar o «He devuelto el objeto» con rider asignado |
| 409 | No has pedido ningún rider para devolver el objeto. | Cancelar sin petición |

**Datos de demo:** la «Máquina de raclette para 6» de ana (laura en la demo), alquilada por bruno (jordi) con rider: en curso desde ayer, con la ida que dani (pau en la demo) entregó a las 10:00 UTC y las fotos de la entrega confirmadas (`deliverDemoRiderRentals`). **No se siembra ninguna vuelta**: una pendiente saldría en «Disponibles» de todos los riders. Repetir el seed borra la que se haya pedido al probar y deja la raclette otra vez en curso.

## Qué tablas entran en cada sprint

| Sprint | Tablas nuevas | Historias |
|---|---|---|
| S0 | `usuario`, `sesion` | US-01.1, US-01.2, US-01.3 |
| S1 | `categoria`, `objeto`, `foto_objeto`, `reserva` | US-02.x, US-03.x, US-04.01–04.04 |
| S2 | `solicitud_rider` (US-10.03), `retirada_objeto` (US-11.03), `pago`, `cancelacion`, `punto_recogida`, `entrega`, `valoracion` (+ campos de perfil y rider en `usuario`) | US-07.01, US-04.05, US-05.01–05.02, US-10.01, US-10.03, US-11.03, US-08.x, US-01.4 |
| S3 | `foto_estado` (US-09.02), `bloqueo_usuario` (US-11.01), `favorito` (US-02.06), `taquilla` y `uso_taquilla` (US-05.03), `intento_armario` (US-05.07), `verificacion_identidad` (US-01.5 y US-11.06), `devolucion_rider` (US-05.10), `ampliacion` (US-04.06 y US-04.10); previstas: `conversacion`, `mensaje`, `notificacion`, `incidencia` | US-06.x, US-09.x, US-11.01, US-11.04, US-04.06, US-04.10 |
