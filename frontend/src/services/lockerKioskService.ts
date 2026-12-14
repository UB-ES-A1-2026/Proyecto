// Pantalla del armario (simulada) de US-05.07 (#591, tarea #660; contrato en #591). Es pública: no
// lleva sesión, el código es la llave. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { apiRequest } from './apiClient';

export type LockerPoint = { id: string; name: string; address: string };

export type OpenedLocker = { lockerNumber: number; pickupPoint: { name: string } };

// GET /api/armarios: los puntos de recogida con armario, por nombre.
export function listLockerPoints(): Promise<LockerPoint[]> {
  return apiRequest<LockerPoint[]>('/armarios');
}

// POST /api/armarios/:pickupPointId/abrir. Da igual mayúsculas, guion o espacios. 400 «Este código no
// es válido.» (field "code"), 404 «Este armario no existe.» y 429 tras 5 fallos en 10 minutos.
export function openLocker(pickupPointId: string, code: string): Promise<OpenedLocker> {
  return apiRequest<OpenedLocker>(`/armarios/${encodeURIComponent(pickupPointId)}/abrir`, {
    method: 'POST',
    body: { code },
  });
}
