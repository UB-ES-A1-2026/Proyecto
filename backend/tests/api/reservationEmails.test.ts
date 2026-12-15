import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { sendMail } from '../../src/services/mailGateway.js';
import { capture, release } from '../../src/services/paymentGateway.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation, dayInSpain } from '../helpers/reservations.js';
import { confirmDeliveryPhotos } from '../helpers/statePhotos.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

// La pasarela de correo, espiada: así se comprueba a quién se escribe y con qué asunto.
vi.mock('../../src/services/mailGateway.js', () => ({
  sendMail: vi.fn(async () => {}),
}));

// La pasarela de pago de verdad, pero espiada: así se fuerzan los fallos de cobro y de fianza.
vi.mock('../../src/services/paymentGateway.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/paymentGateway.js')
    >();
  return {
    ...actual,
    capture: vi.fn(actual.capture),
    release: vi.fn(actual.release),
  };
});

// Correos de la solicitud (US-06.04, #472): aceptar, «Ya tengo el objeto» (o la entrega del rider)
// y «He devuelto el objeto».
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026

const sendMailMock = vi.mocked(sendMail);

beforeEach(async () => {
  await resetDb();
  sendMailMock.mockReset();
  sendMailMock.mockResolvedValue(undefined);
  vi.mocked(capture).mockClear();
  vi.mocked(release).mockClear();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana es la propietaria del «Taladro» y bruno el arrendatario.
async function setUp(status: 'pending' | 'paid' | 'in_progress') {
  const owner = await createTestUser();
  const renter = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const item = await createTestItem(owner.id, {
    title: 'Taladro',
    homeDelivery: true,
  });
  const reservation = await createTestReservation(item.id, renter.id, {
    status,
    // Empieza hoy: el objeto solo se entrega desde la fecha de inicio (bug #737).
    startDate: dayInSpain(0),
    endDate: dayInSpain(2),
  });
  if (status !== 'pending') {
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: {
        deliveryMode: 'home',
        delivery: {
          create:
            status === 'in_progress'
              ? { status: 'delivered', deliveredAt: new Date() }
              : {},
        },
      },
    });
    // Sin las fotos de la entrega confirmadas no se entrega ni se recoge (US-09.02).
    await confirmDeliveryPhotos(reservation.id, owner.id);
  }
  return {
    reservation,
    ownerToken: await loginAs('ana@rentit.test'),
    renterToken: await loginAs('bruno@rentit.test'),
  };
}

function post(path: string, token: string) {
  return request(app).post(path).set('Authorization', `Bearer ${token}`);
}

