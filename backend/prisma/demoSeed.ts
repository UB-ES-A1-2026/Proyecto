// Funciones comunes de los seeds (#97): crear usuarios y objetos sin duplicarlos si se ejecutan
// varias veces. Las usan seed.ts (desarrollo) y seed-demo.ts (demo en producción).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 31/10/2026
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import {
  UserRole,
  type PrismaClient,
  type RiderApplicationStatus,
  type RiderSlot,
  type RiderVehicle,
  type RiderWeekday,
} from '@prisma/client';
import { quoteRiderFee } from '../src/services/deliveryFee.js';
import { DELIVERY_SLOTS } from '../src/services/deliverySlots.js';
import { generateDeliveryCode } from '../src/services/deliveryCode.js';
import type { NewNotification } from '../src/services/notificationService.js';
import {
  deliveryChanged,
  deliveryOffered,
  extensionRequested,
  requestAccepted,
  requestCancelled,
  requestReceived,
  requestRejected,
  type NoticeReservation,
} from '../src/services/reservationNotices.js';
import {
  DEMO_DEMAND_ITEM,
  DEMO_DEMAND_REQUESTS,
  DEMO_EXTENSIONS,
  DEMO_ITEMS,
  DEMO_MODERATIONS,
  DEMO_NEIGHBOUR_RESERVATIONS,
  DEMO_OFFERED_DELIVERIES,
  DEMO_RESERVATIONS,
  DEMO_RIDER_DELIVERIES,
  DEMO_RIDER_JOBS,
  type DemoDelivery,
  type DemoItem,
  type DemoReservation,
  DEMO_CONVERSATION,
  DEMO_FAVORITES,
  DEMO_HISTORY,
  DEMO_RECENT_RETURNS,
  demoStatePhotoKey,
  type DemoHistoryRental,
  type DemoRecentReturn,
} from './demoData.js';

// Propietario y arrendatario del alquiler de DEV_RETURN_RESERVATION: solo para `devolucion-rider.spec.ts`
// (US-10.05, #777). Cuentas propias para no cambiar nada de ana, bruno, los riders ni las cifras de otros specs.
export const DEV_RETURN_USERS: readonly SeedUser[] = [
  {
    username: 'vuelta_dueno',
    email: 'vuelta.dueno@rentit.test',
    role: UserRole.user,
  },
  {
    username: 'vuelta_inquilino',
    email: 'vuelta.inquilino@rentit.test',
    role: UserRole.user,
  },
];

// Contraseña de las cuentas del seed de desarrollo: está en el repo, que es público.
export const DEV_PASSWORD = 'Rentit2026';

export const DEMO_PASSWORD_MIN_LENGTH = 12;

// Cuentas de la demo en producción. Su contraseña llega por DEMO_PASSWORD, nunca desde el repo.
export const DEMO_USERS = [
  {
    username: 'laura',
    email: 'laura@demo.rentit.test',
    bio: 'Vivo en Gràcia y me encanta el bricolaje. Presto mis herramientas a los vecinos.',
  },
  {
    username: 'jordi',
    email: 'jordi@demo.rentit.test',
    bio: 'Aficionado al camping y a la montaña. Todo mi material está cuidado y listo para usar.',
  },
  {
    username: 'marta',
    email: 'marta@demo.rentit.test',
    bio: 'Madre de dos peques: alquilo cosas de bebé y de fiestas que ya no uso a diario.',
  },
] as const;

// Cuentas del seed de desarrollo (seed.ts), con la bio de ejemplo de US-01.4 (#300).
export const DEV_USERS: readonly SeedUser[] = [
  {
    username: 'ana',
    email: 'ana@rentit.test',
    role: UserRole.user,
    bio: 'Vecina de Sants. Alquilo herramientas y cosas de jardín.',
  },
  {
    username: 'bruno',
    email: 'bruno@rentit.test',
    role: UserRole.user,
    bio: 'Me gusta el deporte y viajar ligero. Pregúntame por mi material.',
  },
  { username: 'admin', email: 'admin@rentit.test', role: UserRole.admin },
];
// Admin de la demo en producción (US-11.03): revisa las solicitudes de rider. No va en DEMO_USERS
// porque no es dueño de objetos ni solicita nada. Misma contraseña que el resto (DEMO_PASSWORD).
export const DEMO_ADMIN = {
  username: 'admin',
  email: 'admin@demo.rentit.test',
  role: 'admin',
} as const satisfies SeedUser;

// Admin del seed de desarrollo (seed.ts), que revisa los riders de ejemplo.
export const DEV_ADMIN_EMAIL = 'admin@rentit.test';

export interface SeedUser {
  username: string;
  email: string;
  role?: UserRole;
  // Bio de ejemplo (US-01.4, #300). Si no se indica, la bio existente no se toca.
  bio?: string;
}

// Comprueba la contraseña de la demo antes de tocar la BD. Devuelve el mensaje de error o null.
export function demoPasswordError(password: string | undefined): string | null {
  if (!password) {
    return 'Falta la variable de entorno DEMO_PASSWORD con la contraseña de las cuentas de la demo.';
  }
  if (password.length < DEMO_PASSWORD_MIN_LENGTH) {
    return `DEMO_PASSWORD debe tener al menos ${DEMO_PASSWORD_MIN_LENGTH} caracteres.`;
  }
  if (password === DEV_PASSWORD) {
    return 'DEMO_PASSWORD no puede ser la contraseña del seed de desarrollo, que es pública.';
  }
  return null;
}

// Crea o actualiza los usuarios (por email) con la contraseña indicada y devuelve sus ids en el mismo orden.
export async function upsertUsers(
  prisma: PrismaClient,
  users: readonly SeedUser[],
  password: string,
  bcryptRounds: number,
): Promise<string[]> {
  const passwordHash = await bcrypt.hash(password, bcryptRounds);
  const ids: string[] = [];

  for (const user of users) {
    const saved = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        username: user.username,
        role: user.role,
        bio: user.bio,
        passwordHash,
      },
      create: { ...user, passwordHash },
    });
    ids.push(saved.id);
  }

  return ids;
}

// Crea o actualiza los objetos de DEMO_ITEMS. Un objeto ya existe si su propietario tiene otro con
// el mismo título; en ese caso se actualiza en lugar de duplicarlo.
export async function upsertDemoItems(
  prisma: PrismaClient,
  ownerIds: readonly string[],
  items: readonly DemoItem[] = DEMO_ITEMS,
): Promise<number> {
  const categories = await prisma.category.findMany();
  const categoryIdByName = new Map(
    categories.map(({ id, name }) => [name, id]),
  );

  for (const { owner, category, riderSlots, ...item } of items) {
    const ownerId = ownerIds[owner];
    const categoryId = categoryIdByName.get(category);

    if (!ownerId) {
      throw new Error(`Falta el propietario ${owner} para «${item.title}»`);
    }
    if (!categoryId) {
      throw new Error(
        `No existe la categoría «${category}»: aplica antes las migraciones (npm run db:deploy)`,
      );
    }

    // Sin franjas propias, las seis: así repetir el seed deja otra vez las que se cambien al probar.
    const data = {
      ...item,
      ownerId,
      categoryId,
      riderSlots: [...(riderSlots ?? DELIVERY_SLOTS)],
    };
    const existing = await prisma.item.findFirst({
      where: { ownerId, title: item.title },
      select: { id: true },
    });

    if (existing) {
      await prisma.item.update({ where: { id: existing.id }, data });
    } else {
      await prisma.item.create({ data });
    }
  }

  return items.length;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Estado del pago según el de la reserva. Una cancelada con pago se reembolsó (US-04.05). Una
// finalizada solo lleva pago si se acaba de devolver (US-09.05).
const PAYMENT_STATUS = {
  pending: 'authorized',
  paid: 'paid',
  in_progress: 'paid',
  finished: 'paid',
  cancelled: 'refunded',
} as const;

// Fianza de un alquiler ya empezado (US-09.01, #456): como hace settleDueDeposits el día antes, un
// alquiler de 1 día la retiene y uno más largo la cobra (MAX_HOLD_RENTAL_DAYS en depositService; no
// se importa para no cargar la pasarela de pago en el seed). Sin referencia: pagos sin pasarela.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
function startedDepositStatus(days: number): 'held' | 'collected' {
  return days > 1 ? 'collected' : 'held';
}

// Fecha (sin hora) a N días de `today`, a medianoche UTC, como guarda Prisma las columnas DATE.
// «Hoy» es el día de España, como en la API (todayInSpain de reservationService, que no se importa
// para no cargar la pasarela de pago): entre las 00:00 y las 02:00 en Madrid en UTC aún es ayer y
// las reservas que empiezan «hoy» quedarían como empezadas ayer.
// Bug #737: «hoy» del seed = «hoy» de la API. Generado con asistencia de IA – revisado por Alex, 14/12/2026
function daysFrom(today: Date, days: number): Date {
  const spainToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
  }).format(today);
  const midnight = Date.parse(`${spainToday}T00:00:00.000Z`);
  return new Date(midnight + days * DAY_MS);
}

