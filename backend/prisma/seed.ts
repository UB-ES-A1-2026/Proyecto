// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 18/10/2026
// Datos de desarrollo y de demo (#98). Se puede ejecutar varias veces: actualiza en lugar de duplicar.
// Desde #97 también crea los objetos de ejemplo de demoData.ts. NUNCA contra producción: la
// contraseña está en el repo (docs/despliegue.md). Para producción está seed-demo.ts.
import { PrismaClient } from '@prisma/client';
import {
  DEV_ADMIN_EMAIL,
  DEV_PASSWORD,
  DEV_USERS,
  upsertDemoItems,
  upsertDemoModerations,
  upsertDemoNotifications,
  upsertDemoExtensions,
  upsertDemoReservations,
  upsertDemoRiders,
  upsertUsers,
  DEV_RETURN_USERS,
  demandNeighbours,
  upsertDemoDemand,
  assignDemoRider,
  deliverDemoRiderRentals,
  upsertDemoOfferedDeliveries,
  upsertDemoNeighbourReservations,
  upsertDemoRiderDeliveries,
  upsertDemoRiderJobs,
  upsertDemoConversation,
  upsertDemoFavorites,
  blockedDemoUser,
  upsertDemoBlock,
  demoVerifications,
  upsertDemoVerifications,
  upsertDemoVerifiedOwner,
} from './demoSeed.js';
import { DEV_RETURN_ITEM, DEV_RETURN_RESERVATION } from './demoData.js';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const rounds = Number(process.env.BCRYPT_ROUNDS ?? '10');
  const [anaId, brunoId] = await upsertUsers(
    prisma,
    DEV_USERS,
    DEV_PASSWORD,
    rounds,
  );

  // Los objetos son de ana y bruno; admin no publica nada.
  const items = await upsertDemoItems(prisma, [anaId, brunoId, anaId]);
  // El admin retira un objeto de bruno con motivo (US-11.03).
  await upsertDemoModerations(prisma, [anaId, brunoId, anaId], DEV_ADMIN_EMAIL);

  // nacho, bloqueado por el admin con su motivo (US-11.01).
  const [nachoId] = await upsertUsers(
    prisma,
    [blockedDemoUser('rentit.test')],
    DEV_PASSWORD,
    rounds,
  );
  await upsertDemoBlock(prisma, nachoId!, DEV_ADMIN_EMAIL);

  // Generado con asistencia de IA – revisado por Alex, 14/12/2026 (Tarea #764)
  // Verificación de identidad (US-01.5, #49): irene pendiente y pablo rechazado con motivo; lucia,
  // marcos y sofia pendientes, que consumen los e2e de US-11.06. ana, la dueña de casi todos los
  // objetos, ya está verificada.
  const verifications = demoVerifications('rentit.test', true);
  const verificationUserIds = await upsertUsers(
    prisma,
    verifications.map(({ user }) => user),
    DEV_PASSWORD,
    rounds,
  );
  await upsertDemoVerifications(
    prisma,
    verifications,
    verificationUserIds,
    DEV_ADMIN_EMAIL,
  );
  await upsertDemoVerifiedOwner(prisma, anaId!, DEV_ADMIN_EMAIL);

  // Las solicitudes son entre ana (0 y 2) y bruno (1), con los mismos dueños que los objetos: así
  // también se pueden usar los objetos del tercer dueño (US-05.02, #288).
  const reservations = await upsertDemoReservations(prisma, [
    anaId,
    brunoId,
    anaId,
  ]);
  // Avisos de la campana de esas solicitudes, leídos y sin leer (US-06.03, #71).
  await upsertDemoNotifications(prisma, [anaId, brunoId, anaId]);
  // Tarea #781: ampliaciones por responder. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // Tres ampliaciones pendientes que bruno ha pedido a ana (US-04.10, #590), con el aviso de la cámara sin
  // leer. Van después de los avisos, que borran los de esas reservas.
  await upsertDemoExtensions(prisma, [anaId, brunoId, anaId]);
  // bruno pregunta a ana por el taladro (US-06.01).
  await upsertDemoConversation(prisma, [anaId, brunoId, anaId]);
  // bruno ha guardado tres objetos en favoritos (US-02.06).
  await upsertDemoFavorites(prisma, [anaId, brunoId, anaId]);
  // Seis vecinos con solicitudes pendientes en las mismas fechas (US-04.07).
  const neighbourIds = await upsertUsers(
    prisma,
    demandNeighbours('rentit.test'),
    DEV_PASSWORD,
    rounds,
  );
  const demand = await upsertDemoDemand(prisma, [anaId, brunoId], neighbourIds);
  // Dos trabajos de rider disponibles, de vecino5 y vecino6 a ana (US-10.01, #292).
  const riderJobs = await upsertDemoRiderJobs(
    prisma,
    [anaId, brunoId, anaId],
    neighbourIds,
  );
  // Una reserva con otra entrega ya ofrecida, de vecino4 a ana (US-05.05, #480).
  const offered = await upsertDemoOfferedDeliveries(
    prisma,
    [anaId, brunoId, anaId],
    neighbourIds,
  );
  // Tarea #778: reserva de vecino3. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // vecino3 tiene pagado el patinete de ana los días +4 y +5 (US-04.06, #65).
  const neighbourReservations = await upsertDemoNeighbourReservations(
    prisma,
    [anaId, brunoId, anaId],
    neighbourIds,
  );

  // Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 11/11/2026
  // Cuatro cuentas de rider (US-10.03, US-11.03 y US-10.01): carla pendiente, dani y oscar
  // aceptados y eva rechazada; las resueltas las revisó el admin de arriba.
  const riders = await upsertDemoRiders(prisma, DEV_PASSWORD, rounds);
  // dani ya ha aceptado el trabajo de la «Hidrolimpiadora Kärcher» (US-05.02, #288).
  await assignDemoRider(prisma, [anaId, brunoId, anaId], 'dani@rentit.test');
  // Tarea #770: dani hizo ayer la ida de la raclette, en curso, para pedir un rider de vuelta (US-05.10).
  await deliverDemoRiderRentals(
    prisma,
    [anaId, brunoId, anaId],
    'dani@rentit.test',
  );
  // dani ya ha hecho seis entregas, en varias semanas y meses (US-10.02, #604).
  await upsertDemoRiderDeliveries(
    prisma,
    [anaId, brunoId, anaId],
    neighbourIds,
    'dani@rentit.test',
  );

  // Alquiler en curso con rider y sin vuelta, solo para `devolucion-rider.spec.ts` (US-10.05, #777).
  const returnUserIds = await upsertUsers(
    prisma,
    DEV_RETURN_USERS,
    DEV_PASSWORD,
    rounds,
  );
  await upsertDemoItems(prisma, returnUserIds, [DEV_RETURN_ITEM]);
  await upsertDemoReservations(prisma, returnUserIds, new Date(), [
    DEV_RETURN_RESERVATION,
  ]);

  console.info(
    `Seed completado: ${DEV_USERS.length} usuarios de prueba, ${riders} riders, ${items} objetos y ${reservations + demand + riderJobs + offered + neighbourReservations} solicitudes`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
