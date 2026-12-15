import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import {
  createTestAdmin,
  createTestRider,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// El admin revisa las verificaciones de identidad (US-11.06, #586; Tarea #767). El bucket se
// sustituye por uno en memoria, como en identityVerification.test.ts: se prueban las reglas del
// backend, no el proveedor.
// Tarea #767: tests de la API. Generado con asistencia de IA – revisado por Alex, 14/12/2026

const bucket = vi.hoisted(() => ({
  configured: true,
  deleted: [] as string[],
  failDelete: false,
  failNotifications: false,
}));

vi.mock('../../src/repositories/photoStorage.js', async () => {
  const { AppError } = await import('../../src/errors/appError.js');
  return {
    UPLOAD_URL_SECONDS: 300,
    VIEW_URL_SECONDS: 3600,
    isStorageConfigured: () => bucket.configured,
    createUploadUrl: async (key: string) => `https://s3.test/subir/${key}`,
    createViewUrl: async (key: string) => `https://s3.test/ver/${key}`,
    findStoredPhoto: async () => ({ size: 12, contentType: 'image/png' }),
    readFirstBytes: async () =>
      Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]),
    deleteStoredPhoto: async (key: string) => {
      if (bucket.failDelete) throw new AppError(500, 'bucket caído');
      bucket.deleted.push(key);
    },
  };
});

vi.mock(
  '../../src/repositories/notificationRepository.js',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../src/repositories/notificationRepository.js')
      >();
    return {
      ...actual,
      insertNotifications: (
        ...args: Parameters<typeof actual.insertNotifications>
      ) =>
        bucket.failNotifications
          ? Promise.reject(new Error('BD caída'))
          : actual.insertNotifications(...args),
    };
  },
);

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const ADMIN_ONLY = {
  error: 'Solo un admin puede revisar las verificaciones de identidad.',
};
const NOT_FOUND = { error: 'No hemos encontrado esta petición.' };
const ALREADY_RESOLVED = { error: 'Esta petición ya está resuelta.' };
const MISSING_REASON = {
  error: 'Explica el motivo del rechazo.',
  field: 'reason',
};
const REASON_TOO_LONG = {
  error: 'El motivo puede tener como máximo 500 caracteres.',
  field: 'reason',
};
const SEED_KEY = 'verificaciones/demo/documento-ejemplo.jpg';
const UUID = '0b8a4b1e-6a53-4c8f-9d7e-3f1c2a4b5d6e';

