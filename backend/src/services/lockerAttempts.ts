// Límite de intentos de la pantalla del armario (US-05.07, #591 · tarea #668). Contrato en el
// comentario de Kai en #591: 5 fallos desde la misma IP en el mismo armario en 10 minutos la
// frenan, y mientras dura no se mira el código, aunque sea el bueno. Un acierto no borra los
// fallos anteriores.
// Tarea #668: los intentos se guardan en la BD (`intento_armario`), no en memoria, así que no se
// pierden al reiniciar ni dependen de una sola instancia. El freno es SOLO por IP y punto: no hay
// límite global por armario, porque cualquiera podría gastarlo y dejar sin abrir a todos los demás
// (denegación de servicio). Qué impide la fuerza bruta distribuida: la entropía del código, ver el
// ADR 0006. La IP es `request.ip` con `trust proxy` = 1 (app.ts), no la cabecera cruda.
// Cada petición apunta su intento ANTES de comprobar el código, con un cerrojo por IP y punto, así
// que peticiones a la vez no pueden colarse por encima del límite. Lo borra si acierta: solo quedan
// fallos.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
// Generado con asistencia de IA (Claude) – revisado por Alex, 14/12/2026

import {
  addLockerAttempt,
  purgeLockerAttempts,
  removeLockerAttempt,
} from '../repositories/lockerAttemptRepository.js';

export const MAX_LOCKER_FAILURES = 5;
export const LOCKER_FAILURE_WINDOW_MS = 10 * 60 * 1000;

export type LockerAttempt = {
  // false si esta petición no debe ni mirar el código.
  allowed: boolean;
  // Un acierto: quita el intento apuntado.
  succeeded: () => Promise<void>;
};

// Apunta un intento de `ip` en `pickupPointId`. Si esa IP ya tiene 5 fallos en la ventana, no se
// permite y no se guarda nada (el freno acaba al salir los fallos de la ventana).
export async function startLockerAttempt(
  ip: string,
  pickupPointId: string,
  now = new Date(),
): Promise<LockerAttempt> {
  const windowStart = new Date(now.getTime() - LOCKER_FAILURE_WINDOW_MS);
  const id = await addLockerAttempt(
    pickupPointId,
    ip,
    now,
    windowStart,
    MAX_LOCKER_FAILURES,
  );
  if (id === null) return { allowed: false, succeeded: async () => {} };
  // De cada tantos intentos, se limpian los de todas las IP para que la tabla no crezca.
  if (Math.random() < 0.02) await purgeLockerAttempts(windowStart);
  return { allowed: true, succeeded: () => removeLockerAttempt(id) };
}
