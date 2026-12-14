// Capa por correo del límite de intentos (bug #744), con un reloj de prueba.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { failedLoginsByEmail } from '../../src/middlewares/authRateLimit.js';

const HOUR = 60 * 60 * 1000;

// «Login» de mentira: falla salvo con la contraseña «buena».
function appWith(clock: { now: number }) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.post(
    '/login',
    failedLoginsByEmail(2, HOUR, () => clock.now),
    (req, res) => {
      res.status(req.body.password === 'buena' ? 200 : 401).end();
    },
  );
  return (email: string, password: string, ip: string) =>
    request(app)
      .post('/login')
      .set('X-Forwarded-For', ip)
      .send({ email, password });
}

describe('failedLoginsByEmail', () => {
  it('pasada la hora, las IP atacantes vuelven a poder intentarlo', async () => {
    const clock = { now: 0 };
    const login = appWith(clock);

    await login('ana@rentit.test', 'mala', '198.51.100.1');
    await login('ana@rentit.test', 'mala', '198.51.100.2');
    expect(
      (await login('ana@rentit.test', 'buena', '198.51.100.1')).status,
    ).toBe(429);

    clock.now = HOUR;
    expect(
      (await login('ana@rentit.test', 'buena', '198.51.100.1')).status,
    ).toBe(200);
  });

  it('sin correo en el cuerpo no cuenta nada', async () => {
    const login = appWith({ now: 0 });

    for (let n = 0; n < 4; n += 1) {
      expect((await login('', 'mala', '198.51.100.1')).status).toBe(401);
    }
  });

  it('con límite 0 no bloquea', async () => {
    const app = express();
    app.use(express.json());
    app.post('/login', failedLoginsByEmail(0, HOUR), (_req, res) => {
      res.status(401).end();
    });

    for (let n = 0; n < 4; n += 1) {
      const response = await request(app)
        .post('/login')
        .send({ email: 'ana@rentit.test' });
      expect(response.status).toBe(401);
    }
  });
});
