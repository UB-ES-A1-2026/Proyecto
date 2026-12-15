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

// Dominios que no existen por definición (RFC 2606 y 6761), como los de las cuentas de demo
// (`@demo.rentit.test`) y de los e2e. Con la clave puesta, cada correo a uno de ellos rebotaría, y
// los rebotes bajan la reputación del dominio en Resend, que puede llegar a suspender el envío.
const RESERVED_TLDS = ['test', 'example', 'invalid', 'localhost'];
const RESERVED_DOMAINS = ['example.com', 'example.net', 'example.org'];

export function isReservedAddress(address: string): boolean {
  const domain = address
    .slice(address.lastIndexOf('@') + 1)
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
  const tld = domain.slice(domain.lastIndexOf('.') + 1);
  return (
    RESERVED_TLDS.includes(tld) ||
    RESERVED_DOMAINS.some(
      (reserved) => domain === reserved || domain.endsWith(`.${reserved}`),
    )
  );
}

// A un dominio reservado no se envía: solo queda en el log, igual que sin clave.
function skipReservedAddresses(gateway: MailGateway): MailGateway {
  return {
    async send(email) {
      if (isReservedAddress(email.to)) {
        console.info(
          `Correo «${email.kind}» para ${email.recipientUsername} (no enviado: dominio reservado)`,
        );
        return;
      }
      await gateway.send(email);
    },
  };
}

export function createMailGateway(
  resendApiKey: string | undefined,
  from: string,
): MailGateway {
  return resendApiKey
    ? skipReservedAddresses(
        createResendMailGateway(new Resend(resendApiKey), from),
      )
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
