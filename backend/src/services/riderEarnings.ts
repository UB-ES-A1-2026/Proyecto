// Ganancias del rider (US-10.04, #605): la suma de la tarifa de sus entregas hechas, por semana
// (de lunes a domingo), por mes y en total, según el día de la entrega en hora de Madrid.
// Funciones puras. Contrato en la sección «API» de #595.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
import { Prisma } from '@prisma/client';
import { todayInSpain } from './reservationService.js';

export interface EarningsTotal {
  amount: string;
  deliveries: number;
}

export interface MonthEarnings extends EarningsTotal {
  // «AAAA-MM»
  month: string;
}

export interface RiderEarnings {
  week: EarningsTotal;
  month: EarningsTotal;
  total: EarningsTotal;
  // Del mes más reciente al más antiguo, solo los meses con entregas.
  byMonth: MonthEarnings[];
}

// Lo que hace falta de cada entrega hecha.
export interface DeliveredFee {
  fee: Prisma.Decimal | null;
  deliveredAt: Date | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Lunes de la semana de `day` («AAAA-MM-DD»), también como «AAAA-MM-DD».
export function mondayOf(day: string): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  // getUTCDay: 0 = domingo … 6 = sábado. Desde el lunes van (día + 6) % 7 días.
  const sinceMonday = (date.getUTCDay() + 6) % 7;
  return new Date(date.getTime() - sinceMonday * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

class Tally {
  private sum = new Prisma.Decimal(0);
  private count = 0;

  add(fee: Prisma.Decimal): void {
    this.sum = this.sum.plus(fee);
    this.count += 1;
  }

  toJSON(): EarningsTotal {
    return { amount: this.sum.toFixed(2), deliveries: this.count };
  }
}

export function computeEarnings(
  deliveries: readonly DeliveredFee[],
  now: Date = new Date(),
): RiderEarnings {
  const today = todayInSpain(now);
  const weekStart = mondayOf(today);
  const currentMonth = today.slice(0, 7);

  const week = new Tally();
  const month = new Tally();
  const total = new Tally();
  const byMonth = new Map<string, Tally>();

  for (const { fee, deliveredAt } of deliveries) {
    if (!deliveredAt) continue;
    const amount = fee ?? new Prisma.Decimal(0);
    const day = todayInSpain(deliveredAt);
    const deliveryMonth = day.slice(0, 7);

    total.add(amount);
    // Una entrega con fecha futura (no debería haberla) no cuenta en la semana ni en el mes.
    if (day >= weekStart && day <= today) week.add(amount);
    if (deliveryMonth === currentMonth && day <= today) month.add(amount);

    const tally = byMonth.get(deliveryMonth) ?? new Tally();
    tally.add(amount);
    byMonth.set(deliveryMonth, tally);
  }

  return {
    week: week.toJSON(),
    month: month.toJSON(),
    total: total.toJSON(),
    byMonth: [...byMonth.entries()]
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .map(([key, tally]) => ({ month: key, ...tally.toJSON() })),
  };
}
