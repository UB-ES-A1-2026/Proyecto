// Límite de intentos de la pantalla del armario (US-05.07, #591 · tarea #668). Contrato en el
// comentario de Kai en #591: 5 fallos desde la misma IP en el mismo armario en 10 minutos lo
// bloquean 10 minutos, y mientras dura no se mira el código, aunque sea el bueno. Un acierto no
// borra los fallos anteriores.
// Es un contador en memoria (el back no tiene limitador y no se añade ninguna dependencia): se
// pierde al reiniciar el servidor y no se comparte entre instancias, que en Render es una sola.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026

export const MAX_LOCKER_FAILURES = 5;
export const LOCKER_FAILURE_WINDOW_MS = 10 * 60 * 1000;
export const LOCKER_BLOCK_MS = 10 * 60 * 1000;
// Con tantas claves guardadas, se barren las que ya no cuentan para que el mapa no crezca sin fin.
const SWEEP_AT = 10_000;

type Attempts = { failures: number[]; blockedUntil: number };

const attempts = new Map<string, Attempts>();

function keyOf(ip: string, pickupPointId: string): string {
  return `${ip}|${pickupPointId}`;
}

function recentFailures(entry: Attempts, now: number): number[] {
  return entry.failures.filter((at) => now - at < LOCKER_FAILURE_WINDOW_MS);
}

export function isLockerBlocked(
  ip: string,
  pickupPointId: string,
  now = new Date(),
): boolean {
  const entry = attempts.get(keyOf(ip, pickupPointId));
  return entry !== undefined && entry.blockedUntil > now.getTime();
}

// Cuenta un fallo (cualquier 400). Al quinto en la ventana, bloquea esa IP en ese armario.
export function recordLockerFailure(
  ip: string,
  pickupPointId: string,
  now = new Date(),
): void {
  const time = now.getTime();
  if (attempts.size >= SWEEP_AT) sweep(time);
  const key = keyOf(ip, pickupPointId);
  const entry = attempts.get(key) ?? { failures: [], blockedUntil: 0 };
  entry.failures = [...recentFailures(entry, time), time];
  if (entry.failures.length >= MAX_LOCKER_FAILURES) {
    entry.blockedUntil = time + LOCKER_BLOCK_MS;
    entry.failures = [];
  }
  attempts.set(key, entry);
}

function sweep(now: number): void {
  for (const [key, entry] of attempts) {
    if (entry.blockedUntil <= now && recentFailures(entry, now).length === 0) {
      attempts.delete(key);
    }
  }
}

// Solo para los tests: vacía el contador.
export function resetLockerAttempts(): void {
  attempts.clear();
}
