// Recoger el objeto del armario con el código QR (US-05.07, #591 · tarea #668). Contrato en el
// comentario de Kai en #591. Quien recoge pide un código en «Entrega de {objeto}» y lo escribe en la
// pantalla del armario, que es pública: el armario es una máquina del punto y el código es la llave.
// El código en claro solo sale en la respuesta de quien lo pide: nunca en logs, avisos ni correos.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { AppError } from '../errors/appError.js';
import { findReservationForTracking } from '../repositories/deliveryTrackingRepository.js';
import {
  findActiveLockerUse,
  findLockerUsesWithCode,
  setLockerCode,
  withdrawOutboundWithCode,
  type LockerUseWithCode,
} from '../repositories/lockerRepository.js';
import {
  findPickupPointById,
  listPickupPointsByName,
} from '../repositories/pickupPointRepository.js';
import { loadTracking, NOT_PAID_MESSAGE } from './deliveryTrackingService.js';
import { sendReservationEmail } from './emailService.js';
import { startLockerAttempt } from './lockerAttempts.js';
import {
  formatLockerCode,
  generateLockerCode,
  LOCKER_CODE_TTL_MS,
  normalizeLockerCode,
} from './lockerCode.js';
import { notify } from './notificationService.js';
import { publish } from './realtimeService.js';
import { deliveryChanged } from './reservationNotices.js';

export const NOT_RENTER_CODE_MESSAGE =
  'Solo el arrendatario puede ver el código del armario.';
export const NOT_IN_LOCKER_MESSAGE = 'El objeto todavía no está en el armario.';
export const INVALID_CODE_MESSAGE = 'Este código no es válido.';
export const LOCKER_NOT_FOUND_MESSAGE = 'Este armario no existe.';
export const TOO_MANY_ATTEMPTS_MESSAGE =
  'Demasiados intentos. Espera 10 minutos y vuelve a probar.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LockerCode = {
  code: string;
  expiresAt: Date;
  locker: {
    number: number;
    pickupPoint: { id: string; name: string; address: string };
  };
};

// POST /api/entregas/:id/taquilla/codigo: genera el código para sacar el objeto. Vale 30 minutos y
// sustituye al anterior. En la ida (reserva pagada), solo el arrendatario y con el objeto dentro.
export async function requestLockerCode(
  userId: string,
  reservationId: string,
  now = new Date(),
): Promise<LockerCode> {
  const { reservation, delivery, mode, viewer } = await loadTracking(
    userId,
    reservationId,
  );
  if (reservation.status !== 'paid') {
    throw new AppError(409, NOT_PAID_MESSAGE);
  }
  if (viewer !== 'renter') {
    throw new AppError(403, NOT_RENTER_CODE_MESSAGE);
  }
  const use =
    mode === 'pickup_point'
      ? await findActiveLockerUse(delivery.id, 'outbound')
      : null;
  if (!use?.depositedAt) {
    throw new AppError(409, NOT_IN_LOCKER_MESSAGE);
  }

  const code = generateLockerCode();
  const expiresAt = new Date(now.getTime() + LOCKER_CODE_TTL_MS);
  const codeHash = await bcrypt.hash(code, env.bcryptRounds);
  if (!(await setLockerCode(use.id, codeHash, expiresAt))) {
    // Se ha sacado el objeto justo ahora.
    throw new AppError(409, NOT_IN_LOCKER_MESSAGE);
  }
  return {
    code: formatLockerCode(code),
    expiresAt,
    locker: { number: use.locker.number, pickupPoint: use.locker.pickupPoint },
  };
}

// GET /api/armarios: los puntos de recogida para elegir el armario en la pantalla, por nombre.
export function listLockerPoints() {
  return listPickupPointsByName();
}

export type OpenedLocker = {
  lockerNumber: number;
  pickupPoint: { name: string };
};

// El uso del punto con ese código vigente, comparando con bcrypt. Como mucho son 4 (uno por
// taquilla), así que el coste de bcrypt no se nota.
async function findUseForCode(
  pickupPointId: string,
  code: string,
  now: Date,
): Promise<LockerUseWithCode | null> {
  for (const use of await findLockerUsesWithCode(pickupPointId, now)) {
    if (await bcrypt.compare(code, use.codeHash)) return use;
  }
  return null;
}

// Después de abrir en la ida: lo mismo que «Ya tengo el objeto» (avisa al propietario, le manda el
// correo y publica el cambio). Ninguno lleva el código.
async function afterOutboundOpened(
  reservationId: string,
  at: Date,
): Promise<void> {
  const reservation = await findReservationForTracking(reservationId);
  if (!reservation) return;
  publish([reservation.renterId, reservation.item.ownerId], 'entrega.estado', {
    reservationId,
    status: 'delivered',
    at: at.toISOString(),
  });
  await notify(deliveryChanged(reservation, 'received'));
  await sendReservationEmail('received', reservationId);
}

// POST /api/armarios/:pickupPointId/abrir, público. El 400 es siempre el mismo, para no dar pistas:
// formato incorrecto, de otro punto, ya usado, caducado o sustituido. Cada 400 cuenta como fallo
// para el límite de intentos de esa IP y de ese armario.
export async function openLocker(
  pickupPointId: string,
  rawCode: unknown,
  ip: string,
  now = new Date(),
): Promise<OpenedLocker> {
  const point = UUID_PATTERN.test(pickupPointId)
    ? await findPickupPointById(pickupPointId)
    : null;
  if (!point) {
    throw new AppError(404, LOCKER_NOT_FOUND_MESSAGE);
  }
  // Apunta el intento antes de mirar el código (ver lockerAttempts.ts): se queda como fallo salvo que acierte.
  const attempt = await startLockerAttempt(ip, point.id, now);
  if (!attempt.allowed) {
    throw new AppError(429, TOO_MANY_ATTEMPTS_MESSAGE);
  }

  const code = normalizeLockerCode(rawCode);
  const use = code ? await findUseForCode(point.id, code, now) : null;
  // Si dos peticiones llegan a la vez con el mismo código, solo una lo retira; la otra es un 400.
  if (
    !use ||
    !(await withdrawOutboundWithCode(
      use.id,
      use.reservationId,
      now,
      use.codeHash,
    ))
  ) {
    throw new AppError(400, INVALID_CODE_MESSAGE, 'code');
  }
  await attempt.succeeded();

  await afterOutboundOpened(use.reservationId, now);
  return { lockerNumber: use.lockerNumber, pickupPoint: { name: point.name } };
}
