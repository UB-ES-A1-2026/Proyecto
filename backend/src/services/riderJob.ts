// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 21/11/2026
// Cómo salen los trabajos del rider en la API (US-10.01, #292). Funciones puras.
// Tarea #775: también las devoluciones con rider (US-10.05, #734). Cada trabajo lleva `leg`: el mismo
// id de reserva sale dos veces si el rider hace la ida y la vuelta. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { DeliveryStatus } from '@prisma/client';
import type { JobRecord } from '../repositories/riderJobRepository.js';
import type { ReturnJobRecord } from '../repositories/riderReturnRepository.js';
import { ASAP_SLOT } from './deliverySlots.js';
import { todayInSpain } from './reservationService.js';

// La ida (del propietario al arrendatario) o la vuelta (del arrendatario al propietario).
export type JobLeg = 'outbound' | 'return';

// Un trabajo disponible. Solo barrios: las direcciones se ven al aceptarlo (#78).
export interface AvailableJob {
  // El de la reserva, el mismo que usa el seguimiento (/entregas/:id, US-05.02).
  id: string;
  leg: JobLeg;
  item: { id: string; title: string };
  startDate: string;
  // «asap» (lo antes posible) o «HH:MM-HH:MM», como en US-05.01.
  slot: string;
  // Lo que cobra el rider: la tarifa de entrega de la reserva («3.00», «5.00» o «7.00»).
  fee: string | null;
  pickupNeighborhood: string;
  deliveryNeighborhood: string | null;
}

// Un trabajo que el rider ya ha aceptado: aquí sí van las dos direcciones y el estado (US-05.02).
export interface MyJob extends AvailableJob {
  pickupAddress: string | null;
  deliveryAddress: string | null;
  status: DeliveryStatus;
}

// Una entrega ya hecha (US-10.02, #604): sin direcciones, porque ya no hacen falta, y con la hora
// de entrega.
export interface DoneJob extends AvailableJob {
  deliveredAt: Date | null;
}

// «AAAA-MM-DD»: la columna es DATE y Prisma la devuelve como medianoche en UTC.
function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function toAvailableJob(job: JobRecord): AvailableJob {
  const { delivery, item } = job;
  return {
    id: job.id,
    leg: 'outbound',
    item: { id: item.id, title: item.title },
    startDate: toIsoDate(job.startDate),
    slot: delivery?.slot ?? ASAP_SLOT,
    fee: delivery?.fee?.toFixed(2) ?? null,
    pickupNeighborhood: item.neighborhood,
    deliveryNeighborhood: delivery?.deliveryNeighborhood ?? null,
  };
}

export function toMyJob(job: JobRecord): MyJob {
  return {
    ...toAvailableJob(job),
    pickupAddress: job.item.address,
    deliveryAddress: job.delivery?.deliveryAddress ?? null,
    status: job.delivery?.status ?? 'pending',
  };
}

export function toDoneJob(job: JobRecord): DoneJob {
  return {
    ...toAvailableJob(job),
    deliveredAt: job.delivery?.deliveredAt ?? null,
  };
}

// Una vuelta disponible: es «ahora», del día en que se pidió. Se recoge en el barrio del arrendatario
// y se entrega en el del objeto; la tarifa es la de la vuelta.
export function toAvailableReturnJob(job: ReturnJobRecord): AvailableJob {
  const { item } = job.reservation;
  return {
    id: job.reservationId,
    leg: 'return',
    item: { id: item.id, title: item.title },
    startDate: todayInSpain(job.requestedAt),
    slot: ASAP_SLOT,
    fee: job.fee.toFixed(2),
    pickupNeighborhood: job.pickupNeighborhood,
    deliveryNeighborhood: item.neighborhood,
  };
}

export function toMyReturnJob(job: ReturnJobRecord): MyJob {
  return {
    ...toAvailableReturnJob(job),
    pickupAddress: job.pickupAddress,
    deliveryAddress: job.reservation.item.address,
    status: job.status,
  };
}

export function toDoneReturnJob(job: ReturnJobRecord): DoneJob {
  return { ...toAvailableReturnJob(job), deliveredAt: job.deliveredAt };
}

// Por fecha de inicio; el mismo día, «Lo antes posible» primero y luego por franja. Las fechas
// «AAAA-MM-DD» y las franjas «HH:MM-HH:MM» se ordenan bien como texto. Con todo igual, por id, para
// que el orden sea siempre el mismo; con el mismo id, la ida antes que la vuelta (tarea #775).
export function compareJobs(a: AvailableJob, b: AvailableJob): number {
  if (a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1;
  if (a.slot !== b.slot) {
    if (a.slot === ASAP_SLOT) return -1;
    if (b.slot === ASAP_SLOT) return 1;
    return a.slot < b.slot ? -1 : 1;
  }
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  if (a.leg === b.leg) return 0;
  return a.leg === 'outbound' ? -1 : 1;
}
