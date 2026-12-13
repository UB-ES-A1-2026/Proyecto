import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { resetDb } from '../helpers/db.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Si falla la comprobación o el aviso de la cancelación automática de US-05.05 (#480), la lectura
// sigue: es de mejor esfuerzo.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026

vi.mock(
  '../../src/repositories/deliveryChoiceRepository.js',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../src/repositories/deliveryChoiceRepository.js')
      >();
    return {
      ...actual,
      findUnchosenOffers: vi.fn(actual.findUnchosenOffers),
    };
  },
);

const { findUnchosenOffers } =
  await import('../../src/repositories/deliveryChoiceRepository.js');

beforeEach(async () => {
  await resetDb();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

async function tokenOfNewUser(): Promise<string> {
  await createTestUser();
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email: 'ana@rentit.test', password: TEST_PASSWORD });
  return response.body.token as string;
}

describe('cancelación automática de la otra entrega: fallos', () => {
  it('si falla buscar las ofertas sin elegir, la campana y «Mis solicitudes» funcionan', async () => {
    const token = await tokenOfNewUser();
    vi.mocked(findUnchosenOffers).mockRejectedValue(new Error('BD caída'));

    const bell = await request(app)
      .get('/api/notificaciones')
      .set('Authorization', `Bearer ${token}`);
    const mine = await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${token}`);

    expect(bell.status).toBe(200);
    expect(mine.status).toBe(200);
    expect(console.error).toHaveBeenCalledWith(
      'No se han podido comprobar las entregas sin elegir:',
      'BD caída',
    );
  });
});
