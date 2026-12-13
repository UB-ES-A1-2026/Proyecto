// Armario del punto de recogida (US-05.03, #68 · tarea #646): qué ve cada uno en el seguimiento.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import type { ReservationStatus } from '@prisma/client';
import type { ActiveLockerUse } from '../repositories/lockerRepository.js';

// Sin confirmar, la taquilla se guarda 2 horas.
export const LOCKER_HOLD_MS = 2 * 60 * 60 * 1000;

export type LockerView = {
  number: number;
  // Con el id, para la URL del QR (US-05.07, #591).
  pickupPoint: { id: string; name: string; address: string };
  assignedAt: Date;
  expiresAt: Date;
  depositedAt: Date | null;
};

// Una taquilla guardada y vacía deja de contar al caducar, aunque nadie la haya soltado todavía.
export function isLockerUseLive(use: ActiveLockerUse, now: Date): boolean {
  return use.depositedAt !== null || use.expiresAt.getTime() > now.getTime();
}

// El propietario la ve desde que la tiene hasta que se saca el objeto. El arrendatario, solo con el
// objeto ya dentro y la reserva sin cancelar. El rider, nunca.
export function toLockerView(
  use: ActiveLockerUse | null,
  viewer: 'renter' | 'owner' | 'rider',
  reservationStatus: ReservationStatus,
  now: Date,
): LockerView | null {
  if (!use || !isLockerUseLive(use, now)) return null;
  if (viewer === 'rider') return null;
  if (
    viewer === 'renter' &&
    (use.depositedAt === null || reservationStatus === 'cancelled')
  ) {
    return null;
  }
  return {
    number: use.locker.number,
    pickupPoint: use.locker.pickupPoint,
    assignedAt: use.assignedAt,
    expiresAt: use.expiresAt,
    depositedAt: use.depositedAt,
  };
}
