// Límite de intentos de la pantalla del armario (US-05.07, #591 · tarea #668). Contrato en el
// comentario de Kai en #591: 5 fallos desde la misma IP en el mismo armario en 10 minutos lo
// bloquean, y mientras dura no se mira el código, aunque sea el bueno. Un acierto no borra los
// fallos anteriores.
// Tarea #668: los intentos se guardan en la BD (`intento_armario`), no en memoria, así que no se
// pierden al reiniciar ni dependen de una sola instancia. Además de por IP, se cuentan por punto de
// recogida: cambiar de IP no da intentos nuevos contra el mismo armario. La IP es `request.ip` con
// `trust proxy` = 1 (app.ts), no la cabecera cruda.
// Cada petición apunta su intento ANTES de comprobar el código, así que dos peticiones a la vez no
// pueden colarse por encima del límite. Lo borra si acierta o si está bloqueada: solo quedan fallos.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
// Generado con asistencia de IA (Claude) – revisado por Alex, 14/12/2026

import {
  addLockerAttempt,
  removeLockerAttempt,
} from '../repositories/lockerAttemptRepository.js';

export const MAX_LOCKER_FAILURES = 5;
// Fallos de todas las IP contra el mismo armario en la ventana.
export const MAX_LOCKER_POINT_FAILURES = 30;
export const LOCKER_FAILURE_WINDOW_MS = 10 * 60 * 1000;

export type LockerAttempt = {
  // false si esta petición no debe ni mirar el código.
  allowed: boolean;
  // Un acierto: quita el intento apuntado.
  succeeded: () => Promise<void>;
};

// Apunta un intento de `ip` en `pickupPointId`. Si con él se pasa de 5 de esa IP o de 30 del armario,
// no se permite (y no se guarda, para que el bloqueo acabe al salir los fallos de la ventana).
export async function startLockerAttempt(
  ip: string,
  pickupPointId: string,
  now = new Date(),
): Promise<LockerAttempt> {
  const windowStart = new Date(now.getTime() - LOCKER_FAILURE_WINDOW_MS);
  const { id, fromIp, fromPoint } = await addLockerAttempt(
    pickupPointId,
    ip,
    now,
    windowStart,
  );
  const allowed =
    fromIp <= MAX_LOCKER_FAILURES && fromPoint <= MAX_LOCKER_POINT_FAILURES;
  if (!allowed) await removeLockerAttempt(id);
  return { allowed, succeeded: () => removeLockerAttempt(id) };
}
