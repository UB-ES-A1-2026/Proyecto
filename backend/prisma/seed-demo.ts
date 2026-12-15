// Datos de la demo en producción (#97): 3 cuentas, 1 admin (US-11.03), 4 riders (US-10.03 y
// US-10.01) y los objetos de demoData.ts.
// La contraseña de las cuentas sale de DEMO_PASSWORD (secreto de GitHub), nunca del repo.
// Se lanza desde el workflow «Datos de demo» (docs/despliegue.md). Se puede ejecutar varias veces.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 31/10/2026
import { PrismaClient } from '@prisma/client';
import {
  DEMO_ADMIN,
  DEMO_USERS,
  demandNeighbours,
  PRODUCTION_DEMO_RIDERS,
  demoPasswordError,
  upsertDemoDemand,
  upsertDemoItems,
  upsertDemoModerations,
  upsertDemoNotifications,
  upsertDemoExtensions,
  upsertDemoReservations,
  upsertDemoRiders,
  upsertUsers,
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
  upsertDemoHistory,
  upsertDemoRecentReturns,
} from './demoSeed.js';
import { DEMO_LIVE_ITEMS } from './demoData.js';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const password = process.env.DEMO_PASSWORD;
  const error = demoPasswordError(password);
  if (error || !password) {
    throw new Error(error ?? 'Falta DEMO_PASSWORD');
  }

  const rounds = Number(process.env.BCRYPT_ROUNDS ?? '10');
  const ownerIds = await upsertUsers(prisma, DEMO_USERS, password, rounds);
  const items = await upsertDemoItems(prisma, ownerIds);
  // Tarea #884 (TR-13): ocho objetos más en otros barrios, solo en la demo. Generado con asistencia de IA – revisado por Alex, 15/12/2026
  const liveItems = await upsertDemoItems(prisma, ownerIds, DEMO_LIVE_ITEMS);
  const reservations = await upsertDemoReservations(prisma, ownerIds);
  // Avisos de la campana de esas solicitudes, leídos y sin leer (US-06.03, #71).
  await upsertDemoNotifications(prisma, ownerIds);
  // Tarea #781: ampliaciones por responder. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // Tres ampliaciones pendientes que el segundo usuario ha pedido al tercero (US-04.10, #590), con el aviso de la cámara sin
  // leer. Van después de los avisos, que borran los de esas reservas.
  await upsertDemoExtensions(prisma, ownerIds);
  // El segundo usuario de la demo pregunta al primero por el taladro (US-06.01).
  await upsertDemoConversation(prisma, ownerIds);
  // El segundo usuario de la demo ha guardado tres objetos en favoritos (US-02.06).
  await upsertDemoFavorites(prisma, ownerIds);
  // Seis vecinos con solicitudes pendientes en las mismas fechas (US-04.07).
  const neighbourIds = await upsertUsers(
    prisma,
    demandNeighbours('demo.rentit.test'),
    password,
    rounds,
  );
  const demand = await upsertDemoDemand(prisma, ownerIds, neighbourIds);
  // Dos trabajos de rider disponibles, de vecino5 y vecino6 a marta (US-10.01, #292).
  const riderJobs = await upsertDemoRiderJobs(prisma, ownerIds, neighbourIds);
  // Una reserva con otra entrega ya ofrecida, de vecino4 a marta (US-05.05, #480).
  const offered = await upsertDemoOfferedDeliveries(
    prisma,
    ownerIds,
    neighbourIds,
  );
  // Tarea #778: reserva de vecino3. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // vecino3 tiene pagado el patinete de marta los días +4 y +5 (US-04.06, #65).
  const neighbourReservations = await upsertDemoNeighbourReservations(
    prisma,
    ownerIds,
    neighbourIds,
  );

  // El admin revisa los riders de la demo: se crea antes que ellos.
  await upsertUsers(prisma, [DEMO_ADMIN], password, rounds);
  // El admin retira de la demo un objeto sospechoso (US-11.03).
  await upsertDemoModerations(prisma, ownerIds, DEMO_ADMIN.email);

  // nacho, bloqueado por el admin con su motivo (US-11.01).
  const [nachoId] = await upsertUsers(
    prisma,
    [blockedDemoUser('demo.rentit.test')],
    password,
    rounds,
  );
  await upsertDemoBlock(prisma, nachoId!, DEMO_ADMIN.email);

  // Generado con asistencia de IA – revisado por Alex, 14/12/2026 (Tarea #764)
  // Verificación de identidad (US-01.5, #49): irene pendiente y pablo rechazado con motivo.
  // laura, la dueña de casi todos los objetos, ya está verificada.
  const verifications = demoVerifications('demo.rentit.test', false);
  const verificationUserIds = await upsertUsers(
    prisma,
    verifications.map(({ user }) => user),
    password,
    rounds,
  );
  await upsertDemoVerifications(
    prisma,
    verifications,
    verificationUserIds,
    DEMO_ADMIN.email,
  );
  await upsertDemoVerifiedOwner(prisma, ownerIds[0]!, DEMO_ADMIN.email);

  const riders = await upsertDemoRiders(
    prisma,
    password,
    rounds,
    PRODUCTION_DEMO_RIDERS,
    DEMO_ADMIN.email,
  );
  // pau, el rider aceptado de la demo, ya ha aceptado el trabajo de la «Hidrolimpiadora Kärcher»
  // (US-05.02, #288).
  await assignDemoRider(prisma, ownerIds, 'pau@demo.rentit.test');
  // Tarea #770: pau hizo ayer la ida de la raclette, en curso, para pedir un rider de vuelta (US-05.10).
  await deliverDemoRiderRentals(prisma, ownerIds, 'pau@demo.rentit.test');
  // pau ya ha hecho seis entregas, en varias semanas y meses (US-10.02, #604).
  await upsertDemoRiderDeliveries(
    prisma,
    ownerIds,
    neighbourIds,
    'pau@demo.rentit.test',
  );

  // Tarea #884 (TR-13): historial de alquileres terminados con valoraciones y entregas de pau y ona,
  // y cuatro alquileres devueltos hace unas horas con fotos de la entrega y de la devolución.
  // Generado con asistencia de IA – revisado por Alex, 15/12/2026
  const people = [...ownerIds, ...neighbourIds];
  const history = await upsertDemoHistory(prisma, people, 'demo.rentit.test');
  const recentReturns = await upsertDemoRecentReturns(prisma, people);

  // Nunca se escribe la contraseña en el log.
  console.info(
    `Datos de demo listos: ${DEMO_USERS.length} cuentas (${DEMO_USERS.map(({ email }) => email).join(', ')}), el admin ${DEMO_ADMIN.email}, ${riders} riders, ${items + liveItems} objetos y ${reservations + demand + riderJobs + offered + neighbourReservations + history + recentReturns} solicitudes`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
