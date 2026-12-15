// Tarea #775: los pasos de la devolución con rider (US-10.05, #734). Orden, código del propietario,
// la transacción final con `devuelta_en` (fianza, fotos e incidencias de después) y el cobro de la
// tarifa de mejor esfuerzo. Contrato en #734.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { findReturnedDepositsToRelease } from '../../src/repositories/depositRepository.js';
import { prisma } from '../../src/repositories/prisma.js';
import { sendMail } from '../../src/services/mailGateway.js';
import { authorizeDeposit } from '../../src/services/paymentGateway.js';
import { publish } from '../../src/services/realtimeService.js';
import { resetDb } from '../helpers/db.js';
import {
  acceptReturn,
  advanceReturn,
  auth,
  bringOnTheWay,
  findReturn,
  getAs,
  renewReturnCode,
  RETURN_CODE,
  setUpReturn,
} from '../helpers/riderReturnJobs.js';

vi.mock('../../src/services/realtimeService.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/realtimeService.js')
    >();
  return { ...actual, publish: vi.fn(actual.publish) };
});

vi.mock('../../src/services/mailGateway.js', () => ({
  sendMail: vi.fn(async () => {}),
}));

// La pasarela simulada de verdad, pero espiada: así se comprueba el cobro y se fuerza que falle.
vi.mock('../../src/services/paymentGateway.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/paymentGateway.js')
    >();
  return { ...actual, authorizeDeposit: vi.fn(actual.authorizeDeposit) };
});

// Las fotos de la devolución (US-09.03) sin S3: solo hace falta pedir la subida.
vi.mock('../../src/repositories/photoStorage.js', () => ({
  UPLOAD_URL_SECONDS: 300,
  VIEW_URL_SECONDS: 3600,
  isStorageConfigured: () => true,
  createUploadUrl: async (key: string) => `https://s3.test/subir/${key}`,
  createViewUrl: async (key: string) => `https://s3.test/ver/${key}`,
  findStoredPhoto: async () => null,
  readFirstBytes: async () => new Uint8Array(),
  deleteStoredPhoto: async () => {},
}));

const NOT_RETURN_RIDER =
  'Solo el rider de esta devolución puede cambiar su estado.';
const NOT_PARTICIPANT =
  'Solo las personas de esta reserva y su rider pueden ver la entrega.';
const NOT_NEXT_STEP =
  'La devolución no puede pasar a ese estado: los estados van en orden.';
const MISSING_CODE = 'Escribe las 6 cifras del código de devolución.';
const LOCKED = 'El código se ha bloqueado tras 5 intentos fallidos.';
const ONLY_OWNER = 'Solo el propietario puede generar el código de devolución.';
const HOUR = 60 * 60 * 1000;

beforeEach(async () => {
  await resetDb();
  vi.mocked(publish).mockClear();
  vi.mocked(sendMail).mockClear();
  vi.mocked(authorizeDeposit).mockClear();
});

function deliver(id: string, token: string, code = RETURN_CODE) {
  return advanceReturn(id, token, { status: 'delivered', code });
}

