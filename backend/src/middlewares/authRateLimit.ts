// Bug #744 (US-01.2): límite de intentos en las rutas de autenticación, con express-rate-limit. Sin
// él se podían probar contraseñas por fuerza bruta, saturar la CPU con bcrypt o llenar la BD de
// altas. Los contadores están en memoria: con una sola instancia en Render es suficiente.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

export const TOO_MANY_ATTEMPTS_MESSAGE =
  'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.';

const WINDOW_MS = 15 * 60 * 1000;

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
    // Inicio de sesión: solo cuentan los intentos fallidos, y por IP (la real, ver «trust proxy» en
    // app.ts). Nunca solo por correo: cualquiera podría escribir contraseñas malas con el correo de
    // otra persona y dejarla sin entrar (revisión de seguridad del PR). Un login correcto no cuenta.
    login: [rateLimit({ ...common, skipSuccessfulRequests: true })],
    // Registro y alta de rider comparten la cuenta por IP: los dos crean una cuenta.
    signup: rateLimit(common),
  };
}

export const authRateLimiters = createAuthRateLimiters(env.authRateLimitMax);
