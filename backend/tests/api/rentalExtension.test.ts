// POST /api/reservas/:id/ampliacion (US-04.06 Pedir más días de un alquiler en curso, #65) y lo que
// cambia en GET /api/usuarios/me/reservas: contrato en el comentario «Contrato de la API» de #65.
// Tarea #778: tests de la API de la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import * as rentalExtensionRepository from '../../src/repositories/rentalExtensionRepository.js';
import {
  authorizeExtension,
  PaymentDeclinedError,
  PaymentGatewayError,
  release,
  releaseOrRefund,
} from '../../src/services/paymentGateway.js';
import { todayInSpain } from '../../src/services/reservationService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

vi.mock('../../src/services/paymentGateway.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/paymentGateway.js')
    >();
  return {
    ...actual,
    authorizeExtension: vi.fn(actual.authorizeExtension),
    release: vi.fn(actual.release),
    // Tarea #781: el bloqueo de la ampliación se suelta o se reembolsa. Generado con asistencia de IA – revisado por Alex, 14/12/2026
    releaseOrRefund: vi.fn(actual.releaseOrRefund),
  };
});

vi.mock(
  '../../src/repositories/rentalExtensionRepository.js',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../src/repositories/rentalExtensionRepository.js')
      >();
    return {
      ...actual,
      findReservationForExtension: vi.fn(actual.findReservationForExtension),
      insertExtensionIfAllowed: vi.fn(actual.insertExtensionIfAllowed),
    };
  },
);

const HOURS_48 = 48 * 60 * 60 * 1000;
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

