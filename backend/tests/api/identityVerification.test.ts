import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import {
  createTestAdmin,
  createTestRider,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// Pedir la verificación de identidad (US-01.5, #49; Tarea #764), con el mismo flujo en tres pasos
// que la foto de perfil (ADR 0002). El bucket se sustituye por uno en memoria, como en
// profilePhoto.test.ts: se prueban las reglas del backend, no el proveedor.
// Tarea #764: tests de la API. Generado con asistencia de IA – revisado por Alex, 14/12/2026

const bucket = vi.hoisted(() => ({
  configured: true,
  files: new Map<string, { contentType: string; bytes: Uint8Array }>(),
  deleted: [] as string[],
  failNotifications: false,
  // Para la carrera: la comprobación del fichero espera hasta que lleguen las dos peticiones, así
  // las dos entran a la vez en la transacción que guarda la petición.
  barrier: null as null | {
    waiting: number;
    release: () => void;
    ready: Promise<void>;
  },
}));

vi.mock('../../src/repositories/photoStorage.js', async () => {
  const { AppError } = await import('../../src/errors/appError.js');
  const ensure = () => {
    if (!bucket.configured) {
      throw new AppError(
        503,
        'La subida de fotos no está disponible en este momento.',
      );
    }
  };
  return {
    UPLOAD_URL_SECONDS: 300,
    VIEW_URL_SECONDS: 3600,
    isStorageConfigured: () => bucket.configured,
    createUploadUrl: async (key: string) => {
      ensure();
      return `https://s3.test/subir/${key}`;
    },
    createViewUrl: async (key: string) => {
      ensure();
      return `https://s3.test/ver/${key}`;
    },
    findStoredPhoto: async (key: string) => {
      ensure();
      if (bucket.barrier) {
        bucket.barrier.waiting -= 1;
        if (bucket.barrier.waiting === 0) bucket.barrier.release();
        await bucket.barrier.ready;
      }
      const file = bucket.files.get(key);
      return file
        ? { size: file.bytes.length, contentType: file.contentType }
        : null;
    },
    readFirstBytes: async (key: string, count: number) =>
      bucket.files.get(key)?.bytes.slice(0, count) ?? new Uint8Array(),
    deleteStoredPhoto: async (key: string) => {
      bucket.files.delete(key);
      bucket.deleted.push(key);
    },
  };
});

// El aviso a los admins puede fallar sin que falle la petición (como el resto de notify()).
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

const PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4,
]);
const SVG_BYTES = new TextEncoder().encode('<svg onload="alert(1)"></svg>');

const NOT_ALLOWED = 'Esta cuenta no puede pedir la verificación de identidad.';
const ALREADY_VERIFIED = 'Tu identidad ya está verificada.';
const ALREADY_PENDING = 'Ya has pedido la verificación: la estamos revisando.';
const SEED_KEY = 'verificaciones/demo/documento-ejemplo.jpg';

beforeEach(async () => {
  await resetDb();
  bucket.configured = true;
  bucket.files.clear();
  bucket.deleted.length = 0;
  bucket.failNotifications = false;
  bucket.barrier = null;
});

// Hace que las próximas `count` comprobaciones del fichero esperen a estar todas a la vez.
function holdUntilAll(count: number) {
  let release = () => {};
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  bucket.barrier = { waiting: count, release, ready };
}

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

async function setup() {
  const irene = await createTestUser({
    username: 'irene',
    email: 'irene@rentit.test',
  });
  return { irene, token: await loginAs('irene@rentit.test') };
}

function requestUpload(token: string, body: unknown) {
  return request(app)
    .post('/api/usuarios/me/verificacion/subida')
    .set('Authorization', `Bearer ${token}`)
    .send(body as object);
}

// Simula lo que hace el navegador: pedir la URL y «subir» el fichero al bucket.
async function upload(
  token: string,
  bytes: Uint8Array = PNG_BYTES,
  contentType = 'image/png',
): Promise<string> {
  const response = await requestUpload(token, {
    contentType: 'image/png',
    size: bytes.length,
  });
  expect(response.status).toBe(201);
  bucket.files.set(response.body.key, { contentType, bytes });
  return response.body.key as string;
}

