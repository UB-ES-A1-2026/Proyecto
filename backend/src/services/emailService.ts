// Envío de los correos de la solicitud (US-06.04, #472). Es de mejor esfuerzo: la acción que lo
// provoca ya está guardada y nunca falla por el correo (el aviso sigue saliendo en la campana).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import { env } from '../config/env.js';
import { findReservationForEmail } from '../repositories/reservationEmailRepository.js';
import { sendMail, type EmailKind, type OutgoingEmail } from './mailGateway.js';
import { buildReservationEmail } from './reservationEmails.js';

// Resend no corta la petición por su cuenta: sin este límite, la acción podría esperar minutos.
export const SEND_TIMEOUT_MS = 5000;

async function sendWithTimeout(email: OutgoingEmail): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('tiempo agotado')),
      SEND_TIMEOUT_MS,
    );
  });
  try {
    await Promise.race([sendMail(email), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function sendReservationEmail(
  kind: EmailKind,
  reservationId: string,
): Promise<void> {
  try {
    const reservation = await findReservationForEmail(reservationId);
    if (!reservation) {
      return;
    }

    const data = {
      id: reservation.id,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      itemTitle: reservation.item.title,
      renter: reservation.renter,
      owner: reservation.item.owner,
    };
    const email = buildReservationEmail(kind, data, env.appUrl);
    const recipient = kind === 'accepted' ? data.renter : data.owner;

    await sendWithTimeout({
      kind,
      recipientUsername: recipient.username,
      ...email,
    });
  } catch (error) {
    // Solo el mensaje: nunca la clave ni el contenido del correo.
    console.error(
      `No se ha podido enviar el correo «${kind}»:`,
      error instanceof Error ? error.message : 'error desconocido',
    );
  }
}
