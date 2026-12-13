// Generado con asistencia de IA (Claude) – revisado por Max Nicolau, 04/12/2026
// Línea de tiempo de la entrega (US-05.04, #509; la reutiliza US-05.05).

const MADRID = 'Europe/Madrid';
const HOUR_MS = 60 * 60 * 1000;

const madridParts = new Intl.DateTimeFormat('en-US', {
  timeZone: MADRID,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

// Diferencia entre la hora de pared de Madrid y UTC en ese instante (1 h en invierno, 2 en verano).
function madridOffsetMs(instant: number): number {
  const part = (type: string) =>
    Number(madridParts.formatToParts(instant).find((item) => item.type === type)?.value);
  const wallClock = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return wallClock - Math.floor(instant / 1000) * 1000;
}

// El instante en que empieza el día `date` («AAAA-MM-DD», con o sin hora) en Madrid.
function startOfDayInMadrid(date: string): number {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  const utcMidnight = Date.UTC(year, month - 1, day);
  const guess = utcMidnight - madridOffsetMs(utcMidnight);
  return utcMidnight - madridOffsetMs(guess);
}

// Horas que faltan hasta el inicio de la reserva (el día de inicio a las 00:00, hora de Madrid),
// redondeadas hacia abajo (así «menos de 24 h» nunca va junto a «24 h»). null si falta menos de una
// hora, el inicio ya ha empezado o la fecha no es válida.
export function hoursUntilStart(startDate: string, now: Date = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(startDate)) return null;
  const remaining = startOfDayInMadrid(startDate) - now.getTime();
  const hours = Math.floor(remaining / HOUR_MS);
  return hours >= 1 ? hours : null;
}

export function formatHoursLeft(hours: number): string {
  return `${hours} h`;
}

// ¿Ya es el día de inicio (00:00 de Madrid) o ha pasado?
export function hasStarted(startDate: string, now: Date = new Date()): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(startDate) && startOfDayInMadrid(startDate) <= now.getTime();
}
