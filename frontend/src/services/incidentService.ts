// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 01/12/2026
import { apiRequest } from './apiClient';

// Tipos y estados de la incidencia, como los envía la API (US-09.01, #456). Los dos últimos son los
// del arrendatario (US-09.04, #449): contrato propuesto, pendiente del backend.
// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026 (tipos del arrendatario).
export type IncidentType =
  'damage' | 'late_return' | 'no_return' | 'arrived_damaged' | 'not_arrived';
export type IncidentStatus = 'open' | 'resolved';

export const INCIDENT_TYPE_LABELS: Record<IncidentType, string> = {
  damage: 'Daño',
  late_return: 'Retraso en la devolución',
  no_return: 'No devolución',
  arrived_damaged: 'Ha llegado dañado',
  not_arrived: 'No ha llegado',
};

// Los tipos que puede elegir cada parte, en el orden del formulario: el propietario en «Recibidas»
// (US-09.01) y el arrendatario en «Enviadas» (US-09.04).
const OWNER_TYPES: IncidentType[] = ['damage', 'late_return', 'no_return'];
const RENTER_TYPES: IncidentType[] = ['arrived_damaged', 'not_arrived'];

export function incidentTypesFor(
  role: 'sent' | 'received',
): { value: IncidentType; label: string }[] {
  return (role === 'received' ? OWNER_TYPES : RENTER_TYPES).map((value) => ({
    value,
    label: INCIDENT_TYPE_LABELS[value],
  }));
}

export const MAX_INCIDENT_DESCRIPTION = 2000;

export type Incident = {
  id: string;
  type: IncidentType;
  status: IncidentStatus;
  createdAt: string;
};

export type OpenedIncident = Incident & { description: string };

export type OpenIncidentInput = { type: IncidentType; description: string };

// Abre la incidencia de un alquiler (POST /reservas/:id/incidencia). Responde 201 con la
// incidencia. Errores: 400 (con `field`: «type» o «description»), 403 (no es el propietario ni el
// arrendatario), 404 y 409 (ya tiene una incidencia o está fuera de plazo). El arrendatario usa el
// mismo endpoint con sus dos tipos (US-09.04).
export function openIncident(
  token: string,
  reservationId: string,
  input: OpenIncidentInput,
): Promise<OpenedIncident> {
  return apiRequest<OpenedIncident>(`/reservas/${encodeURIComponent(reservationId)}/incidencia`, {
    method: 'POST',
    token,
    body: { type: input.type, description: input.description },
  });
}
