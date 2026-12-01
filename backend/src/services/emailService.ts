// Envío de los correos de la solicitud (US-06.04, #472). Es de mejor esfuerzo: la acción que lo
// provoca ya está guardada y nunca falla por el correo (el aviso sigue saliendo en la campana).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import { env } from '../config/env.js';
import { findReservationForEmail } from '../repositories/reservationEmailRepository.js';
import { sendMail, type EmailKind } from './mailGateway.js';
import { buildReservationEmail } from './reservationEmails.js';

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

    await sendMail({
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
