// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 21/11/2026
// Trabajos del rider (US-10.01, #292). Contrato en el issue.
// Tarea #775: las listas incluyen las devoluciones con rider (US-10.05, #734), con `leg`.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { findReservationForTracking } from '../repositories/deliveryTrackingRepository.js';
import { notify } from './notificationService.js';
import { deliveryChanged } from './reservationNotices.js';
import { AppError } from '../errors/appError.js';
import {
  claimJob,
  findAvailableJobs,
  findDeliveredJobsOfRider,
  findJob,
  findJobsOfRider,
  type JobRecord,
} from '../repositories/riderJobRepository.js';
import {
  findAvailableReturnJobs,
  findDeliveredReturnJobsOfRider,
  findReturnJobsOfRider,
} from '../repositories/riderReturnRepository.js';
import { publish } from './realtimeService.js';
import { todayInSpain } from './reservationService.js';
import {
  compareJobs,
  toAvailableJob,
  toAvailableReturnJob,
  toDoneJob,
  toDoneReturnJob,
  toMyJob,
  toMyReturnJob,
  type AvailableJob,
  type DoneJob,
  type MyJob,
} from './riderJob.js';
import { computeEarnings, type RiderEarnings } from './riderEarnings.js';
import { isApprovedRider } from './riderService.js';

export const NOT_APPROVED_RIDER_MESSAGE =
  'Solo los riders aceptados pueden ver los trabajos.';
export const ALREADY_TAKEN_MESSAGE = 'Ya asignado a otro rider.';
export const OFFERED_MESSAGE =
  'El propietario ha ofrecido otra entrega. Este trabajo ya no está disponible.';
export const JOB_NOT_FOUND_MESSAGE = 'No hemos encontrado este trabajo.';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Una reserva que nunca ha llegado a pagarse no ha sido nunca un trabajo.
const NEVER_A_JOB = new Set(['pending', 'accepted', 'rejected', 'expired']);

// Cualquier otra cuenta (normal, o rider pendiente o rechazado): 403. También al aceptar una vuelta
// (riderReturnService).
export async function assertApprovedRider(userId: string): Promise<void> {
  if (!(await isApprovedRider(userId))) {
    throw new AppError(403, NOT_APPROVED_RIDER_MESSAGE);
  }
}

// GET /api/trabajos: los mismos para todos los riders aceptados, salvo los suyos propios.
export async function listAvailableJobs(
  userId: string,
  now: Date = new Date(),
): Promise<AvailableJob[]> {
  await assertApprovedRider(userId);

  const [jobs, returns] = await Promise.all([
    findAvailableJobs(userId, todayInSpain(now)),
    findAvailableReturnJobs(userId),
  ]);
  return [
    ...jobs.map(toAvailableJob),
    ...returns.map(toAvailableReturnJob),
  ].sort(compareJobs);
}

// GET /api/trabajos/mios: con las direcciones, porque el rider ya los ha aceptado.
export async function listMyJobs(userId: string): Promise<MyJob[]> {
  await assertApprovedRider(userId);

  const [jobs, returns] = await Promise.all([
    findJobsOfRider(userId),
    findReturnJobsOfRider(userId),
  ]);
  return [...jobs.map(toMyJob), ...returns.map(toMyReturnJob)].sort(
    compareJobs,
  );
}

// De la entrega más reciente a la más antigua; a la vez, por id y la ida antes que la vuelta.
function compareDone(a: DoneJob, b: DoneJob): number {
  const aTime = a.deliveredAt?.getTime() ?? 0;
  const bTime = b.deliveredAt?.getTime() ?? 0;
  if (aTime !== bTime) return bTime - aTime;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  if (a.leg === b.leg) return 0;
  return a.leg === 'outbound' ? -1 : 1;
}

