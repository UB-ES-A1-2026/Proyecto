// Armario del punto de recogida (US-05.03, #68 · tarea #646; vuelta: US-05.08, #592 · tarea #650):
// qué ve cada uno en el seguimiento.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import type { LockerLeg, ReservationStatus } from '@prisma/client';
import type { ActiveLockerUse } from '../repositories/lockerRepository.js';

// Sin confirmar, la taquilla se guarda 2 horas.
export const LOCKER_HOLD_MS = 2 * 60 * 60 * 1000;

// En la API, la ida es `outbound` y la vuelta `return` (contrato de #592).
export type LockerViewLeg = 'outbound' | 'return';

export type LockerView = {
  leg: LockerViewLeg;
  number: number;
  // Con el id, para la URL del QR (US-05.07, #591).
  pickupPoint: { id: string; name: string; address: string };
  assignedAt: Date;
  expiresAt: Date;
  depositedAt: Date | null;
};

const VIEW_LEG: Record<LockerLeg, LockerViewLeg> = {
  outbound: 'outbound',
  inbound: 'return',
};

// Una taquilla guardada y vacía deja de contar al caducar, aunque nadie la haya soltado todavía.
export function isLockerUseLive(use: ActiveLockerUse, now: Date): boolean {
  return use.depositedAt !== null || use.expiresAt.getTime() > now.getTime();
}

// Quien deja el objeto ve la taquilla desde que la guarda; quien lo recoge, solo cuando ya está
// dentro. En la ida deja el propietario y recoge el arrendatario (que ya no la ve si la reserva se
// cancela); en la vuelta, al revés. El rider, nunca. Al sacar el objeto, el uso deja de estar activo
// y vuelve a ser null.
export function toLockerView(
  use: ActiveLockerUse | null,
  viewer: 'renter' | 'owner' | 'rider',
  reservationStatus: ReservationStatus,
  now: Date,
): LockerView | null {
  if (!use || !isLockerUseLive(use, now) || viewer === 'rider') return null;
  const leaves = use.leg === 'outbound' ? 'owner' : 'renter';
  if (viewer !== leaves) {
    if (use.depositedAt === null) return null;
    if (use.leg === 'outbound' && reservationStatus === 'cancelled') {
      return null;
    }
  }
  return {
    leg: VIEW_LEG[use.leg],
    number: use.locker.number,
    pickupPoint: use.locker.pickupPoint,
    assignedAt: use.assignedAt,
    expiresAt: use.expiresAt,
    depositedAt: use.depositedAt,
  };
}
