// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 01/12/2026
import { apiRequest } from './apiClient';

// Tipos y estados de la incidencia, como los envía la API (US-09.01, #456).
export type IncidentType = 'damage' | 'late_return' | 'no_return';
export type IncidentStatus = 'open' | 'resolved';

// Los tipos, en el orden del formulario, con el texto de la historia.
export const INCIDENT_TYPES: { value: IncidentType; label: string }[] = [
  { value: 'damage', label: 'Daño' },
  { value: 'late_return', label: 'Retraso en la devolución' },
  { value: 'no_return', label: 'No devolución' },
];

export const INCIDENT_TYPE_LABELS: Record<IncidentType, string> = {
  damage: 'Daño',
  late_return: 'Retraso en la devolución',
  no_return: 'No devolución',
};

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
// incidencia. Errores: 400 (con `field`: «type» o «description»), 403 (no es el propietario), 404
// y 409 (ya tiene una incidencia o está fuera de plazo).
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
