function requireEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Falta la variable de entorno ${name}`);
  }

  return value;
}

function parseDatabaseUrl(name: string): string {
  const value = requireEnv(name);

  try {
    const url = new URL(value);
    if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
      throw new Error();
    }
  } catch {
    throw new Error(
      `La variable de entorno ${name} debe ser una URL de PostgreSQL`,
    );
  }

  return value;
}

function parsePort(): number {
  const value = requireEnv('PORT');
  const port = Number(value);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      'La variable de entorno PORT debe ser un número entre 1 y 65535',
    );
  }

  return port;
}

function parseCorsOrigins(): string[] {
  const value = process.env.CORS_ORIGINS;

  if (value === undefined) {
    throw new Error('Falta la variable de entorno CORS_ORIGINS');
  }

  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => {
      let parsedOrigin: URL;

      try {
        parsedOrigin = new URL(origin);
      } catch {
        throw new Error(
          'La variable CORS_ORIGINS debe contener orígenes HTTP o HTTPS válidos',
        );
      }

      if (
        (parsedOrigin.protocol !== 'http:' &&
          parsedOrigin.protocol !== 'https:') ||
        parsedOrigin.origin !== origin ||
        origin.includes('*')
      ) {
        throw new Error(
          'La variable CORS_ORIGINS debe contener solo orígenes HTTP o HTTPS',
        );
      }

      return origin;
    });
}

// URLs de preview de Vercel (ADR 0001, «CORS para la URL de producción y las previews de Vercel», #96).
// Opcional: sin ella no se acepta ninguna preview. Tiene que estar anclada (^https://…$) y no puede
// aceptar cualquier *.vercel.app, porque cualquiera puede desplegar en ese dominio.
export function parseCorsPreviewPattern(
  value: string | undefined,
): RegExp | null {
  const pattern = value?.trim();

  if (!pattern) {
    return null;
  }

  if (!pattern.startsWith('^https://') || !pattern.endsWith('$')) {
    throw new Error(
      'La variable CORS_PREVIEW_PATTERN debe empezar por ^https:// y acabar en $',
    );
  }

  let regex: RegExp;
  try {
    regex = new RegExp(pattern);
  } catch {
    throw new Error(
      'La variable CORS_PREVIEW_PATTERN no es una expresión regular válida',
    );
  }

  if (
    regex.test('https://otro-proyecto.vercel.app') ||
    regex.test('https://ejemplo.com')
  ) {
    throw new Error(
      'La variable CORS_PREVIEW_PATTERN es demasiado amplia: debe incluir el nombre del proyecto y del equipo',
    );
  }

  return regex;
}

export interface S3Config {
  endpoint: string | undefined;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

// Almacenamiento de las fotos (ADR 0002, #106): cualquier proveedor con API de S3 (Supabase Storage
// en producción). Opcional: sin S3_BUCKET el backend arranca igual y las rutas de fotos responden 503.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 31/10/2026
export function parseS3Config(
  variables: NodeJS.ProcessEnv = process.env,
): S3Config | null {
  const bucket = variables.S3_BUCKET?.trim();

  if (!bucket) {
    return null;
  }

  const read = (name: string): string => {
    const value = variables[name]?.trim();
    if (!value) {
      throw new Error(
        `Falta la variable de entorno ${name} (necesaria porque S3_BUCKET está definida)`,
      );
    }
    return value;
  };

  const endpoint = variables.S3_ENDPOINT?.trim() || undefined;
  if (endpoint) {
    try {
      const url = new URL(endpoint);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error();
      }
    } catch {
      throw new Error('La variable S3_ENDPOINT debe ser una URL HTTP o HTTPS');
    }
  }

  return {
    endpoint,
    region: read('S3_REGION'),
    bucket,
    accessKeyId: read('S3_ACCESS_KEY_ID'),
    secretAccessKey: read('S3_SECRET_ACCESS_KEY'),
    forcePathStyle: variables.S3_FORCE_PATH_STYLE?.trim() === 'true',
  };
}

function parseBcryptRounds(): number {
  const value = process.env.BCRYPT_ROUNDS?.trim() || '10';
  const rounds = Number(value);

  if (!Number.isInteger(rounds) || rounds < 4 || rounds > 31) {
    throw new Error(
      'La variable de entorno BCRYPT_ROUNDS debe ser un número entre 4 y 31',
    );
  }

  return rounds;
}

// Clave secreta de Stripe (US-07.01, T10 #285). Opcional: sin ella se usa la pasarela simulada
// (local, tests, CI y seed de demo). Solo se aceptan claves de prueba (sk_test_…).
export function parseStripeSecretKey(
  value: string | undefined,
): string | undefined {
  const key = value?.trim();

  if (!key) {
    return undefined;
  }

  if (!key.startsWith('sk_test_')) {
    throw new Error(
      'La variable STRIPE_SECRET_KEY debe ser una clave de prueba (sk_test_…)',
    );
  }

  return key;
}

// Clave de Resend (US-06.04, #472). Opcional: sin ella los correos no se envían, solo se registran
// en el log (local, tests y CI). Las claves de Resend empiezan por «re_».
export function parseResendApiKey(
  value: string | undefined,
): string | undefined {
  const key = value?.trim();

  if (!key) {
    return undefined;
  }

  if (!key.startsWith('re_')) {
    throw new Error('La variable RESEND_API_KEY debe empezar por re_');
  }

  return key;
}

export const DEFAULT_MAIL_FROM = 'Rentit <onboarding@resend.dev>';

// Remitente de los correos. Con el dominio sin verificar, Resend solo deja usar onboarding@resend.dev.
export function parseMailFrom(value: string | undefined): string {
  return value?.trim() || DEFAULT_MAIL_FROM;
}

export const DEFAULT_APP_URL = 'http://localhost:5173';

// Dirección del frontend para los enlaces de los correos: origen HTTP o HTTPS, sin «/» final.
export function parseAppUrl(value: string | undefined): string {
  const raw = value?.trim();

  if (!raw) {
    return DEFAULT_APP_URL;
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('La variable APP_URL debe ser una URL HTTP o HTTPS');
  }

  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('La variable APP_URL debe ser solo un origen HTTP o HTTPS');
  }

  return url.origin;
}

// Límite de intentos del inicio de sesión, el registro y el alta de rider (bug #744), en capas (ver
// middlewares/authRateLimit.ts). Números enteros; 0 quita esa capa, y AUTH_RATE_LIMIT_MAX = 0 las
// quita todas: solo para los tests y los e2e, que inician sesión muchas veces desde la misma IP.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Muchas personas comparten IP (la clase entera sale por la misma en la universidad): los de por IP son
// altos y solo frenan a quien prueba muchas cuentas o hace muchas altas; las cuentas las protegen las
// otras capas.
export const DEFAULT_AUTH_RATE_LIMIT_MAX = 100; // por IP, cada 15 min
export const DEFAULT_AUTH_SIGNUP_RATE_LIMIT_MAX = 100; // altas por IP, cada 15 min
export const DEFAULT_AUTH_RATE_LIMIT_IP_EMAIL_MAX = 5; // por IP y correo, cada 15 min
export const DEFAULT_AUTH_RATE_LIMIT_EMAIL_MAX = 50; // por correo, cada hora

export function parseRateLimit(
  name: string,
  value: string | undefined,
  defaultValue: number,
): number {
  const raw = value?.trim();

  if (!raw) {
    return defaultValue;
  }

  const max = Number(raw);
  if (!Number.isInteger(max) || max < 0) {
    throw new Error(`La variable ${name} debe ser un número entero, 0 o más`);
  }

  return max;
}

export const env = Object.freeze({
  port: parsePort(),
  databaseUrl: parseDatabaseUrl('DATABASE_URL'),
  directUrl: parseDatabaseUrl('DIRECT_URL'),
  corsOrigins: parseCorsOrigins(),
  corsPreviewPattern: parseCorsPreviewPattern(process.env.CORS_PREVIEW_PATTERN),
  bcryptRounds: parseBcryptRounds(),
  s3: parseS3Config(),
  isProduction: process.env.NODE_ENV === 'production',
  stripeSecretKey: parseStripeSecretKey(process.env.STRIPE_SECRET_KEY),
  resendApiKey: parseResendApiKey(process.env.RESEND_API_KEY),
  mailFrom: parseMailFrom(process.env.MAIL_FROM),
  appUrl: parseAppUrl(process.env.APP_URL),
  authRateLimits: {
    perIp: parseRateLimit(
      'AUTH_RATE_LIMIT_MAX',
      process.env.AUTH_RATE_LIMIT_MAX,
      DEFAULT_AUTH_RATE_LIMIT_MAX,
    ),
    signup: parseRateLimit(
      'AUTH_SIGNUP_RATE_LIMIT_MAX',
      process.env.AUTH_SIGNUP_RATE_LIMIT_MAX,
      DEFAULT_AUTH_SIGNUP_RATE_LIMIT_MAX,
    ),
    perIpAndEmail: parseRateLimit(
      'AUTH_RATE_LIMIT_IP_EMAIL_MAX',
      process.env.AUTH_RATE_LIMIT_IP_EMAIL_MAX,
      DEFAULT_AUTH_RATE_LIMIT_IP_EMAIL_MAX,
    ),
    perEmail: parseRateLimit(
      'AUTH_RATE_LIMIT_EMAIL_MAX',
      process.env.AUTH_RATE_LIMIT_EMAIL_MAX,
      DEFAULT_AUTH_RATE_LIMIT_EMAIL_MAX,
    ),
  },
});
