// Entrega por rider que ningún rider ha aceptado (US-05.04, #306, tarea #479). Funciones puras:
// cuándo una solicitud cuenta como «sin rider» y cómo se leen los modos que ofrece el propietario.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026
import type { DeliveryMode, ReservationStatus } from '@prisma/client';
import { AppError } from '../errors/appError.js';
import { todayInSpain } from './reservationService.js';

// Con la solicitud aceptada o pagada. Los riders solo ven las pagadas (US-10.01); «aceptada» cubre
// el flujo antiguo, sin pago.
export const NO_RIDER_STATUSES: readonly ReservationStatus[] = [
  'accepted',
  'paid',
];

// Los modos que puede ofrecer el propietario en lugar del rider.
export const OFFERABLE_MODES = ['home', 'pickup_point'] as const;
export type OfferableMode = (typeof OFFERABLE_MODES)[number];

export const NO_MODES_MESSAGE = 'Elige al menos un modo de entrega.';
export const NO_ADDRESS_MESSAGE =
  'Añade tu dirección en "Editar" para ofrecer este modo.';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Las fechas de inicio son de un día entero («AAAA-MM-DD»), así que «a menos de 24 h del inicio»
// se decide por días en España: desde las 00:00 del día anterior al inicio y hasta el propio día
// de inicio (después, el trabajo ya no se puede aceptar). Es decir, el inicio es hoy o mañana.
export interface NoRiderWindow {
  from: string;
  to: string;
}

export function noRiderWindow(now: Date = new Date()): NoRiderWindow {
  const today = todayInSpain(now);
  const tomorrow = new Date(
    new Date(`${today}T00:00:00.000Z`).getTime() + MS_PER_DAY,
  );
  return { from: today, to: tomorrow.toISOString().slice(0, 10) };
}

export interface NoRiderCandidate {
  status: ReservationStatus;
  deliveryMode: DeliveryMode | null;
  startDate: Date;
  delivery: { riderId: string | null; offeredAt: Date | null } | null;
}

// ¿Esta solicitud está aceptada o pagada, va por rider, sigue sin rider, no se ha ofrecido nada y
// empieza dentro de la ventana?
export function isNoRider(
  reservation: NoRiderCandidate,
  now: Date = new Date(),
): boolean {
  const { delivery } = reservation;
  if (!delivery || reservation.deliveryMode !== 'rider') return false;
  if (!NO_RIDER_STATUSES.includes(reservation.status)) return false;
  if (delivery.riderId !== null || delivery.offeredAt !== null) return false;

  const start = reservation.startDate.toISOString().slice(0, 10);
  const { from, to } = noRiderWindow(now);
  return start >= from && start <= to;
}

// Lee `modes` del cuerpo: una lista no vacía, sin repetidos, solo «home» y «pickup_point».
export function parseOfferedModes(body: unknown): OfferableMode[] {
  const { modes } = (body ?? {}) as { modes?: unknown };
  if (
    !Array.isArray(modes) ||
    modes.length === 0 ||
    new Set(modes).size !== modes.length ||
    !modes.every((mode): mode is OfferableMode =>
      (OFFERABLE_MODES as readonly unknown[]).includes(mode),
    )
  ) {
    throw new AppError(400, NO_MODES_MESSAGE, 'modes');
  }
  return modes;
}