// GET /api/trabajos/hechos (US-10.02, #604): de la más reciente a la más antigua, idas y vueltas.
export async function listDoneJobs(userId: string): Promise<DoneJob[]> {
  await assertApprovedRider(userId);

  const [jobs, returns] = await Promise.all([
    findDeliveredJobsOfRider(userId),
    findDeliveredReturnJobsOfRider(userId),
  ]);
  return [...jobs.map(toDoneJob), ...returns.map(toDoneReturnJob)].sort(
    compareDone,
  );
}

// GET /api/trabajos/ganancias (US-10.04, #605): semana, mes y total, y la lista por meses.
export async function getEarnings(
  userId: string,
  now: Date = new Date(),
): Promise<RiderEarnings> {
  await assertApprovedRider(userId);

  const [jobs, returns] = await Promise.all([
    findDeliveredJobsOfRider(userId),
    findDeliveredReturnJobsOfRider(userId),
  ]);
  return computeEarnings(
    [
      ...jobs.map(({ delivery }) => ({
        fee: delivery?.fee ?? null,
        deliveredAt: delivery?.deliveredAt ?? null,
      })),
      // Las vueltas entregadas también suman (US-10.05).
      ...returns.map(({ fee, deliveredAt }) => ({ fee, deliveredAt })),
    ],
    now,
  );
}

// 404 si no es un trabajo de rider: no existe, no va con rider, nunca se pagó o es del propio
// rider (su objeto o su reserva).
function isRiderJob(job: JobRecord | null, userId: string): job is JobRecord {
  return (
    job !== null &&
    job.deliveryMode === 'rider' &&
    job.delivery !== null &&
    !NEVER_A_JOB.has(job.status) &&
    job.renterId !== userId &&
    job.item.ownerId !== userId
  );
}

// Avisa en tiempo real a las personas de la reserva y al rider, con el mismo evento que el
// seguimiento (US-05.02). Es solo un aviso: si falla, el trabajo ya está aceptado.
function notifyAssigned(job: JobRecord, riderId: string, at: Date): void {
  try {
    publish([job.renterId, job.item.ownerId, riderId], 'entrega.estado', {
      reservationId: job.id,
      status: 'assigned',
      at: at.toISOString(),
    });
  } catch (error) {
    console.error('No se ha podido avisar de la asignación del rider', error);
  }
}

// Aviso de la campana a las dos partes (US-06.03, #71). El trabajo ya es suyo: si leer la reserva
// falla, se registra y la respuesta sigue siendo 200 (un reintento no volvería a avisar).
async function notifyAssignedInBell(reservationId: string): Promise<void> {
  try {
    const reservation = await findReservationForTracking(reservationId);
    if (reservation) await notify(deliveryChanged(reservation, 'assigned'));
  } catch (error) {
    console.error(
      'No se ha podido avisar en la campana de la asignación',
      error,
    );
  }
}

// POST /api/trabajos/:id/aceptar (:id es el de la reserva). Si otro rider se ha adelantado o el
// trabajo ya no está disponible (cancelado o ya empezado), 409.
export async function acceptJob(
  userId: string,
  reservationId: string,
  now: Date = new Date(),
): Promise<MyJob> {
  await assertApprovedRider(userId);

  const job = UUID_PATTERN.test(reservationId)
    ? await findJob(reservationId)
    : null;
  if (!isRiderJob(job, userId)) {
    throw new AppError(404, JOB_NOT_FOUND_MESSAGE);
  }

  const claimed = await claimJob(job.id, userId, todayInSpain(now), now);
  const current = await findJob(job.id);

  if (!claimed) {
    // Aceptarlo otra vez (un doble clic) no es un error: ya es suyo.
    if (current?.delivery?.riderId === userId) return toMyJob(current);
    // El propietario ofreció otra entrega (US-05.04) antes de que un rider lo aceptara.
    if (current?.delivery?.offeredAt) throw new AppError(409, OFFERED_MESSAGE);
    throw new AppError(409, ALREADY_TAKEN_MESSAGE);
  }

  notifyAssigned(job, userId, now);
  await notifyAssignedInBell(job.id);
  return toMyJob(current ?? job);
}
