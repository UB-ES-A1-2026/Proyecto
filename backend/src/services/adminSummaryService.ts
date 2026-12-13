// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { summarizeRentals } from '../repositories/adminSummaryRepository.js';
import { assertAdmin } from './adminService.js';

export const ADMIN_ONLY_SUMMARY_MESSAGE =
  'Solo un admin puede ver el resumen del panel.';

export interface AdminSummary {
  rentals: number;
  rentalsInProgress: number;
  // Con 2 decimales, como el resto del dinero de la API.
  rentalVolume: string;
}

// «Alquileres», «Alquileres en curso» y «Volumen alquilado» del Resumen (US-11.02, #636). Se
// calcula en la consulta cada vez: no hay almacén de datos aparte.
export async function getSummary(userId: string): Promise<AdminSummary> {
  await assertAdmin(userId, ADMIN_ONLY_SUMMARY_MESSAGE);
  const { rentals, rentalsInProgress, rentalVolume } = await summarizeRentals();

  return {
    rentals,
    rentalsInProgress,
    // Decimal de Prisma: suma exacta, sin floats (0.10 + 0.20 da 0.30).
    rentalVolume: rentalVolume ? rentalVolume.toFixed(2) : '0.00',
  };
}
