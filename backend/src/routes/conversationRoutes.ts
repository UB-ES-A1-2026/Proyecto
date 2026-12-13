// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 04/12/2026
import { Router } from 'express';
import {
  getConversation,
  listConversations,
  openConversation,
  sendMessage,
} from '../controllers/conversationController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

// Conversación entre un interesado y el propietario de un objeto (US-06.01, #487).
export const conversationRoutes = Router();

conversationRoutes.post('/conversaciones', requireAuth, openConversation);
conversationRoutes.get('/conversaciones', requireAuth, listConversations);
conversationRoutes.get('/conversaciones/:id', requireAuth, getConversation);
conversationRoutes.post(
  '/conversaciones/:id/mensajes',
  requireAuth,
  sendMessage,
);
