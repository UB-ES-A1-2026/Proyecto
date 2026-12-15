// Generado con asistencia de IA (Claude) – pendiente de revisar por Max
import { apiRequest } from './apiClient';

// Mensajes de US-06.01 (#69) con la API de #487 (Francesc): abrir una conversación, verla y
// enviar mensajes. El contrato está en docs/modelo-datos.md.

// Un mensaje puede tener como máximo 1000 caracteres (sin contar los espacios de los extremos).
export const MESSAGE_MAX_LENGTH = 1000;

// Si el servidor no responde en este tiempo, el envío se da por fallido (y se puede reintentar).
export const SEND_TIMEOUT_MS = 15_000;

export type ChatPerson = { id: string; username: string };

export type ConversationMessage = {
  id: string;
  text: string;
  // ISO 8601.
  sentAt: string;
  author: ChatPerson;
};

export type Conversation = {
  id: string;
  item: { id: string; title: string };
  otherUser: ChatPerson;
  // Del más antiguo al más reciente.
  messages: ConversationMessage[];
};

// Una fila de «Mensajes» (US-06.02, #526 · API #488): la conversación con el último mensaje.
export type ConversationSummary = {
  id: string;
  item: { id: string; title: string };
  // photo: URL de su foto de perfil, o null (bug #619).
  otherUser: ChatPerson & { photo: string | null };
  lastMessage: { text: string; sentAt: string; author: ChatPerson };
};

// Desde la ficha de un objeto (itemId) o desde una reserva (reservationId): las dos llevan a la
// misma conversación, porque hay una por objeto y persona interesada.
export type ConversationTarget = { itemId: string } | { reservationId: string };

export function openConversation(
  token: string,
  target: ConversationTarget,
): Promise<{ id: string }> {
  return apiRequest<{ id: string }>('/conversaciones', { method: 'POST', body: target, token });
}

// Las conversaciones de quien tiene la sesión, de la del mensaje más reciente a la más antigua
// (el orden lo da la API). Las que aún no tienen mensajes no salen.
export function listConversations(token: string): Promise<ConversationSummary[]> {
  return apiRequest<ConversationSummary[]>('/conversaciones', { token });
}

export function getConversation(token: string, id: string): Promise<Conversation> {
  return apiRequest<Conversation>(`/conversaciones/${encodeURIComponent(id)}`, { token });
}

export function sendMessage(
  token: string,
  conversationId: string,
  text: string,
): Promise<ConversationMessage> {
  return apiRequest<ConversationMessage>(
    `/conversaciones/${encodeURIComponent(conversationId)}/mensajes`,
    { method: 'POST', body: { text }, token, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) },
  );
}

function isPerson(value: unknown): value is ChatPerson {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'username' in value &&
    typeof value.username === 'string'
  );
}

export function isConversationMessage(value: unknown): value is ConversationMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'text' in value &&
    typeof value.text === 'string' &&
    'sentAt' in value &&
    typeof value.sentAt === 'string' &&
    'author' in value &&
    isPerson(value.author)
  );
}

// Evento `mensaje.nuevo` del canal de tiempo real: { conversationId, message }. Devuelve null si
// no tiene esa forma.
export function parseNewMessageEvent(
  data: unknown,
): { conversationId: string; message: ConversationMessage } | null {
  if (
    typeof data === 'object' &&
    data !== null &&
    'conversationId' in data &&
    typeof data.conversationId === 'string' &&
    'message' in data &&
    isConversationMessage(data.message)
  ) {
    return { conversationId: data.conversationId, message: data.message };
  }
  return null;
}
