import { Router } from 'express';
import { login, logout, register } from '../controllers/authController.js';
import { authRateLimiters } from '../middlewares/authRateLimit.js';
import { requireAuth } from '../middlewares/requireAuth.js';

export const authRoutes = Router();

// Bug #744: límite de intentos. Generado con asistencia de IA – revisado por Alex, 14/12/2026
authRoutes.post('/auth/register', authRateLimiters.signup, register);
authRoutes.post('/auth/login', ...authRateLimiters.login, login);
authRoutes.post('/auth/logout', requireAuth, logout);
