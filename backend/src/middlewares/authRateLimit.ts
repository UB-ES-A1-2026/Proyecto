// Bug #744 (US-01.2): límite de intentos en las rutas de autenticación, con express-rate-limit. Sin
// él se podían probar contraseñas por fuerza bruta, saturar la CPU con bcrypt o llenar la BD de
// altas. Los contadores están en memoria: con una sola instancia en Render es suficiente.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { Request, RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

export const TOO_MANY_ATTEMPTS_MESSAGE =
  'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.';

const WINDOW_MS = 15 * 60 * 1000;

function loginEmail(request: Request): string {
  const body: unknown = request.body;
  const email =
    typeof body === 'object' && body !== null && 'email' in body
      ? body.email
      : undefined;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

// max = 0: sin límite (tests y e2e, ver AUTH_RATE_LIMIT_MAX en config/env.ts).
export function createAuthRateLimiters(max: number): {
  login: RequestHandler[];
  signup: RequestHandler;
} {
  const common = {
    windowMs: WINDOW_MS,
    limit: max,
    skip: () => max === 0,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: TOO_MANY_ATTEMPTS_MESSAGE },
  } as const;

  return {
    // Inicio de sesión: solo cuentan los intentos fallidos, por IP y por correo (para que repartir
    // los intentos entre muchas IP tampoco sirva contra una cuenta).
    login: [
      rateLimit({ ...common, skipSuccessfulRequests: true }),
      rateLimit({
        ...common,
        skipSuccessfulRequests: true,
        skip: (request) => max === 0 || loginEmail(request) === '',
        keyGenerator: (request) => `correo:${loginEmail(request)}`,
      }),
    ],
    // Registro y alta de rider comparten la cuenta por IP: los dos crean una cuenta.
    signup: rateLimit(common),
  };
}

export const authRateLimiters = createAuthRateLimiters(env.authRateLimitMax);