function confirm(token: string, body: unknown) {
  return request(app)
    .post('/api/usuarios/me/verificacion')
    .set('Authorization', `Bearer ${token}`)
    .send(body as object);
}

function getProfile(userId: string, token?: string) {
  const call = request(app).get(`/api/usuarios/${userId}`);
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

// Una petición ya guardada, como las del seed (sin pasar por la API).
function createVerification(
  userId: string,
  status: 'pending' | 'approved' | 'rejected',
  overrides: Partial<{
    createdAt: Date;
    rejectionReason: string;
    reviewedById: string;
  }> = {},
) {
  const resolved = status !== 'pending';
  return prisma.identityVerification.create({
    data: {
      userId,
      status,
      documentKey: resolved ? null : SEED_KEY,
      reviewedAt: resolved ? new Date() : null,
      reviewedById: resolved ? overrides.reviewedById : null,
      rejectionReason:
        status === 'rejected'
          ? (overrides.rejectionReason ?? 'La foto está borrosa.')
          : null,
      ...(overrides.createdAt && { createdAt: overrides.createdAt }),
    },
  });
}

function verificationsOf(userId: string) {
  return prisma.identityVerification.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  });
}

describe('POST /api/usuarios/me/verificacion/subida', () => {
  it('sin sesión responde 401', async () => {
    const response = await request(app)
      .post('/api/usuarios/me/verificacion/subida')
      .send({ contentType: 'image/png', size: 10 });

    expect(response.status).toBe(401);
  });

  it('da una URL de subida con una clave bajo verificaciones/<id>/ decidida por el backend', async () => {
    const { irene, token } = await setup();

    const response = await requestUpload(token, {
      contentType: 'image/webp',
      size: 2048,
      key: 'usuarios/otro/foto.webp',
    });

    expect(response.status).toBe(201);
    expect(response.body.key).toMatch(
      new RegExp(`^verificaciones/${irene.id}/[0-9a-f-]{36}\\.webp$`),
    );
    expect(response.body).toEqual({
      key: response.body.key,
      uploadUrl: `https://s3.test/subir/${response.body.key}`,
      expiresIn: 300,
    });
    // Pedir la URL no crea ninguna petición: solo la confirmación.
    expect(await verificationsOf(irene.id)).toEqual([]);
  });

  it.each([
    [
      { contentType: 'image/gif', size: 100 },
      'contentType',
      'Solo se pueden subir fotos JPG, PNG o WebP.',
    ],
    [
      { contentType: 'image/png', size: 6 * 1024 * 1024 },
      'size',
      'La foto no puede ocupar más de 5 MB.',
    ],
    [
      { contentType: 'image/png', size: 0 },
      'size',
      'El tamaño de la foto no es válido.',
    ],
  ])('rechaza %j con 400 en %s', async (body, field, error) => {
    const { token } = await setup();

    const response = await requestUpload(token, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error, field });
  });

  it('responde 403 a un rider y a un admin, antes de validar nada', async () => {
    await createTestRider('approved');
    await createTestAdmin();

    for (const email of ['rider@rentit.test', 'admin@rentit.test']) {
      const response = await requestUpload(await loginAs(email), {
        contentType: 'image/gif',
        size: 100,
      });

      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: NOT_ALLOWED });
    }
  });

  it('responde 409 si ya está verificado', async () => {
    const { irene, token } = await setup();
    await prisma.user.update({
      where: { id: irene.id },
      data: { verified: true },
    });

    const response = await requestUpload(token, {
      contentType: 'image/png',
      size: 10,
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: ALREADY_VERIFIED });
  });

  it('responde 409 si ya tiene una pendiente, antes de validar el fichero', async () => {
    const { irene, token } = await setup();
    await createVerification(irene.id, 'pending');

    const response = await requestUpload(token, {
      contentType: 'image/gif',
      size: 100,
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: ALREADY_PENDING });
  });

  it('después de una rechazada se puede volver a pedir', async () => {
    const { irene, token } = await setup();
    await createVerification(irene.id, 'rejected');

    const response = await requestUpload(token, {
      contentType: 'image/png',
      size: 10,
    });

    expect(response.status).toBe(201);
  });

  it('responde 503 si el almacenamiento no está configurado', async () => {
    const { token } = await setup();
    bucket.configured = false;

    const response = await requestUpload(token, {
      contentType: 'image/png',
      size: 10,
    });

    expect(response.status).toBe(503);
  });
});