beforeEach(async () => {
  await resetDb();
  bucket.configured = true;
  bucket.deleted.length = 0;
  bucket.failDelete = false;
  bucket.failNotifications = false;
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

async function setup() {
  const admin = await createTestAdmin();
  const adminToken = await loginAs('admin@rentit.test');
  return { admin, adminToken };
}

// Una pendiente con su propia clave (la forma que crea US-01.5), sin pasar por la API.
async function createPending(
  username: string,
  overrides: Partial<{ createdAt: Date; documentKey: string }> = {},
) {
  const user = await createTestUser({
    username,
    email: `${username}@rentit.test`,
  });
  const documentKey =
    overrides.documentKey ?? `verificaciones/${user.id}/${UUID}.png`;
  const verification = await prisma.identityVerification.create({
    data: {
      userId: user.id,
      documentKey,
      ...(overrides.createdAt && { createdAt: overrides.createdAt }),
    },
  });
  return { user, verification, documentKey };
}

const call = {
  list: (token?: string) =>
    withToken(request(app).get('/api/admin/verificaciones'), token),
  detail: (id: string, token?: string) =>
    withToken(request(app).get(`/api/admin/verificaciones/${id}`), token),
  approve: (id: string, token?: string) =>
    withToken(
      request(app).post(`/api/admin/verificaciones/${id}/aprobar`),
      token,
    ),
  reject: (id: string, body: unknown, token?: string) =>
    withToken(
      request(app).post(`/api/admin/verificaciones/${id}/rechazar`),
      token,
    ).send(body as object),
};

function withToken(test: request.Test, token?: string) {
  return token ? test.set('Authorization', `Bearer ${token}`) : test;
}

function notificationsOf(userId: string) {
  return prisma.notification.findMany({ where: { userId } });
}

describe('permisos (los cuatro endpoints)', () => {
  const endpoints: [string, (id: string, token?: string) => request.Test][] = [
    ['GET lista', (_id, token) => call.list(token)],
    ['GET detalle', (id, token) => call.detail(id, token)],
    ['POST aprobar', (id, token) => call.approve(id, token)],
    ['POST rechazar', (id, token) => call.reject(id, { reason: 'x' }, token)],
  ];

  it.each(endpoints)('%s sin sesión responde 401', async (_name, send) => {
    expect((await send(UNKNOWN_ID)).status).toBe(401);
  });

  it.each(endpoints)(
    '%s responde 403 a un usuario, un rider y un admin bloqueado, aunque el id sea inválido',
    async (_name, send) => {
      await createTestUser({ username: 'ana', email: 'ana@rentit.test' });
      await createTestRider('approved', {
        username: 'rita',
        email: 'rita@rentit.test',
      });
      const blocked = await createTestAdmin({
        username: 'bloq',
        email: 'bloq@rentit.test',
      });
      const tokens = [
        await loginAs('ana@rentit.test'),
        await loginAs('rita@rentit.test'),
        await loginAs('bloq@rentit.test'),
      ];
      await prisma.user.update({
        where: { id: blocked.id },
        data: { status: 'blocked' },
      });

      for (const token of tokens.slice(0, 2)) {
        const response = await send('xyz', token);
        expect(response.status).toBe(403);
        expect(response.body).toEqual(ADMIN_ONLY);
      }
      // Un admin bloqueado ya no pasa ni la sesión (401), y si pasara, assertAdmin da 403.
      expect([401, 403]).toContain((await send('xyz', tokens[2])).status);
    },
  );
});

describe('GET /api/admin/verificaciones', () => {
  it('lista solo las pendientes, la más antigua primero', async () => {
    const { adminToken, admin } = await setup();
    const newest = await createPending('nueva', {
      createdAt: new Date('2026-12-03T10:00:00Z'),
    });
    const oldest = await createPending('antigua', {
      createdAt: new Date('2026-12-01T10:00:00Z'),
    });
    const done = await createPending('resuelta', {
      createdAt: new Date('2026-12-02T10:00:00Z'),
    });
    await prisma.identityVerification.update({
      where: { id: done.verification.id },
      data: {
        status: 'approved',
        documentKey: null,
        reviewedAt: new Date(),
        reviewedById: admin.id,
      },
    });

    const response = await call.list(adminToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      verifications: [
        {
          id: oldest.verification.id,
          user: { id: oldest.user.id, username: 'antigua' },
          createdAt: '2026-12-01T10:00:00.000Z',
        },
        {
          id: newest.verification.id,
          user: { id: newest.user.id, username: 'nueva' },
          createdAt: '2026-12-03T10:00:00.000Z',
        },
      ],
    });
    // Nunca la clave ni la URL del documento en la lista.
    expect(JSON.stringify(response.body)).not.toMatch(
      /verificaciones\/|s3\.test/,
    );
  });

  it('sin pendientes devuelve una lista vacía', async () => {
    const { adminToken } = await setup();

    const response = await call.list(adminToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ verifications: [] });
  });
});

describe('GET /api/admin/verificaciones/:id', () => {
  it('da la URL firmada del documento de una pendiente', async () => {
    const { adminToken } = await setup();
    const { user, verification, documentKey } = await createPending('irene');

    const response = await call.detail(verification.id, adminToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: verification.id,
      user: { id: user.id, username: 'irene' },
      createdAt: verification.createdAt.toISOString(),
      status: 'pending',
      photo: `https://s3.test/ver/${documentKey}`,
      reviewedAt: null,
      rejectionReason: null,
    });
  });

  // Tarea #767: el documento es un DNI; ni el navegador ni un proxy deben guardar la URL firmada.
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('el detalle no se guarda en caché (lleva una URL firmada de un DNI)', async () => {
    const { adminToken } = await setup();
    const { verification } = await createPending('irene');

    const response = await call.detail(verification.id, adminToken);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['pragma']).toBe('no-cache');
  });

  it('photo es null si no hay almacenamiento configurado', async () => {
    const { adminToken } = await setup();
    const { verification } = await createPending('irene');
    bucket.configured = false;

    const response = await call.detail(verification.id, adminToken);

    expect(response.status).toBe(200);
    expect(response.body.photo).toBeNull();
  });

  it('photo es null en una resuelta, con su motivo y su fecha', async () => {
    const { adminToken, admin } = await setup();
    const { verification } = await createPending('irene');
    const reviewedAt = new Date('2026-12-05T09:00:00Z');
    await prisma.identityVerification.update({
      where: { id: verification.id },
      data: {
        status: 'rejected',
        documentKey: null,
        reviewedAt,
        reviewedById: admin.id,
        rejectionReason: 'Foto borrosa.',
      },
    });

    const response = await call.detail(verification.id, adminToken);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'rejected',
      photo: null,
      reviewedAt: reviewedAt.toISOString(),
      rejectionReason: 'Foto borrosa.',
    });
  });

  it.each([UNKNOWN_ID, 'xyz'])('responde 404 con el id %s', async (id) => {
    const { adminToken } = await setup();

    const response = await call.detail(id, adminToken);

    expect(response.status).toBe(404);
    expect(response.body).toEqual(NOT_FOUND);
  });
});