// «AAAA-MM-DD» a N días de hoy en España.
function day(offset: number): string {
  const date = new Date(`${todayInSpain()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

// «16 de diciembre de 2026», como en el aviso.
function longDate(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  return `${date.getUTCDate()} de ${MONTHS[date.getUTCMonth()]} de ${date.getUTCFullYear()}`;
}

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

function postExtension(token: string | null, id: string, body: object) {
  const call = request(app).post(`/api/reservas/${id}/ampliacion`);
  return (token ? call.set('Authorization', `Bearer ${token}`) : call).send(
    body,
  );
}

function getMyReservations(token: string) {
  return request(app)
    .get('/api/usuarios/me/reservas')
    .set('Authorization', `Bearer ${token}`);
}

// ana tiene el patinete (10 €/día) y bruno lo tiene alquilado: empezó ayer y acaba mañana.
async function setUp(
  options: {
    status?: 'in_progress' | 'paid' | 'finished';
    startDate?: string;
    endDate?: string;
    totalPrice?: number;
    // undefined: pago con referencia de la pasarela; null: pago sin pasarela (demo).
    rentalReference?: string | null;
  } = {},
) {
  const ana = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const carla = await createTestUser({
    username: 'carla',
    email: 'carla@rentit.test',
  });
  const item = await createTestItem(ana.id, {
    title: 'Patinete eléctrico plegable',
    dailyPrice: 10,
    deposit: 60,
  });
  const reservation = await createTestReservation(item.id, bruno.id, {
    startDate: options.startDate ?? day(-1),
    endDate: options.endDate ?? day(1),
    totalPrice: options.totalPrice ?? 30,
    status: options.status ?? 'in_progress',
  });
  const rentalReference =
    options.rentalReference === undefined
      ? `simulado_${randomUUID()}`
      : options.rentalReference;
  await prisma.payment.create({
    data: {
      reservationId: reservation.id,
      rentalAmount: options.totalPrice ?? 30,
      depositAmount: 60,
      status: 'paid',
      depositStatus: 'collected',
      rentalReference,
    },
  });
  return {
    ana,
    bruno,
    carla,
    item,
    reservation,
    rentalReference,
    brunoToken: await loginAs('bruno@rentit.test'),
  };
}

beforeEach(async () => {
  await resetDb();
  vi.mocked(authorizeExtension).mockClear();
  vi.mocked(release).mockClear();
  vi.mocked(releaseOrRefund).mockClear();
  vi.mocked(rentalExtensionRepository.findReservationForExtension).mockClear();
  vi.mocked(rentalExtensionRepository.insertExtensionIfAllowed).mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('POST /api/reservas/:id/ampliacion', () => {
  it('201: bloquea el importe, guarda la ampliación pendiente y avisa al propietario sin cambiar la fecha de fin', async () => {
    const { ana, reservation, rentalReference, brunoToken } = await setUp();
    const before = Date.now();

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(201);
    const extension = await prisma.rentalExtension.findFirstOrThrow({
      where: { reservationId: reservation.id },
    });
    expect(extension.status).toBe('pending');
    expect(extension.previousEndDate.toISOString().slice(0, 10)).toBe(day(1));
    expect(extension.newEndDate.toISOString().slice(0, 10)).toBe(day(3));
    expect(extension.amount.toFixed(2)).toBe('20.00');
    expect(extension.paymentReference).toMatch(/^simulado_ampliacion_/);
    expect(extension.respondedAt).toBeNull();
    expect(extension.expiresAt.getTime() - extension.createdAt.getTime()).toBe(
      HOURS_48,
    );
    expect(extension.createdAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(authorizeExtension).toHaveBeenCalledWith(
      rentalReference,
      2000,
      extension.id,
    );

    expect(response.body).toMatchObject({
      id: reservation.id,
      item: { title: 'Patinete eléctrico plegable', dailyPrice: '10.00' },
      endDate: day(1),
      totalPrice: '30.00',
      status: 'in_progress',
      canRequestExtension: false,
    });
    expect(response.body.extension).toEqual({
      id: extension.id,
      previousEndDate: day(1),
      newEndDate: day(3),
      extraDays: 2,
      amount: '20.00',
      status: 'pending',
      expiresAt: extension.expiresAt.toISOString(),
      createdAt: extension.createdAt.toISOString(),
      respondedAt: null,
    });
    expect(JSON.stringify(response.body)).not.toContain(
      extension.paymentReference,
    );

    const stored = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(stored.endDate.toISOString().slice(0, 10)).toBe(day(1));
    expect(stored.totalPrice.toFixed(2)).toBe('30.00');

    const notices = await prisma.notification.findMany({
      where: { type: 'extension_requested' },
    });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      userId: ana.id,
      reservationId: reservation.id,
      message: `bruno quiere quedarse Patinete eléctrico plegable hasta el ${longDate(day(3))}`,
    });
  });

  it('1 día más cuesta un día de alquiler', async () => {
    const { reservation, brunoToken } = await setUp();

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(2),
    });

    expect(response.status).toBe(201);
    expect(response.body.extension).toMatchObject({
      extraDays: 1,
      amount: '10.00',
    });
  });

  it('400 si falta la fecha o no es AAAA-MM-DD válida', async () => {
    const { reservation, brunoToken } = await setUp();

    for (const body of [
      {},
      { endDate: 'mañana' },
      { endDate: '2036-02-30' },
      { endDate: 20361201 },
    ]) {
      const response = await postExtension(brunoToken, reservation.id, body);
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: 'Elige la nueva fecha de fin.',
        field: 'endDate',
      });
    }
    expect(authorizeExtension).not.toHaveBeenCalled();
  });

  it('400 si la nueva fecha no es posterior a la fecha de fin actual', async () => {
    const { reservation, brunoToken } = await setUp();

    for (const endDate of [day(1), day(0)]) {
      const response = await postExtension(brunoToken, reservation.id, {
        endDate,
      });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: 'La nueva fecha de fin tiene que ser posterior a la actual.',
        field: 'endDate',
      });
    }
    expect(await prisma.rentalExtension.count()).toBe(0);
  });

  it('400 si el nuevo precio total no cabe en la BD', async () => {
    const { reservation, brunoToken } = await setUp({
      totalPrice: 99_999_990,
    });

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: 'El periodo es demasiado largo: revisa la fecha de fin.',
      field: 'endDate',
    });
    expect(authorizeExtension).not.toHaveBeenCalled();
  });

  // Límite razonable aunque el importe quepa (un objeto barato y una fecha muy lejana): como mucho un
  // año desde hoy, lo mismo que deja consultar la demanda (US-04.07).
  it('400 si la nueva fecha de fin está a más de un año de hoy; un año justo sí se puede', async () => {
    const { reservation, brunoToken } = await setUp();

    for (const endDate of [day(366), '9999-12-31']) {
      const response = await postExtension(brunoToken, reservation.id, {
        endDate,
      });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: 'El periodo es demasiado largo: revisa la fecha de fin.',
        field: 'endDate',
      });
    }
    expect(authorizeExtension).not.toHaveBeenCalled();

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(365),
    });
    expect(response.status).toBe(201);
    expect(response.body.extension.extraDays).toBe(364);
  });

  it('409 si otra reserva pagada, aceptada o en curso ocupa alguno de los días nuevos', async () => {
    const { item, carla, reservation, brunoToken } = await setUp();
    await createTestReservation(item.id, carla.id, {
      startDate: day(3),
      endDate: day(4),
      status: 'paid',
    });

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: 'El objeto no está disponible en esas fechas.',
      field: 'endDate',
    });
    expect(authorizeExtension).not.toHaveBeenCalled();
    expect(await prisma.rentalExtension.count()).toBe(0);
  });

  it('sin 409 si lo que solapa es una solicitud pendiente o rechazada, o una reserva que empieza después', async () => {
    const { item, carla, reservation, brunoToken } = await setUp();
    const dani = await createTestUser({
      username: 'dani',
      email: 'dani@rentit.test',
    });
    const eva = await createTestUser({
      username: 'eva',
      email: 'eva@rentit.test',
    });
    await createTestReservation(item.id, carla.id, {
      startDate: day(2),
      endDate: day(3),
      status: 'pending',
    });
    await createTestReservation(item.id, dani.id, {
      startDate: day(2),
      endDate: day(2),
      status: 'rejected',
    });
    await createTestReservation(item.id, eva.id, {
      startDate: day(4),
      endDate: day(5),
      status: 'paid',
    });

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(201);
  });

  it('409 si la reserva no está en curso o su fecha de fin ya ha pasado', async () => {
    for (const options of [
      { status: 'paid' as const, startDate: day(2), endDate: day(4) },
      { status: 'finished' as const },
      { status: 'in_progress' as const, startDate: day(-3), endDate: day(-1) },
    ]) {
      await resetDb();
      const { reservation, brunoToken } = await setUp(options);

      const response = await postExtension(brunoToken, reservation.id, {
        endDate: day(6),
      });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: 'Solo se pueden pedir más días de un alquiler en curso.',
      });
    }
    expect(authorizeExtension).not.toHaveBeenCalled();
  });

  it('409 si ya hay una ampliación pendiente', async () => {
    const { reservation, brunoToken } = await setUp();
    expect(
      (await postExtension(brunoToken, reservation.id, { endDate: day(2) }))
        .status,
    ).toBe(201);

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: 'Ya has pedido más días para este alquiler.',
    });
    expect(authorizeExtension).toHaveBeenCalledTimes(1);
    expect(await prisma.rentalExtension.count()).toBe(1);
  });

  it('si la pendiente ya estaba vencida, la caduca, suelta su bloqueo y deja pedir otra', async () => {
    const { reservation, brunoToken } = await setUp();
    const old = await prisma.rentalExtension.create({
      data: {
        reservationId: reservation.id,
        previousEndDate: new Date(`${day(1)}T00:00:00.000Z`),
        newEndDate: new Date(`${day(2)}T00:00:00.000Z`),
        amount: 10,
        paymentReference: 'simulado_ampliacion_vieja',
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(201);
    const stored = await prisma.rentalExtension.findUniqueOrThrow({
      where: { id: old.id },
    });
    expect(stored.status).toBe('expired');
    expect(stored.respondedAt).not.toBeNull();
    expect(releaseOrRefund).toHaveBeenCalledWith('simulado_ampliacion_vieja');
    expect(response.body.extension.newEndDate).toBe(day(3));
  });

  it('403 si quien la pide no es el arrendatario, también el propietario', async () => {
    const { reservation } = await setUp();

    for (const email of ['ana@rentit.test', 'carla@rentit.test']) {
      const response = await postExtension(
        await loginAs(email),
        reservation.id,
        { endDate: day(3) },
      );
      expect(response.status).toBe(403);
      expect(response.body).toEqual({
        error: 'Solo quien tiene alquilado el objeto puede pedir más días.',
      });
    }
    expect(await prisma.rentalExtension.count()).toBe(0);
  });

  it('404 con un id que no es un UUID o una reserva que no existe', async () => {
    const { brunoToken } = await setUp();

    for (const id of ['no-es-un-id', randomUUID()]) {
      const response = await postExtension(brunoToken, id, {
        endDate: day(3),
      });
      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: 'No hemos encontrado este alquiler.',
      });
    }
  });

  it('401 sin sesión', async () => {
    const { reservation } = await setUp();

    const response = await postExtension(null, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(401);
  });

  it('402 si la tarjeta guardada rechaza el bloqueo, sin guardar nada', async () => {
    const { reservation, brunoToken } = await setUp();
    vi.mocked(authorizeExtension).mockRejectedValueOnce(
      new PaymentDeclinedError('Tu banco pide verificar el pago.'),
    );

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(402);
    expect(response.body).toEqual({
      error: 'No se ha podido bloquear el importe. Inténtalo de nuevo.',
    });
    expect(await prisma.rentalExtension.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('502 si la pasarela no responde, sin guardar nada', async () => {
    const { reservation, brunoToken } = await setUp();
    vi.mocked(authorizeExtension).mockRejectedValueOnce(
      new PaymentGatewayError('Error de Stripe (api_error)'),
    );

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      error: 'No se ha podido bloquear el importe. Inténtalo de nuevo.',
    });
    expect(await prisma.rentalExtension.count()).toBe(0);
  });

  it('si la inserción falla después de bloquear, suelta ese bloqueo', async () => {
    const { reservation, brunoToken } = await setUp();
    vi.mocked(
      rentalExtensionRepository.insertExtensionIfAllowed,
    ).mockRejectedValueOnce(new Error('BD caída'));

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(500);
    const { reference } =
      await vi.mocked(authorizeExtension).mock.results[0]!.value;
    expect(release).toHaveBeenCalledWith(reference);
    expect(await prisma.rentalExtension.count()).toBe(0);
  });

  it('si la reserva cambia entre la comprobación y la inserción, suelta el bloqueo y responde 409', async () => {
    const { reservation, brunoToken } = await setUp();
    // La comprobación previa ve la reserva en curso; al insertar ya se ha devuelto.
    const find = vi
      .mocked(rentalExtensionRepository.findReservationForExtension)
      .getMockImplementation()!;
    vi.mocked(
      rentalExtensionRepository.findReservationForExtension,
    ).mockImplementationOnce(async (id) => {
      const found = await find(id);
      await prisma.reservation.update({
        where: { id: reservation.id },
        data: { status: 'finished' },
      });
      return found;
    });

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: 'Solo se pueden pedir más días de un alquiler en curso.',
    });
    const { reference } =
      await vi.mocked(authorizeExtension).mock.results[0]!.value;
    expect(release).toHaveBeenCalledWith(reference);
    expect(await prisma.rentalExtension.count()).toBe(0);
  });

  it('si otra reserva ocupa los días entre la comprobación y la inserción, suelta el bloqueo y responde 409', async () => {
    const { item, carla, reservation, brunoToken } = await setUp();
    const insert = vi
      .mocked(rentalExtensionRepository.insertExtensionIfAllowed)
      .getMockImplementation()!;
    vi.mocked(
      rentalExtensionRepository.insertExtensionIfAllowed,
    ).mockImplementationOnce(async (...args) => {
      await createTestReservation(item.id, carla.id, {
        startDate: day(2),
        endDate: day(2),
        status: 'accepted',
      });
      return insert(...args);
    });

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: 'El objeto no está disponible en esas fechas.',
      field: 'endDate',
    });
    expect(release).toHaveBeenCalledTimes(1);
    expect(await prisma.rentalExtension.count()).toBe(0);
  });

  it('dos peticiones a la vez: una 201 y otra 409, una sola pendiente y el bloqueo de la otra se suelta', async () => {
    const { reservation, brunoToken } = await setUp();

    const responses = await Promise.all([
      postExtension(brunoToken, reservation.id, { endDate: day(2) }),
      postExtension(brunoToken, reservation.id, { endDate: day(3) }),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    const extensions = await prisma.rentalExtension.findMany({
      where: { reservationId: reservation.id },
    });
    expect(extensions).toHaveLength(1);
    expect(extensions[0]!.status).toBe('pending');
    // Cada bloqueo hecho que no es el de la fila guardada se ha soltado.
    const references = await Promise.all(
      vi
        .mocked(authorizeExtension)
        .mock.results.map(
          async ({ value }) => (await value) as { reference: string },
        ),
    );
    const orphans = references
      .map(({ reference }) => reference)
      .filter((reference) => reference !== extensions[0]!.paymentReference);
    expect(
      vi.mocked(release).mock.calls.map(([reference]) => reference),
    ).toEqual(orphans);
  });

  it('si la segunda pasa la comprobación previa a la vez que la primera, al guardar responde 409 y suelta su bloqueo', async () => {
    const { reservation, brunoToken } = await setUp();
    expect(
      (await postExtension(brunoToken, reservation.id, { endDate: day(2) }))
        .status,
    ).toBe(201);
    // La segunda comprobó antes de que la primera guardara: no vio ninguna pendiente.
    const find = vi
      .mocked(rentalExtensionRepository.findReservationForExtension)
      .getMockImplementation()!;
    vi.mocked(
      rentalExtensionRepository.findReservationForExtension,
    ).mockImplementationOnce(async (id) => {
      const found = await find(id);
      return found && { ...found, extensions: [] };
    });

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: 'Ya has pedido más días para este alquiler.',
    });
    const { reference } =
      await vi.mocked(authorizeExtension).mock.results[1]!.value;
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(reference);
    expect(await prisma.rentalExtension.count()).toBe(1);
  });

  it('alquiler sin referencia de pasarela (demo): 201 sin llamar a la pasarela y sin referencia', async () => {
    const { reservation, brunoToken } = await setUp({ rentalReference: null });

    const response = await postExtension(brunoToken, reservation.id, {
      endDate: day(3),
    });

    expect(response.status).toBe(201);
    expect(authorizeExtension).not.toHaveBeenCalled();
    const extension = await prisma.rentalExtension.findFirstOrThrow();
    expect(extension.paymentReference).toBeNull();
  });
});

describe('GET /api/usuarios/me/reservas con ampliaciones', () => {
  it('sin ampliaciones: extension null, el arrendatario puede pedir y el propietario no, con el precio por día', async () => {
    const { reservation, brunoToken } = await setUp();

    const sent = (await getMyReservations(brunoToken)).body.sent;
    const received = (await getMyReservations(await loginAs('ana@rentit.test')))
      .body.received;

    expect(sent[0]).toMatchObject({
      id: reservation.id,
      item: { dailyPrice: '10.00' },
      extension: null,
      canRequestExtension: true,
    });
    expect(received[0]).toMatchObject({
      id: reservation.id,
      item: { dailyPrice: '10.00' },
      extension: null,
      canRequestExtension: false,
    });
  });

  it('las dos listas llevan la última ampliación, y con una pendiente el arrendatario ya no puede pedir otra', async () => {
    const { reservation, brunoToken } = await setUp();
    await prisma.rentalExtension.create({
      data: {
        reservationId: reservation.id,
        previousEndDate: new Date(`${day(1)}T00:00:00.000Z`),
        newEndDate: new Date(`${day(2)}T00:00:00.000Z`),
        amount: 10,
        status: 'rejected',
        expiresAt: new Date(Date.now() + HOURS_48),
        respondedAt: new Date(),
        createdAt: new Date(Date.now() - 60_000),
      },
    });
    await postExtension(brunoToken, reservation.id, { endDate: day(3) });

    const sent = (await getMyReservations(brunoToken)).body.sent;
    const received = (await getMyReservations(await loginAs('ana@rentit.test')))
      .body.received;

    for (const card of [sent[0], received[0]]) {
      expect(card.extension).toMatchObject({
        newEndDate: day(3),
        status: 'pending',
        amount: '20.00',
      });
      expect(card.canRequestExtension).toBe(false);
    }
  });

  it('una ampliación ya respondida no lleva plazo y deja pedir otra', async () => {
    const { reservation, brunoToken } = await setUp();
    await prisma.rentalExtension.create({
      data: {
        reservationId: reservation.id,
        previousEndDate: new Date(`${day(1)}T00:00:00.000Z`),
        newEndDate: new Date(`${day(2)}T00:00:00.000Z`),
        amount: 10,
        status: 'rejected',
        expiresAt: new Date(Date.now() + HOURS_48),
        respondedAt: new Date(),
      },
    });

    const [card] = (await getMyReservations(brunoToken)).body.sent;

    expect(card.extension).toMatchObject({
      status: 'rejected',
      expiresAt: null,
    });
    expect(card.canRequestExtension).toBe(true);
  });

  async function pendingExtension(
    reservationId: string,
    previousEnd: string,
    expiresAt: Date,
  ) {
    return prisma.rentalExtension.create({
      data: {
        reservationId,
        previousEndDate: new Date(`${previousEnd}T00:00:00.000Z`),
        newEndDate: new Date(`${day(5)}T00:00:00.000Z`),
        amount: 10,
        paymentReference: `simulado_ampliacion_${randomUUID()}`,
        expiresAt,
      },
    });
  }

  it('al leer, caduca la pendiente cuyo plazo de 48 h ha pasado y suelta su bloqueo', async () => {
    const { reservation, brunoToken } = await setUp();
    const extension = await pendingExtension(
      reservation.id,
      day(1),
      new Date(Date.now() - 1000),
    );

    const [card] = (await getMyReservations(brunoToken)).body.sent;

    expect(card.extension).toMatchObject({
      status: 'expired',
      expiresAt: null,
    });
    expect(card.extension.respondedAt).not.toBeNull();
    expect(card.canRequestExtension).toBe(true);
    expect(releaseOrRefund).toHaveBeenCalledWith(extension.paymentReference);
  });

  it('al leer el propietario, caduca la pendiente de un alquiler cuya fecha de fin ya ha pasado', async () => {
    const { reservation } = await setUp({
      startDate: day(-3),
      endDate: day(-1),
    });
    const extension = await pendingExtension(
      reservation.id,
      day(-1),
      new Date(Date.now() + HOURS_48),
    );

    const [card] = (await getMyReservations(await loginAs('ana@rentit.test')))
      .body.received;

    expect(card.extension.status).toBe('expired');
    expect(releaseOrRefund).toHaveBeenCalledWith(extension.paymentReference);
  });

  it('al leer, caduca la pendiente de una reserva ya devuelta', async () => {
    const { reservation, brunoToken } = await setUp({ status: 'finished' });
    const extension = await pendingExtension(
      reservation.id,
      day(1),
      new Date(Date.now() + HOURS_48),
    );

    const [card] = (await getMyReservations(brunoToken)).body.sent;

    expect(card.extension.status).toBe('expired');
    expect(card.canRequestExtension).toBe(false);
    expect(releaseOrRefund).toHaveBeenCalledWith(extension.paymentReference);
  });

  it('no toca las pendientes que no han vencido ni las de otras personas', async () => {
    const { reservation, brunoToken } = await setUp();
    await pendingExtension(
      reservation.id,
      day(1),
      new Date(Date.now() + HOURS_48),
    );

    await getMyReservations(await loginAs('carla@rentit.test'));
    const [card] = (await getMyReservations(brunoToken)).body.sent;

    expect(card.extension.status).toBe('pending');
    expect(releaseOrRefund).not.toHaveBeenCalled();
  });

  it('si la pasarela no suelta el bloqueo al caducar, la lectura no falla', async () => {
    const { reservation, brunoToken } = await setUp();
    await pendingExtension(reservation.id, day(1), new Date(Date.now() - 1000));
    vi.mocked(releaseOrRefund).mockRejectedValueOnce(new Error('Stripe caído'));

    const response = await getMyReservations(brunoToken);

    expect(response.status).toBe(200);
    expect(response.body.sent[0].extension.status).toBe('expired');
  });
});
