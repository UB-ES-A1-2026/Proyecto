// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { findRentalStartDates } from '../repositories/adminWeeklyRentalsRepository.js';
import { assertAdmin } from './adminService.js';
import { todayInSpain } from './reservationService.js';

// El mismo texto que las cifras del Resumen (US-11.02, #81).
export const ADMIN_ONLY_WEEKLY_MESSAGE =
  'Solo un admin puede ver el resumen del panel.';

// Semanas del gráfico: la actual y las 7 anteriores.
export const WEEKS_IN_CHART = 8;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface WeeklyRentals {
  weeks: { weekStart: string; rentals: number }[];
}

// «AAAA-MM-DD» del lunes de la semana de `day` (medianoche UTC).
function mondayOf(day: Date): Date {
  // getUTCDay: 0 es domingo; el lunes queda 0 días atrás, el domingo 6.
  const daysSinceMonday = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - daysSinceMonday * DAY_MS);
}

function isoDate(day: Date): string {
  return day.toISOString().slice(0, 10);
}

// «Alquileres por semana» del Resumen (US-11.07, #669): siempre 8 semanas de lunes a domingo en
// hora de España, de la más antigua a la actual (aunque no haya acabado), también las que están a
// 0. Cada alquiler cuenta en la semana en que empieza.
export async function getWeeklyRentals(
  userId: string,
  now: Date = new Date(),
): Promise<WeeklyRentals> {
  await assertAdmin(userId, ADMIN_ONLY_WEEKLY_MESSAGE);

  const today = new Date(`${todayInSpain(now)}T00:00:00.000Z`);
  const currentMonday = mondayOf(today);
  const firstMonday = new Date(
    currentMonday.getTime() - (WEEKS_IN_CHART - 1) * 7 * DAY_MS,
  );
  const lastSunday = new Date(currentMonday.getTime() + 6 * DAY_MS);

  const counts = new Map<string, number>();
  for (const { startDate } of await findRentalStartDates(
    firstMonday,
    lastSunday,
  )) {
    const week = isoDate(mondayOf(startDate));
    counts.set(week, (counts.get(week) ?? 0) + 1);
  }

  return {
    weeks: Array.from({ length: WEEKS_IN_CHART }, (_, index) => {
      const weekStart = isoDate(
        new Date(firstMonday.getTime() + index * 7 * DAY_MS),
      );
      return { weekStart, rentals: counts.get(weekStart) ?? 0 };
    }),
  };
}
