import type { DepositStatus, ReservationStatus } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { publish } from '../../src/services/realtimeService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { confirmDeliveryPhotos } from '../helpers/statePhotos.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// Fotos del estado al recibir el objeto devuelto (US-09.03, #448, tarea #455). El bucket, en memoria,
// como en statePhotos.test.ts: las reglas comunes a las dos fases se prueban allí.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 02/12/2026

const bucket = vi.hoisted(() => ({
  files: new Map<string, { contentType: string; bytes: Uint8Array }>(),
}));

vi.mock('../../src/repositories/photoStorage.js', () => ({
  UPLOAD_URL_SECONDS: 300,
  VIEW_URL_SECONDS: 3600,
  isStorageConfigured: () => true,
  createUploadUrl: async (key: string) => `https://s3.test/subir/${key}`,
  createViewUrl: async (key: string) => `https://s3.test/ver/${key}`,
  findStoredPhoto: async (key: string) => {
    const file = bucket.files.get(key);
    return file
      ? { size: file.bytes.length, contentType: file.contentType }
      : null;
  },
  readFirstBytes: async (key: string, count: number) =>
    bucket.files.get(key)?.bytes.slice(0, count) ?? new Uint8Array(),
  deleteStoredPhoto: async (key: string) => {
    bucket.files.delete(key);
  },
}));

vi.mock('../../src/services/realtimeService.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/realtimeService.js')
    >();
  return { ...actual, publish: vi.fn(actual.publish) };
});

const HOUR = 60 * 60 * 1000;
const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PHOTO = { contentType: 'image/jpeg', size: JPEG_BYTES.length };
const TOO_LATE = {
  error:
    'Las fotos de la devolución se suben en las 48 h siguientes a la devolución.',
};
const SETTLED = {
  error:
    'La fianza ya está resuelta: no se pueden subir más fotos de la devolución.',
};

type Options = {
  status?: ReservationStatus;
  returnedHoursAgo?: number;
  depositStatus?: DepositStatus | null;
};

