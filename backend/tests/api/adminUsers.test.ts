// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 02/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import {
  ADMIN_ONLY_USERS_MESSAGE,
  ALREADY_BLOCKED_MESSAGE,
  BLOCK_REASON_TOO_LONG_MESSAGE,
  CANNOT_BLOCK_ADMIN_MESSAGE,
  CANNOT_BLOCK_SELF_MESSAGE,
  MISSING_BLOCK_REASON_MESSAGE,
  SEARCH_TOO_LONG_MESSAGE,
  USER_NOT_FOUND_MESSAGE,
} from '../../src/services/adminUserService.js';
import { resetDb } from '../helpers/db.js';
import {
  createTestAdmin,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// El admin busca y bloquea usuarios desde el panel (US-11.01, #486).

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

beforeEach(async () => {
  await resetDb();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

async function setup() {
  const ana = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const admin = await createTestAdmin();
  return { ana, bruno, admin, token: await loginAs(admin.email) };
}

function list(token?: string, query = '') {
  const call = request(app).get(`/api/admin/usuarios${query}`);
  if (token) call.set('Authorization', `Bearer ${token}`);
  return call;
}

function block(id: string, token?: string, body?: unknown) {
  const call = request(app).post(`/api/admin/usuarios/${id}/bloquear`);
  if (token) call.set('Authorization', `Bearer ${token}`);
  return body === undefined ? call : call.send(body as object);
}

describe('GET /api/admin/usuarios', () => {
  it('returns 401 without a session', async () => {
    expect((await list()).status).toBe(401);
  });

  it('returns 403 to a user who is not an admin', async () => {
    const { ana } = await setup();

    const response = await list(await loginAs(ana.email));

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: ADMIN_ONLY_USERS_MESSAGE });
  });

  it('lists every user with their data and whether they can be blocked', async () => {
    const { ana, admin, token } = await setup();

    const response = await list(token);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(3);
    expect(response.body).toContainEqual({
      id: ana.id,
      username: 'ana',
      email: 'ana@rentit.test',
      createdAt: ana.createdAt.toISOString(),
      status: 'active',
      canBlock: true,
    });
    const adminRow = response.body.find(
      ({ id }: { id: string }) => id === admin.id,
    );
    expect(adminRow.canBlock).toBe(false);
  });

  it('searches by username or email, ignoring case', async () => {
    const { token } = await setup();

    const byName = await list(token, '?busqueda=BRU');
    const byEmail = await list(token, '?busqueda=ana@rentit');

    expect(
      byName.body.map(({ username }: { username: string }) => username),
    ).toEqual(['bruno']);
    expect(
      byEmail.body.map(({ username }: { username: string }) => username),
    ).toEqual(['ana']);
  });

  it('returns an empty list when nothing matches', async () => {
    const { token } = await setup();

    const response = await list(token, '?busqueda=nadie');

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('rejects a search longer than 100 characters', async () => {
    const { token } = await setup();

    const response = await list(token, `?busqueda=${'a'.repeat(101)}`);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: SEARCH_TOO_LONG_MESSAGE,
      field: 'busqueda',
    });
  });
});

describe('POST /api/admin/usuarios/:id/bloquear', () => {
  it('returns 401 without a session', async () => {
    const response = await block(UNKNOWN_ID, undefined, { reason: 'Spam' });

    expect(response.status).toBe(401);
  });

  it('returns 403 to a user who is not an admin, before validating anything', async () => {
    const { ana, bruno } = await setup();

    const response = await block(bruno.id, await loginAs(ana.email), {});

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: ADMIN_ONLY_USERS_MESSAGE });
  });

  it('blocks the user, saves the reason and closes all their sessions', async () => {
    const { ana, admin, token } = await setup();
    const anaToken = await loginAs(ana.email);

    const response = await block(ana.id, token, { reason: '  Estafas  ' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: ana.id,
      status: 'blocked',
      canBlock: false,
    });
    const saved = await prisma.userBlock.findUniqueOrThrow({
      where: { userId: ana.id },
    });
    expect(saved).toMatchObject({ adminId: admin.id, reason: 'Estafas' });
    // Su sesión abierta deja de valer y ya no puede volver a entrar.
    const myReservations = await request(app)
      .get('/api/usuarios/me/reservas')
      .set('Authorization', `Bearer ${anaToken}`);
    expect(myReservations.status).toBe(401);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: ana.email, password: TEST_PASSWORD });
    expect(login.status).toBe(403);
  });

  it('rejects a missing or blank reason without blocking', async () => {
    const { ana, token } = await setup();

    for (const body of [{}, { reason: '   ' }, { reason: 42 }]) {
      const response = await block(ana.id, token, body);
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: MISSING_BLOCK_REASON_MESSAGE,
        field: 'reason',
      });
    }
    const user = await prisma.user.findUniqueOrThrow({ where: { id: ana.id } });
    expect(user.status).toBe('active');
  });

  it('rejects a reason longer than 500 characters', async () => {
    const { ana, token } = await setup();

    const response = await block(ana.id, token, { reason: 'a'.repeat(501) });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: BLOCK_REASON_TOO_LONG_MESSAGE,
      field: 'reason',
    });
  });

  it('returns 404 for an unknown or malformed id', async () => {
    const { token } = await setup();

    for (const id of [UNKNOWN_ID, 'no-es-un-id']) {
      const response = await block(id, token, { reason: 'Spam' });
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: USER_NOT_FOUND_MESSAGE });
    }
  });

  it('does not let an admin block themselves or another admin', async () => {
    const { admin, token } = await setup();
    const other = await createTestAdmin({
      username: 'admin2',
      email: 'admin2@rentit.test',
    });

    const self = await block(admin.id, token, { reason: 'Spam' });
    const otherAdmin = await block(other.id, token, { reason: 'Spam' });

    expect(self.status).toBe(403);
    expect(self.body).toEqual({ error: CANNOT_BLOCK_SELF_MESSAGE });
    expect(otherAdmin.status).toBe(403);
    expect(otherAdmin.body).toEqual({ error: CANNOT_BLOCK_ADMIN_MESSAGE });
    expect(await prisma.userBlock.count()).toBe(0);
  });

  it('returns 409 when the user is already blocked', async () => {
    const { ana, token } = await setup();
    await block(ana.id, token, { reason: 'Spam' });

    const response = await block(ana.id, token, { reason: 'Otra vez' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: ALREADY_BLOCKED_MESSAGE });
    expect(await prisma.userBlock.count()).toBe(1);
  });

  it('shows the blocked user in the list without the block button', async () => {
    const { ana, token } = await setup();
    await block(ana.id, token, { reason: 'Spam' });

    const response = await list(token, '?busqueda=ana');

    expect(response.body).toEqual([
      expect.objectContaining({
        id: ana.id,
        status: 'blocked',
        canBlock: false,
      }),
    ]);
  });
});
