// Aviso al propietario de que ningún rider ha aceptado la entrega (US-05.04, #306, tarea #479).
// No hay tarea programada (el backend duerme en Render): se detecta al leer, cuando el propietario
// abre la campana o «Mis solicitudes». El primero en marcar el aviso es el único que lo envía.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026
import {
  claimNoRiderNotice,
  findUnnoticedNoRider,
} from '../repositories/noRiderRepository.js';
import { noRiderWindow } from './noRider.js';
import { notify } from './notificationService.js';
import { noRiderAccepted } from './reservationNotices.js';

// Crea el aviso «Ningún rider ha aceptado la entrega de {objeto}» de cada solicitud del
// propietario que lo necesita y aún no lo tiene. De mejor esfuerzo: nunca lanza, para que no
// rompa la campana ni «Mis solicitudes».
export async function notifyOwnersWithoutRider(
  ownerId: string,
  now: Date = new Date(),
): Promise<void> {
  try {
    const candidates = await findUnnoticedNoRider(ownerId, noRiderWindow(now));
    for (const reservation of candidates) {
      if (await claimNoRiderNotice(reservation.id, now)) {
        await notify(noRiderAccepted(reservation));
      }
    }
  } catch (error) {
    console.error(
      'No se ha podido avisar de las entregas sin rider:',
      error instanceof Error ? error.message : 'error desconocido',
    );
  }
}
