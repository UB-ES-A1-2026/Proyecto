// Tarea #761: GET /api/pagos/:id/recibo (US-07.03, #594). Generado con asistencia de IA – revisado por Alex, 14/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import { createTestUser, TEST_PASSWORD } from '../helpers/users.js';

const NOT_FOUND = 'No hemos encontrado este pago.';
const FORBIDDEN =
  'Solo el arrendatario de este pago puede descargar su recibo.';

beforeEach(async () => {
  await resetDb();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// Supertest no sabe leer application/pdf: lo junta en un Buffer.
function getReceipt(paymentId: string, token?: string) {
  const call = request(app)
    .get(`/api/pagos/${paymentId}/recibo`)
    .buffer(true)
    .parse((response, callback) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => callback(null, Buffer.concat(chunks)));
    });
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
}

// El cuerpo como texto (WinAnsi ≈ latin1) y los errores como JSON.
function pdfText(body: Buffer): string {
  return body.toString('latin1');
}
function errorOf(body: Buffer): string {
  return (JSON.parse(body.toString('utf8')) as { error: string }).error;
}
// Un texto del PDF tal como va en su `(…) Tj`, codificado en WinAnsi (€ = 0x80).
function tj(text: string): string {
  return `(${text.replace(/€/g, '\x80')}) Tj`;
}

// Ana publica una tienda; Bruno la alquila y paga 24,00 + 4,50 con 50,00 de fianza.
async function setUp(
  options: Partial<{
    status: 'paid' | 'cancelled';
    paymentStatus: 'authorized' | 'paid' | 'released' | 'refunded';
  }> = {},
) {
  const ana = await createTestUser({
    username: 'ana',
    email: 'ana@rentit.test',
  });
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const item = await createTestItem(ana.id, {
    title: 'Tienda de campaña para 4 personas',
  });
  const reservation = await createTestReservation(item.id, bruno.id, {
    status: options.status ?? 'paid',
    startDate: '2036-12-20',
    endDate: '2036-12-22',
  });
  const payment = await prisma.payment.create({
    data: {
      reservationId: reservation.id,
      rentalAmount: '24.00',
      deliveryAmount: '4.50',
      depositAmount: '50.00',
      depositStatus: 'held',
      status: options.paymentStatus ?? 'paid',
      rentalReference: `pi_alquiler_${reservation.id}`,
      depositReference: `pi_fianza_${reservation.id}`,
    },
  });
  return { ana, bruno, item, reservation, payment };
}

describe('GET /api/pagos/:id/recibo', () => {
  it('responde 401 sin sesión', async () => {
    const { payment } = await setUp();

    const response = await getReceipt(payment.id);

    expect(response.status).toBe(401);
  });

  it('responde 404 con un id que no es un UUID y con uno que no existe', async () => {
    await setUp();
    const token = await loginAs('bruno@rentit.test');

    const notUuid = await getReceipt('no-es-un-uuid', token);
    const missing = await getReceipt(
      '00000000-0000-4000-8000-000000000000',
      token,
    );

    expect(notUuid.status).toBe(404);
    expect(errorOf(notUuid.body)).toBe(NOT_FOUND);
    expect(missing.status).toBe(404);
    expect(errorOf(missing.body)).toBe(NOT_FOUND);
  });

  it('responde 403 al propietario y a otro usuario con el mensaje exacto', async () => {
    const { payment } = await setUp();
    await createTestUser({ username: 'carla', email: 'carla@rentit.test' });

    for (const email of ['ana@rentit.test', 'carla@rentit.test']) {
      const response = await getReceipt(payment.id, await loginAs(email));

      expect(response.status).toBe(403);
      expect(errorOf(response.body)).toBe(FORBIDDEN);
    }
  });

  it('el 403 va antes que el estado: un pago ajeno autorizado también da 403', async () => {
    const { payment } = await setUp({ paymentStatus: 'authorized' });

    const response = await getReceipt(
      payment.id,
      await loginAs('ana@rentit.test'),
    );

    expect(response.status).toBe(403);
  });

  it('responde 404 a su propio pago autorizado o liberado', async () => {
    for (const paymentStatus of ['authorized', 'released'] as const) {
      await resetDb();
      const { payment } = await setUp({ paymentStatus });

      const response = await getReceipt(
        payment.id,
        await loginAs('bruno@rentit.test'),
      );

      expect(response.status).toBe(404);
      expect(errorOf(response.body)).toBe(NOT_FOUND);
    }
  });

  it('devuelve el PDF del recibo con sus cabeceras y su contenido', async () => {
    const { payment } = await setUp();
    const reference = payment.id.slice(0, 8).toUpperCase();

    const response = await getReceipt(
      payment.id,
      await loginAs('bruno@rentit.test'),
    );

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('application/pdf');
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename="recibo-rentit-${reference}.pdf"`,
    );
    expect(response.headers['cache-control']).toBe('no-store');
    const text = pdfText(response.body);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    for (const expected of [
      'Rentit',
      `Referencia: ${reference}`,
      'Arrendatario: bruno',
      'Propietario: ana',
      'Objeto: Tienda de campaña para 4 personas',
      'Fechas del alquiler: del 20/12/2036 al 22/12/2036',
      'Alquiler',
      '24,00 €',
      'Entrega',
      '4,50 €',
      'Total',
      '28,50 €',
      'Fianza: 50,00 € · Retenida',
    ]) {
      expect(text).toContain(tj(expected));
    }
    expect(text).not.toContain('Penalizaci');
    expect(text).not.toContain('Reembolso');
  });

  it('una cancelada lleva la penalización y el reembolso', async () => {
    const { bruno, reservation, payment } = await setUp({
      status: 'cancelled',
      paymentStatus: 'refunded',
    });
    await prisma.cancellation.create({
      data: {
        reservationId: reservation.id,
        cancelledById: bruno.id,
        penaltyPercent: 35,
        penaltyAmount: '8.40',
        refundAmount: '20.10',
      },
    });

    const response = await getReceipt(
      payment.id,
      await loginAs('bruno@rentit.test'),
    );

    expect(response.status).toBe(200);
    const text = pdfText(response.body);
    for (const expected of [
      'Reserva cancelada',
      'Penalización',
      '8,40 €',
      'Reembolso',
      '20,10 €',
    ]) {
      expect(text).toContain(tj(expected));
    }
  });

  it('no lleva referencias de Stripe ni correos, y pedirlo no cambia pago ni reserva', async () => {
    const { payment } = await setUp();
    const before = {
      payments: await prisma.payment.findMany(),
      reservations: await prisma.reservation.findMany(),
    };

    const response = await getReceipt(
      payment.id,
      await loginAs('bruno@rentit.test'),
    );

    expect(response.status).toBe(200);
    const text = pdfText(response.body);
    expect(text).not.toContain('pi_alquiler_');
    expect(text).not.toContain('pi_fianza_');
    expect(text).not.toContain('@rentit.test');
    expect(await prisma.payment.findMany()).toEqual(before.payments);
    expect(await prisma.reservation.findMany()).toEqual(before.reservations);
  });
});