// Columnas de `entrega` de una solicitud de la demo (US-05.01, #281). Todas se escriben siempre,
// con NULL las que no tocan, para que repetir el seed deje la entrega como en el catálogo.
async function demoDeliveryData(
  prisma: PrismaClient,
  delivery: DemoDelivery,
  itemNeighborhood: string,
) {
  // El seguimiento (US-05.02, #288) vuelve al principio: repetir el seed deja otra vez la entrega
  // pendiente, sin rider, sin intentos de código y sin la hora de ningún paso.
  const empty = {
    pickupPointId: null,
    slot: null,
    deliveryAddress: null,
    deliveryNeighborhood: null,
    fee: null,
    status: 'pending' as const,
    riderId: null,
    deliveryCode: null,
    codeAttempts: 0,
    assignedAt: null,
    pickedUpAt: null,
    onTheWayAt: null,
    deliveredAt: null,
    returnedAt: null,
    // Sin otra entrega ofrecida ni aviso de «sin rider» (US-05.04, #479): vuelven a salir.
    offeredModes: [],
    offeredAt: null,
    noRiderNoticeAt: null,
  };

  switch (delivery.mode) {
    case 'home':
      return empty;
    case 'rider':
      return {
        ...empty,
        slot: delivery.slot,
        deliveryAddress: delivery.address,
        deliveryNeighborhood: delivery.neighborhood,
        fee: quoteRiderFee(itemNeighborhood, delivery.neighborhood).fee,
        // Como al solicitar: con rider, la entrega tiene su código (US-05.02, #288).
        deliveryCode: generateDeliveryCode(),
      };
    case 'pickup_point': {
      const point = await prisma.pickupPoint.findFirst({
        where: { name: delivery.pickupPoint },
        select: { id: true },
      });
      if (!point) {
        throw new Error(
          `No existe el punto de recogida «${delivery.pickupPoint}»: aplica antes las migraciones (npm run db:deploy)`,
        );
      }
      return { ...empty, pickupPointId: point.id };
    }
  }
}

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 11/11/2026
// Crea o actualiza las solicitudes de DEMO_RESERVATIONS (US-04.02 a US-04.04 y, desde US-05.01, con su entrega). Necesita que
// existan antes los usuarios y los objetos. Hay como mucho una por objeto y arrendatario: si ya
// existe, se le devuelven las fechas, el importe y el estado del catálogo, así que repetir el
// seed deja otra vez pendientes las que se hayan aceptado o rechazado al probar.
export async function upsertDemoReservations(
  prisma: PrismaClient,
  userIds: readonly string[],
  today = new Date(),
  reservations: readonly DemoReservation[] = DEMO_RESERVATIONS,
): Promise<number> {
  for (const reservation of reservations) {
    const ownerId = userIds[reservation.item.owner];
    const renterId = userIds[reservation.renter];
    if (!ownerId || !renterId) {
      throw new Error(
        `Faltan usuarios para la solicitud de «${reservation.item.title}»`,
      );
    }

    // Quién la canceló (US-04.05, #308), solo en las canceladas.
    const cancelledById = reservation.cancellation
      ? userIds[reservation.cancellation.by]
      : undefined;
    await upsertDemoReservation(
      prisma,
      ownerId,
      renterId,
      reservation,
      today,
      cancelledById,
    );
  }

  return reservations.length;
}

