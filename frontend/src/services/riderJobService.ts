// Generado con asistencia de IA (Claude)
// Trabajos de entrega del rider (US-10.01, #293). Contrato propuesto para el backend en #292.
import { apiRequest } from './apiClient';
import type { DeliveryStatus } from './deliveryTrackingService';

// Un trabajo es una reserva pagada con entrega por rider. `id` es el de la reserva, el mismo que
// usa el seguimiento (/entregas/:id, US-05.02).
// Tarea #776 (US-10.05, #734): `leg` distingue la entrega (ida) de la devolución con rider (vuelta).
// El mismo `id` de reserva puede salir dos veces (ida y vuelta, p. ej. en «Hechas»): la clave única
// de un trabajo es `jobKey`. Generado con asistencia de IA – revisado por Max, 14/12/2026.
export type JobLeg = 'outbound' | 'return';

export type AvailableJob = {
  id: string;
  leg: JobLeg;
  item: { id: string; title: string };
  startDate: string;
  // «asap» o «HH:MM-HH:MM», como en US-05.01.
  slot: string;
  // Lo que cobra el rider: la tarifa de entrega de la reserva, por tramos («3.00», «5.00» o «7.00»).
  // null solo si la reserva no guardó la tarifa: entonces no se enseña.
  fee: string | null;
  pickupNeighborhood: string;
  deliveryNeighborhood: string | null;
};

// Estados de la entrega de US-05.02: los nombres de la API se confirman con T13 (#288).
// Los estados de la entrega del seguimiento (US-05.02): los mismos valores y textos.
export type JobStatus = DeliveryStatus;

// Una vez aceptado, con la dirección completa.
export type MyJob = AvailableJob & {
  pickupAddress: string | null;
  deliveryAddress: string | null;
  status: JobStatus;
};

// Una entrega ya hecha (US-10.02, #602; contrato en #79): sin direcciones, con la hora en que se
// marcó «Entregada».
export type DoneJob = AvailableJob & { deliveredAt: string };

// Lo ganado (US-10.04, #603; contrato en #595): la suma de las tarifas de sus entregas hechas, por
// el día en que se entregaron en hora de Madrid. La semana va de lunes a domingo.
export type EarningsTotal = { amount: string; deliveries: number };
export type Earnings = {
  week: EarningsTotal;
  month: EarningsTotal;
  total: EarningsTotal;
  // «AAAA-MM», del mes más reciente al más antiguo; solo los meses con entregas.
  byMonth: (EarningsTotal & { month: string })[];
};

export const ASAP_SLOT = 'asap';

// `${leg}-${id}`: clave de React, de la selección y de «Aceptando…».
export function jobKey(job: Pick<AvailableJob, 'id' | 'leg'>): string {
  return `${job.leg}-${job.id}`;
}

export function getAvailableJobs(token: string): Promise<{ jobs: AvailableJob[] }> {
  return apiRequest<{ jobs: AvailableJob[] }>('/trabajos', { token });
}

export function getMyJobs(token: string): Promise<{ jobs: MyJob[] }> {
  return apiRequest<{ jobs: MyJob[] }>('/trabajos/mios', { token });
}

// De la más reciente a la más antigua por `deliveredAt`.
export function getDoneJobs(token: string): Promise<{ jobs: DoneJob[] }> {
  return apiRequest<{ jobs: DoneJob[] }>('/trabajos/hechos', { token });
}

export function getEarnings(token: string): Promise<Earnings> {
  return apiRequest<Earnings>('/trabajos/ganancias', { token });
}

// Acepta un solo trabajo (decisión de Kai, 20/11). 409 si otro rider lo aceptó antes (criterio 4).
export function acceptJob(token: string, id: string): Promise<{ job: MyJob }> {
  return apiRequest<{ job: MyJob }>(`/trabajos/${encodeURIComponent(id)}/aceptar`, {
    method: 'POST',
    token,
  });
}

// Acepta la devolución con rider de una reserva (US-10.05, #734). 409 si otro rider se adelantó
// («Ya asignado a otro rider.») o si el arrendatario canceló («El arrendatario ya no necesita esta
// devolución.»).
export function acceptReturnJob(token: string, id: string): Promise<{ job: MyJob }> {
  return apiRequest<{ job: MyJob }>(`/trabajos/${encodeURIComponent(id)}/vuelta/aceptar`, {
    method: 'POST',
    token,
  });
}
