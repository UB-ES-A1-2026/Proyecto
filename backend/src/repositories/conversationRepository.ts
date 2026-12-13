// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 04/12/2026
// Conversaciones y mensajes entre un interesado y el propietario de un objeto (US-06.01, #487).
import { prisma } from './prisma.js';

// Lo que hace falta para abrir una conversación desde la ficha de un objeto.
export function findItemForConversation(itemId: string) {
  return prisma.item.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      ownerId: true,
      status: true,
      owner: { select: { status: true } },
    },
  });
}

// Lo que hace falta para abrir una conversación desde una reserva.
export function findReservationForConversation(reservationId: string) {
  return prisma.reservation.findUnique({
    where: { id: reservationId },
    select: {
      itemId: true,
      renterId: true,
      item: { select: { ownerId: true } },
    },
  });
}

// Devuelve la conversación del objeto con ese interesado y, si no existe, la crea. Con la clave
// única (objeto, interesado), Prisma lo hace en una sola sentencia (INSERT … ON CONFLICT), así que
// dos peticiones a la vez no crean dos conversaciones.
export function findOrCreateConversation(itemId: string, requesterId: string) {
  return prisma.conversation.upsert({
    where: { itemId_requesterId: { itemId, requesterId } },
    update: {},
    create: { itemId, requesterId },
    select: { id: true },
  });
}

const PERSON = { select: { id: true, username: true } } as const;
// Con la clave de la foto de perfil, para la lista de «Mensajes» (bug #619).
const PERSON_WITH_PHOTO = {
  select: { id: true, username: true, photoUrl: true },
} as const;
// Mismo orden en la conversación y en la lista: por la hora y, si empatan, por el id (bug #619).
const OLDEST_FIRST = [{ sentAt: 'asc' }, { id: 'asc' }] as const;
const NEWEST_FIRST = [{ sentAt: 'desc' }, { id: 'desc' }] as const;

// La conversación con su objeto, las dos personas y los mensajes, del más antiguo al más reciente.
export function findConversationById(id: string) {
  return prisma.conversation.findUnique({
    where: { id },
    select: {
      id: true,
      requester: PERSON,
      item: { select: { id: true, title: true, owner: PERSON } },
      messages: {
        orderBy: [...OLDEST_FIRST],
        select: { id: true, text: true, sentAt: true, author: PERSON },
      },
    },
  });
}

// Solo quiénes participan: para comprobar el permiso antes de enviar un mensaje.
export function findConversationParticipants(id: string) {
  return prisma.conversation.findUnique({
    where: { id },
    select: { requesterId: true, item: { select: { ownerId: true } } },
  });
}

export function insertMessage(data: {
  conversationId: string;
  authorId: string;
  text: string;
}) {
  return prisma.message.create({
    data,
    select: { id: true, text: true, sentAt: true, author: PERSON },
  });
}

// Las conversaciones en las que participa el usuario (como interesado o como propietario del
// objeto) y que tienen al menos un mensaje, cada una con su mensaje más reciente (US-06.02, #488).
export function findConversationsForUser(userId: string) {
  return prisma.conversation.findMany({
    where: {
      OR: [{ requesterId: userId }, { item: { ownerId: userId } }],
      messages: { some: {} },
    },
    select: {
      id: true,
      requester: PERSON_WITH_PHOTO,
      item: { select: { id: true, title: true, owner: PERSON_WITH_PHOTO } },
      messages: {
        orderBy: [...NEWEST_FIRST],
        take: 1,
        select: { text: true, sentAt: true, author: PERSON },
      },
    },
  });
}