// Una solicitud del catálogo con su entrega y su pago. Hay como mucho una por objeto y
// arrendatario: si ya existe, vuelve a dejarla como en el catálogo.
async function upsertDemoReservation(
  prisma: PrismaClient,
  ownerId: string,
  renterId: string,
  reservation: Pick<
    DemoReservation,
    | 'item'
    | 'delivery'
    | 'startInDays'
    | 'days'
    | 'status'
    | 'cancellation'
    | 'deliveryPhotos'
    | 'returnPhotos'
    | 'incident'
    | 'returned'
    | 'lockerDeposited'
    | 'statePhotoKeys'
  >,
  today: Date,
  cancelledById?: string,
): Promise<string> {
  const item = await prisma.item.findFirst({
    where: { ownerId, title: reservation.item.title },
    select: { id: true, dailyPrice: true, deposit: true, neighborhood: true },
  });
  if (!item) {
    throw new Error(
      `No existe «${reservation.item.title}»: crea antes los objetos (upsertDemoItems)`,
    );
  }

  const data = {
    itemId: item.id,
    renterId,
    startDate: daysFrom(today, reservation.startInDays),
    endDate: daysFrom(today, reservation.startInDays + reservation.days - 1),
    totalPrice: item.dailyPrice.times(reservation.days),
    deliveryMode: reservation.delivery.mode,
    status: reservation.status,
    // Sin motivo de cancelación (US-05.05): repetir el seed deshace la cancelación automática.
    cancellationReason: null,
    // Las pendientes tienen 48 h para responder desde que se carga el seed (#72).
    expiresAt:
      reservation.status === 'pending'
        ? new Date(today.getTime() + 48 * 60 * 60 * 1000)
        : null,
  };

  // Bug #877: al probar la demo se puede pedir otra vez el mismo objeto. Sin orden, findFirst podía
  // devolver esa reserva nueva y el seed la pisaba, mientras la sembrada seguía con sus fotos.
  // Generado con asistencia de IA (Claude) – pendiente de revisar por Kai
  const existing = await prisma.reservation.findFirst({
    where: { itemId: item.id, renterId },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });

  const { id } = existing
    ? await prisma.reservation.update({ where: { id: existing.id }, data })
    : await prisma.reservation.create({ data });
  // Repetir el seed borra las valoraciones hechas al probar: vuelve a salir «Valorar» (#295).
  await prisma.rating.deleteMany({ where: { reservationId: id } });

  // El objeto que está en la taquilla 1 (US-05.07 y US-05.09) se dejó hace una hora.
  const lockerAssignedAt = new Date(today.getTime() - 70 * 60 * 1000);
  const lockerDepositedAt = new Date(
    lockerAssignedAt.getTime() + 10 * 60 * 1000,
  );
  const returnedInLocker =
    reservation.status === 'finished' && reservation.lockerDeposited === true;
  const delivery = {
    ...(await demoDeliveryData(
      prisma,
      reservation.delivery,
      item.neighborhood,
    )),
    // En curso (US-09.01, #456): el arrendatario ya marcó «Ya tengo el objeto» el día de inicio.
    ...(reservation.status === 'in_progress' && {
      status: 'delivered' as const,
      deliveredAt: new Date(data.startDate.getTime() + 10 * 60 * 60 * 1000),
    }),
    // Ya entregada y devuelta (US-09.03, #455, y US-11.04, #457).
    ...((reservation.returnPhotos || reservation.incident) && {
      status: 'delivered' as const,
      deliveredAt: data.startDate,
      returnedAt: new Date(today.getTime() - DAY_MS),
    }),
    // Devuelta hace 12 h (US-09.05, #477): entregada el día de inicio y devuelta 12 h antes del seed,
    // relativo a `now` (no a medianoche) para que la ventana de 48 h dure 36 h más y un e2e que
    // cruce la medianoche UTC no la pierda. Tarea #759: generado con asistencia de IA – revisado por Alex Matos, 15/12/2026
    ...(reservation.returned && {
      status: 'delivered' as const,
      deliveredAt: new Date(data.startDate.getTime() + 10 * 60 * 60 * 1000),
      returnedAt: new Date(today.getTime() - 12 * 60 * 60 * 1000),
    }),
    // Devuelta en el armario hace una hora (US-05.09, #593 · tarea #679): desde el bug #738, dejarla
    // en la taquilla de la vuelta la finaliza, y la hora de la devolución es la del depósito.
    // Generado con asistencia de IA – revisado por Alex, 14/12/2026
    ...(returnedInLocker && {
      status: 'delivered' as const,
      deliveredAt: new Date(data.startDate.getTime() + 10 * 60 * 60 * 1000),
      returnedAt: lockerDepositedAt,
    }),
  };
  const savedDelivery = await prisma.delivery.upsert({
    where: { reservationId: id },
    update: delivery,
    create: { reservationId: id, ...delivery },
  });
  // El armario (US-05.03, #646) también vuelve al principio: sin taquilla guardada ni objeto dentro.
  await prisma.lockerUse.deleteMany({
    where: { delivery: { reservationId: id } },
  });
  // Tarea #770: sin rider de vuelta (US-05.10): se borra el que se haya pedido al probar.
  await prisma.riderReturn.deleteMany({ where: { reservationId: id } });

  // Con el objeto ya dentro de la taquilla 1 del punto (US-05.07, #668), sin código: lo dejaron hace
  // una hora. Ida en las pagadas y vuelta en las en curso y en las finalizadas al dejarlo (#679).
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
  if (reservation.lockerDeposited && savedDelivery.pickupPointId) {
    const locker = await prisma.locker.findFirstOrThrow({
      where: { pickupPointId: savedDelivery.pickupPointId, number: 1 },
      select: { id: true },
    });
    await prisma.lockerUse.create({
      data: {
        lockerId: locker.id,
        deliveryId: savedDelivery.id,
        leg:
          reservation.status === 'in_progress' || returnedInLocker
            ? 'inbound'
            : 'outbound',
        assignedAt: lockerAssignedAt,
        expiresAt: new Date(lockerAssignedAt.getTime() + 2 * 60 * 60 * 1000),
        depositedAt: lockerDepositedAt,
      },
    });
  }

  // Fotos del estado antes de entregar (US-09.02, #454). Se rehacen en cada ejecución: las subidas
  // al probar desaparecen y las del catálogo vuelven a estar confirmadas. Se usan las fotos del
  // propio objeto (las sube el script de fotos de la demo al bucket), para que en la demo se vean imágenes
  // reales; sin fotos del objeto (en local), una clave de ejemplo que sale sin imagen.
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 27/11/2026
  await prisma.statePhoto.deleteMany({ where: { reservationId: id } });
  if (reservation.deliveryPhotos) {
    // Tarea #884 (TR-13): con claves fijas no se usan las fotos del objeto. Generado con asistencia de IA – revisado por Alex, 15/12/2026
    const fixedKeys = reservation.statePhotoKeys;
    const itemPhotos = fixedKeys
      ? []
      : await prisma.itemPhoto.findMany({
          where: { itemId: item.id },
          orderBy: { order: 'asc' },
          take: 2,
          select: { key: true },
        });
    // Bug #877: la clave es única en toda la tabla. Si otra reserva del mismo objeto ya usa una foto
    // del objeto, esta va con su clave de ejemplo (sin imagen) en vez de repetirla y hacer fallar el seed.
    // Generado con asistencia de IA (Claude) – pendiente de revisar por Kai
    const taken = new Set(
      (
        await prisma.statePhoto.findMany({
          where: {
            key: { in: itemPhotos.map(({ key }) => key) },
            reservationId: { not: id },
          },
          select: { key: true },
        })
      ).map(({ key }) => key),
    );
    const keys = fixedKeys
      ? [...fixedKeys.delivery]
      : taken.size
        ? []
        : itemPhotos.map(({ key }) => key);
    // La clave es única: con fotos de la devolución, la segunda del objeto es para esa fase.
    const returnKey =
      reservation.returnPhotos &&
      (fixedKeys ? fixedKeys.return[0] : keys.splice(1)[0]);
    // Se subieron el día antes de cargar el seed; con devolución, las de la entrega son del inicio.
    const uploadedAt = new Date(today.getTime() - DAY_MS);
    const deliveryAt = reservation.returnPhotos ? data.startDate : uploadedAt;
    await prisma.statePhoto.createMany({
      data: (keys.length ? keys : [`reservas/${id}/entrega/demo.jpg`]).map(
        (key, index) => ({
          reservationId: id,
          uploadedById: ownerId,
          phase: 'delivery' as const,
          key,
          order: index + 1,
          createdAt: deliveryAt,
          confirmedAt: deliveryAt,
        }),
      ),
    });
    if (reservation.returnPhotos) {
      await prisma.statePhoto.create({
        data: {
          reservationId: id,
          uploadedById: ownerId,
          phase: 'return',
          key: returnKey ?? `reservas/${id}/devolucion/demo.jpg`,
          order: 1,
          createdAt: uploadedAt,
          confirmedAt: uploadedAt,
        },
      });
    }
  }
  // El aviso de «sin rider» y el de otra entrega (US-05.04, #479) se vuelven a crear al leer, ya
  // que la entrega ha vuelto a empezar sin oferta ni aviso.
  await prisma.notification.deleteMany({
    where: {
      reservationId: id,
      type: {
        in: [
          'delivery_no_rider',
          'delivery_offered',
          'delivery_chosen',
          'delivery_not_chosen',
          // Tarea #778: el aviso de pedir más días (US-04.06), que se borra con sus ampliaciones.
          'extension_requested',
          'extension_accepted',
          'extension_rejected',
        ],
      },
    },
  });
  // Tarea #778: ampliaciones. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // Las ampliaciones pedidas al probar (US-04.06, #65) desaparecen y vuelve a salir «Pedir más días».
  // Se borran aquí porque no se borran con la reserva (onDelete: Restrict).
  await prisma.rentalExtension.deleteMany({ where: { reservationId: id } });

  // Pagos (US-07.01, #72): la pendiente tiene el importe bloqueado («autorizado») y la pagada,
  // cobrado. Al repetir el seed se rehace el pago, por si se ha cambiado al probar. Las aceptadas
  // y rechazadas son del flujo antiguo y no llevan pago. Sin referencias: pagos sin pasarela.
  // Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 14/11/2026
  await prisma.payment.deleteMany({ where: { reservationId: id } });
  const hasPayment =
    reservation.incident !== undefined ||
    reservation.status === 'pending' ||
    reservation.status === 'paid' ||
    reservation.status === 'in_progress' ||
    (reservation.status === 'finished' && reservation.returned === true) ||
    returnedInLocker ||
    reservation.status === 'cancelled';
  if (hasPayment) {
    const paymentStatus = reservation.incident
      ? 'paid'
      : PAYMENT_STATUS[reservation.status as keyof typeof PAYMENT_STATUS];
    await prisma.payment.create({
      data: {
        reservationId: id,
        rentalAmount: data.totalPrice,
        // Con rider, la tarifa se bloquea y se cobra con el alquiler (US-05.01).
        deliveryAmount: delivery.fee ?? 0,
        depositAmount: item.deposit,
        status: paymentStatus,
        // Bug #743: los cobrados (pagados o reembolsados) llevan la fecha del cobro, la de «Mis
        // pagos»; los bloqueados, no. Generado con asistencia de IA – revisado por Alex, 14/12/2026
        paidAt: paymentStatus === 'authorized' ? null : new Date(),
        // La fianza se retiene el día antes de empezar (#72): de momento, «pendiente». Sin fianza
        // (menos de 0,50 €) no hay estado. En la cancelada (US-04.05) ya está liberada, y en la que
        // está en curso (US-09.01) o se devolvió ayer (US-09.05) ya se retuvo o se cobró.
        depositStatus: item.deposit.gte(0.5)
          ? reservation.incident
            ? 'collected'
            : reservation.status === 'cancelled'
              ? 'released'
              : reservation.status === 'in_progress' ||
                  reservation.returned ||
                  returnedInLocker
                ? startedDepositStatus(reservation.days)
                : 'pending'
          : null,
      },
    });
  }

  // Incidencias (US-09.01 y US-11.04): las abiertas o resueltas al probar desaparecen y la del catálogo
  // vuelve a estar abierta, desde una hora después de devolver el objeto.
  // También deja abrible otra vez la del alquiler en curso (e2e de #512). Se borran aquí porque no
  // se borran con la reserva (onDelete: Restrict).
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 03/12/2026
  await prisma.incident.deleteMany({ where: { reservationId: id } });
  if (reservation.incident) {
    await prisma.incident.create({
      data: {
        reservationId: id,
        openedById: ownerId,
        ...reservation.incident,
        createdAt: new Date(today.getTime() - DAY_MS + 60 * 60 * 1000),
      },
    });
  }

  // Cancelaciones (US-04.05, #308): quién canceló, con qué penalización y lo reembolsado. Se
  // rehacen en cada ejecución, así que una reserva cancelada al probar vuelve a su estado.
  await prisma.cancellation.deleteMany({ where: { reservationId: id } });
  if (reservation.status === 'cancelled') {
    if (!reservation.cancellation || !cancelledById) {
      throw new Error(
        `Falta quién canceló la reserva de «${reservation.item.title}»`,
      );
    }
    const penaltyAmount = data.totalPrice
      .times(reservation.cancellation.penaltyPercent)
      .dividedBy(100)
      .toDecimalPlaces(2);
    await prisma.cancellation.create({
      data: {
        reservationId: id,
        cancelledById,
        // Un día antes de hoy: ya está cancelada de antes de cargar el seed.
        cancelledAt: new Date(today.getTime() - DAY_MS),
        penaltyPercent: reservation.cancellation.penaltyPercent,
        penaltyAmount,
        refundAmount: data.totalPrice.minus(penaltyAmount),
      },
    });
  }

  return id;
}

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 21/11/2026
// Crea o actualiza las reservas de DEMO_RIDER_JOBS (US-10.01, #292): pagadas, con rider y sin
// rider asignado. Va después de crear los vecinos (demandNeighbours). Repetir el seed deja otra vez
// cada trabajo disponible: sin rider, con la entrega pendiente y las fechas a partir de hoy.
export async function upsertDemoRiderJobs(
  prisma: PrismaClient,
  ownerIds: readonly string[],
  neighbourIds: readonly string[],
  today = new Date(),
): Promise<number> {
  for (const job of DEMO_RIDER_JOBS) {
    const ownerId = ownerIds[job.item.owner];
    const renterId = neighbourIds[job.neighbour];
    if (!ownerId || !renterId) {
      throw new Error(
        `Faltan usuarios para el trabajo de rider de «${job.item.title}»`,
      );
    }

    await upsertDemoReservation(
      prisma,
      ownerId,
      renterId,
      { ...job, status: 'paid' },
      today,
    );
  }

  return DEMO_RIDER_JOBS.length;
}

