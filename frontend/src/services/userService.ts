import { apiRequest } from './apiClient';
import type { RiderStatus } from './authService';

// Respuesta de GET /api/usuarios/me (#146). Con US-10.03 (#322) trae también si la cuenta es de
// rider y el estado de su solicitud; el motivo del rechazo llegará cuando lo mande la API (T34).
export type UserProfile = {
  id: string;
  username: string;
  email: string;
  role: string;
  createdAt: string;
  isRider?: boolean;
  riderStatus?: RiderStatus | null;
  rejectionReason?: string | null;
};

export function getProfile(token: string): Promise<UserProfile> {
  return apiRequest<UserProfile>('/usuarios/me', { token });
}

// Perfil público de un usuario (US-01.4, #300): lo devuelven GET /api/usuarios/:id, PATCH
// /api/usuarios/me y la confirmación de la foto. Nunca lleva el correo ni el rol.
export type PublicProfile = {
  id: string;
  username: string;
  bio: string | null;
  photo: string | null;
  memberSince: string;
  // La media la calcula el backend con las valoraciones recibidas (US-08.02, T23); sin ninguna, es null.
  rating: { average: number | null; count: number };
  // Solo los objetos publicados, del más nuevo al más antiguo.
  items: {
    id: string;
    title: string;
    dailyPrice: string;
    neighborhood: string;
    photo: string | null;
  }[];
  // Solo es true si lo mira el propio usuario.
  isOwnProfile: boolean;
  // Última petición de verificación de identidad (US-01.5, #49): solo en el perfil propio; null para
  // cualquier otra persona o si nunca la ha pedido. Nunca lleva la foto del documento.
  // Tarea #765: estado de la verificación. Generado con asistencia de IA – revisado por Max, 14/12/2026
  verification: OwnVerification | null;
  // Tarea #768: insignia «Verificado» (US-11.06, #586), visible para cualquiera. Generado con asistencia de IA – revisado por Max, 14/12/2026
  verified: boolean;
};

export type VerificationStatus = 'pending' | 'approved' | 'rejected';

export type OwnVerification = {
  status: VerificationStatus;
  // El motivo que escribió el admin; solo en una rechazada.
  rejectionReason: string | null;
  requestedAt: string;
};

// Pública: con sesión, el backend sabe si es tu propio perfil.
export function getPublicProfile(id: string, token?: string): Promise<PublicProfile> {
  return apiRequest<PublicProfile>(`/usuarios/${encodeURIComponent(id)}`, { token });
}

// Para borrar la bio hay que mandar "": con null la API responde 400.
export function updateBio(token: string, bio: string): Promise<PublicProfile> {
  return apiRequest<PublicProfile>('/usuarios/me', { method: 'PATCH', token, body: { bio } });
}

export function deleteProfilePhoto(token: string): Promise<void> {
  return apiRequest<void>('/usuarios/me/foto', { method: 'DELETE', token });
}
