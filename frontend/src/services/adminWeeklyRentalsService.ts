// Alquileres por semana del Resumen del panel (US-11.07, #658), con el contrato publicado en #596.
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { apiRequest } from './apiClient';

// Una semana de lunes a domingo (hora de España): `weekStart` es el lunes, «YYYY-MM-DD», y
// `rentals` las reservas pagadas, en curso o finalizadas que empiezan esa semana.
export type WeekRentals = {
  weekStart: string;
  rentals: number;
};

// Siempre 8 semanas, de la más antigua a la actual, también las que tienen 0.
export type WeeklyRentals = {
  weeks: WeekRentals[];
};

// 401 sin sesión o si ya no vale (por ejemplo, la de un admin bloqueado); 403 si no es admin.
export function getWeeklyRentals(token: string): Promise<WeeklyRentals> {
  return apiRequest<WeeklyRentals>('/admin/resumen/semanas', { token });
}

// La respuesta tiene la forma del contrato. Si no, el panel muestra el error en lugar de pintar
// algo que no cuadra con la base de datos.
export function isWeeklyRentals(value: unknown): value is WeeklyRentals {
  if (typeof value !== 'object' || value === null || !('weeks' in value)) return false;
  const { weeks } = value;
  return (
    Array.isArray(weeks) &&
    weeks.every(
      (week: unknown) =>
        typeof week === 'object' &&
        week !== null &&
        'weekStart' in week &&
        typeof week.weekStart === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(week.weekStart) &&
        'rentals' in week &&
        typeof week.rentals === 'number' &&
        Number.isInteger(week.rentals) &&
        week.rentals >= 0,
    )
  );
}

// «2026-11-30» → «30/11», como pide la historia.
export function formatWeekDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${Number(day)}/${Number(month)}`;
}

// El domingo de la semana que empieza el lunes `weekStart`, «YYYY-MM-DD».
export function weekEnd(weekStart: string): string {
  const date = new Date(`${weekStart}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 6);
  return date.toISOString().slice(0, 10);
}