// Tarea #781: ampliaciones por responder. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Crea las ampliaciones pendientes de DEMO_EXTENSIONS (US-04.10, #590) en los alquileres en curso de
// DEMO_RESERVATIONS, con el importe que calcula la API y un bloqueo simulado (la pasarela simulada lo
// cobra o lo suelta sin hacer nada). Va después de upsertDemoReservations y de
// upsertDemoNotifications (que borra los avisos de esas reservas): repetir el seed borra las
// ampliaciones respondidas al probar (upsertDemoReservation) y las vuelve a dejar pendientes, con la
// fecha de fin original. Devuelve cuántas ha creado.
export async function upsertDemoExtensions(
  prisma: PrismaClient,
  userIds: readonly string[],
  now = new Date(),
): Promise<number> {
  for (const demo of DEMO_EXTENSIONS) {
    const ownerId = userIds[demo.item.owner];
    const renterId = userIds[demo.renter];
    const reservation = await prisma.reservation.findFirst({
      where: {
        renterId,
        status: 'in_progress',
        item: { ownerId, title: demo.item.title },
      },
      select: {
        id: true,
        endDate: true,
        renter: { select: { id: true, username: true } },
        item: {
          select: {
            title: true,
            dailyPrice: true,
            owner: { select: { id: true, username: true } },
          },
        },
      },
    });
    if (!reservation) {
      throw new Error(
        `No existe el alquiler en curso de «${demo.item.title}»: crea antes las solicitudes (upsertDemoReservations)`,
      );
    }

    const newEndDate = daysFrom(now, demo.newEndInDays);
    const extraDays = Math.round(
      (newEndDate.getTime() - reservation.endDate.getTime()) / DAY_MS,
    );
    const createdAt = new Date(now.getTime() - demo.hoursAgo * 60 * 60 * 1000);
    await prisma.rentalExtension.deleteMany({
      where: { reservationId: reservation.id },
    });
    await prisma.rentalExtension.create({
      data: {
        reservationId: reservation.id,
        previousEndDate: reservation.endDate,
        newEndDate,
        amount: reservation.item.dailyPrice.times(extraDays),
        paymentReference: `simulado_ampliacion_${randomUUID()}`,
        createdAt,
        expiresAt: new Date(createdAt.getTime() + 48 * 60 * 60 * 1000),
      },
    });
    await prisma.notification.deleteMany({
      where: {
        reservationId: reservation.id,
        type: {
          in: [
            'extension_requested',
            'extension_accepted',
            'extension_rejected',
          ],
        },
      },
    });
    if (demo.notice) {
      await prisma.notification.createMany({
        data: extensionRequested(reservation, newEndDate).map((notice) => ({
          ...notice,
          reservationId: notice.reservationId ?? null,
          read: false,
          createdAt,
        })),
      });
    }
  }

  return DEMO_EXTENSIONS.length;
}

// Tarea #778: reservas de vecinos. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Crea o actualiza las reservas de DEMO_NEIGHBOUR_RESERVATIONS (US-04.06, #65): pagadas, de un vecino
// a un objeto de la lista de dueños. Va después de crear los vecinos (demandNeighbours). Repetir el
// seed las deja igual, con las fechas contadas desde hoy. Devuelve cuántas ha creado o actualizado.
export async function upsertDemoNeighbourReservations(
  prisma: PrismaClient,
  ownerIds: readonly string[],
  neighbourIds: readonly string[],
  today = new Date(),
): Promise<number> {
  for (const reservation of DEMO_NEIGHBOUR_RESERVATIONS) {
    const ownerId = ownerIds[reservation.item.owner];
    const renterId = neighbourIds[reservation.neighbour];
    if (!ownerId || !renterId) {
      throw new Error(
        `Faltan usuarios para la reserva de «${reservation.item.title}»`,
      );
    }

    await upsertDemoReservation(prisma, ownerId, renterId, reservation, today);
  }

  return DEMO_NEIGHBOUR_RESERVATIONS.length;
}

// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
// Crea o actualiza las entregas ya hechas de DEMO_RIDER_DELIVERIES (US-10.02, #604): reservas
// finalizadas, con el rider indicado y la entrega hecha a las 11:00 de Madrid (10:00 UTC en
// invierno) del día de inicio. Va después de crear los vecinos y los riders. Repetir el seed las
// deja igual, con las fechas contadas desde hoy. Devuelve cuántas ha creado o actualizado.
export async function upsertDemoRiderDeliveries(
  prisma: PrismaClient,
  ownerIds: readonly string[],
  neighbourIds: readonly string[],
  riderEmail: string,
  today = new Date(),
): Promise<number> {
  const rider = await prisma.user.findUnique({
    where: { email: riderEmail },
    select: { id: true },
  });
  if (!rider) {
    throw new Error(
      `No existe el rider «${riderEmail}»: crea antes los riders (upsertDemoRiders)`,
    );
  }

  for (const job of DEMO_RIDER_DELIVERIES) {
    const ownerId = ownerIds[job.item.owner];
    const renterId = neighbourIds[job.neighbour];
    if (!ownerId || !renterId) {
      throw new Error(
        `Faltan usuarios para la entrega hecha de «${job.item.title}»`,
      );
    }

    await upsertDemoReservation(
      prisma,
      ownerId,
      renterId,
      { ...job, status: 'finished' },
      today,
    );

    const start = daysFrom(today, job.startInDays);
    await prisma.delivery.updateMany({
      where: {
        reservation: {
          renterId,
          item: { ownerId, title: job.item.title },
        },
      },
      data: {
        riderId: rider.id,
        status: 'delivered',
        assignedAt: new Date(start.getTime() - DAY_MS),
        pickedUpAt: new Date(start.getTime() + 9 * 60 * 60 * 1000),
        onTheWayAt: new Date(start.getTime() + 9.5 * 60 * 60 * 1000),
        deliveredAt: new Date(start.getTime() + 10 * 60 * 60 * 1000),
        returnedAt: new Date(start.getTime() + 18 * 60 * 60 * 1000),
      },
    });
  }

  return DEMO_RIDER_DELIVERIES.length;
}

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026
// Crea o actualiza las reservas de DEMO_OFFERED_DELIVERIES (US-05.05, #480): pagadas, por rider,
// sin rider y con la otra entrega ya ofrecida por el propietario, y el aviso de la campana del
// arrendatario («{propietario} te ofrece otra entrega…»). Va después de crear los vecinos
// (demandNeighbours). Repetir el seed deja otra vez la oferta sin elegir: el modo vuelve a ser rider,
// con su tarifa cobrada, y desaparecen la cancelación automática y los avisos de elegir.
export async function upsertDemoOfferedDeliveries(
  prisma: PrismaClient,
  ownerIds: readonly string[],
  neighbourIds: readonly string[],
  today = new Date(),
): Promise<number> {
  for (const offered of DEMO_OFFERED_DELIVERIES) {
    const ownerId = ownerIds[offered.item.owner];
    const renterId = neighbourIds[offered.neighbour];
    if (!ownerId || !renterId) {
      throw new Error(
        `Faltan usuarios para la otra entrega de «${offered.item.title}»`,
      );
    }

    await upsertDemoReservation(
      prisma,
      ownerId,
      renterId,
      { ...offered, status: 'paid' },
      today,
    );
    const reservation = await prisma.reservation.findFirstOrThrow({
      where: { renterId, item: { ownerId, title: offered.item.title } },
      select: {
        id: true,
        renter: { select: { id: true, username: true } },
        item: {
          select: {
            title: true,
            owner: { select: { id: true, username: true } },
          },
        },
      },
    });
    await prisma.delivery.update({
      where: { reservationId: reservation.id },
      data: {
        offeredModes: offered.offeredModes,
        offeredAt: new Date(today.getTime() - 60 * 60 * 1000),
      },
    });
    await prisma.notification.createMany({
      data: deliveryOffered(reservation).map((notice) => ({
        ...notice,
        reservationId: notice.reservationId ?? null,
        createdAt: new Date(today.getTime() - 60 * 60 * 1000),
      })),
    });
  }

  return DEMO_OFFERED_DELIVERIES.length;
}

// Vecinos que solo hacen las solicitudes de DEMO_DEMAND_REQUESTS (US-04.07): uno por solicitud,
// porque el seed guarda como mucho una solicitud por objeto y arrendatario.
// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 12/11/2026
export function demandNeighbours(domain: string): SeedUser[] {
  return DEMO_DEMAND_REQUESTS.map((_, index) => ({
    username: `vecino${index + 1}`,
    email: `vecino${index + 1}@${domain}`,
  }));
}

// Crea o actualiza las solicitudes pendientes de DEMO_DEMAND_REQUESTS. Repetir el seed las
// vuelve a dejar pendientes y con las fechas a partir de hoy.
export async function upsertDemoDemand(
  prisma: PrismaClient,
  ownerIds: readonly string[],
  neighbourIds: readonly string[],
  today = new Date(),
): Promise<number> {
  const ownerId = ownerIds[DEMO_DEMAND_ITEM.owner];
  if (!ownerId) {
    throw new Error(`Falta el propietario de «${DEMO_DEMAND_ITEM.title}»`);
  }

  const item = await prisma.item.findFirst({
    where: { ownerId, title: DEMO_DEMAND_ITEM.title },
    select: { id: true, dailyPrice: true },
  });
  if (!item) {
    throw new Error(
      `No existe «${DEMO_DEMAND_ITEM.title}»: crea antes los objetos (upsertDemoItems)`,
    );
  }

  for (const [index, request] of DEMO_DEMAND_REQUESTS.entries()) {
    const renterId = neighbourIds[index];
    if (!renterId) {
      throw new Error(`Falta el vecino ${index + 1} para la demanda de fechas`);
    }

    const data = {
      itemId: item.id,
      renterId,
      startDate: daysFrom(today, request.startInDays),
      endDate: daysFrom(today, request.startInDays + request.days - 1),
      totalPrice: item.dailyPrice.times(request.days),
      status: 'pending' as const,
    };
    const existing = await prisma.reservation.findFirst({
      where: { itemId: item.id, renterId },
      select: { id: true },
    });

    if (existing) {
      await prisma.reservation.update({ where: { id: existing.id }, data });
    } else {
      await prisma.reservation.create({ data });
    }
  }

  return DEMO_DEMAND_REQUESTS.length;
}

// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 11/11/2026
// Cuentas de rider de ejemplo (US-10.03 y US-11.03): una pendiente de revisión, una aceptada y
// una rechazada con motivo; las resueltas las revisó el admin del seed.
export interface SeedRider {
  username: string;
  email: string;
  phone: string;
  zone: string;
  vehicle: RiderVehicle;
  days: RiderWeekday[];
  slots: RiderSlot[];
  status: RiderApplicationStatus;
  rejectionReason?: string;
}

// Las del seed de desarrollo.
export const DEMO_RIDERS: readonly SeedRider[] = [
  {
    username: 'carla',
    email: 'carla@rentit.test',
    phone: '612345678',
    zone: 'Gràcia',
    vehicle: 'bike',
    days: ['monday', 'wednesday', 'friday'],
    slots: ['afternoon'],
    status: 'pending',
  },
  {
    username: 'dani',
    email: 'dani@rentit.test',
    phone: '698765432',
    zone: 'Eixample',
    vehicle: 'motorbike',
    days: ['saturday', 'sunday'],
    slots: ['morning', 'afternoon', 'night'],
    status: 'approved',
  },
  {
    username: 'eva',
    email: 'eva@rentit.test',
    phone: '634567890',
    zone: 'Sants',
    vehicle: 'on_foot',
    days: ['tuesday', 'thursday'],
    slots: ['night'],
    status: 'rejected',
    rejectionReason: 'Zona sin cobertura de reparto por ahora.',
  },
  // Segundo rider aceptado (US-10.01, #292): con dani, para el e2e de dos riders que aceptan el
  // mismo trabajo.
  {
    username: 'oscar',
    email: 'oscar@rentit.test',
    phone: '656789012',
    zone: 'Sants',
    vehicle: 'bike',
    days: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
    slots: ['morning', 'afternoon'],
    status: 'approved',
  },
];

// Las de la demo en producción (seed-demo.ts), con el mismo dominio que DEMO_USERS: sin ellas no se
// puede enseñar «Hazte rider» ni la revisión del admin en la demo.
export const PRODUCTION_DEMO_RIDERS: readonly SeedRider[] = [
  {
    username: 'nuria',
    email: 'nuria@demo.rentit.test',
    phone: '623456789',
    zone: 'Gràcia',
    vehicle: 'bike',
    days: ['monday', 'tuesday', 'thursday'],
    slots: ['afternoon', 'night'],
    status: 'pending',
  },
  {
    username: 'pau',
    email: 'pau@demo.rentit.test',
    phone: '687654321',
    zone: 'Poblenou',
    vehicle: 'scooter',
    days: ['friday', 'saturday', 'sunday'],
    slots: ['morning', 'afternoon'],
    status: 'approved',
  },
  {
    username: 'bruna',
    email: 'bruna@demo.rentit.test',
    phone: '645678901',
    zone: 'Sant Martí',
    vehicle: 'car',
    days: ['wednesday'],
    slots: ['night'],
    status: 'rejected',
    rejectionReason: 'Necesitamos más disponibilidad semanal.',
  },
  // Segundo rider aceptado (US-10.01, #292), como oscar en local.
  {
    username: 'ona',
    email: 'ona@demo.rentit.test',
    phone: '667890123',
    zone: 'Les Corts',
    vehicle: 'motorbike',
    days: ['monday', 'wednesday', 'friday', 'saturday'],
    slots: ['afternoon', 'night'],
    status: 'approved',
  },
];

