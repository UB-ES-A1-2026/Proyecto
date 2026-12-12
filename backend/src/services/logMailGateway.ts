// Pasarela de correo sin clave de Resend (local, tests y CI): no envía nada, solo deja una línea
// en el log con el tipo de correo y el usuario. Nunca escribe la dirección ni el contenido.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import type { MailGateway } from './mailGatewayTypes.js';

export const logMailGateway: MailGateway = {
  async send(email) {
    console.info(
      `Correo «${email.kind}» para ${email.recipientUsername} (no enviado: falta RESEND_API_KEY)`,
    );
  },
};
