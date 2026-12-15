// Reglas de la ampliación de un alquiler en curso (US-04.06 Pedir más días, #65; tarea S3-T102 #778):
// funciones puras, sin BD ni pasarela. Contrato en el comentario «Contrato de la API» de #65.
// Tarea #778: reglas de la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type {
  ExtensionStatus,
  Prisma,
  ReservationStatus,
} from '@prisma/client';
import { todayInSpain } from './reservationService.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// El propietario tiene 48 h para responder, como a una solicitud (#72): un bloqueo fuera de sesión
// dura pocos días (ADR 0003, «Límites conocidos»).
export const EXTENSION_RESPONSE_WINDOW_MS = 48 * 60 * 60 * 1000;

// La ampliación como sale en la API (las dos listas de «Mis solicitudes»). Nunca la referencia del
// bloqueo. Las fechas, «AAAA-MM-DD», y el importe, texto con 2 decimales, como el resto de la API.
export interface ExtensionView {
  id: string;
  previousEndDate: string;
  newEndDate: string;
  extraDays: number;
  amount: string;
  status: ExtensionStatus;
  // Hasta cuándo puede responder el propietario; null si ya no está pendiente.
  expiresAt: Date | null;
  createdAt: Date;
  respondedAt: Date | null;
}

export interface StoredExtension {
  id: string;
  previousEndDate: Date;
  newEndDate: Date;
  amount: Prisma.Decimal;
  status: ExtensionStatus;
  expiresAt: Date;
  createdAt: Date;
  respondedAt: Date | null;
}

// Días de más: del día siguiente a la fecha de fin actual a la nueva, los dos incluidos.
export function extraDays(previousEndDate: Date, newEndDate: Date): number {
  return Math.round(
    (newEndDate.getTime() - previousEndDate.getTime()) / MS_PER_DAY,
  );
}

// Solo alquiler: sin entrega (el objeto ya está con el arrendatario) ni fianza nueva.
export function extensionAmount(
  dailyPrice: Prisma.Decimal,
  days: number,
): Prisma.Decimal {
  return dailyPrice.times(days);
}

// Hoy en España a medianoche UTC, como guarda Prisma las columnas DATE.
export function spanishToday(now: Date): Date {
  return new Date(`${todayInSpain(now)}T00:00:00.000Z`);
}

// Una pendiente está vencida si han pasado las 48 h, si el alquiler ya ha terminado (su fecha de
// fin es anterior a hoy en España) o si la reserva ya no está en curso (se ha devuelto).
export function isExtensionOverdue(
  extension: { status: ExtensionStatus; expiresAt: Date },
  reservation: { status: ReservationStatus; endDate: Date },
  now: Date,
): boolean {
  if (extension.status !== 'pending') return false;
  return (
    extension.expiresAt.getTime() <= now.getTime() ||
    reservation.endDate.getTime() < spanishToday(now).getTime() ||
    reservation.status !== 'in_progress'
  );
}

// Si quien mira puede pulsar «Pedir más días»: el arrendatario, con el alquiler en curso, la fecha de
// fin hoy o después (en España) y sin otra ampliación pendiente. `extensions` lleva al menos la
// última (o la pendiente, si la hay).
export function canRequestExtension(
  userId: string,
  reservation: {
    renterId: string;
    status: ReservationStatus;
    endDate: Date;
    extensions: readonly { status: ExtensionStatus; expiresAt: Date }[];
  },
  now: Date,
): boolean {
  return (
    reservation.renterId === userId &&
    reservation.status === 'in_progress' &&
    reservation.endDate.getTime() >= spanishToday(now).getTime() &&
    !reservation.extensions.some(
      (extension) =>
        extension.status === 'pending' &&
        !isExtensionOverdue(extension, reservation, now),
    )
  );
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function toExtensionView(extension: StoredExtension): ExtensionView {
  return {
    id: extension.id,
    previousEndDate: toIsoDate(extension.previousEndDate),
    newEndDate: toIsoDate(extension.newEndDate),
    extraDays: extraDays(extension.previousEndDate, extension.newEndDate),
    amount: extension.amount.toFixed(2),
    status: extension.status,
    expiresAt: extension.status === 'pending' ? extension.expiresAt : null,
    createdAt: extension.createdAt,
    respondedAt: extension.respondedAt,
  };
}