describe('POST /api/entregas/:id/vuelta/estado', () => {
  it('goes Asignada → Recogida → En camino, in order, with the time of each step', async () => {
    const { id, owner, renter, tokens } = await setUpReturn();
    await acceptReturn(id, tokens.oscar);

    const early = await deliver(id, tokens.oscar);
    expect(early.status).toBe(409);
    expect(early.body).toEqual({ error: NOT_NEXT_STEP });

    const pickedUp = await advanceReturn(id, tokens.oscar, {
      status: 'picked_up',
    });
    expect(pickedUp.status).toBe(200);
    expect(pickedUp.body.role).toBe('rider');
    expect(pickedUp.body.returnTrip).toMatchObject({
      status: 'picked_up',
      mine: true,
      code: null,
    });

    const twice = await advanceReturn(id, tokens.oscar, {
      status: 'picked_up',
    });
    expect(twice.status).toBe(409);

    const onTheWay = await advanceReturn(id, tokens.oscar, {
      status: 'on_the_way',
    });
    expect(onTheWay.status).toBe(200);
    const saved = await findReturn(id);
    expect(saved?.status).toBe('on_the_way');
    expect(saved?.pickedUpAt).toBeInstanceOf(Date);
    expect(saved?.onTheWayAt).toBeInstanceOf(Date);

    expect(publish).toHaveBeenCalledWith(
      expect.arrayContaining([renter.id, owner.id]),
      'entrega.estado',
      expect.objectContaining({ status: 'on_the_way', leg: 'return' }),
    );
    const notices = await prisma.notification.findMany({
      where: { message: 'Máquina de raclette vuelve de camino' },
    });
    expect(notices).toHaveLength(2);
  });

  it('returns 403 to anyone who is not the rider of the return', async () => {
    const { id, tokens } = await setUpReturn();
    await acceptReturn(id, tokens.oscar);

    // rita hizo la ida: ve el seguimiento, pero la vuelta no es suya.
    for (const token of [tokens.rita, tokens.renter, tokens.owner]) {
      const response = await advanceReturn(id, token, { status: 'picked_up' });
      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: NOT_RETURN_RIDER });
    }
    const stranger = await advanceReturn(id, tokens.roger, {
      status: 'picked_up',
    });
    expect(stranger.status).toBe(403);
    expect(stranger.body).toEqual({ error: NOT_PARTICIPANT });
    expect((await findReturn(id))?.status).toBe('assigned');
  });

  it('does not let the rider of the return move the outbound trip', async () => {
    const { id, tokens } = await setUpReturn();
    await acceptReturn(id, tokens.oscar);

    const response = await request(app)
      .post(`/api/entregas/${id}/estado`)
      .set(auth(tokens.oscar))
      .send({ status: 'picked_up' });

    expect(response.status).toBe(403);
  });

  it('returns 400 for an unknown status and asks for the 6 digits', async () => {
    const { id, tokens } = await setUpReturn();
    await bringOnTheWay(id, tokens.oscar);

    const unknown = await advanceReturn(id, tokens.oscar, {
      status: 'finished',
    });
    expect(unknown.status).toBe(400);

    for (const code of [undefined, '12345', 'abcdef']) {
      const response = await advanceReturn(id, tokens.oscar, {
        status: 'delivered',
        code,
      });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: MISSING_CODE, field: 'code' });
    }
    expect((await findReturn(id))?.codeAttempts).toBe(0);
  });

  it('counts wrong codes, locks after 5 and lets the owner make a new one', async () => {
    const { id, tokens } = await setUpReturn();
    await bringOnTheWay(id, tokens.oscar);

    const first = await deliver(id, tokens.oscar, '000000');
    expect(first.status).toBe(400);
    expect(first.body).toEqual({
      error: 'El código no es correcto. Te quedan 4 intentos.',
      field: 'code',
    });
    for (let attempt = 2; attempt <= 5; attempt += 1) {
      await deliver(id, tokens.oscar, '000000');
    }
    const locked = await deliver(id, tokens.oscar);
    expect(locked.status).toBe(409);
    expect(locked.body).toEqual({ error: LOCKED, field: 'code' });

    for (const token of [tokens.renter, tokens.oscar]) {
      const response = await renewReturnCode(id, token);
      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: ONLY_OWNER });
    }

    const renewed = await renewReturnCode(id, tokens.owner);
    expect(renewed.status).toBe(200);
    const newCode = renewed.body.returnTrip.code as string;
    expect(newCode).toMatch(/^[0-9]{6}$/);
    expect(await findReturn(id)).toMatchObject({
      code: newCode,
      codeAttempts: 0,
    });

    expect((await deliver(id, tokens.oscar, newCode)).status).toBe(200);
  });

  it('never compares more than 5 codes, even with many at the same time', async () => {
    const { id, tokens } = await setUpReturn();
    await bringOnTheWay(id, tokens.oscar);

    const responses = await Promise.all(
      Array.from({ length: 15 }, (_, index) =>
        deliver(id, tokens.oscar, String(index).padStart(6, '9')),
      ),
    );

    expect(responses.filter(({ status }) => status === 400)).toHaveLength(5);
    expect(responses.filter(({ status }) => status === 409)).toHaveLength(10);
    expect((await findReturn(id))?.codeAttempts).toBe(5);
  });

  it('with the right code finishes the rental, writes devuelta_en and charges the fee once', async () => {
    const { id, owner, renter, tokens } = await setUpReturn();
    await bringOnTheWay(id, tokens.oscar);

    const response = await deliver(id, tokens.oscar);

    expect(response.status).toBe(200);
    expect(response.body.reservationStatus).toBe('finished');
    expect(response.body.returnTrip.status).toBe('delivered');
    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: { delivery: true, riderReturn: true },
    });
    expect(reservation?.status).toBe('finished');
    expect(reservation?.delivery?.returnedAt).toEqual(
      reservation?.riderReturn?.deliveredAt,
    );
    expect(reservation?.delivery?.returnedAt).toBeInstanceOf(Date);

    expect(authorizeDeposit).toHaveBeenCalledTimes(1);
    expect(authorizeDeposit).toHaveBeenCalledWith('pi_rent', 500, {
      capture: true,
      purpose: 'return_fee',
    });
    expect(reservation?.riderReturn?.chargeReference).toEqual(
      expect.any(String),
    );

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendMail).mock.calls[0]?.[0]).toMatchObject({
      kind: 'returned',
      to: 'ana@rentit.test',
    });
    const notices = await prisma.notification.findMany({
      where: {
        message:
          'Se ha devuelto Máquina de raclette. El alquiler ha finalizado.',
      },
      select: { userId: true },
    });
    expect(notices.map(({ userId }) => userId).sort()).toEqual(
      [renter.id, owner.id].sort(),
    );
    expect(publish).toHaveBeenCalledWith(
      expect.arrayContaining([renter.id, owner.id]),
      'entrega.estado',
      expect.objectContaining({ status: 'delivered', leg: 'return' }),
    );

    // Después ya no hay más pasos ni código.
    expect((await deliver(id, tokens.oscar)).status).toBe(409);
    expect((await renewReturnCode(id, tokens.owner)).status).toBe(409);
    const ownerView = await getAs(`/entregas/${id}`, tokens.owner);
    expect(ownerView.body.returnTrip.code).toBeNull();
  });

  it('delivers once when the right code arrives twice at the same time', async () => {
    const { id, tokens } = await setUpReturn();
    await bringOnTheWay(id, tokens.oscar);

    const responses = await Promise.all([
      deliver(id, tokens.oscar),
      deliver(id, tokens.oscar),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(authorizeDeposit).toHaveBeenCalledTimes(1);
  });

  it('still delivers when the fee charge fails, without a charge reference', async () => {
    const { id, tokens } = await setUpReturn();
    await bringOnTheWay(id, tokens.oscar);
    vi.mocked(authorizeDeposit).mockRejectedValueOnce(
      new Error('Stripe caído'),
    );
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await deliver(id, tokens.oscar);

    expect(response.status).toBe(200);
    expect(response.body.reservationStatus).toBe('finished');
    expect((await findReturn(id))?.chargeReference).toBeNull();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('does not charge a demo rental without a saved card', async () => {
    const { id, tokens } = await setUpReturn({ rentalReference: null });
    await bringOnTheWay(id, tokens.oscar);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await deliver(id, tokens.oscar);

    expect(response.status).toBe(200);
    expect(authorizeDeposit).not.toHaveBeenCalled();
    expect((await findReturn(id))?.chargeReference).toBeNull();
    log.mockRestore();
  });
});

describe('después de «Devuelta» (devuelta_en)', () => {
  it('releases the deposit 48 h later, like «He devuelto el objeto»', async () => {
    const { id, owner, tokens } = await setUpReturn();
    await bringOnTheWay(id, tokens.oscar);
    await deliver(id, tokens.oscar);
    const now = Date.now();

    expect(
      await findReturnedDepositsToRelease(owner.id, new Date(now - 48 * HOUR)),
    ).toEqual([]);
    expect(
      await findReturnedDepositsToRelease(owner.id, new Date(now + HOUR)),
    ).toEqual([id]);
  });

  it('lets the owner upload the return photos and open an incident', async () => {
    const { id, tokens } = await setUpReturn();
    await bringOnTheWay(id, tokens.oscar);
    await deliver(id, tokens.oscar);

    const upload = await request(app)
      .post(`/api/entregas/${id}/fotos/devolucion/subida`)
      .set(auth(tokens.owner))
      .send({ contentType: 'image/jpeg', size: 1000 });
    expect(upload.status).toBe(201);

    const incident = await request(app)
      .post(`/api/reservas/${id}/incidencia`)
      .set(auth(tokens.owner))
      .send({ type: 'damage', description: 'Ha vuelto con el cable cortado.' });
    expect(incident.status).toBe(201);
  });
});

describe('POST /api/entregas/:id/vuelta/codigo', () => {
  it('returns 409 when no return has been asked for', async () => {
    const { id, tokens } = await setUpReturn({ requested: false });

    expect((await renewReturnCode(id, tokens.owner)).status).toBe(409);
  });

  it('lets the owner renew it before a rider accepts; the rider sees the tracking as a rider', async () => {
    const { id, tokens } = await setUpReturn();

    expect((await renewReturnCode(id, tokens.owner)).status).toBe(200);
    expect((await findReturn(id))?.code).not.toBe(RETURN_CODE);

    expect((await getAs(`/entregas/${id}`, tokens.oscar)).status).toBe(403);
    await acceptReturn(id, tokens.oscar);
    const view = await getAs(`/entregas/${id}`, tokens.oscar);
    expect(view.status).toBe(200);
    expect(view.body).toMatchObject({ role: 'rider', deliveryCode: null });
    expect(view.body.returnTrip).toMatchObject({ mine: true, code: null });
  });
});
