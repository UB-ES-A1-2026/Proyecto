// Abrir una incidencia (US-09.01, #76, tarea #456; US-09.04, #449, tarea #642). Contrato en
// docs/modelo-datos.md. El propietario la abre desde «Mis solicitudes» → «Recibidas» con el alquiler
// en curso o en las 48 h siguientes a la devolución; el arrendatario, desde «Enviadas» y solo con el
// alquiler en curso. Mientras está abierta, la fianza no se libera
// (depositService.releaseReturnedDeposits): la resuelve el admin en US-11.04.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 28/11/2026 y 13/12/2026
import {
  Prisma,
  type DepositStatus,
  type IncidentStatus,
  type IncidentType,
} from '@prisma/client';
import { AppError } from '../errors/appError.js';
import {
  createIncident,
  DepositAlreadyReleased,
  findReservationForIncident,
  isDepositReleased,
} from '../repositories/incidentRepository.js';
import { RETURN_REVIEW_HOURS } from './depositService.js';
import { notify } from './notificationService.js';
import {
  incidentOpened,
  incidentOpenedByRenter,
} from './reservationNotices.js';

// Cada parte tiene sus tipos: el propietario, lo que pasa con la devolución; el arrendatario, lo
// que pasa con la entrega (US-09.04).
export const OWNER_INCIDENT_TYPES: readonly IncidentType[] = [
  'damage',
  'late_return',
  'no_return',
];
export const RENTER_INCIDENT_TYPES: readonly IncidentType[] = [
  'arrived_damaged',
  'not_arrived',
];
export const MAX_DESCRIPTION = 2000;

export const TYPE_MESSAGE = 'Elige el tipo de incidencia.';
export const DESCRIPTION_MESSAGE =
  'El campo "descripción" no es correcto, revísalo.';
export const NOT_FOUND_MESSAGE = 'No hemos encontrado este alquiler.';
export const NOT_PARTY_MESSAGE =
  'Solo el propietario o el arrendatario pueden abrir una incidencia de este alquiler.';
export const OUT_OF_TIME_MESSAGE = `Solo se puede abrir una incidencia con el alquiler en curso o en las ${RETURN_REVIEW_HOURS} h siguientes a la devolución.`;
export const RENTER_OUT_OF_TIME_MESSAGE =
  'Solo se puede abrir una incidencia con el alquiler en curso.';
export const ALREADY_OPEN_MESSAGE = 'Este alquiler ya tiene una incidencia.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MS_PER_HOUR = 60 * 60 * 1000;

export interface IncidentView {
  id: string;
  type: IncidentType;
  description: string;
  status: IncidentStatus;
  createdAt: Date;
}

// Si el alquiler está en el plazo para abrir una incidencia: en curso, o finalizado y devuelto hace
// menos de 48 h (las mismas 48 h en que la fianza sigue retenida).
export function isWithinIncidentWindow(
  reservation: { status: string; delivery: { returnedAt: Date | null } | null },
  now: Date,
): boolean {
  if (reservation.status === 'in_progress') return true;
  const returnedAt = reservation.delivery?.returnedAt;
  return (
    reservation.status === 'finished' &&
    returnedAt != null &&
    now.getTime() - returnedAt.getTime() < RETURN_REVIEW_HOURS * MS_PER_HOUR
  );
}

// Si se puede abrir una incidencia en este alquiler (para el botón de «Mis solicitudes»): las mismas
// reglas que el POST. Con la fianza ya liberada, aunque esté en plazo, el POST responde 409.
export function canOpenIncident(
  reservation: Parameters<typeof isWithinIncidentWindow>[0] & {
    incident: object | null;
    payment: { depositStatus: DepositStatus | null } | null;
  },
  now: Date,
): boolean {
  return (
    reservation.incident === null &&
    !isDepositReleased(reservation.payment?.depositStatus) &&
    isWithinIncidentWindow(reservation, now)
  );
}

// El arrendatario, para el botón de «Enviadas»: con el alquiler en curso y sin incidencia. Las
// mismas reglas que el POST.
export function canRenterOpenIncident(reservation: {
  status: string;
  incident: object | null;
}): boolean {
  return reservation.incident === null && reservation.status === 'in_progress';
}

function validate(
  body: unknown,
  allowedTypes: readonly IncidentType[],
): {
  type: IncidentType;
  description: string;
} {
  const { type, description } = (body ?? {}) as Record<string, unknown>;
  // Un tipo de la otra parte cuenta como no elegido: el formulario de cada uno solo ofrece los suyos.
  if (!(allowedTypes as readonly unknown[]).includes(type)) {
    throw new AppError(400, TYPE_MESSAGE, 'type');
  }
  const text = typeof description === 'string' ? description.trim() : '';
  if (text.length === 0 || text.length > MAX_DESCRIPTION) {
    throw new AppError(400, DESCRIPTION_MESSAGE, 'description');
  }
  return { type: type as IncidentType, description: text };
}

// POST /api/reservas/:id/incidencia
export async function openIncident(
  userId: string,
  reservationId: string,
  body: unknown,
  now: Date = new Date(),
): Promise<IncidentView> {
  const reservation = UUID_PATTERN.test(reservationId)
    ? await findReservationForIncident(reservationId)
    : null;
  if (!reservation) {
    throw new AppError(404, NOT_FOUND_MESSAGE);
  }
  const isOwner = reservation.item.ownerId === userId;
  if (!isOwner && reservation.renterId !== userId) {
    throw new AppError(403, NOT_PARTY_MESSAGE);
  }
  const outOfTime = isOwner ? OUT_OF_TIME_MESSAGE : RENTER_OUT_OF_TIME_MESSAGE;
  if (reservation.incident) {
    throw new AppError(409, ALREADY_OPEN_MESSAGE);
  }
  const inTime = isOwner
    ? isWithinIncidentWindow(reservation, now)
    : canRenterOpenIncident(reservation);
  if (!inTime) {
    throw new AppError(409, outOfTime);
  }
  const { type, description } = validate(
    body,
    isOwner ? OWNER_INCIDENT_TYPES : RENTER_INCIDENT_TYPES,
  );

  let incident: Awaited<ReturnType<typeof createIncident>>;
  try {
    incident = await createIncident({
      reservationId,
      openedById: userId,
      type,
      description,
    });
  } catch (error) {
    // Dos incidencias a la vez: el índice único de reserva_id para a la segunda.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new AppError(409, ALREADY_OPEN_MESSAGE);
    }
    // La fianza se ha liberado justo antes (48 h cumplidas o «Ha vuelto en buen estado»).
    if (error instanceof DepositAlreadyReleased) {
      throw new AppError(409, outOfTime);
    }
    throw error;
  }

  // Ya está abierta: el aviso a la otra parte (US-06.03) va después y nunca la hace fallar.
  await notify(
    isOwner ? incidentOpened(reservation) : incidentOpenedByRenter(reservation),
  );
  const { id, status, createdAt } = incident;
  return { id, type, description, status, createdAt };
}