beforeEach(async () => {
  await resetDb();
  bucket.files.clear();
  vi.mocked(publish).mockClear();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana alquiló su objeto a bruno, que lo devolvió hace 2 horas. La fianza, retenida.
async function setUp({
  status = 'finished',
  returnedHoursAgo = 2,
  depositStatus = 'held',
}: Options = {}) {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const item = await createTestItem(owner.id, { homeDelivery: true });
  const { id } = await createTestReservation(item.id, renter.id, { status });
  const returnedAt =
    status === 'finished'
      ? new Date(Date.now() - returnedHoursAgo * HOUR)
      : null;
  await prisma.reservation.update({
    where: { id },
    data: {
      deliveryMode: 'home',
      delivery: {
        create: {
          status: 'delivered',
          deliveredAt: new Date(Date.now() - 96 * HOUR),
          returnedAt,
        },
      },
      payment: {
        create: {
          rentalAmount: 15,
          depositAmount: depositStatus === null ? 0 : 30,
          status: 'paid',
          depositStatus,
        },
      },
    },
  });
  return {
    id,
    owner,
    renter,
    returnedAt,
    ownerToken: await loginAs('ana@rentit.test'),
    renterToken: await loginAs('bruno@rentit.test'),
  };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function photosOf(id: string, token: string) {
  const response = await request(app)
    .get(`/api/entregas/${id}/fotos`)
    .set(auth(token));
  expect(response.status).toBe(200);
  return response.body;
}

function askUpload(id: string, token: string) {
  return request(app)
    .post(`/api/entregas/${id}/fotos/devolucion/subida`)
    .set(auth(token))
    .send(PHOTO);
}

async function uploadPhoto(id: string, token: string) {
  const asked = await askUpload(id, token);
  expect(asked.status).toBe(201);
  bucket.files.set(asked.body.key, {
    contentType: 'image/jpeg',
    bytes: JPEG_BYTES,
  });
  const saved = await request(app)
    .post(`/api/entregas/${id}/fotos/devolucion`)
    .set(auth(token))
    .send({ key: asked.body.key });
  expect(saved.status).toBe(201);
  return { key: asked.body.key as string, photo: saved.body };
}

function confirmPhotos(id: string, token: string) {
  return request(app)
    .post(`/api/entregas/${id}/fotos/devolucion/confirmar`)
    .set(auth(token));
}

describe('fotos de la devolución (US-09.03, #455)', () => {
  it('el propietario las sube en la carpeta de la devolución, junto a las de la entrega', async () => {
    const { id, owner, returnedAt, ownerToken } = await setUp();
    await confirmDeliveryPhotos(id, owner.id);

    const { key } = await uploadPhoto(id, ownerToken);

    expect(key).toMatch(new RegExp(`^reservas/${id}/devolucion/`));
    const body = await photosOf(id, ownerToken);
    expect(body.delivery.photos).toHaveLength(1);
    expect(body.delivery.canEdit).toBe(false);
    expect(body.return).toEqual({
      photos: [
        {
          id: expect.any(String),
          order: 1,
          url: `https://s3.test/ver/${key}`,
          createdAt: expect.any(String),
        },
      ],
      confirmedAt: null,
      canEdit: true,
      editableUntil: new Date(returnedAt!.getTime() + 48 * HOUR).toISOString(),
    });
  });

  it('el arrendatario no las ve hasta que el propietario las confirma, y no las puede cambiar', async () => {
    const { id, ownerToken, renterToken } = await setUp();
    await uploadPhoto(id, ownerToken);

    expect((await photosOf(id, renterToken)).return.photos).toEqual([]);

    expect((await confirmPhotos(id, ownerToken)).status).toBe(200);
    const body = await photosOf(id, renterToken);

    expect(body.return.photos).toHaveLength(1);
    expect(body.return).toMatchObject({ canEdit: false, editableUntil: null });
    expect((await askUpload(id, renterToken)).status).toBe(403);
    expect((await confirmPhotos(id, renterToken)).status).toBe(403);
  });

  it('al confirmarlas quedan bloqueadas y se avisa en tiempo real', async () => {
    const { id, owner, renter, ownerToken } = await setUp();
    await uploadPhoto(id, ownerToken);

    const response = await confirmPhotos(id, ownerToken);

    expect(response.status).toBe(200);
    expect(response.body.return).toMatchObject({
      confirmedAt: expect.any(String),
      canEdit: false,
      editableUntil: null,
    });
    expect(publish).toHaveBeenCalledWith(
      [renter.id, owner.id],
      'entrega.estado',
      { reservationId: id, status: 'delivered', at: expect.any(String) },
    );
    const again = await askUpload(id, ownerToken);
    expect(again.status).toBe(409);
    expect(again.body).toEqual({
      error: 'Las fotos ya están confirmadas y no se pueden cambiar.',
    });
  });

  it('sin fotos no se pueden confirmar', async () => {
    const { id, ownerToken } = await setUp();

    const response = await confirmPhotos(id, ownerToken);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Sube al menos una foto.' });
  });

  it('confirmar las de la devolución no toca las de la entrega', async () => {
    const { id, owner, ownerToken } = await setUp();
    await prisma.statePhoto.create({
      data: {
        reservationId: id,
        uploadedById: owner.id,
        phase: 'delivery',
        key: `reservas/${id}/entrega/sin-confirmar.jpg`,
        order: 1,
      },
    });
    await uploadPhoto(id, ownerToken);

    await confirmPhotos(id, ownerToken);

    const photos = await prisma.statePhoto.findMany();
    expect(
      photos.map(({ phase, confirmedAt }) => [phase, confirmedAt !== null]),
    ).toEqual(
      expect.arrayContaining([
        ['delivery', false],
        ['return', true],
      ]),
    );
  });

  it('una clave de la carpeta de la entrega no vale para la devolución', async () => {
    const { id, ownerToken } = await setUp();

    const response = await request(app)
      .post(`/api/entregas/${id}/fotos/devolucion`)
      .set(auth(ownerToken))
      .send({
        key: `reservas/${id}/entrega/00000000-0000-4000-8000-000000000000.jpg`,
      });

    expect(response.status).toBe(400);
    expect(response.body.field).toBe('key');
  });

  it.each<[string, Options]>([
    ['pasadas las 48 h', { returnedHoursAgo: 49 }],
    ['con el alquiler en curso', { status: 'in_progress' }],
    ['antes de empezar', { status: 'paid' }],
  ])('responde 409 %s', async (_, options) => {
    const { id, ownerToken } = await setUp(options);

    const response = await askUpload(id, ownerToken);

    expect(response.status).toBe(409);
    expect(response.body).toEqual(TOO_LATE);
    expect((await photosOf(id, ownerToken)).return.canEdit).toBe(false);
  });

  it.each<DepositStatus>(['released', 'returned', 'charged'])(
    'responde 409 en plazo si la fianza ya está resuelta (%s)',
    async (depositStatus) => {
      const { id, ownerToken } = await setUp({ depositStatus });

      const response = await askUpload(id, ownerToken);

      expect(response.status).toBe(409);
      expect(response.body).toEqual(SETTLED);
      expect((await photosOf(id, ownerToken)).return).toMatchObject({
        canEdit: false,
        editableUntil: null,
      });
    },
  );

  it.each<DepositStatus | null>(['held', 'collected', 'pending', null])(
    'se pueden subir en plazo con la fianza en %s',
    async (depositStatus) => {
      const { id, ownerToken } = await setUp({ depositStatus });

      expect((await askUpload(id, ownerToken)).status).toBe(201);
    },
  );

  it('si el plazo acaba con la foto a medio subir, no se guarda', async () => {
    const { id, ownerToken } = await setUp();
    const asked = await askUpload(id, ownerToken);
    bucket.files.set(asked.body.key, {
      contentType: 'image/jpeg',
      bytes: JPEG_BYTES,
    });
    await prisma.delivery.update({
      where: { reservationId: id },
      data: { returnedAt: new Date(Date.now() - 49 * HOUR) },
    });

    const response = await request(app)
      .post(`/api/entregas/${id}/fotos/devolucion`)
      .set(auth(ownerToken))
      .send({ key: asked.body.key });

    expect(response.status).toBe(409);
    expect(await prisma.statePhoto.count()).toBe(0);
  });
});
