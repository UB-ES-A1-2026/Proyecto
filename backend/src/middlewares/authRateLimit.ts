// Bug #744 (US-01.2): límite de intentos en las rutas de autenticación, con express-rate-limit. Sin
// él se podían probar contraseñas por fuerza bruta, saturar la CPU con bcrypt o llenar la BD de
// altas. Los contadores están en memoria: con una sola instancia en Render es suficiente.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

export const TOO_MANY_ATTEMPTS_MESSAGE =
  'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

export interface AuthRateLimits {
  perIp: number;
  perIpAndEmail: number;
  perEmail: number;
}

function loginEmail(request: Request): string {
  const body: unknown = request.body;
  const email =
    typeof body === 'object' && body !== null && 'email' in body
      ? body.email
      : undefined;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

// La IP real (ver «trust proxy» en app.ts); las IPv6, por subred /56, como hace la librería.
function clientIp(request: Request): string {
  return ipKeyGenerator(request.ip ?? '');
}

// Inicio de sesión, en tres capas. En todas solo cuentan los intentos FALLIDOS
// (skipSuccessfulRequests): quien acierta la contraseña nunca suma.
// 1. Por IP, con todas las cuentas (20 cada 15 min): frena a quien prueba muchas cuentas desde una IP.
// 2. Por IP y correo (5 cada 15 min): frena pronto a quien ataca una cuenta desde su IP, sin afectar
//    a la persona dueña, que entra desde otra IP.
// 3. Por correo, desde todas las IP (50 cada hora): el freno contra la fuerza bruta repartida entre
//    muchas IP. Compromiso aceptado a propósito: alguien con muchas IP puede dejar esa cuenta sin
//    entrar durante lo que quede de la hora. Por eso el umbral es alto (nadie falla 50 veces) y la
//    ventana acotada; sin esta capa, la contraseña se podría adivinar sin freno con IP distintas.
// Registro y alta de rider: todas las altas por IP (capa 1), con un contador compartido.
// Un 0 quita esa capa; perIp = 0 las quita todas (tests y e2e, ver AUTH_RATE_LIMIT_MAX).
export function createAuthRateLimiters(limits: AuthRateLimits): {
  login: RequestHandler[];
  signup: RequestHandler;
} {
  const disabled = limits.perIp === 0;
  const common = {
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: TOO_MANY_ATTEMPTS_MESSAGE },
  } as const;
  const failedLogins = { ...common, skipSuccessfulRequests: true } as const;

  return {
    login: [
      rateLimit({
        ...failedLogins,
        windowMs: FIFTEEN_MINUTES_MS,
        limit: limits.perIp,
        skip: () => disabled,
      }),
      rateLimit({
        ...failedLogins,
        windowMs: FIFTEEN_MINUTES_MS,
        limit: limits.perIpAndEmail,
        skip: (request) =>
          disabled || limits.perIpAndEmail === 0 || loginEmail(request) === '',
        keyGenerator: (request) =>
          `ip-correo:${clientIp(request)}:${loginEmail(request)}`,
      }),
      rateLimit({
        ...failedLogins,
        windowMs: ONE_HOUR_MS,
        limit: limits.perEmail,
        skip: (request) =>
          disabled || limits.perEmail === 0 || loginEmail(request) === '',
        keyGenerator: (request) => `correo:${loginEmail(request)}`,
      }),
    ],
    signup: rateLimit({
      ...common,
      windowMs: FIFTEEN_MINUTES_MS,
      limit: limits.perIp,
      skip: () => disabled,
    }),
  };
}

export const authRateLimiters = createAuthRateLimiters(env.authRateLimits);