// Crea o actualiza las cuentas de rider (por email) con su solicitud. Repetir el seed deja otra
// vez cada solicitud en el estado del catálogo, igual que las reservas de demo. Las aceptadas y
// rechazadas quedan revisadas por `reviewerEmail`, que debe existir ya.
export async function upsertDemoRiders(
  prisma: PrismaClient,
  password: string,
  bcryptRounds: number,
  riders: readonly SeedRider[] = DEMO_RIDERS,
  reviewerEmail: string = DEV_ADMIN_EMAIL,
): Promise<number> {
  const passwordHash = await bcrypt.hash(password, bcryptRounds);
  const reviewer = await prisma.user.findUnique({
    where: { email: reviewerEmail },
    select: { id: true },
  });
  if (!reviewer) {
    throw new Error(
      `No existe el admin ${reviewerEmail}: crea antes los usuarios del seed`,
    );
  }

  for (const { username, email, rejectionReason, ...application } of riders) {
    const user = await prisma.user.upsert({
      where: { email },
      update: { username, isRider: true, passwordHash },
      create: { username, email, isRider: true, passwordHash },
    });
    const reviewed = application.status !== 'pending';
    const data = {
      ...application,
      termsAcceptedAt: new Date(),
      reviewedById: reviewed ? reviewer.id : null,
      reviewedAt: reviewed ? new Date() : null,
      rejectionReason:
        application.status === 'rejected' ? (rejectionReason ?? null) : null,
    };

    await prisma.riderApplication.upsert({
      where: { userId: user.id },
      update: data,
      create: { ...data, userId: user.id },
    });
  }

  return riders.length;
}

// Asigna el rider indicado a las entregas de DEMO_RESERVATIONS con riderAssigned (US-05.02, #288),
// como si ya hubiera aceptado el trabajo (US-10.01). Va después de upsertDemoRiders. Devuelve
// cuántas entregas ha asignado.
export async function assignDemoRider(
  prisma: PrismaClient,
  userIds: readonly string[],
  riderEmail: string,
  now = new Date(),
): Promise<number> {
  const rider = await prisma.user.findUnique({
    where: { email: riderEmail },
    select: { id: true },
  });
  if (!rider) {
    throw new Error(
      `No existe el rider «${riderEmail}»: crea antes los riders (upsertDemoRiders)`,
    );
  }

  let assigned = 0;
  for (const reservation of DEMO_RESERVATIONS) {
    if (!reservation.riderAssigned) continue;
    const ownerId = userIds[reservation.item.owner];
    const renterId = userIds[reservation.renter];
    const { count } = await prisma.delivery.updateMany({
      where: {
        reservation: {
          renterId,
          item: { ownerId, title: reservation.item.title },
        },
      },
      data: { riderId: rider.id, status: 'assigned', assignedAt: now },
    });
    assigned += count;
  }

  return assigned;
}

// Tarea #770: el rider indicado hizo la ida de las reservas de DEMO_RESERVATIONS con
// riderDelivered (US-05.10, #733): aceptó el día antes del inicio y entregó a las 10:00 UTC del día
// de inicio, como las entregas hechas de US-10.02. Va después de upsertDemoRiders. Devuelve cuántas
// entregas ha cambiado. Generado con asistencia de IA – revisado por Alex, 14/12/2026
export async function deliverDemoRiderRentals(
  prisma: PrismaClient,
  userIds: readonly string[],
  riderEmail: string,
  today = new Date(),
): Promise<number> {
  const rider = await prisma.user.findUnique({
    where: { email: riderEmail },
    select: { id: true },
  });
  if (!rider) {
    throw new Error(
      `No existe el rider «${riderEmail}»: crea antes los riders (upsertDemoRiders)`,
    );
  }

  let delivered = 0;
  for (const reservation of DEMO_RESERVATIONS) {
    if (!reservation.riderDelivered) continue;
    const ownerId = userIds[reservation.item.owner];
    const renterId = userIds[reservation.renter];
    const start = daysFrom(today, reservation.startInDays);
    const { count } = await prisma.delivery.updateMany({
      where: {
        reservation: {
          renterId,
          item: { ownerId, title: reservation.item.title },
        },
      },
      data: {
        riderId: rider.id,
        status: 'delivered',
        assignedAt: new Date(start.getTime() - DAY_MS),
        pickedUpAt: new Date(start.getTime() + 9 * 60 * 60 * 1000),
        onTheWayAt: new Date(start.getTime() + 9.5 * 60 * 60 * 1000),
        deliveredAt: new Date(start.getTime() + 10 * 60 * 60 * 1000),
      },
    });
    delivered += count;
  }

  return delivered;
}

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 13/11/2026
// Crea o actualiza la retirada del admin de los objetos de DEMO_MODERATIONS (US-11.03). Necesita
// que existan antes los objetos (upsertDemoItems) y el admin. Repetirlo deja el objeto retirado
// con el motivo del catálogo.
export async function upsertDemoModerations(
  prisma: PrismaClient,
  ownerIds: readonly string[],
  adminEmail: string,
): Promise<number> {
  const admin = await prisma.user.findUnique({
    where: { email: adminEmail },
    select: { id: true },
  });
  if (!admin) {
    throw new Error(
      `No existe el admin ${adminEmail}: crea antes los usuarios del seed`,
    );
  }

  for (const { item: demoItem, reason, details } of DEMO_MODERATIONS) {
    const ownerId = ownerIds[demoItem.owner];
    const item = ownerId
      ? await prisma.item.findFirst({
          where: { ownerId, title: demoItem.title },
          select: { id: true },
        })
      : null;
    if (!item) {
      throw new Error(
        `No existe «${demoItem.title}»: crea antes los objetos (upsertDemoItems)`,
      );
    }

    await prisma.item.update({
      where: { id: item.id },
      data: { status: 'withdrawn' },
    });
    const data = { adminId: admin.id, reason, details };
    await prisma.itemModeration.upsert({
      where: { itemId: item.id },
      update: data,
      create: { ...data, itemId: item.id },
    });
  }

  return DEMO_MODERATIONS.length;
}

// Sin leer en la demo: lo que aún espera algo de quien lo recibe (US-06.03).
const UNREAD_TYPES = new Set(['request_received', 'request_accepted']);

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
// Avisos de la campana de las solicitudes de DEMO_RESERVATIONS (US-06.03, #71), con los mismos
// textos que genera la API: las pendientes y aceptadas, sin leer; el resto, leídas. Necesita que
// existan antes las solicitudes (upsertDemoReservations). Repetirlo vuelve a dejar los mismos.
export async function upsertDemoNotifications(
  prisma: PrismaClient,
  userIds: readonly string[],
  now = new Date(),
): Promise<number> {
  const rows: NewNotification[] = [];
  for (const demo of DEMO_RESERVATIONS) {
    const ownerId = userIds[demo.item.owner];
    const renterId = userIds[demo.renter];
    const reservation = await prisma.reservation.findFirst({
      where: { renterId, item: { ownerId, title: demo.item.title } },
      select: {
        id: true,
        renter: { select: { id: true, username: true } },
        item: {
          select: {
            title: true,
            owner: { select: { id: true, username: true } },
          },
        },
      },
    });
    if (!reservation) {
      throw new Error(
        `No existe la solicitud de «${demo.item.title}»: crea antes las solicitudes (upsertDemoReservations)`,
      );
    }

    await prisma.notification.deleteMany({
      where: { reservationId: reservation.id },
    });
    const cancelledBy = demo.cancellation
      ? userIds[demo.cancellation.by]
      : undefined;
    rows.push(...demoNotices(reservation, demo.status, cancelledBy));
  }

  // Una por minuto hacia atrás, en el orden del catálogo: la primera es la más reciente.
  await prisma.notification.createMany({
    data: rows.map((row, index) => ({
      ...row,
      reservationId: row.reservationId ?? null,
      read: !UNREAD_TYPES.has(row.type),
      createdAt: new Date(now.getTime() - (index + 1) * 60_000),
    })),
  });
  return rows.length;
}

