// Tipos de la pasarela de correo (US-06.04, #472).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026

export type EmailKind = 'accepted' | 'received' | 'returned';

export interface OutgoingEmail {
  kind: EmailKind;
  // Nombre de usuario de quien lo recibe: es lo único que se escribe en el log.
  recipientUsername: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface MailGateway {
  // Lanza si el envío falla: quien llama decide qué hacer (aquí, registrarlo y seguir).
  send(email: OutgoingEmail): Promise<void>;
}
