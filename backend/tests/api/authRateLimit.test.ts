// Bug #744 (US-01.2): límite de intentos en el inicio de sesión, el registro y el alta de rider.
// Cada test carga la app de nuevo con límites pequeños para cada capa (en el resto de tests,
// AUTH_RATE_LIMIT_MAX vale 0, sin límite). Las peticiones de supertest llevan X-Forwarded-For para simular IPs distintas detrás del
// proxy de Render (trust proxy = 1).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDb } from '../helpers/db.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

const TOO_MANY_ATTEMPTS = {
  error: 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.',
};

// Por IP, por IP y correo, por correo y altas por IP. Las capas que no prueba un test van altas (50).
async function appWithLimit(
  perIp: string,
  perIpAndEmail = '50',
  perEmail = '50',
  signup = '50',
): Promise<Express> {
  vi.resetModules();
  vi.stubEnv('AUTH_RATE_LIMIT_MAX', perIp);
  vi.stubEnv('AUTH_RATE_LIMIT_IP_EMAIL_MAX', perIpAndEmail);
  vi.stubEnv('AUTH_RATE_LIMIT_EMAIL_MAX', perEmail);
  vi.stubEnv('AUTH_SIGNUP_RATE_LIMIT_MAX', signup);
  return (await import('../../src/app.js')).app;
}

function login(
  app: Express,
  email: string,
  password: string,
  ip = '203.0.113.1',
) {
  return request(app)
    .post('/api/auth/login')
    .set('X-Forwarded-For', ip)
    .send({ email, password });
}

function register(app: Express, n: number, ip = '203.0.113.1') {
  return request(app)
    .post('/api/auth/register')
    .set('X-Forwarded-For', ip)
    .send({
      username: `vecino${n}`,
      email: `vecino${n}@rentit.test`,
      password: TEST_PASSWORD,
    });
}

function registerRider(app: Express, n: number, ip = '203.0.113.1') {
  return request(app)
    .post('/api/riders')
    .set('X-Forwarded-For', ip)
    .send({
      username: `rider${n}`,
      email: `rider${n}@rentit.test`,
      password: TEST_PASSWORD,
      phone: '+34 612 345 678',
      zone: 'Gràcia',
      vehicle: 'bike',
      days: ['monday'],
      slots: ['morning'],
      acceptedTerms: true,
    });
}