function demoNotices(
  reservation: NoticeReservation,
  status: DemoReservation['status'],
  cancelledBy: string | undefined,
): NewNotification[] {
  switch (status) {
    case 'pending':
      return requestReceived(reservation);
    case 'accepted':
    case 'paid':
      return requestAccepted(reservation);
    case 'rejected':
      return requestRejected(
        [{ id: reservation.id, renterId: reservation.renter.id }],
        reservation.item.title,
      );
    // En curso (US-09.01): el arrendatario ya ha marcado «Ya tengo el objeto».
    case 'in_progress':
      return deliveryChanged(reservation, 'received');
    case 'finished':
      return deliveryChanged(reservation, 'returned');
    case 'cancelled':
      return cancelledBy ? requestCancelled(reservation, cancelledBy) : [];
  }
}

// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 04/12/2026
// Crea la conversación de DEMO_CONVERSATION (US-06.01) con sus mensajes. Repetir el seed borra
// los mensajes que se hayan escrito al probar y vuelve a dejar los de la demo, con las horas
// contadas desde ahora.
export async function upsertDemoConversation(
  prisma: PrismaClient,
  userIds: readonly string[],
  now = new Date(),
): Promise<number> {
  const { item: demoItem, requester, messages } = DEMO_CONVERSATION;
  const ownerId = userIds[demoItem.owner];
  const requesterId = userIds[requester];
  const item = ownerId
    ? await prisma.item.findFirst({
        where: { ownerId, title: demoItem.title },
        select: { id: true },
      })
    : null;
  if (!item || !ownerId || !requesterId) {
    throw new Error(
      `No existe «${demoItem.title}»: crea antes los objetos (upsertDemoItems)`,
    );
  }

  const conversation = await prisma.conversation.upsert({
    where: { itemId_requesterId: { itemId: item.id, requesterId } },
    update: {},
    create: { itemId: item.id, requesterId },
    select: { id: true },
  });
  await prisma.$transaction([
    prisma.message.deleteMany({ where: { conversationId: conversation.id } }),
    prisma.message.createMany({
      data: messages.map(({ fromRequester, text, minutesAgo }) => ({
        conversationId: conversation.id,
        authorId: fromRequester ? requesterId : ownerId,
        text,
        sentAt: new Date(now.getTime() - minutesAgo * 60 * 1000),
      })),
    }),
  ]);
  return messages.length;
}

// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 02/12/2026
// Usuario ya bloqueado por el admin (US-11.01, #486): sale «Bloqueado» en «Usuarios» del panel
// y no puede entrar. No publica ni solicita nada.
export const DEMO_BLOCK_REASON =
  'Pedía pagos fuera de Rentit con anuncios falsos.';

export function blockedDemoUser(domain: string): SeedUser {
  return { username: 'nacho', email: `nacho@${domain}` };
}

// Bloquea al usuario con el motivo de la demo. Repetir el seed lo deja igual.
export async function upsertDemoBlock(
  prisma: PrismaClient,
  userId: string,
  adminEmail: string,
): Promise<void> {
  const admin = await prisma.user.findUnique({
    where: { email: adminEmail },
    select: { id: true },
  });
  if (!admin) {
    throw new Error(
      `No existe el admin ${adminEmail}: crea antes los usuarios del seed`,
    );
  }

  const data = { adminId: admin.id, reason: DEMO_BLOCK_REASON };
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { status: 'blocked' } }),
    prisma.userBlock.upsert({
      where: { userId },
      update: data,
      create: { ...data, userId },
    }),
  ]);
}

// Guarda los favoritos de DEMO_FAVORITES (US-02.06). Repetir el seed no los duplica y vuelve a
// poner las fechas, para que el orden de «Mis favoritos» sea siempre el mismo.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
export async function upsertDemoFavorites(
  prisma: PrismaClient,
  userIds: readonly string[],
  now = new Date(),
): Promise<number> {
  const userId = userIds[DEMO_FAVORITES.user];
  if (!userId) throw new Error('Falta el usuario de los favoritos de la demo');

  for (const { owner, title, minutesAgo } of DEMO_FAVORITES.items) {
    const ownerId = userIds[owner];
    const item = ownerId
      ? await prisma.item.findFirst({
          where: { ownerId, title },
          select: { id: true },
        })
      : null;
    if (!item) {
      throw new Error(
        `No existe «${title}»: crea antes los objetos (upsertDemoItems)`,
      );
    }

    const createdAt = new Date(now.getTime() - minutesAgo * 60 * 1000);
    await prisma.favorite.upsert({
      where: { userId_itemId: { userId, itemId: item.id } },
      update: { createdAt },
      create: { userId, itemId: item.id, createdAt },
    });
  }
  return DEMO_FAVORITES.items.length;
}

// Generado con asistencia de IA – revisado por Alex, 14/12/2026 (Tarea #764)
// Peticiones de verificación de identidad de la demo (US-01.5, #49). Los usuarios son nuevos, solo
// para esto, para no cambiar los datos de los e2e que ya existen (ana, bruno, vecinos, riders).
// La clave de las pendientes es fija y no casa con `verificaciones/<idUsuario>/<uuid>`, así que
// US-11.06 no la borra al resolver y repetir el seed vuelve a enseñar la misma imagen de ejemplo
// (en staging y producción se sube una vez; tiene que ser un documento claramente falso).
export const DEMO_VERIFICATION_KEY =
  'verificaciones/demo/documento-ejemplo.jpg';
export const DEMO_VERIFICATION_REJECTION =
  'La foto está borrosa y no se lee el nombre.';

export interface DemoVerification {
  user: SeedUser;
  status: 'pending' | 'rejected';
  // Cuándo la pidió, en horas hacia atrás. La rechazada la revisó el admin 24 h después.
  hoursAgo: number;
}

// irene (pendiente, para la demo en directo) y pablo (rechazado) en los dos seeds; lucia, marcos y
// sofia (pendientes) solo en el de desarrollo, porque las consumen los e2e de US-11.06.
export function demoVerifications(
  domain: string,
  forReviewTests: boolean,
): DemoVerification[] {
  const rows: [string, DemoVerification['status'], number][] = [
    ['irene', 'pending', 24],
    ['pablo', 'rejected', 72],
    ...(forReviewTests
      ? ([
          ['lucia', 'pending', 3],
          ['marcos', 'pending', 2],
          ['sofia', 'pending', 1],
        ] as const)
      : []),
  ];
  return rows.map(([username, status, hoursAgo]) => ({
    user: { username, email: `${username}@${domain}` },
    status,
    hoursAgo,
  }));
}

async function findSeedAdminId(
  prisma: PrismaClient,
  adminEmail: string,
): Promise<string> {
  const admin = await prisma.user.findUnique({
    where: { email: adminEmail },
    select: { id: true },
  });
  if (!admin) {
    throw new Error(
      `No existe el admin ${adminEmail}: crea antes los usuarios del seed`,
    );
  }
  return admin.id;
}