describe('aceptar una solicitud', () => {
  it('escribe una vez al arrendatario con el asunto de la historia', async () => {
    const { reservation, ownerToken } = await setUp('pending');

    const response = await post(
      `/api/reservas/${reservation.id}/aceptar`,
      ownerToken,
    );

    expect(response.status).toBe(200);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock.mock.calls[0]?.[0]).toMatchObject({
      kind: 'accepted',
      to: 'bruno@rentit.test',
      subject: 'Han aceptado tu solicitud de Taladro',
    });
    expect(sendMailMock.mock.calls[0]?.[0].text).toContain(
      `pestana=enviadas&solicitud=${reservation.id}`,
    );
  });

  it('rechazar no escribe a nadie', async () => {
    const { reservation, ownerToken } = await setUp('pending');

    const response = await post(
      `/api/reservas/${reservation.id}/rechazar`,
      ownerToken,
    );

    expect(response.status).toBe(200);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('si no es el propietario (403) no escribe a nadie', async () => {
    const { reservation, renterToken } = await setUp('pending');

    const response = await post(
      `/api/reservas/${reservation.id}/aceptar`,
      renterToken,
    );

    expect(response.status).toBe(403);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('si ya no está pendiente (409) no escribe a nadie', async () => {
    const { reservation, ownerToken } = await setUp('pending');
    await post(`/api/reservas/${reservation.id}/aceptar`, ownerToken);
    sendMailMock.mockClear();

    const response = await post(
      `/api/reservas/${reservation.id}/aceptar`,
      ownerToken,
    );

    expect(response.status).toBe(409);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('si el correo falla, la solicitud queda aceptada y responde 200', async () => {
    const { reservation, ownerToken } = await setUp('pending');
    sendMailMock.mockRejectedValue(new Error('Resend caído'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await post(
      `/api/reservas/${reservation.id}/aceptar`,
      ownerToken,
    );

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('accepted');
    const saved = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(saved.status).toBe('accepted');
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('«Ya tengo el objeto»', () => {
  it('escribe una vez al propietario', async () => {
    const { reservation, renterToken } = await setUp('paid');

    const response = await post(
      `/api/entregas/${reservation.id}/recibida`,
      renterToken,
    );

    expect(response.status).toBe(200);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock.mock.calls[0]?.[0]).toMatchObject({
      kind: 'received',
      to: 'ana@rentit.test',
      subject: 'bruno ya tiene tu Taladro',
    });
    expect(sendMailMock.mock.calls[0]?.[0].text).toContain(
      `pestana=recibidas&solicitud=${reservation.id}`,
    );
  });

  it('si lo marca quien no es el arrendatario (403) no escribe a nadie', async () => {
    const { reservation, ownerToken } = await setUp('paid');

    const response = await post(
      `/api/entregas/${reservation.id}/recibida`,
      ownerToken,
    );

    expect(response.status).toBe(403);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('si el correo falla, la entrega queda hecha y responde 200', async () => {
    const { reservation, renterToken } = await setUp('paid');
    sendMailMock.mockRejectedValue(new Error('Resend caído'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await post(
      `/api/entregas/${reservation.id}/recibida`,
      renterToken,
    );

    expect(response.status).toBe(200);
    const saved = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
      include: { delivery: true },
    });
    expect(saved.delivery?.status).toBe('delivered');
    error.mockRestore();
  });
});

describe('entrega del rider', () => {
  // Con rider, rita lleva la entrega hasta «En camino» y solo falta el código del arrendatario.
  async function setUpRider() {
    const base = await setUp('paid');
    const rider = await createTestUser({
      username: 'rita',
      email: 'rita@rentit.test',
    });
    await prisma.reservation.update({
      where: { id: base.reservation.id },
      data: {
        deliveryMode: 'rider',
        delivery: {
          update: {
            riderId: rider.id,
            deliveryCode: '048213',
            status: 'on_the_way',
            assignedAt: new Date(),
          },
        },
      },
    });
    return { ...base, riderToken: await loginAs('rita@rentit.test') };
  }

  function deliver(id: string, token: string, code = '048213') {
    return post(`/api/entregas/${id}/estado`, token).send({
      status: 'delivered',
      code,
    });
  }

  it('escribe una vez al propietario cuando el rider marca entregada', async () => {
    const { reservation, riderToken } = await setUpRider();

    const response = await deliver(reservation.id, riderToken);

    expect(response.status).toBe(200);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock.mock.calls[0]?.[0]).toMatchObject({
      kind: 'received',
      to: 'ana@rentit.test',
      subject: 'bruno ya tiene tu Taladro',
    });
  });

  it('no vuelve a escribir si se repite la entrega (409)', async () => {
    const { reservation, riderToken } = await setUpRider();
    await deliver(reservation.id, riderToken);
    sendMailMock.mockClear();

    const again = await deliver(reservation.id, riderToken);

    expect(again.status).toBe(409);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('con un código incorrecto (400) no escribe a nadie', async () => {
    const { reservation, riderToken } = await setUpRider();

    const response = await deliver(reservation.id, riderToken, '111111');

    expect(response.status).toBe(400);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('los pasos anteriores a «Entregada» no escriben a nadie', async () => {
    const { reservation, riderToken } = await setUpRider();
    await prisma.delivery.update({
      where: { reservationId: reservation.id },
      data: { status: 'assigned' },
    });

    const response = await post(
      `/api/entregas/${reservation.id}/estado`,
      riderToken,
    ).send({ status: 'picked_up' });

    expect(response.status).toBe(200);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('si el correo falla, la entrega queda hecha y responde 200', async () => {
    const { reservation, riderToken } = await setUpRider();
    sendMailMock.mockRejectedValue(new Error('Resend caído'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await deliver(reservation.id, riderToken);

    expect(response.status).toBe(200);
    const saved = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
      include: { delivery: true },
    });
    expect(saved.delivery?.status).toBe('delivered');
    expect(saved.status).toBe('in_progress');
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('«He devuelto el objeto»', () => {
  // Desde US-09.01, devolver ya no mueve la fianza (se queda 48 h por si hay incidencia), así que
  // aquí ya no hay 502 de Stripe: con la fianza retenida también responde 200 y escribe una vez.
  it('con la fianza retenida no la libera y escribe una vez al propietario', async () => {
    const { reservation, renterToken } = await setUp('in_progress');
    await prisma.payment.create({
      data: {
        reservationId: reservation.id,
        rentalAmount: 15,
        depositAmount: 30,
        status: 'paid',
        depositStatus: 'held',
        depositReference: 'pi_fianza',
        rentalReference: 'pi_alquiler',
      },
    });

    const response = await post(
      `/api/entregas/${reservation.id}/devuelta`,
      renterToken,
    );

    expect(response.status).toBe(200);
    expect(release).not.toHaveBeenCalled();
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock.mock.calls[0]?.[0]).toMatchObject({ kind: 'returned' });
  });

  it('escribe una vez al propietario', async () => {
    const { reservation, renterToken } = await setUp('in_progress');

    const response = await post(
      `/api/entregas/${reservation.id}/devuelta`,
      renterToken,
    );

    expect(response.status).toBe(200);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock.mock.calls[0]?.[0]).toMatchObject({
      kind: 'returned',
      to: 'ana@rentit.test',
      subject: 'bruno ha devuelto tu Taladro',
    });
  });

  it('si el alquiler no está en curso (409) no escribe a nadie', async () => {
    const { reservation, renterToken } = await setUp('paid');

    const response = await post(
      `/api/entregas/${reservation.id}/devuelta`,
      renterToken,
    );

    expect(response.status).toBe(409);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('si el correo falla, la reserva queda finalizada y responde 200', async () => {
    const { reservation, renterToken } = await setUp('in_progress');
    sendMailMock.mockRejectedValue(new Error('Resend caído'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await post(
      `/api/entregas/${reservation.id}/devuelta`,
      renterToken,
    );

    expect(response.status).toBe(200);
    const saved = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(saved.status).toBe('finished');
    error.mockRestore();
  });
});

describe('cuando la acción no llega a completarse no se escribe a nadie', () => {
  it('aceptar una solicitud vencida (409) no escribe', async () => {
    const { reservation, ownerToken } = await setUp('pending');
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const response = await post(
      `/api/reservas/${reservation.id}/aceptar`,
      ownerToken,
    );

    expect(response.status).toBe(409);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('aceptar con el cobro fallido (502) no escribe', async () => {
    const { reservation, ownerToken } = await setUp('pending');
    await prisma.payment.create({
      data: {
        reservationId: reservation.id,
        rentalAmount: 15,
        depositAmount: 30,
        depositStatus: 'pending',
        rentalReference: 'simulado_a',
      },
    });
    vi.mocked(capture).mockRejectedValueOnce(new Error('Stripe caído'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await post(
      `/api/reservas/${reservation.id}/aceptar`,
      ownerToken,
    );

    expect(response.status).toBe(502);
    expect(sendMailMock).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('aceptar con una competidora solapada escribe una sola vez, a quien se acepta', async () => {
    const { reservation, ownerToken } = await setUp('pending');
    const carla = await createTestUser({
      username: 'carla',
      email: 'carla@rentit.test',
    });
    const competitor = await createTestReservation(
      reservation.itemId,
      carla.id,
      { startDate: dayInSpain(1), endDate: dayInSpain(3) },
    );

    const response = await post(
      `/api/reservas/${reservation.id}/aceptar`,
      ownerToken,
    );

    expect(response.status).toBe(200);
    const rejected = await prisma.reservation.findUniqueOrThrow({
      where: { id: competitor.id },
    });
    expect(rejected.status).toBe('rejected');
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock.mock.calls[0]?.[0].to).toBe('bruno@rentit.test');
  });

  it('«Ya tengo el objeto» con rider (409) no escribe', async () => {
    const { reservation, renterToken } = await setUp('paid');
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { deliveryMode: 'rider' },
    });

    const response = await post(
      `/api/entregas/${reservation.id}/recibida`,
      renterToken,
    );

    expect(response.status).toBe(409);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('«Ya tengo el objeto» sin estar pagada (409) no escribe', async () => {
    const { reservation, renterToken } = await setUp('paid');
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { status: 'accepted' },
    });

    const response = await post(
      `/api/entregas/${reservation.id}/recibida`,
      renterToken,
    );

    expect(response.status).toBe(409);
    expect(sendMailMock).not.toHaveBeenCalled();
  });
});
