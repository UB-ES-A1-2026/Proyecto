// El admin ve y resuelve las incidencias (US-11.04, #450, tarea #457). Contrato en el issue y en
// docs/modelo-datos.md. Las abren los propietarios en US-09.01; mientras están abiertas, la fianza no
// se mueve.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 03/12/2026
import type {
  IncidentDecision,
  IncidentStatus,
  IncidentType,
} from '@prisma/client';
import { AppError } from '../errors/appError.js';
import {
  findIncident,
  findIncidents,
  resolveIncident as saveResolution,
  type DepositMove,
} from '../repositories/adminIncidentRepository.js';
import { assertAdmin } from './adminService.js';
import { notify } from './notificationService.js';
import {
  authorizeDeposit,
  capture,
  refund,
  release,
  toCents,
} from './paymentGateway.js';
import { incidentResolved } from './reservationNotices.js';
import { getIncidentPhotos, type IncidentPhotos } from './statePhotoService.js';

export const ADMIN_ONLY_INCIDENTS_MESSAGE =
  'Solo un admin puede ver y resolver las incidencias.';
export const INCIDENT_NOT_FOUND_MESSAGE =
  'No hemos encontrado esta incidencia.';
export const DECISION_MESSAGE = 'Elige qué pasa con la fianza.';
export const COMMENT_MESSAGE = 'Explica la decisión.';
export const ALREADY_RESOLVED_MESSAGE = 'Esta incidencia ya está resuelta.';
export const DEPOSIT_FAILED_MESSAGE =
  'No se ha podido mover la fianza. Inténtalo de nuevo.';
export const MAX_COMMENT = 1000;

const DECISIONS: readonly IncidentDecision[] = ['refund_renter', 'pay_owner'];
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Person = { id: string; username: string };

export interface AdminIncidentSummary {
  id: string;
  item: { id: string; title: string };
  owner: Person;
  renter: Person;
  type: IncidentType;
  createdAt: Date;
  status: IncidentStatus;
}

export interface AdminIncident extends AdminIncidentSummary {
  description: string;
  photos: IncidentPhotos;
  resolution: {
    decision: IncidentDecision;
    comment: string;
    resolvedAt: Date;
  } | null;
}

type Incident = NonNullable<Awaited<ReturnType<typeof findIncident>>>;

function toSummary({
  id,
  type,
  status,
  createdAt,
  reservation: { item, renter },
}: Incident): AdminIncidentSummary {
  return {
    id,
    item: { id: item.id, title: item.title },
    owner: item.owner,
    renter,
    type,
    createdAt,
    status,
  };
}

async function toDetail(incident: Incident): Promise<AdminIncident> {
  const { decision, resolutionComment, resolvedAt } = incident;
  return {
    ...toSummary(incident),
    description: incident.description,
    photos: await getIncidentPhotos(incident.reservationId),
    resolution:
      decision && resolutionComment && resolvedAt
        ? { decision, comment: resolutionComment, resolvedAt }
        : null,
  };
}

async function loadIncident(id: string): Promise<Incident> {
  const incident = UUID_PATTERN.test(id) ? await findIncident(id) : null;
  if (!incident) {
    throw new AppError(404, INCIDENT_NOT_FOUND_MESSAGE);
  }
  return incident;
}

// GET /api/admin/incidencias
export async function listIncidents(
  adminId: string,
): Promise<AdminIncidentSummary[]> {
  await assertAdmin(adminId, ADMIN_ONLY_INCIDENTS_MESSAGE);
  return (await findIncidents()).map(toSummary);
}

// GET /api/admin/incidencias/:id
export async function getIncident(
  adminId: string,
  id: string,
): Promise<AdminIncident> {
  await assertAdmin(adminId, ADMIN_ONLY_INCIDENTS_MESSAGE);
  return toDetail(await loadIncident(id));
}

function validate(body: unknown): {
  decision: IncidentDecision;
  comment: string;
} {
  const { decision, comment } = (body ?? {}) as Record<string, unknown>;
  if (!(DECISIONS as readonly unknown[]).includes(decision)) {
    throw new AppError(400, DECISION_MESSAGE, 'decision');
  }
  const text = typeof comment === 'string' ? comment.trim() : '';
  if (text.length === 0 || text.length > MAX_COMMENT) {
    throw new AppError(400, COMMENT_MESSAGE, 'comment');
  }
  return { decision: decision as IncidentDecision, comment: text };
}

// Error de la pasarela: se separa de los de la BD, que no son un 502.
class DepositMoveFailed extends Error {}

async function moveInGateway(move: DepositMove): Promise<string | void> {
  try {
    switch (move.action) {
      case 'release':
        return await release(move.reference);
      case 'refund':
        return await refund(move.reference);
      case 'capture':
        return await capture(move.reference);
      case 'charge_pending': {
        const { reference } = await authorizeDeposit(
          move.reference,
          toCents(move.amount),
          { capture: true, purpose: 'incident' },
        );
        return reference;
      }
    }
  } catch (error) {
    console.error(
      'La pasarela no ha podido mover la fianza de una incidencia:',
      error instanceof Error ? error.message : 'error desconocido',
    );
    throw new DepositMoveFailed();
  }
}

// POST /api/admin/incidencias/:id/resolver
export async function resolveIncident(
  adminId: string,
  id: string,
  body: unknown,
  now: Date = new Date(),
): Promise<AdminIncident> {
  await assertAdmin(adminId, ADMIN_ONLY_INCIDENTS_MESSAGE);
  const incident = await loadIncident(id);
  if (incident.status !== 'open') {
    throw new AppError(409, ALREADY_RESOLVED_MESSAGE);
  }
  const { decision, comment } = validate(body);

  let resolved: boolean;
  try {
    resolved = await saveResolution(
      incident,
      { decision, comment, resolvedById: adminId, resolvedAt: now },
      moveInGateway,
    );
  } catch (error) {
    // La transacción se ha deshecho: sigue abierta, con la fianza como estaba.
    if (error instanceof DepositMoveFailed) {
      throw new AppError(502, DEPOSIT_FAILED_MESSAGE);
    }
    throw error;
  }
  if (!resolved) {
    throw new AppError(409, ALREADY_RESOLVED_MESSAGE);
  }
  // Ya está resuelta y la fianza movida: el aviso va después y, si falla, no la deshace.
  await notify(incidentResolved(incident.reservation, decision, comment));
  return toDetail(await loadIncident(id));
}