// Guarda las peticiones de `verifications` (userIds en el mismo orden, de upsertUsers) con los
// avisos que crearía la API: uno sin leer al admin por cada pendiente y, a quien se la rechazaron,
// el aviso del rechazo ya leído. Repetir el seed deshace lo que se haya resuelto al probar.
export async function upsertDemoVerifications(
  prisma: PrismaClient,
  verifications: readonly DemoVerification[],
  userIds: readonly string[],
  adminEmail: string,
  now = new Date(),
): Promise<number> {
  const adminId = await findSeedAdminId(prisma, adminEmail);
  const at = (hours: number) => new Date(now.getTime() - hours * 3_600_000);

  for (const [index, { user, status, hoursAgo }] of verifications.entries()) {
    const userId = userIds[index];
    if (!userId) throw new Error(`Falta el usuario ${user.username}`);
    const requestedMessage = `${user.username} ha pedido verificar su identidad`;
    const rejected = status === 'rejected';

    await prisma.$transaction([
      prisma.identityVerification.deleteMany({ where: { userId } }),
      prisma.notification.deleteMany({
        where: {
          OR: [
            {
              userId: adminId,
              type: 'verification_requested',
              message: requestedMessage,
            },
            {
              userId,
              type: { in: ['verification_approved', 'verification_rejected'] },
            },
          ],
        },
      }),
      prisma.user.update({ where: { id: userId }, data: { verified: false } }),
      prisma.identityVerification.create({
        data: {
          userId,
          status,
          createdAt: at(hoursAgo),
          documentKey: rejected ? null : DEMO_VERIFICATION_KEY,
          reviewedById: rejected ? adminId : null,
          reviewedAt: rejected ? at(hoursAgo - 24) : null,
          rejectionReason: rejected ? DEMO_VERIFICATION_REJECTION : null,
        },
      }),
      prisma.notification.create({
        data: rejected
          ? {
              userId,
              type: 'verification_rejected',
              message: `No hemos podido verificar tu identidad: ${DEMO_VERIFICATION_REJECTION}`,
              read: true,
              createdAt: at(hoursAgo - 24),
            }
          : {
              userId: adminId,
              type: 'verification_requested',
              message: requestedMessage,
              createdAt: at(hoursAgo),
            },
      }),
    ]);
  }
  return verifications.length;
}

// La dueña de casi todos los objetos (ana en desarrollo, laura en producción) ya está verificada:
// `verificado = true` y una petición aprobada por el admin hace un mes, sin clave (su foto ya se
// borró). Repetir el seed la deja igual.
export async function upsertDemoVerifiedOwner(
  prisma: PrismaClient,
  userId: string,
  adminEmail: string,
  now = new Date(),
): Promise<void> {
  const adminId = await findSeedAdminId(prisma, adminEmail);
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

  await prisma.$transaction([
    prisma.identityVerification.deleteMany({ where: { userId } }),
    prisma.identityVerification.create({
      data: {
        userId,
        status: 'approved',
        createdAt: daysAgo(30),
        reviewedById: adminId,
        reviewedAt: daysAgo(29),
      },
    }),
    prisma.user.update({ where: { id: userId }, data: { verified: true } }),
  ]);
}

// ---------------------------------------------------------------------------------------------
// TR-13 · Datos de demo de una app viva (tarea #884). Solo los llama seed-demo.ts.
// Generado con asistencia de IA – revisado por Alex, 15/12/2026
// ---------------------------------------------------------------------------------------------

// Crea o actualiza los alquileres terminados de DEMO_HISTORY: finalizados hace semanas, entregados
// el día de inicio y devueltos el último día, con el pago cobrado y la fianza devuelta, el rider que
// los entregó y las valoraciones de las dos partes. `people` son los usuarios de la demo en el orden
// de DEMO_HISTORY (laura, jordi, marta y vecino1 a vecino6) y `riderDomain`, el dominio de las
// cuentas de rider. Va después de crear los riders. Repetir el seed rehace pagos y valoraciones.
export async function upsertDemoHistory(
  prisma: PrismaClient,
  people: readonly string[],
  riderDomain: string,
  today = new Date(),
  history: readonly DemoHistoryRental[] = DEMO_HISTORY,
): Promise<number> {
  for (const rental of history) {
    const ownerId = people[rental.item.owner];
    const renterId = people[rental.renter];
    if (!ownerId || !renterId) {
      throw new Error(
        `Faltan usuarios para el alquiler terminado de «${rental.item.title}»`,
      );
    }
    let riderId: string | null = null;
    if (rental.rider) {
      const rider = await prisma.user.findUnique({
        where: { email: `${rental.rider}@${riderDomain}` },
        select: { id: true },
      });
      if (!rider) {
        throw new Error(
          `No existe el rider «${rental.rider}»: crea antes los riders (upsertDemoRiders)`,
        );
      }
      riderId = rider.id;
    }

    const id = await upsertDemoReservation(
      prisma,
      ownerId,
      renterId,
      { ...rental, status: 'finished' },
      today,
    );

    const start = daysFrom(today, rental.startInDays);
    const end = daysFrom(today, rental.startInDays + rental.days - 1);
    const hours = (date: Date, count: number) =>
      new Date(date.getTime() + count * 60 * 60 * 1000);

    // Se pidió tres días antes de empezar, como en «Mis solicitudes» de una cuenta de verdad.
    await prisma.reservation.update({
      where: { id },
      data: { createdAt: hours(start, -72) },
    });
    const delivery = await prisma.delivery.update({
      where: { reservationId: id },
      data: {
        status: 'delivered',
        riderId,
        assignedAt: riderId ? hours(start, -24) : null,
        pickedUpAt: riderId ? hours(start, 9) : null,
        onTheWayAt: riderId ? hours(start, 9.5) : null,
        deliveredAt: hours(start, 10),
        returnedAt: hours(end, 18),
      },
      select: { fee: true },
    });

    const reservation = await prisma.reservation.findUniqueOrThrow({
      where: { id },
      select: { totalPrice: true, item: { select: { deposit: true } } },
    });
    // upsertDemoReservation ya ha borrado el pago: una finalizada de hace semanas no lleva.
    await prisma.payment.create({
      data: {
        reservationId: id,
        rentalAmount: reservation.totalPrice,
        deliveryAmount: delivery.fee ?? 0,
        depositAmount: reservation.item.deposit,
        status: 'paid',
        paidAt: hours(start, -72),
        // Como al terminar de verdad: retenida y liberada (1 día) o cobrada y devuelta (más días).
        depositStatus: reservation.item.deposit.gte(0.5)
          ? startedDepositStatus(rental.days) === 'held'
            ? 'released'
            : 'returned'
          : null,
      },
    });

    // upsertDemoReservation ya ha borrado las valoraciones: se vuelven a crear las del catálogo.
    const ratings = [
      rental.renterRating && {
        authorId: renterId,
        ratedUserId: ownerId,
        type: 'rental' as const,
        ...rental.renterRating,
        createdAt: hours(end, 22),
      },
      rental.ownerRating && {
        authorId: ownerId,
        ratedUserId: renterId,
        type: 'user' as const,
        ...rental.ownerRating,
        createdAt: hours(end, 30),
      },
    ].filter((rating) => rating !== undefined);
    await prisma.rating.createMany({
      data: ratings.map((rating) => ({ reservationId: id, ...rating })),
    });
  }

  return history.length;
}

// Crea o actualiza los alquileres de DEMO_RECENT_RETURNS: entregados en casa, devueltos hace unas
// horas (como la trona de US-09.05) y con una foto de la entrega y otra de la devolución en las
// claves fijas de demoStatePhotoKey. Mismo orden de `people` que upsertDemoHistory.
export async function upsertDemoRecentReturns(
  prisma: PrismaClient,
  people: readonly string[],
  today = new Date(),
  returns: readonly DemoRecentReturn[] = DEMO_RECENT_RETURNS,
): Promise<number> {
  for (const rental of returns) {
    const ownerId = people[rental.item.owner];
    const renterId = people[rental.renter];
    if (!ownerId || !renterId) {
      throw new Error(
        `Faltan usuarios para el alquiler devuelto de «${rental.item.title}»`,
      );
    }
    const id = await upsertDemoReservation(
      prisma,
      ownerId,
      renterId,
      {
        item: rental.item,
        delivery: { mode: 'home' },
        // Empezó anteayer y acaba hoy: se ha devuelto a tiempo.
        startInDays: -2,
        days: 3,
        status: 'finished',
        returned: true,
        deliveryPhotos: true,
        returnPhotos: true,
        statePhotoKeys: {
          delivery: [demoStatePhotoKey(rental.rental, 'entrega')],
          return: [demoStatePhotoKey(rental.rental, 'devolucion')],
        },
      },
      today,
    );
    // Se pidió tres días antes de empezar, como los del historial.
    await prisma.reservation.update({
      where: { id },
      data: { createdAt: daysFrom(today, -5) },
    });
  }

  return returns.length;
}
