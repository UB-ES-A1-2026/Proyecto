// Entregas por rider sin rider y oferta de otra entrega (US-05.04, #306, tarea #479).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026
import {
  NO_RIDER_STATUSES,
  type NoRiderWindow,
  type OfferableMode,
} from '../services/noRider.js';
import { prisma } from './prisma.js';

// Las solicitudes de los objetos del propietario que cumplen las condiciones de «sin rider» y a
// las que aún no se ha avisado. Las fechas de la ventana son «AAAA-MM-DD».
export function findUnnoticedNoRider(ownerId: string, window: NoRiderWindow) {
  return prisma.reservation.findMany({
    where: {
      item: { ownerId },
      status: { in: [...NO_RIDER_STATUSES] },
      deliveryMode: 'rider',
      startDate: { gte: new Date(window.from), lte: new Date(window.to) },
      delivery: {
        riderId: null,
        offeredAt: null,
        noRiderNoticeAt: null,
        status: 'pending',
      },
    },
    select: {
      id: true,
      item: {
        select: {
          title: true,
          owner: { select: { id: true, username: true } },
        },
      },
      renter: { select: { id: true, username: true } },
    },
  });
}

// Marca que se ha avisado. Solo cambia algo si nadie lo ha marcado antes (y el estado sigue siendo
// el de «sin rider»): quien lo consigue es el único que envía el aviso. Devuelve si lo ha logrado.
export async function claimNoRiderNotice(
  reservationId: string,
  now: Date,
): Promise<boolean> {
  const { count } = await prisma.delivery.updateMany({
    where: {
      reservationId,
      noRiderNoticeAt: null,
      riderId: null,
      offeredAt: null,
    },
    data: { noRiderNoticeAt: now },
  });
  return count === 1;
}

// Los valores de `modo_entrega` en la BD (los `@map` de DeliveryMode), para la consulta directa.
const DB_MODE: Record<OfferableMode, string> = {
  home: 'domicilio',
  pickup_point: 'punto_recogida',
};

// Deshace la marca de aviso si el aviso no se ha podido crear, para que la siguiente lectura
// vuelva a intentarlo.
export async function releaseNoRiderNotice(
  reservationId: string,
): Promise<void> {
  await prisma.delivery.updateMany({
    where: { reservationId },
    data: { noRiderNoticeAt: null },
  });
}

// Guarda la oferta en una sola sentencia condicional, como claimJob: si un rider acepta a la vez,
// PostgreSQL vuelve a comprobar `rider_id IS NULL` y `oferta_en IS NULL` al obtener el bloqueo de la
// fila y solo uno de los dos cambia algo. Devuelve si la ha guardado.
export async function saveOffer(
  reservationId: string,
  modes: readonly OfferableMode[],
  window: NoRiderWindow,
  now: Date,
): Promise<boolean> {
  const dbModes = modes.map((mode) => DB_MODE[mode]);
  const saved = await prisma.$queryRaw<Array<{ id: string }>>`
    UPDATE entrega
    SET modos_ofrecidos = ${dbModes}::modo_entrega[], oferta_en = ${now}
    WHERE reserva_id = ${reservationId}::uuid
      AND rider_id IS NULL
      AND oferta_en IS NULL
      AND estado = 'pendiente'
      AND EXISTS (
        SELECT 1
        FROM reserva
        WHERE reserva.id = entrega.reserva_id
          -- NO_RIDER_STATUSES: aceptada o pagada.
          AND reserva.estado IN ('aceptada', 'pagada')
          AND reserva.modo_entrega = 'rider'
          AND reserva.fecha_inicio BETWEEN ${window.from}::date AND ${window.to}::date
        FOR SHARE
      )
    RETURNING id`;
  return saved.length === 1;
}

// Lo que hace falta para decidir quién puede ofrecer y, si no se ha podido, por qué.
export function findReservationForOffer(id: string) {
  return prisma.reservation.findUnique({
    where: { id },
    select: {
      id: true,
      item: { select: { ownerId: true, address: true } },
      delivery: { select: { riderId: true, offeredAt: true } },
    },
  });
}
