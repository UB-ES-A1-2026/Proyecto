// Tarea #775: la devolución con rider como trabajo (US-10.05, #734). Lo que comparten
// riderReturnJobs.test.ts y riderReturnTracking.test.ts.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import request from 'supertest';
import { expect } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { createTestItem } from './items.js';
import { createTestReservation } from './reservations.js';
import { createTestRider, TEST_PASSWORD } from './users.js';

export const RENTER_ADDRESS = 'Carrer de Mallorca, 120, 3.º';
export const OWNER_ADDRESS = 'Carrer de Verdi, 12, 2.º 1.ª';
export const RETURN_CODE = '482193';

export async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

function rider(username: string) {
  return createTestRider('approved', {
    username,
    email: `${username}@rentit.test`,
  });
}

// ana es la propietaria (objeto en Gràcia) y bruno el arrendatario (en Eixample); los dos son
// también riders aceptados, para comprobar que nunca ven ni aceptan su propia vuelta. rita hizo la
// ida y el alquiler está «En curso»; oscar y roger son otros riders aceptados.
// `requested`: bruno ya ha pedido la vuelta (con la API, como el front). `rentalReference`: el pago
// del alquiler con la tarjeta guardada (null: de demo).
export async function setUpReturn({
  requested = true,
  rentalReference = 'pi_rent' as string | null,
} = {}) {
  const owner = await rider('ana');
  const renter = await rider('bruno');
  const rita = await rider('rita');
  const oscar = await rider('oscar');
  const roger = await rider('roger');
  const item = await createTestItem(owner.id, {
    title: 'Máquina de raclette',
    neighborhood: 'Gràcia',
    address: OWNER_ADDRESS,
    homeDelivery: true,
    riderDelivery: true,
  });
  const reservation = await createTestReservation(item.id, renter.id, {
    status: 'in_progress',
  });
  await prisma.reservation.update({
    where: { id: reservation.id },
    data: {
      deliveryMode: 'rider',
      delivery: {
        create: {
          riderId: rita.id,
          deliveryCode: '048213',
          deliveryAddress: RENTER_ADDRESS,
          deliveryNeighborhood: 'Eixample',
          fee: '5.00',
          slot: '09:00-11:00',
          status: 'delivered',
          assignedAt: new Date(),
          deliveredAt: new Date(),
        },
      },
      payment: {
        create: {
          rentalAmount: 15,
          depositAmount: 30,
          status: 'paid',
          depositStatus: 'held',
          depositReference: 'pi_fianza',
          rentalReference,
        },
      },
    },
  });

  const tokens = {
    owner: await loginAs('ana@rentit.test'),
    renter: await loginAs('bruno@rentit.test'),
    rita: await loginAs('rita@rentit.test'),
    oscar: await loginAs('oscar@rentit.test'),
    roger: await loginAs('roger@rentit.test'),
  };
  if (requested) {
    const asked = await request(app)
      .post(`/api/entregas/${reservation.id}/vuelta`)
      .set(auth(tokens.renter));
    expect(asked.status).toBe(201);
    // Un código conocido, para poder escribirlo como el rider.
    await prisma.riderReturn.update({
      where: { reservationId: reservation.id },
      data: { code: RETURN_CODE },
    });
  }

  return {
    id: reservation.id,
    item,
    owner,
    renter,
    rita,
    oscar,
    roger,
    tokens,
  };
}

export function acceptReturn(id: string, token?: string) {
  const call = request(app).post(`/api/trabajos/${id}/vuelta/aceptar`);
  return token ? call.set(auth(token)) : call;
}

export function advanceReturn(
  id: string,
  token: string,
  body: { status: string; code?: string },
) {
  return request(app)
    .post(`/api/entregas/${id}/vuelta/estado`)
    .set(auth(token))
    .send(body);
}

export function renewReturnCode(id: string, token: string) {
  return request(app)
    .post(`/api/entregas/${id}/vuelta/codigo`)
    .set(auth(token));
}

export function getAs(path: string, token: string) {
  return request(app).get(`/api${path}`).set(auth(token));
}

// Lleva la vuelta aceptada por `token` hasta «En camino», con la API.
export async function bringOnTheWay(id: string, token: string): Promise<void> {
  expect((await acceptReturn(id, token)).status).toBe(200);
  for (const status of ['picked_up', 'on_the_way']) {
    expect((await advanceReturn(id, token, { status })).status).toBe(200);
  }
}

export function findReturn(reservationId: string) {
  return prisma.riderReturn.findUnique({ where: { reservationId } });
}