beforeEach(async () => {
  await resetDb();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('límite de intentos de inicio de sesión (bug #744)', () => {
  // Capa 1: por IP, con todas las cuentas.
  it('después de 3 intentos fallidos desde la misma IP responde 429 en español, también con la contraseña buena', async () => {
    await createTestUser();
    const app = await appWithLimit('3');

    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect((await login(app, 'ana@rentit.test', 'otra-cosa')).status).toBe(
        401,
      );
    }

    const blocked = await login(app, 'ana@rentit.test', TEST_PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual(TOO_MANY_ATTEMPTS);
  });

  it('los inicios de sesión correctos no cuentan', async () => {
    await createTestUser();
    const app = await appWithLimit('3');

    for (let attempt = 0; attempt < 6; attempt += 1) {
      expect((await login(app, 'ana@rentit.test', TEST_PASSWORD)).status).toBe(
        200,
      );
    }
  });

  // Capa 2 (revisión de seguridad del PR): frena al atacante de una cuenta desde su IP, pero la
  // dueña entra desde la suya y la IP del atacante puede seguir con otras cuentas.
  it('por IP y correo: bloquea esa cuenta desde esa IP, no a la víctima desde otra IP ni otras cuentas', async () => {
    await createTestUser();
    await createTestUser({ username: 'bruno', email: 'bruno@rentit.test' });
    const app = await appWithLimit('20', '3');

    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect(
        (await login(app, 'ana@rentit.test', 'otra-cosa', '203.0.113.66'))
          .status,
      ).toBe(401);
    }
    const blocked = await login(
      app,
      ' ANA@rentit.test ',
      TEST_PASSWORD,
      '203.0.113.66',
    );
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual(TOO_MANY_ATTEMPTS);

    expect(
      (await login(app, 'ana@rentit.test', TEST_PASSWORD, '198.51.100.7'))
        .status,
    ).toBe(200);
    expect(
      (await login(app, 'bruno@rentit.test', TEST_PASSWORD, '203.0.113.66'))
        .status,
    ).toBe(200);
  });

  // Capa 3 (revisión de seguridad del PR): pasado el umbral del correo, solo caen las IP que ya han
  // fallado con él. La dueña, desde una IP sin fallos, entra.
  it('por correo: pasado el umbral bloquea a las IP que han fallado con ese correo, no a una IP limpia', async () => {
    await createTestUser();
    await createTestUser({ username: 'bruno', email: 'bruno@rentit.test' });
    const app = await appWithLimit('20', '5', '4');

    for (let attempt = 0; attempt < 4; attempt += 1) {
      expect(
        (
          await login(
            app,
            'ana@rentit.test',
            'otra-cosa',
            `198.51.100.${attempt}`,
          )
        ).status,
      ).toBe(401);
    }

    // Una de las IP atacantes: 429, aunque acierte.
    const attacker = await login(
      app,
      'ana@rentit.test',
      TEST_PASSWORD,
      '198.51.100.1',
    );
    expect(attacker.status).toBe(429);
    expect(attacker.body).toEqual(TOO_MANY_ATTEMPTS);

    // La IP de ana, sin fallos con su correo: entra.
    expect(
      (await login(app, 'ana@rentit.test', TEST_PASSWORD, '192.0.2.50')).status,
    ).toBe(200);

    // Una IP atacante nueva cae después de su primer fallo.
    expect(
      (await login(app, 'ana@rentit.test', 'otra-cosa', '198.51.100.77'))
        .status,
    ).toBe(401);
    expect(
      (await login(app, 'ana@rentit.test', 'otra-cosa', '198.51.100.77'))
        .status,
    ).toBe(429);

    // Los demás correos no se ven afectados, ni desde las IP atacantes.
    expect(
      (await login(app, 'bruno@rentit.test', TEST_PASSWORD, '198.51.100.1'))
        .status,
    ).toBe(200);
  });

  it('los fallos que no llegan a ninguna capa no impiden entrar', async () => {
    await createTestUser();
    const app = await appWithLimit('20', '5', '50');

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await login(app, 'ana@rentit.test', 'otra-cosa');
    }

    expect((await login(app, 'ana@rentit.test', TEST_PASSWORD)).status).toBe(
      200,
    );
  });

  // trust proxy = 1: el proxy de Render añade la IP real al final de X-Forwarded-For. Lo que el
  // cliente escriba delante no cambia la clave del límite.
  it('un X-Forwarded-For inventado con varias IP no salta el límite', async () => {
    await createTestUser();
    const app = await appWithLimit('3');

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await login(
        app,
        'ana@rentit.test',
        'otra-cosa',
        `10.0.${attempt}.1, 192.0.2.${attempt}, 203.0.113.9`,
      );
      expect(response.status).toBe(401);
    }

    const blocked = await login(
      app,
      'ana@rentit.test',
      TEST_PASSWORD,
      '10.9.9.9, 192.0.2.200, 203.0.113.9',
    );
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual(TOO_MANY_ATTEMPTS);
  });

  // En local y en los tests no hay proxy ni X-Forwarded-For: cuenta la IP de la conexión.
  it('sin proxy (sin X-Forwarded-For) también limita, por la IP de la conexión', async () => {
    await createTestUser();
    const app = await appWithLimit('3');
    const attempt = () =>
      request(app)
        .post('/api/auth/login')
        .send({ email: 'ana@rentit.test', password: 'otra-cosa' });

    for (let n = 0; n < 3; n += 1) {
      expect((await attempt()).status).toBe(401);
    }
    expect((await attempt()).status).toBe(429);
  });

  it('cada IP y cada correo llevan su cuenta: los demás pueden seguir entrando', async () => {
    await createTestUser();
    await createTestUser({ username: 'bruno', email: 'bruno@rentit.test' });
    const app = await appWithLimit('3');

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await login(app, 'ana@rentit.test', 'otra-cosa', '203.0.113.1');
    }

    const otherIp = await login(
      app,
      'bruno@rentit.test',
      TEST_PASSWORD,
      '203.0.113.2',
    );
    expect(otherIp.status).toBe(200);
  });
});

describe('límite de altas (bug #744)', () => {
  it('después de 3 registros desde la misma IP responde 429 y no crea la cuenta', async () => {
    const app = await appWithLimit('50', '50', '50', '3');

    for (let n = 0; n < 3; n += 1) {
      expect((await register(app, n)).status).toBe(201);
    }

    const blocked = await register(app, 3);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual(TOO_MANY_ATTEMPTS);
    expect((await register(app, 4, '203.0.113.2')).status).toBe(201);
  });

  it('el alta de rider cuenta con los registros de la misma IP', async () => {
    const app = await appWithLimit('50', '50', '50', '3');

    expect((await register(app, 0)).status).toBe(201);
    expect((await registerRider(app, 0)).status).toBe(201);
    expect((await registerRider(app, 1)).status).toBe(201);

    const blocked = await registerRider(app, 2);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual(TOO_MANY_ATTEMPTS);
  });
});

describe('AUTH_RATE_LIMIT_MAX = 0 (tests y e2e)', () => {
  it('no limita nada', async () => {
    await createTestUser();
    const app = await appWithLimit('0');

    for (let attempt = 0; attempt < 8; attempt += 1) {
      expect((await login(app, 'ana@rentit.test', 'otra-cosa')).status).toBe(
        401,
      );
    }
    for (let n = 0; n < 8; n += 1) {
      expect((await register(app, n)).status).toBe(201);
    }
  });
});
