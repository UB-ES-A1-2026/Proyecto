// Pasarela de correo con Resend (ADR 0007). Solo este archivo importa `resend`.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import type { Resend } from 'resend';
import type { MailGateway } from './mailGatewayTypes.js';

export function createResendMailGateway(
  client: Resend,
  from: string,
): MailGateway {
  return {
    async send({ to, subject, html, text }) {
      // Resend no lanza ante un rechazo de la API: lo devuelve en `error`.
      const { error } = await client.emails.send({
        from,
        to,
        subject,
        html,
        text,
      });
      if (error) {
        throw new Error(`Resend no ha enviado el correo: ${error.message}`);
      }
    },
  };
}