describe('POST /api/admin/verificaciones/:id/aprobar', () => {
  it('la aprueba: fila resuelta sin clave, usuario verificado, foto borrada y aviso', async () => {
    const { adminToken, admin } = await setup();
    const { user, verification, documentKey } = await createPending('irene');

    const response = await call.approve(verification.id, adminToken);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: verification.id,
      status: 'approved',
      photo: null,
      rejectionReason: null,
    });
    expect(response.body.reviewedAt).toEqual(expect.any(String));

    const row = await prisma.identityVerification.findUniqueOrThrow({
      where: { id: verification.id },
    });
    expect(row).toMatchObject({
      status: 'approved',
      documentKey: null,
      reviewedById: admin.id,
    });
    expect(row.reviewedAt).toBeInstanceOf(Date);
    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(updated.verified).toBe(true);
    expect(bucket.deleted).toEqual([documentKey]);

    expect(await notificationsOf(user.id)).toEqual([
      expect.objectContaining({
        type: 'verification_approved',
        message: 'Tu identidad está verificada',
      }),
    ]);
  });

  it('no borra la foto de ejemplo del seed', async () => {
    const { adminToken } = await setup();
    const { verification } = await createPending('irene', {
      documentKey: SEED_KEY,
    });

    const response = await call.approve(verification.id, adminToken);

    expect(response.status).toBe(200);
    expect(bucket.deleted).toEqual([]);
  });

  it('no borra una clave de otro usuario ni de otra carpeta', async () => {
    const { adminToken } = await setup();
    const { verification } = await createPending('irene', {
      documentKey: `verificaciones/${UNKNOWN_ID}/${UUID}.png`,
    });

    expect((await call.approve(verification.id, adminToken)).status).toBe(200);
    expect(bucket.deleted).toEqual([]);
  });

  it('sigue dando 200 si falla el borrado de la foto', async () => {
    const { adminToken } = await setup();
    const { user, verification } = await createPending('irene');
    bucket.failDelete = true;

    const response = await call.approve(verification.id, adminToken);

    expect(response.status).toBe(200);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
        .verified,
    ).toBe(true);
  });

  it('sigue dando 200 si falla el aviso', async () => {
    const { adminToken } = await setup();
    const { user, verification } = await createPending('irene');
    bucket.failNotifications = true;

    const response = await call.approve(verification.id, adminToken);

    expect(response.status).toBe(200);
    expect(await notificationsOf(user.id)).toEqual([]);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
        .verified,
    ).toBe(true);
  });

  it.each([UNKNOWN_ID, 'xyz'])('responde 404 con el id %s', async (id) => {
    const { adminToken } = await setup();

    const response = await call.approve(id, adminToken);

    expect(response.status).toBe(404);
    expect(response.body).toEqual(NOT_FOUND);
  });
});

describe('POST /api/admin/verificaciones/:id/rechazar', () => {
  it.each([
    ['sin motivo', {}],
    ['con motivo en blanco', { reason: '   ' }],
    ['con un número', { reason: 42 }],
  ])('responde 400 %s', async (_name, body) => {
    const { adminToken } = await setup();
    const { verification } = await createPending('irene');

    const response = await call.reject(verification.id, body, adminToken);

    expect(response.status).toBe(400);
    expect(response.body).toEqual(MISSING_REASON);
    const row = await prisma.identityVerification.findUniqueOrThrow({
      where: { id: verification.id },
    });
    expect(row.status).toBe('pending');
  });

  it('responde 400 con un motivo de 501 caracteres', async () => {
    const { adminToken } = await setup();
    const { verification } = await createPending('irene');

    const response = await call.reject(
      verification.id,
      { reason: 'a'.repeat(501) },
      adminToken,
    );

    expect(response.status).toBe(400);
    expect(response.body).toEqual(REASON_TOO_LONG);
  });

  it('la rechaza: motivo recortado, sin verificar, foto borrada y aviso con el motivo', async () => {
    const { adminToken, admin } = await setup();
    const { user, verification, documentKey } = await createPending('irene');

    const response = await call.reject(
      verification.id,
      { reason: '  La foto está borrosa.  ' },
      adminToken,
    );

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'rejected',
      photo: null,
      rejectionReason: 'La foto está borrosa.',
    });
    const row = await prisma.identityVerification.findUniqueOrThrow({
      where: { id: verification.id },
    });
    expect(row).toMatchObject({
      status: 'rejected',
      documentKey: null,
      reviewedById: admin.id,
      rejectionReason: 'La foto está borrosa.',
    });
    expect(row.reviewedAt).toBeInstanceOf(Date);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
        .verified,
    ).toBe(false);
    expect(bucket.deleted).toEqual([documentKey]);
    expect(await notificationsOf(user.id)).toEqual([
      expect.objectContaining({
        type: 'verification_rejected',
        message:
          'No hemos podido verificar tu identidad: La foto está borrosa.',
      }),
    ]);
  });

  it('un motivo de 500 caracteres se guarda entero y el aviso se recorta a 300 con «…»', async () => {
    const { adminToken } = await setup();
    const { user, verification } = await createPending('irene');
    const reason = 'b'.repeat(500);

    const response = await call.reject(verification.id, { reason }, adminToken);

    expect(response.status).toBe(200);
    expect(response.body.rejectionReason).toBe(reason);
    const [notice] = await notificationsOf(user.id);
    expect(Array.from(notice.message).length).toBeLessThanOrEqual(300);
    expect(notice.message.endsWith('…')).toBe(true);
    expect(
      notice.message.startsWith('No hemos podido verificar tu identidad: '),
    ).toBe(true);
  });

  it('con 404 o 409 no avisa a nadie', async () => {
    const { adminToken } = await setup();
    const { user, verification } = await createPending('irene');
    await call.approve(verification.id, adminToken);
    await call.reject(verification.id, { reason: 'x' }, adminToken);
    await call.reject(UNKNOWN_ID, { reason: 'x' }, adminToken);

    expect(await notificationsOf(user.id)).toHaveLength(1);
  });

  it('tras rechazarla el usuario puede volver a pedir la verificación', async () => {
    const { adminToken } = await setup();
    const { verification } = await createPending('irene');
    await call.reject(verification.id, { reason: 'Borrosa.' }, adminToken);
    const token = await loginAs('irene@rentit.test');

    const response = await request(app)
      .post('/api/usuarios/me/verificacion/subida')
      .set('Authorization', `Bearer ${token}`)
      .send({ contentType: 'image/png', size: 12 });

    expect(response.status).toBe(201);
  });
});

