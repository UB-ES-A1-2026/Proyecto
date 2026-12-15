// Tarea #775: la devolución con rider en los trabajos del rider (US-10.05, #734). Listas con `leg`,
// aceptar la vuelta y sus carreras con otro rider y con el arrendatario. Contrato en #734.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { publish } from '../../src/services/realtimeService.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import {
  acceptReturn,
  advanceReturn,
  auth,
  findReturn,
  getAs,
  OWNER_ADDRESS,
  RENTER_ADDRESS,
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

const TAKEN = 'Ya asignado a otro rider.';
const NO_LONGER_NEEDED = 'El arrendatario ya no necesita esta devolución.';
const NOT_FOUND = 'No hemos encontrado este trabajo.';
const RIDER_ACCEPTED =
  'Un rider ya ha aceptado la devolución: la marcará él al entregar el objeto.';

beforeEach(async () => {
  await resetDb();
  vi.mocked(publish).mockClear();
});

function returnJobs(body: { jobs: { leg: string }[] }) {
  return body.jobs.filter(({ leg }) => leg === 'return');
}

describe('GET /api/trabajos con la vuelta', () => {
  it('shows the return as «asap», from the renter neighborhood to the item one, without addresses', async () => {
    const { id, item, tokens } = await setUpReturn();

    const response = await getAs('/trabajos', tokens.oscar);

    expect(response.status).toBe(200);
    expect(response.body.jobs).toEqual([
      {
        id,
        leg: 'return',
        item: { id: item.id, title: 'Máquina de raclette' },
        startDate: todayInSpain(),
        slot: 'asap',
        fee: '5.00',
        pickupNeighborhood: 'Eixample',
        deliveryNeighborhood: 'Gràcia',
      },
    ]);
  });

  it('never shows it to the renter or the owner, even if they are riders', async () => {
    const { tokens } = await setUpReturn();

    for (const token of [tokens.renter, tokens.owner]) {
      const response = await getAs('/trabajos', token);
      expect(response.status).toBe(200);
      expect(response.body.jobs).toEqual([]);
    }
  });

  it('does not show a return nobody has asked for, nor one already accepted', async () => {
    const { tokens } = await setUpReturn({ requested: false });
    expect((await getAs('/trabajos', tokens.oscar)).body.jobs).toEqual([]);

    await resetDb();
    const accepted = await setUpReturn();
    await acceptReturn(accepted.id, accepted.tokens.oscar);
    expect((await getAs('/trabajos', accepted.tokens.roger)).body.jobs).toEqual(
      [],
    );
  });

  it('marks the outbound jobs with leg «outbound»', async () => {
    const { item, renter, tokens } = await setUpReturn({ requested: false });
    const outbound = await prisma.reservation.create({
      data: {
        itemId: item.id,
        renterId: renter.id,
        startDate: new Date('2036-12-10'),
        endDate: new Date('2036-12-11'),
        totalPrice: 15,
        status: 'paid',
        deliveryMode: 'rider',
        delivery: {
          create: {
            deliveryCode: '111111',
            deliveryAddress: RENTER_ADDRESS,
            deliveryNeighborhood: 'Eixample',
            fee: '5.00',
          },
        },
      },
    });

    const response = await getAs('/trabajos', tokens.oscar);

    expect(response.body.jobs).toEqual([
      expect.objectContaining({ id: outbound.id, leg: 'outbound' }),
    ]);
  });
});