describe('POST /api/usuarios/me/verificacion', () => {
  it('sin sesión responde 401', async () => {
    const response = await request(app)
      .post('/api/usuarios/me/verificacion')
      .send({ key: 'verificaciones/x/y.png' });

    expect(response.status).toBe(401);
  });

  it('guarda la petición pendiente con la clave y devuelve el perfil propio, sin la clave', async () => {
    const { irene, token } = await setup();
    const key = await upload(token);

    const response = await confirm(token, { key });

    expect(response.status).toBe(201);
    expect(response.body.id).toBe(irene.id);
    expect(response.body.isOwnProfile).toBe(true);
    expect(response.body.verification).toEqual({
      status: 'pending',
      rejectionReason: null,
      requestedAt: expect.any(String),
    });
    // Nunca sale la clave ni una URL del documento.
    expect(JSON.stringify(response.body)).not.toContain('verificaciones/');
    const [saved] = await verificationsOf(irene.id);
    expect(saved).toMatchObject({
      status: 'pending',
      documentKey: key,
      reviewedById: null,
      reviewedAt: null,
      rejectionReason: null,
    });
    expect(response.body.verification.requestedAt).toBe(
      saved!.createdAt.toISOString(),
    );
    expect(bucket.deleted).toEqual([]);
  });

  it.each([
    [{}, 'Sube una foto de tu documento.'],
    [{ key: '' }, 'Sube una foto de tu documento.'],
    [{ key: 42 }, 'La clave de la foto no es válida.'],
  ])('con %j responde 400 en key', async (body, error) => {
    const { irene, token } = await setup();

    const response = await confirm(token, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error, field: 'key' });
    expect(await verificationsOf(irene.id)).toEqual([]);
  });

  it('rechaza la clave de otro usuario, de otra carpeta o la del seed', async () => {
    const { irene, token } = await setup();
    const bruno = await createTestUser({
      username: 'bruno',
      email: 'bruno@rentit.test',
    });
    const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const keys = [
      `verificaciones/${bruno.id}/${uuid}.png`,
      `usuarios/${irene.id}/${uuid}.png`,
      `verificaciones/${irene.id}/${uuid}.gif`,
      `verificaciones/${irene.id}/../${bruno.id}/${uuid}.png`,
      SEED_KEY,
    ];

    for (const key of keys) {
      bucket.files.set(key, { contentType: 'image/png', bytes: PNG_BYTES });
      const response = await confirm(token, { key });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: 'La clave de la foto no es válida.',
        field: 'key',
      });
    }
    expect(await verificationsOf(irene.id)).toEqual([]);
    // Una clave que no es suya no se toca nunca.
    expect(bucket.deleted).toEqual([]);
  });

  it('responde 400 si no se ha subido el fichero', async () => {
    const { irene, token } = await setup();
    const key = `verificaciones/${irene.id}/0f8fad5b-d9cb-469f-a165-70867728950e.png`;

    const response = await confirm(token, { key });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: 'No se ha subido ninguna foto con esa clave.',
      field: 'key',
    });
  });

  it('rechaza un fichero que no es una imagen de verdad y lo borra del bucket', async () => {
    const { irene, token } = await setup();
    const key = await upload(token, SVG_BYTES);

    const response = await confirm(token, { key });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error:
        'La foto no es válida: tiene que ser un JPG, PNG o WebP de 5 MB como máximo.',
      field: 'key',
    });
    expect(bucket.deleted).toEqual([key]);
    expect(await verificationsOf(irene.id)).toEqual([]);
  });

  it('responde 403 a un rider y a un admin', async () => {
    const rider = await createTestRider('approved');
    const admin = await createTestAdmin();

    for (const { id, email } of [rider, admin]) {
      const key = `verificaciones/${id}/0f8fad5b-d9cb-469f-a165-70867728950e.png`;
      bucket.files.set(key, { contentType: 'image/png', bytes: PNG_BYTES });

      const response = await confirm(await loginAs(email), { key });

      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: NOT_ALLOWED });
    }
    expect(await prisma.identityVerification.count()).toBe(0);
  });

  it('con una pendiente responde 409 y borra el fichero recién subido', async () => {
    const { irene, token } = await setup();
    const key = await upload(token);
    await createVerification(irene.id, 'pending');

    const response = await confirm(token, { key });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: ALREADY_PENDING });
    expect(bucket.deleted).toEqual([key]);
    expect(await verificationsOf(irene.id)).toHaveLength(1);
  });

  it('confirmar otra vez la misma clave (doble clic) responde 409 sin borrar el documento de la pendiente', async () => {
    const { irene, token } = await setup();
    const key = await upload(token);
    expect((await confirm(token, { key })).status).toBe(201);

    const response = await confirm(token, { key });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: ALREADY_PENDING });
    // El fichero es el de la petición guardada: el admin lo tiene que poder ver.
    expect(bucket.deleted).toEqual([]);
    expect(bucket.files.has(key)).toBe(true);
    const rows = await verificationsOf(irene.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.documentKey).toBe(key);
  });

  it('si ya está verificado responde 409 y borra el fichero recién subido', async () => {
    const { irene, token } = await setup();
    const key = await upload(token);
    await prisma.user.update({
      where: { id: irene.id },
      data: { verified: true },
    });

    const response = await confirm(token, { key });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: ALREADY_VERIFIED });
    expect(bucket.deleted).toEqual([key]);
    expect(await verificationsOf(irene.id)).toEqual([]);
  });

  it('dos envíos a la vez: uno 201 y el otro 409, con una sola fila pendiente', async () => {
    const { irene, token } = await setup();
    const first = await upload(token);
    const second = await upload(token);
    holdUntilAll(2);

    const responses = await Promise.all([
      confirm(token, { key: first }),
      confirm(token, { key: second }),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    const loser = responses.find(({ status }) => status === 409)!;
    expect(loser.body).toEqual({ error: ALREADY_PENDING });
    const rows = await verificationsOf(irene.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('pending');
    // Se queda el fichero de la que ha ganado y se borra el de la otra.
    const winnerKey = rows[0]!.documentKey;
    expect([first, second]).toContain(winnerKey);
    expect(bucket.deleted).toEqual(
      [first, second].filter((key) => key !== winnerKey),
    );
  });

  it('después de una rechazada se puede volver a pedir: se crea otra fila', async () => {
    const { irene, token } = await setup();
    const admin = await createTestAdmin();
    await createVerification(irene.id, 'rejected', {
      reviewedById: admin.id,
      createdAt: new Date(Date.now() - 60_000),
    });
    const key = await upload(token);

    const response = await confirm(token, { key });

    expect(response.status).toBe(201);
    expect(response.body.verification.status).toBe('pending');
    const rows = await verificationsOf(irene.id);
    expect(rows.map(({ status }) => status)).toEqual(['rejected', 'pending']);
  });

  it('avisa a cada admin activo en la campana, y no a un admin bloqueado ni a otros usuarios', async () => {
    const { token } = await setup();
    const admin = await createTestAdmin();
    const otherAdmin = await createTestAdmin({
      username: 'admin2',
      email: 'admin2@rentit.test',
    });
    const blockedAdmin = await createTestUser({
      username: 'admin3',
      email: 'admin3@rentit.test',
      role: 'admin',
      status: 'blocked',
    });
    const bruno = await createTestUser({
      username: 'bruno',
      email: 'bruno@rentit.test',
    });
    const key = await upload(token);

    expect((await confirm(token, { key })).status).toBe(201);

    const notices = await prisma.notification.findMany({
      select: { userId: true, type: true, message: true, read: true },
    });
    expect(notices).toHaveLength(2);
    expect(notices).toEqual(
      expect.arrayContaining(
        [admin.id, otherAdmin.id].map((userId) => ({
          userId,
          type: 'verification_requested',
          message: 'irene ha pedido verificar su identidad',
          read: false,
        })),
      ),
    );
    expect(notices.map(({ userId }) => userId)).not.toContain(blockedAdmin.id);
    expect(notices.map(({ userId }) => userId)).not.toContain(bruno.id);

    // La campana del admin lleva a la sección «Verificaciones» del panel (US-11.06).
    const bell = await request(app)
      .get('/api/notificaciones')
      .set('Authorization', `Bearer ${await loginAs('admin@rentit.test')}`);
    expect(bell.body.notifications[0]).toMatchObject({
      type: 'verification_requested',
      message: 'irene ha pedido verificar su identidad',
      reservationId: null,
      link: '/admin/verificaciones',
    });
  });

  it('si falla el aviso a los admins, la petición queda guardada y responde 201', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const { irene, token } = await setup();
    await createTestAdmin();
    const key = await upload(token);
    bucket.failNotifications = true;

    const response = await confirm(token, { key });

    expect(response.status).toBe(201);
    expect(await verificationsOf(irene.id)).toHaveLength(1);
    expect(await prisma.notification.count()).toBe(0);
    consoleError.mockRestore();
  });

  it('responde 503 si el almacenamiento no está configurado', async () => {
    const { irene, token } = await setup();
    bucket.configured = false;

    const response = await confirm(token, {
      key: `verificaciones/${irene.id}/0f8fad5b-d9cb-469f-a165-70867728950e.png`,
    });

    expect(response.status).toBe(503);
    expect(await verificationsOf(irene.id)).toEqual([]);
  });
});

