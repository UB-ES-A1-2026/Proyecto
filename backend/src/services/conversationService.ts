// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 04/12/2026
// Conversación entre quien se interesa por un objeto y su propietario (US-06.01, #487). Solo
// participan esas dos personas; para cualquier otra la conversación no existe (404).
import { AppError } from '../errors/appError.js';
import {
  findConversationById,
  findConversationParticipants,
  findConversationsForUser,
  findItemForConversation,
  findOrCreateConversation,
  findReservationForConversation,
  insertMessage,
} from '../repositories/conversationRepository.js';
import { userPhotoUrl } from './photoService.js';
import { publish } from './realtimeService.js';
import { assertNotRiderAccount } from './riderService.js';

export const MISSING_TARGET_MESSAGE =
  'Indica el objeto o la reserva de la conversación.';
export const ITEM_NOT_FOUND_MESSAGE = 'No hemos encontrado este objeto.';
export const RESERVATION_NOT_FOUND_MESSAGE =
  'No hemos encontrado esta reserva.';
export const OWN_ITEM_MESSAGE = 'No puedes enviarte mensajes a ti mismo.';
export const CONVERSATION_NOT_FOUND_MESSAGE =
  'No hemos encontrado esta conversación.';
export const EMPTY_MESSAGE_MESSAGE = 'Escribe un mensaje.';
export const MESSAGE_TOO_LONG_MESSAGE =
  'El mensaje puede tener como máximo 1000 caracteres.';

export const MESSAGE_MAX_LENGTH = 1000;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Person {
  id: string;
  username: string;
}

export interface ConversationMessage {
  id: string;
  text: string;
  sentAt: Date;
  author: Person;
}

export interface ConversationDetail {
  id: string;
  item: { id: string; title: string };
  otherUser: Person;
  messages: ConversationMessage[];
}

export interface ConversationSummary {
  id: string;
  item: { id: string; title: string };
  // Con la URL firmada de su foto de perfil, o null (bug #619).
  otherUser: Person & { photo: string | null };
  lastMessage: { text: string; sentAt: Date; author: Person };
}

function readFields(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null
    ? (body as Record<string, unknown>)
    : {};
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

// Abre la conversación desde la ficha ({ itemId }) o desde una reserva ({ reservationId }) y
// devuelve su id. Si ya existe, devuelve la misma: hay una por objeto e interesado.
export async function openConversation(
  userId: string,
  body: unknown,
): Promise<{ id: string }> {
  // Los riders no usan el chat (US-10.03).
  await assertNotRiderAccount(userId);
  const { itemId, reservationId } = readFields(body);

  if (reservationId !== undefined) {
    const reservation = isUuid(reservationId)
      ? await findReservationForConversation(reservationId)
      : null;
    // Una reserva ajena no existe para quien no participa en ella.
    if (
      !reservation ||
      (reservation.renterId !== userId && reservation.item.ownerId !== userId)
    ) {
      throw new AppError(404, RESERVATION_NOT_FOUND_MESSAGE);
    }
    return findOrCreateConversation(reservation.itemId, reservation.renterId);
  }

  if (itemId !== undefined) {
    const item = isUuid(itemId) ? await findItemForConversation(itemId) : null;
    // Como en la ficha: solo los publicados y de un usuario que no está bloqueado.
    if (
      !item ||
      item.status !== 'published' ||
      item.owner.status !== 'active'
    ) {
      throw new AppError(404, ITEM_NOT_FOUND_MESSAGE);
    }
    if (item.ownerId === userId) {
      throw new AppError(403, OWN_ITEM_MESSAGE);
    }
    return findOrCreateConversation(item.id, userId);
  }

  throw new AppError(400, MISSING_TARGET_MESSAGE);
}

// La conversación, si quien la pide participa en ella. Si no, 404: no se dice si existe.
export async function getConversation(
  userId: string,
  conversationId: string,
): Promise<ConversationDetail> {
  const conversation = isUuid(conversationId)
    ? await findConversationById(conversationId)
    : null;
  const owner = conversation?.item.owner;

  if (
    !conversation ||
    !owner ||
    (conversation.requester.id !== userId && owner.id !== userId)
  ) {
    throw new AppError(404, CONVERSATION_NOT_FOUND_MESSAGE);
  }

  return {
    id: conversation.id,
    item: { id: conversation.item.id, title: conversation.item.title },
    otherUser: owner.id === userId ? conversation.requester : owner,
    messages: conversation.messages,
  };
}

// Las conversaciones del usuario para la pantalla «Mensajes» (US-06.02, #488): solo las suyas,
// de la del mensaje más reciente a la más antigua.
export async function listConversations(
  userId: string,
): Promise<ConversationSummary[]> {
  // Los riders no usan el chat (US-10.03).
  await assertNotRiderAccount(userId);
  const conversations = await findConversationsForUser(userId);

  const summaries = (
    await Promise.all(
      conversations.map(async (conversation) => {
        // La consulta solo trae conversaciones con algún mensaje; esto solo lo comprueba para el tipo.
        const [lastMessage] = conversation.messages;
        if (!lastMessage) return [];
        const owner = conversation.item.owner;
        const other = owner.id === userId ? conversation.requester : owner;
        return [
          {
            id: conversation.id,
            item: { id: conversation.item.id, title: conversation.item.title },
            otherUser: {
              id: other.id,
              username: other.username,
              photo: await userPhotoUrl(other.photoUrl),
            },
            lastMessage,
          },
        ];
      }),
    )
  ).flat();

  return summaries.sort(
    (a, b) =>
      b.lastMessage.sentAt.getTime() - a.lastMessage.sentAt.getTime() ||
      b.id.localeCompare(a.id),
  );
}

// Mensaje obligatorio: recortado, de 1 a 1000 caracteres.
export function parseMessageText(body: unknown): string {
  const { text } = readFields(body);
  const trimmed = typeof text === 'string' ? text.trim() : '';

  if (trimmed === '') {
    throw new AppError(400, EMPTY_MESSAGE_MESSAGE, 'text');
  }
  if (trimmed.length > MESSAGE_MAX_LENGTH) {
    throw new AppError(400, MESSAGE_TOO_LONG_MESSAGE, 'text');
  }
  return trimmed;
}

// Envía un mensaje y avisa a la otra persona en tiempo real (después de guardarlo).
export async function sendMessage(
  userId: string,
  conversationId: string,
  body: unknown,
): Promise<ConversationMessage> {
  // Primero el permiso: a quien no participa no se le dice nada más.
  const participants = isUuid(conversationId)
    ? await findConversationParticipants(conversationId)
    : null;
  const ownerId = participants?.item.ownerId;
  if (
    !participants ||
    (participants.requesterId !== userId && ownerId !== userId)
  ) {
    throw new AppError(404, CONVERSATION_NOT_FOUND_MESSAGE);
  }

  const text = parseMessageText(body);
  const message = await insertMessage({
    conversationId,
    authorId: userId,
    text,
  });

  const otherUserId =
    participants.requesterId === userId ? ownerId : participants.requesterId;
  if (otherUserId) {
    publish([otherUserId], 'mensaje.nuevo', { conversationId, message });
  }
  return message;
}
