// Pasarela de correo (US-06.04, #472). Con RESEND_API_KEY envía con Resend; sin ella, la pasarela
// de log (local, tests y CI): nunca se envía nada de verdad sin la clave.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import { Resend } from 'resend';
import { env } from '../config/env.js';
import { logMailGateway } from './logMailGateway.js';
import { createResendMailGateway } from './resendMailGateway.js';
import type { MailGateway, OutgoingEmail } from './mailGatewayTypes.js';

export type {
  EmailKind,
  MailGateway,
  OutgoingEmail,
} from './mailGatewayTypes.js';

export function createMailGateway(
  resendApiKey: string | undefined,
  from: string,
): MailGateway {
  return resendApiKey
    ? createResendMailGateway(new Resend(resendApiKey), from)
    : logMailGateway;
}

const gateway = createMailGateway(env.resendApiKey, env.mailFrom);

if (!env.resendApiKey && env.isProduction) {
  console.warn(
    'AVISO: correos sin enviar (falta RESEND_API_KEY): solo se registran en el log.',
  );
}

export function sendMail(email: OutgoingEmail): Promise<void> {
  return gateway.send(email);
}