describe('verification en GET /api/usuarios/:id', () => {
  it('es null en el perfil propio si nunca la ha pedido', async () => {
    const { irene, token } = await setup();

    const response = await getProfile(irene.id, token);

    expect(response.status).toBe(200);
    expect(response.body.verification).toBeNull();
  });

  it('en el perfil propio enseña la pendiente, sin clave ni URL del documento', async () => {
    const { irene, token } = await setup();
    const pending = await createVerification(irene.id, 'pending');

    const response = await getProfile(irene.id, token);

    expect(response.body.verification).toEqual({
      status: 'pending',
      rejectionReason: null,
      requestedAt: pending.createdAt.toISOString(),
    });
    expect(JSON.stringify(response.body)).not.toContain('verificaciones/');
    expect(response.body.verification).not.toHaveProperty('documentKey');
  });

  it('enseña la última: una rechazada con su motivo, y la nueva pendiente cuando la vuelve a pedir', async () => {
    const { irene, token } = await setup();
    const admin = await createTestAdmin();
    await createVerification(irene.id, 'rejected', {
      reviewedById: admin.id,
      rejectionReason: 'La foto está borrosa y no se lee el nombre.',
      createdAt: new Date(Date.now() - 120_000),
    });

    const rejected = await getProfile(irene.id, token);
    expect(rejected.body.verification).toMatchObject({
      status: 'rejected',
      rejectionReason: 'La foto está borrosa y no se lee el nombre.',
    });

    await createVerification(irene.id, 'pending');
    const pending = await getProfile(irene.id, token);
    expect(pending.body.verification).toMatchObject({
      status: 'pending',
      rejectionReason: null,
    });
  });

  it('es null para cualquier otra persona y sin sesión', async () => {
    const { irene } = await setup();
    await createTestUser({ username: 'bruno', email: 'bruno@rentit.test' });
    await createVerification(irene.id, 'pending');

    const byOther = await getProfile(
      irene.id,
      await loginAs('bruno@rentit.test'),
    );
    const anonymous = await getProfile(irene.id);

    expect(byOther.body.verification).toBeNull();
    expect(anonymous.body.verification).toBeNull();
  });

  it('PATCH /api/usuarios/me también devuelve la verificación', async () => {
    const { irene, token } = await setup();
    await createVerification(irene.id, 'pending');

    const response = await request(app)
      .patch('/api/usuarios/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ bio: 'Hola' });

    expect(response.status).toBe(200);
    expect(response.body.verification.status).toBe('pending');
  });
});
