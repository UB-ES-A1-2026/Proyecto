// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { apiRequest } from './apiClient';
import { INCIDENT_TYPE_LABELS, type IncidentType } from './incidentService';

// Incidencias que abren los propietarios (US-09.01) o los arrendatarios (US-09.04) y que el admin
// revisa y resuelve (US-11.04, #471). Contrato acordado en #450; el backend es #457. Los tipos y sus
// textos son los de incidentService, para que el admin lea igual los del arrendatario.
// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026 (tipos compartidos, US-09.04).

export { INCIDENT_TYPE_LABELS };
export type { IncidentType };
export type IncidentStatus = 'open' | 'resolved';
export type IncidentDecision = 'refund_renter' | 'pay_owner';

type IncidentUser = { id: string; username: string };

export type IncidentSummary = {
  id: string;
  item: { id: string; title: string };
  owner: IncidentUser;
  renter: IncidentUser;
  type: IncidentType;
  createdAt: string;
  status: IncidentStatus;
};

// `url` es null si la API no puede firmar la foto (por ejemplo, sin S3 en local).
export type IncidentPhoto = { id: string; url: string | null; createdAt: string };

export type IncidentDetail = IncidentSummary & {
  description: string;
  photos: { delivery: IncidentPhoto[]; return: IncidentPhoto[] };
  resolution: { decision: IncidentDecision; comment: string; resolvedAt: string } | null;
};

export const DECISION_LABELS: Record<IncidentDecision, string> = {
  refund_renter: 'Devolver la fianza al arrendatario',
  pay_owner: 'Dar la fianza al propietario',
};

// Las abiertas primero y, dentro de cada estado, de la más nueva a la más antigua (lo ordena la API).
export function getAdminIncidents(token: string): Promise<{ incidents: IncidentSummary[] }> {
  return apiRequest<{ incidents: IncidentSummary[] }>('/admin/incidencias', { token });
}

export function getAdminIncident(token: string, id: string): Promise<IncidentDetail> {
  return apiRequest<IncidentDetail>(`/admin/incidencias/${encodeURIComponent(id)}`, { token });
}

// 400 (field "decision" o "comment"), 404, 409 si ya está resuelta y 502 si falla el cobro o la
// liberación de la fianza (en ese caso no cambia nada).
export function resolveAdminIncident(
  token: string,
  id: string,
  decision: IncidentDecision,
  comment: string,
): Promise<IncidentDetail> {
  return apiRequest<IncidentDetail>(`/admin/incidencias/${encodeURIComponent(id)}/resolver`, {
    method: 'POST',
    token,
    body: { decision, comment },
  });
}
