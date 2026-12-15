// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 11/11/2026
import { Router } from 'express';
import { registerRider } from '../controllers/riderController.js';
import { authRateLimiters } from '../middlewares/authRateLimit.js';

export const riderRoutes = Router();

// Pública: quien quiere ser rider todavía no tiene cuenta (US-10.03). Con el límite de altas del
// registro (bug #744). Generado con asistencia de IA – revisado por Alex, 14/12/2026
riderRoutes.post('/riders', authRateLimiters.signup, registerRider);
