// Tarea #768: panel de verificaciones de identidad. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { apiRequest } from './apiClient';

// Verificaciones de identidad que piden los usuarios (US-01.5) y que el admin aprueba o rechaza
// (US-11.06, #586). Contrato publicado en #586; el backend es #767.

export type VerificationStatus = 'pending' | 'approved' | 'rejected';

export type VerificationSummary = {
  id: string;
  user: { id: string; username: string };
  createdAt: string;
};

export type VerificationDetail = VerificationSummary & {
  status: VerificationStatus;
  // URL firmada de la foto del documento: solo sale aquí y solo mientras está pendiente; null si ya
  // está resuelta o la API no puede firmarla (por ejemplo, sin S3 en local).
  photo: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
};

export const REJECTION_REASON_MAX_LENGTH = 500;

// Solo las pendientes, de la más antigua a la más nueva (lo ordena la API).
export function getVerifications(token: string): Promise<{ verifications: VerificationSummary[] }> {
  return apiRequest<{ verifications: VerificationSummary[] }>('/admin/verificaciones', { token });
}

// 404 si no existe.
export function getVerification(token: string, id: string): Promise<VerificationDetail> {
  return apiRequest<VerificationDetail>(`/admin/verificaciones/${encodeURIComponent(id)}`, {
    token,
  });
}

// 404, 409 si ya está resuelta.
export function approveVerification(token: string, id: string): Promise<VerificationDetail> {
  return apiRequest<VerificationDetail>(`/admin/verificaciones/${encodeURIComponent(id)}/aprobar`, {
    method: 'POST',
    token,
  });
}

// 400 (field "reason"), 404, 409 si ya está resuelta.
export function rejectVerification(
  token: string,
  id: string,
  reason: string,
): Promise<VerificationDetail> {
  return apiRequest<VerificationDetail>(
    `/admin/verificaciones/${encodeURIComponent(id)}/rechazar`,
    { method: 'POST', token, body: { reason } },
  );
}
