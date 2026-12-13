// Los tres correos de US-06.04 (#472): solicitud aceptada, objeto entregado y objeto devuelto.
// Funciones puras: textos del wireframe docs/wireframes/US-06.04-correos. Nunca llevan direcciones
// ni datos de entrega o de pago, y todo lo que escribe un usuario se escapa en el HTML.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import type { EmailKind } from './mailGatewayTypes.js';

export interface ReservationEmailData {
  id: string;
  startDate: Date;
  endDate: Date;
  itemTitle: string;
  renter: { username: string; email: string };
  owner: { username: string; email: string };
}

export interface BuiltEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

const FOOTER = 'Te escribimos porque tienes una solicitud en Rentit.';
const BUTTON = 'Ver solicitud';

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Las fechas de la reserva son DATE (medianoche UTC): se leen en UTC para que no se corran un día.
// «del 8 al 10 de diciembre de 2026», «del 28 de noviembre al 2 de diciembre de 2026» o, si es un
// solo día, «el 8 de diciembre de 2026».
export function formatDateRange(start: Date, end: Date): string {
  const [sd, sm, sy] = [
    start.getUTCDate(),
    start.getUTCMonth(),
    start.getUTCFullYear(),
  ];
  const [ed, em, ey] = [
    end.getUTCDate(),
    end.getUTCMonth(),
    end.getUTCFullYear(),
  ];

  if (sd === ed && sm === em && sy === ey) {
    return `el ${sd} de ${MONTHS[sm]} de ${sy}`;
  }
  if (sm === em && sy === ey) {
    return `del ${sd} al ${ed} de ${MONTHS[em]} de ${ey}`;
  }
  if (sy === ey) {
    return `del ${sd} de ${MONTHS[sm]} al ${ed} de ${MONTHS[em]} de ${ey}`;
  }
  return `del ${sd} de ${MONTHS[sm]} de ${sy} al ${ed} de ${MONTHS[em]} de ${ey}`;
}

export function requestLink(
  appUrl: string,
  reservationId: string,
  tab: 'enviadas' | 'recibidas',
): string {
  return `${appUrl}/mis-solicitudes?pestana=${tab}&solicitud=${encodeURIComponent(reservationId)}`;
}

interface Template {
  recipient: 'renter' | 'owner';
  tab: 'enviadas' | 'recibidas';
  // El mismo texto sirve de asunto y de titular, como la campana (US-06.03).
  sentence: (data: ReservationEmailData) => string;
}

const TEMPLATES: Record<EmailKind, Template> = {
  accepted: {
    recipient: 'renter',
    tab: 'enviadas',
    sentence: (d) => `Han aceptado tu solicitud de ${d.itemTitle}`,
  },
  received: {
    recipient: 'owner',
    tab: 'recibidas',
    sentence: (d) => `${d.renter.username} ya tiene tu ${d.itemTitle}`,
  },
  returned: {
    recipient: 'owner',
    tab: 'recibidas',
    sentence: (d) => `${d.renter.username} ha devuelto tu ${d.itemTitle}`,
  },
};

export function buildReservationEmail(
  kind: EmailKind,
  data: ReservationEmailData,
  appUrl: string,
): BuiltEmail {
  const template = TEMPLATES[kind];
  const recipient = data[template.recipient];
  // Un título o un nombre con saltos de línea no puede partir el asunto.
  const subject = template.sentence(data).replace(/\s+/g, ' ').trim();
  const dates = formatDateRange(data.startDate, data.endDate);
  const link = requestLink(appUrl, data.id, template.tab);

  const text = [
    `Hola, ${recipient.username}.`,
    '',
    `${subject}.`,
    '',
    `Objeto: ${data.itemTitle}`,
    `Fechas: ${dates}`,
    '',
    `${BUTTON}: ${link}`,
    '',
    FOOTER,
  ].join('\n');

  const html = [
    '<!doctype html>',
    '<html lang="es"><body style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;line-height:1.5">',
    `<p>Hola, ${escapeHtml(recipient.username)}.</p>`,
    `<p><strong>${escapeHtml(subject)}.</strong></p>`,
    `<p>Objeto: ${escapeHtml(data.itemTitle)}<br>Fechas: ${escapeHtml(dates)}</p>`,
    `<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px">${BUTTON}</a></p>`,
    `<p style="color:#6b7280;font-size:12px">${FOOTER}</p>`,
    '</body></html>',
  ].join('\n');

  return { to: recipient.email, subject, html, text };
}
