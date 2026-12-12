// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 04/12/2026
import type { RequestHandler } from 'express';
import * as conversationService from '../services/conversationService.js';

// POST /api/conversaciones con { itemId } o { reservationId } (US-06.01, #487).
// requireAuth garantiza request.auth.
export const openConversation: RequestHandler = async (request, response) => {
  const conversation = await conversationService.openConversation(
    request.auth!.userId,
    request.body,
  );

  response.status(200).json(conversation);
};

// GET /api/conversaciones: las conversaciones del usuario (US-06.02, #488).
export const listConversations: RequestHandler = async (request, response) => {
  const conversations = await conversationService.listConversations(
    request.auth!.userId,
  );

  response.status(200).json(conversations);
};

// GET /api/conversaciones/:id
export const getConversation: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const conversation = await conversationService.getConversation(
    request.auth!.userId,
    request.params.id,
  );

  response.status(200).json(conversation);
};

// POST /api/conversaciones/:id/mensajes con { text }
export const sendMessage: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const message = await conversationService.sendMessage(
    request.auth!.userId,
    request.params.id,
    request.body,
  );

  response.status(201).json(message);
};
