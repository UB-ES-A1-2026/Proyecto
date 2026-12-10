// Incidencias que ve y resuelve el admin (US-11.04, #450, tarea #457).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 03/12/2026
import type { DepositStatus, IncidentDecision, Payment } from '@prisma/client';
import { prisma } from './prisma.js';

const USER = { select: { id: true, username: true } } as const;

const incidentInclude = {
  reservation: {
    select: {
      id: true,
      renter: USER,
      item: { select: { id: true, title: true, owner: USER } },
    },
  },
} as const;

// Las abiertas primero (el enum va en ese orden) y, dentro de cada estado, la más nueva arriba.
export function findIncidents() {
  return prisma.incident.findMany({
    include: incidentInclude,
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
  });
}

export function findIncident(id: string) {
  return prisma.incident.findUnique({
    where: { id },
    include: incidentInclude,
  });
}

// Lo que hay que hacer en la pasarela con la fianza. `reference` es la de la fianza; en
// `charge_pending` es la del alquiler, porque la fianza no se llegó a retener y se cobra ahora con la
// tarjeta guardada.
export type DepositMove =
  | { action: 'release' | 'refund' | 'capture'; reference: string }
  | {
      action: 'charge_pending';
      reference: string;
      amount: Payment['depositAmount'];
    };

// Cómo queda la fianza según la decisión. null: no hay nada que mover (sin fianza o ya resuelta).
export function settledStatus(
  status: DepositStatus | null | undefined,
  decision: IncidentDecision,
): DepositStatus | null {
  if (status !== 'pending' && status !== 'held' && status !== 'collected') {
    return null;
  }
  if (decision === 'pay_owner') return 'charged';
  return status === 'collected' ? 'returned' : 'released';
}

// Stripe va dentro de la transacción: los 5 s por defecto de Prisma no bastan (ver releaseDeposit).
const TRANSACTION_TIMEOUT_MS = 20_000;

// Resuelve la incidencia y mueve la fianza, todo o nada: si la pasarela falla (moveDeposit lanza), no
// cambia nada y se puede reintentar. Bloquea antes el pago, como releaseDeposit y createIncident.
// Devuelve false si no estaba abierta (otro admin se ha adelantado).
// moveDeposit devuelve la referencia nueva de la fianza si la acaba de cobrar.
export async function resolveIncident(
  incident: { id: string; reservationId: string },
  resolution: {
    decision: IncidentDecision;
    comment: string;
    resolvedById: string;
    resolvedAt: Date;
  },
  moveDeposit: (move: DepositMove) => Promise<string | void>,
): Promise<boolean> {
  const { reservationId } = incident;
  return prisma.$transaction(
    async (transaction) => {
      await transaction.$executeRaw`SELECT id FROM "pago" WHERE "reserva_id" = ${reservationId}::uuid FOR UPDATE`;
      const { count } = await transaction.incident.updateMany({
        where: { id: incident.id, status: 'open' },
        data: {
          status: 'resolved',
          decision: resolution.decision,
          resolutionComment: resolution.comment,
          resolvedById: resolution.resolvedById,
          resolvedAt: resolution.resolvedAt,
        },
      });
      if (count !== 1) return false;

      const payment = await transaction.payment.findUnique({
        where: { reservationId },
        select: {
          depositStatus: true,
          depositAmount: true,
          depositReference: true,
          rentalReference: true,
        },
      });
      const next = settledStatus(payment?.depositStatus, resolution.decision);
      if (!payment || !next) return true;

      await transaction.payment.update({
        where: { reservationId },
        data: { depositStatus: next },
      });
      const move = toMove(payment, next);
      const newReference = move && (await moveDeposit(move));
      if (newReference) {
        await transaction.payment.update({
          where: { reservationId },
          data: { depositReference: newReference },
        });
      }
      return true;
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );
}

// null: no hay nada que hacer en la pasarela (los pagos de demo no tienen referencia, y una fianza ya
// cobrada que se queda el propietario no se vuelve a cobrar).
function toMove(
  payment: Pick<
    Payment,
    'depositStatus' | 'depositAmount' | 'depositReference' | 'rentalReference'
  >,
  next: DepositStatus,
): DepositMove | null {
  const { depositStatus, depositReference, rentalReference } = payment;
  if (depositStatus === 'pending') {
    return next === 'charged' && rentalReference
      ? {
          action: 'charge_pending',
          reference: rentalReference,
          amount: payment.depositAmount,
        }
      : null;
  }
  if (!depositReference) return null;
  if (depositStatus === 'held') {
    return {
      action: next === 'charged' ? 'capture' : 'release',
      reference: depositReference,
    };
  }
  return next === 'charged'
    ? null
    : { action: 'refund', reference: depositReference };
}