describe('POST /api/trabajos/:id/vuelta/aceptar', () => {
  it('assigns the return and shows both addresses in «Mis trabajos»', async () => {
    const { id, item, owner, renter, oscar, tokens } = await setUpReturn();

    const response = await acceptReturn(id, tokens.oscar);

    expect(response.status).toBe(200);
    expect(response.body.job).toEqual({
      id,
      leg: 'return',
      item: { id: item.id, title: 'Máquina de raclette' },
      startDate: todayInSpain(),
      slot: 'asap',
      fee: '5.00',
      pickupNeighborhood: 'Eixample',
      deliveryNeighborhood: 'Gràcia',
      pickupAddress: RENTER_ADDRESS,
      deliveryAddress: OWNER_ADDRESS,
      status: 'assigned',
    });
    const saved = await findReturn(id);
    expect(saved).toMatchObject({ status: 'assigned', riderId: oscar.id });
    expect(saved?.assignedAt).toBeInstanceOf(Date);

    const mine = await getAs('/trabajos/mios', tokens.oscar);
    expect(mine.body.jobs).toEqual([response.body.job]);

    expect(publish).toHaveBeenCalledWith(
      expect.arrayContaining([renter.id, owner.id, oscar.id]),
      'entrega.estado',
      expect.objectContaining({
        reservationId: id,
        status: 'assigned',
        leg: 'return',
      }),
    );
    const notices = await prisma.notification.findMany({
      where: { message: { startsWith: 'Un rider ha aceptado la devolución' } },
      select: { userId: true },
    });
    expect(notices.map(({ userId }) => userId).sort()).toEqual(
      [renter.id, owner.id].sort(),
    );
  });

  it('then the renter can no longer mark «He devuelto el objeto»', async () => {
    const { id, tokens } = await setUpReturn();
    await acceptReturn(id, tokens.oscar);

    const response = await request(app)
      .post(`/api/entregas/${id}/devuelta`)
      .set(auth(tokens.renter));

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: RIDER_ACCEPTED });
  });

  it('lets the rider of the outbound trip take the return too', async () => {
    const { id, rita, tokens } = await setUpReturn();

    expect((await acceptReturn(id, tokens.rita)).status).toBe(200);
    expect((await findReturn(id))?.riderId).toBe(rita.id);
  });

  it('returns 409 «Ya asignado a otro rider.» to a second rider, and 200 to a double click', async () => {
    const { id, oscar, tokens } = await setUpReturn();
    await acceptReturn(id, tokens.oscar);

    const late = await acceptReturn(id, tokens.roger);
    expect(late.status).toBe(409);
    expect(late.body).toEqual({ error: TAKEN });

    const again = await acceptReturn(id, tokens.oscar);
    expect(again.status).toBe(200);
    expect((await findReturn(id))?.riderId).toBe(oscar.id);
  });

  it('gives it to only one of two riders at the same time', async () => {
    const { id, oscar, roger, tokens } = await setUpReturn();

    const responses = await Promise.all([
      acceptReturn(id, tokens.oscar),
      acceptReturn(id, tokens.roger),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winner = responses[0]!.status === 200 ? oscar : roger;
    expect((await findReturn(id))?.riderId).toBe(winner.id);
  });

  it('returns 409 «El arrendatario ya no necesita esta devolución.» once the renter cancels it', async () => {
    const { id, tokens } = await setUpReturn();
    await request(app)
      .delete(`/api/entregas/${id}/vuelta`)
      .set(auth(tokens.renter));

    const response = await acceptReturn(id, tokens.oscar);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: NO_LONGER_NEEDED });
  });

  it('never leaves both the cancellation and the acceptance done at the same time', async () => {
    for (let round = 0; round < 5; round += 1) {
      await resetDb();
      const { id, tokens } = await setUpReturn();

      const [cancelled, accepted] = await Promise.all([
        request(app)
          .delete(`/api/entregas/${id}/vuelta`)
          .set(auth(tokens.renter)),
        acceptReturn(id, tokens.oscar),
      ]);

      const saved = await findReturn(id);
      if (accepted.status === 200) {
        expect(cancelled.status).toBe(409);
        expect(saved?.status).toBe('assigned');
      } else {
        expect(cancelled.status).toBe(200);
        expect(accepted.body).toEqual({ error: NO_LONGER_NEEDED });
        expect(saved).toBeNull();
      }
    }
  });

  it('never leaves a rider on a rental the renter has just finished himself', async () => {
    for (let round = 0; round < 5; round += 1) {
      await resetDb();
      const { id, tokens } = await setUpReturn();

      const [returned, accepted] = await Promise.all([
        request(app)
          .post(`/api/entregas/${id}/devuelta`)
          .set(auth(tokens.renter)),
        acceptReturn(id, tokens.oscar),
      ]);

      const reservation = await prisma.reservation.findUnique({
        where: { id },
        include: { riderReturn: true },
      });
      if (accepted.status === 200) {
        expect(returned.status).toBe(409);
        expect(reservation?.status).toBe('in_progress');
      } else {
        expect(returned.status).toBe(200);
        expect(reservation?.status).toBe('finished');
        expect(reservation?.riderReturn).toBeNull();
      }
    }
  });

  it('returns 404 to the renter and the owner, even if they are riders', async () => {
    const { id, tokens } = await setUpReturn();

    for (const token of [tokens.renter, tokens.owner]) {
      const response = await acceptReturn(id, token);
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: NOT_FOUND });
    }
    expect((await findReturn(id))?.riderId).toBeNull();
  });

  it('returns 404 for an id that is not a reservation', async () => {
    const { tokens } = await setUpReturn();

    for (const id of [
      'no-es-un-uuid',
      '00000000-0000-4000-8000-000000000000',
    ]) {
      expect((await acceptReturn(id, tokens.oscar)).status).toBe(404);
    }
  });

  it('returns 401 without a session and 403 to a regular account', async () => {
    const { id, oscar, tokens } = await setUpReturn();
    expect((await acceptReturn(id)).status).toBe(401);

    await prisma.user.update({
      where: { id: oscar.id },
      data: { isRider: false },
    });
    const response = await acceptReturn(id, tokens.oscar);
    expect(response.status).toBe(403);
    expect((await findReturn(id))?.riderId).toBeNull();
  });
});

describe('«Hechas» y ganancias con ida y vuelta', () => {
  it('lists the outbound and the return of the same reservation and adds both fees', async () => {
    const { id, tokens } = await setUpReturn();
    // rita hizo la ida y ahora también la vuelta.
    await acceptReturn(id, tokens.rita);
    for (const status of ['picked_up', 'on_the_way']) {
      await advanceReturn(id, tokens.rita, { status });
    }
    const delivered = await advanceReturn(id, tokens.rita, {
      status: 'delivered',
      code: RETURN_CODE,
    });
    expect(delivered.status).toBe(200);

    const done = await getAs('/trabajos/hechos', tokens.rita);
    expect(done.status).toBe(200);
    expect(
      done.body.jobs.map(({ id: jobId, leg }: { id: string; leg: string }) => [
        jobId,
        leg,
      ]),
    ).toEqual(
      expect.arrayContaining([
        [id, 'outbound'],
        [id, 'return'],
      ]),
    );
    expect(done.body.jobs).toHaveLength(2);
    expect(returnJobs(done.body)[0]).toMatchObject({
      fee: '5.00',
      deliveredAt: expect.any(String),
    });
    expect(
      returnJobs((await getAs('/trabajos/mios', tokens.rita)).body),
    ).toEqual([]);

    const earnings = await getAs('/trabajos/ganancias', tokens.rita);
    expect(earnings.body.total).toEqual({ amount: '10.00', deliveries: 2 });
    expect(earnings.body.week).toEqual({ amount: '10.00', deliveries: 2 });
  });
});
