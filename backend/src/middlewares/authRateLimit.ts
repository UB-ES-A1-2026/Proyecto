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
  signup: number;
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

// Capa 3: fallos por correo desde todas las IP, en una ventana fija de 1 h. Cuando un correo llega al
// umbral, el 429 es solo para las IP que ya han fallado con ese correo en la ventana (las del
// atacante): una IP que no ha fallado nunca con él (la conexión de la dueña) sigue pudiendo entrar,
// y cada IP atacante nueva cae después de su primer fallo. En memoria, como express-rate-limit: vale
// para una sola instancia (la demo) y se vacía al reiniciar.
interface EmailFailures {
  count: number;
  resetAt: number;
  ips: Set<string>;
}

const MAX_TRACKED_EMAILS = 10_000;

export function failedLoginsByEmail(
  limit: number,
  windowMs: number,
  now: () => number = Date.now,
): RequestHandler {
  const failures = new Map<string, EmailFailures>();

  function current(email: string): EmailFailures | undefined {
    const entry = failures.get(email);
    if (entry && entry.resetAt <= now()) {
      failures.delete(email);
      return undefined;
    }
    return entry;
  }

  function forgetExpired(): void {
    if (failures.size < MAX_TRACKED_EMAILS) return;
    for (const [email, entry] of failures) {
      if (entry.resetAt <= now()) failures.delete(email);
    }
  }

  return (request, response, next) => {
    const email = loginEmail(request);
    if (limit === 0 || email === '') {
      next();
      return;
    }

    const ip = clientIp(request);
    const entry = current(email);
    if (entry && entry.count >= limit && entry.ips.has(ip)) {
      response.status(429).json({ error: TOO_MANY_ATTEMPTS_MESSAGE });
      return;
    }

    // Solo cuentan los fallidos: se mira la respuesta al terminar.
    response.on('finish', () => {
      if (response.statusCode < 400) return;
      forgetExpired();
      const failed = current(email) ?? {
        count: 0,
        resetAt: now() + windowMs,
        ips: new Set<string>(),
      };
      failed.count += 1;
      failed.ips.add(ip);
      failures.set(email, failed);
    });
    next();
  };
}

// Inicio de sesión, en tres capas. En todas solo cuentan los intentos FALLIDOS: quien acierta la
// contraseña nunca suma.
// 1. Por IP, con todas las cuentas (100 cada 15 min): frena a quien prueba muchas cuentas desde una IP.
// 2. Por IP y correo (5 cada 15 min): frena pronto a quien ataca una cuenta desde su IP, sin afectar
//    a la dueña, que entra desde otra IP.
// 3. Por correo, desde todas las IP (50 cada hora, failedLoginsByEmail): el freno contra la fuerza
//    bruta repartida entre muchas IP. Pasado el umbral solo bloquea a las IP que ya han fallado con
//    ese correo, así que la dueña entra desde su conexión.
// Registro y alta de rider: todas las peticiones por IP (100 cada 15 min, AUTH_SIGNUP_RATE_LIMIT_MAX), con
// un contador compartido y aparte del de login. Un 0 quita esa capa; perIp = 0 las quita todas (tests y e2e,
// ver AUTH_RATE_LIMIT_MAX).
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
      failedLoginsByEmail(disabled ? 0 : limits.perEmail, ONE_HOUR_MS),
    ],
    signup: rateLimit({
      ...common,
      windowMs: FIFTEEN_MINUTES_MS,
      limit: limits.signup,
      skip: () => disabled || limits.signup === 0,
    }),
  };
}

export const authRateLimiters = createAuthRateLimiters(env.authRateLimits);