describe('409: ya resuelta', () => {
  it('aprobar o rechazar una ya resuelta da 409 y no cambia nada', async () => {
    const { adminToken } = await setup();
    const { user, verification } = await createPending('irene');
    await call.reject(verification.id, { reason: 'Borrosa.' }, adminToken);

    const approve = await call.approve(verification.id, adminToken);
    const reject = await call.reject(
      verification.id,
      { reason: 'Otra.' },
      adminToken,
    );

    expect(approve.status).toBe(409);
    expect(approve.body).toEqual(ALREADY_RESOLVED);
    expect(reject.status).toBe(409);
    expect(reject.body).toEqual(ALREADY_RESOLVED);
    const row = await prisma.identityVerification.findUniqueOrThrow({
      where: { id: verification.id },
    });
    expect(row).toMatchObject({
      status: 'rejected',
      rejectionReason: 'Borrosa.',
    });
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
        .verified,
    ).toBe(false);
  });

  it('aprobar y rechazar a la vez la misma: una gana (200), la otra 409, un solo aviso', async () => {
    const { adminToken } = await setup();
    const { user, verification } = await createPending('irene');

    const responses = await Promise.all([
      call.approve(verification.id, adminToken),
      call.reject(verification.id, { reason: 'Borrosa.' }, adminToken),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await notificationsOf(user.id)).toHaveLength(1);
    expect(bucket.deleted).toHaveLength(1);
    const row = await prisma.identityVerification.findUniqueOrThrow({
      where: { id: verification.id },
    });
    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(updated.verified).toBe(row.status === 'approved');
  });
});

describe('la insignia «Verificado» en la API pública', () => {
  it('GET /api/usuarios/:id lleva verified, para cualquiera', async () => {
    const yes = await createTestUser({
      username: 'ana',
      email: 'ana@rentit.test',
    });
    const no = await createTestUser({
      username: 'bruno',
      email: 'bruno@rentit.test',
    });
    await prisma.user.update({
      where: { id: yes.id },
      data: { verified: true },
    });

    const verified = await request(app).get(`/api/usuarios/${yes.id}`);
    const notVerified = await request(app).get(`/api/usuarios/${no.id}`);

    expect(verified.body.verified).toBe(true);
    expect(notVerified.body.verified).toBe(false);
  });

  it('GET /api/objetos/:id lleva owner.verified', async () => {
    const ana = await createTestUser({
      username: 'ana',
      email: 'ana@rentit.test',
    });
    const bruno = await createTestUser({
      username: 'bruno',
      email: 'bruno@rentit.test',
    });
    await prisma.user.update({
      where: { id: ana.id },
      data: { verified: true },
    });
    const anaItem = await createTestItem(ana.id);
    const brunoItem = await createTestItem(bruno.id);

    const verified = await request(app).get(`/api/objetos/${anaItem.id}`);
    const notVerified = await request(app).get(`/api/objetos/${brunoItem.id}`);

    expect(verified.body.owner.verified).toBe(true);
    expect(notVerified.body.owner.verified).toBe(false);
  });
});
