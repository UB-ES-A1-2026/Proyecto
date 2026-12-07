// Generado con asistencia de IA (Claude) – pendiente de revisar por Max
// Utilidades de la conversación de US-06.01 (#525): agrupar mensajes por día y por autor, fechas y
// horas, y qué reserva enseña la tarjeta de arriba.
import type { Reservation, ReservationStatus } from '../services/reservationService';
import { formatPrice } from './rental';

// Lo que pinta la lista: los mensajes de la API y los que aún se están enviando o han fallado.
export type ChatMessage = {
  // Estable mientras el mensaje está en pantalla (el id de la API, o uno local hasta enviarse).
  key: string;
  // Id de la API; ausente mientras se envía o si ha fallado.
  id?: string;
  text: string;
  sentAt: string;
  authorId: string;
  authorName: string;
  status: 'sent' | 'sending' | 'failed';
  // Llegado o enviado con la conversación ya abierta: entra con una animación suave.
  fresh?: boolean;
};

export type MessageGroup = {
  // Primer y último mensaje seguidos de la misma persona: para redondear las esquinas.
  messages: (ChatMessage & { first: boolean; last: boolean })[];
};

export type DayBlock = { dayKey: string; date: Date; messages: ChatMessage[] };

const dayKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const timeFormatter = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
const dayMonthFormatter = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const dayMonthYearFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const longDayFormatter = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' });

export function dayKey(iso: string): string {
  return dayKeyFormatter.format(new Date(iso));
}

// «18:02»
export function formatMessageTime(iso: string): string {
  return timeFormatter.format(new Date(iso));
}

// «1 dic.» (con el año si no es el actual: «1 dic. 2025»). «Hoy» y «Ayer» para los dos últimos días.
export function formatDayLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const key = dayKey(iso);
  if (key === dayKeyFormatter.format(now)) return 'Hoy';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (key === dayKeyFormatter.format(yesterday)) return 'Ayer';
  const formatter =
    date.getFullYear() === now.getFullYear() ? dayMonthFormatter : dayMonthYearFormatter;
  return formatter.format(date);
}

// «1 de diciembre de 2026», para el lector de pantalla.
export function formatLongDay(iso: string): string {
  return longDayFormatter.format(new Date(iso));
}

// Separa los mensajes por día natural, respetando el orden.
export function groupByDay(messages: ChatMessage[]): DayBlock[] {
  const blocks: DayBlock[] = [];
  for (const message of messages) {
    const key = dayKey(message.sentAt);
    const last = blocks[blocks.length - 1];
    if (last && last.dayKey === key) last.messages.push(message);
    else blocks.push({ dayKey: key, date: new Date(message.sentAt), messages: [message] });
  }
  return blocks;
}

// Marca cuáles son el primero y el último de una racha de mensajes de la misma persona.
export function markRuns(messages: ChatMessage[]): MessageGroup['messages'] {
  return messages.map((message, index) => ({
    ...message,
    first: messages[index - 1]?.authorId !== message.authorId,
    last: messages[index + 1]?.authorId !== message.authorId,
  }));
}

// Mezcla los mensajes del servidor con los que solo existen en este navegador (enviándose o
// fallidos), sin duplicar los que el servidor ya tiene (por id) y ordenados por fecha.
export function mergeMessages(server: ChatMessage[], current: ChatMessage[]): ChatMessage[] {
  const currentById = new Map(current.flatMap((m) => (m.id ? [[m.id, m] as const] : [])));
  const ids = new Set(server.map((message) => message.id));
  // Los que ya estaban en pantalla mantienen su clave: así no se vuelven a montar.
  const fromServer = server.map((message) => {
    const existing = currentById.get(message.id ?? '');
    return existing ? { ...message, key: existing.key, fresh: existing.fresh } : message;
  });
  // Un envío cuya respuesta se perdió pero que el servidor sí guardó (mismo autor y texto, a la hora
  // del intento o después) ya no está pendiente ni fallido.
  const savedByServer = (local: ChatMessage) =>
    server.some(
      (message) =>
        message.authorId === local.authorId &&
        message.text === local.text &&
        new Date(message.sentAt).getTime() >= new Date(local.sentAt).getTime(),
    );
  const local = current.filter(
    (message) => message.status !== 'sent' && !ids.has(message.id) && !savedByServer(message),
  );
  // Los llegados por el canal un instante antes de la recarga y que ésta aún no trae se conservan.
  const extra = current.filter(
    (message) => message.status === 'sent' && message.id && !ids.has(message.id),
  );
  // Los que aún no se han guardado van siempre al final, en el orden en que se escribieron.
  const saved = [...fromServer, ...extra].sort(
    (a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime(),
  );
  return [...saved, ...local];
}

// Añade un mensaje si su id no está ya (el canal y la recarga pueden traer el mismo).
export function appendUnique(messages: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  if (incoming.id && messages.some((message) => message.id === incoming.id)) return messages;
  return [...messages, incoming];
}

// Estados en los que la reserva sigue viva: se prefieren a las terminadas al elegir cuál enseñar.
const LIVE_STATUSES: ReservationStatus[] = ['pending', 'accepted', 'paid', 'in_progress'];

// La reserva que enseña la tarjeta de la conversación: la más reciente de este objeto entre las
// dos personas, mejor si sigue viva. La API de la conversación no la devuelve (hueco de contrato),
// así que se busca en «Mis solicitudes».
export function pickReservation(
  reservations: Reservation[],
  itemId: string,
  myId: string,
  otherId: string,
): Reservation | null {
  const candidates = reservations.filter(
    (reservation) =>
      reservation.item.id === itemId &&
      [reservation.renter.id, reservation.owner.id].includes(myId) &&
      [reservation.renter.id, reservation.owner.id].includes(otherId),
  );
  const rank = (reservation: Reservation) => (LIVE_STATUSES.includes(reservation.status) ? 1 : 0);
  candidates.sort(
    (a, b) =>
      rank(b) - rank(a) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  return candidates[0] ?? null;
}

const shortFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function localDate(date: string): Date {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

// «8–10 dic. 2026», «30 nov.–2 dic. 2026» o «8 dic. 2026».
export function formatReservationRange(startDate: string, endDate: string): string {
  const start = shortFormatter.formatToParts(localDate(startDate));
  const end = shortFormatter.formatToParts(localDate(endDate));
  const part = (parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  const month = (parts: Intl.DateTimeFormatPart[]) => part(parts, 'month').replace(/\.$/, '');
  const startText = `${part(start, 'day')} ${month(start)}.`;
  const endText = `${part(end, 'day')} ${month(end)}.`;
  const year = part(end, 'year');
  if (startDate.slice(0, 10) === endDate.slice(0, 10)) return `${endText} ${year}`;
  if (month(start) === month(end) && part(start, 'year') === year) {
    return `${part(start, 'day')}–${endText} ${year}`;
  }
  return `${startText} ${part(start, 'year')}–${endText} ${year}`;
}

// Alquiler más entrega: lo mismo que el «Total» de «Mis solicitudes».
export function formatReservationAmount(reservation: Reservation): string {
  const fee = reservation.delivery?.fee ? Number(reservation.delivery.fee) : 0;
  return formatPrice(Number(reservation.totalPrice) + fee);
}
