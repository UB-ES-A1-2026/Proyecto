// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai
import { apiRequest } from './apiClient';

// Cifras de alquileres del Resumen del panel (US-11.02, #635). Contrato publicado en #81.
// Cuentan las reservas pagadas, en curso o finalizadas; `rentalVolume` es la suma de su precio de
// alquiler (sin entregas ni fianzas), como string con dos decimales, igual que el resto de importes.
export type AdminSummary = {
  rentals: number;
  rentalsInProgress: number;
  rentalVolume: string;
};

// 401 sin sesión y 403 si la cuenta no es de admin (o está bloqueada).
export function getAdminSummary(token: string): Promise<AdminSummary> {
  return apiRequest<AdminSummary>('/admin/resumen', { token });
}
