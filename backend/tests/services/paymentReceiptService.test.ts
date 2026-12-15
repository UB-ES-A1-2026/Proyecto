// Tarea #761: líneas del recibo de un pago (US-07.03, #594), con un pago en memoria y sin BD.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import type { ReceiptPayment } from '../../src/repositories/paymentHistoryRepository.js';
import {
  receiptLines,
  receiptReference,
} from '../../src/services/paymentReceiptService.js';
import type { PdfLine } from '../../src/services/receiptPdf.js';

const PAYMENT_ID = '1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d';
// Domingo 13/12/2026 a las 12:00 en Madrid.
const NOW = new Date('2026-12-13T11:00:00.000Z');

function payment(
  overrides: {
    status?: ReceiptPayment['reservation']['status'];
    rental?: string;
    delivery?: string;
    deposit?: { amount: string; status: 'held' | 'released' } | null;
    createdAt?: string;
    paidAt?: string | null;
    deliveryMode?: 'rider' | 'home' | null;
    deliveryFee?: string | null;
    cancellation?: { penalty: string; refund: string } | null;
  } = {},
): ReceiptPayment {
  const deposit =
    overrides.deposit === undefined
      ? { amount: '50.00', status: 'held' as const }
      : overrides.deposit;
  return {
    id: PAYMENT_ID,
    status: 'paid',
    rentalAmount: new Prisma.Decimal(overrides.rental ?? '24.00'),
    deliveryAmount: new Prisma.Decimal(overrides.delivery ?? '4.50'),
    depositAmount: new Prisma.Decimal(deposit?.amount ?? '0.00'),
    depositStatus: deposit?.status ?? null,
    createdAt: new Date(overrides.createdAt ?? '2026-12-10T09:00:00.000Z'),
    paidAt:
      overrides.paidAt === undefined
        ? new Date(overrides.createdAt ?? '2026-12-10T09:00:00.000Z')
        : overrides.paidAt && new Date(overrides.paidAt),
    reservation: {
      id: 'reserva-1',
      renterId: 'bruno-id',
      startDate: new Date('2026-12-20'),
      endDate: new Date('2026-12-22'),
      status: overrides.status ?? 'paid',
      deliveryMode:
        overrides.deliveryMode === undefined ? 'rider' : overrides.deliveryMode,
      renter: { username: 'bruno' },
      item: {
        id: 'objeto-1',
        title: 'Tienda de campaña para 4 personas',
        owner: { username: 'ana' },
      },
      delivery:
        overrides.deliveryFee === undefined || overrides.deliveryFee === null
          ? null
          : {
              offeredAt: new Date('2026-12-15T10:00:00Z'),
              fee: new Prisma.Decimal(overrides.deliveryFee),
            },
      cancellation: overrides.cancellation
        ? {
            penaltyAmount: new Prisma.Decimal(overrides.cancellation.penalty),
            refundAmount: new Prisma.Decimal(overrides.cancellation.refund),
          }
        : null,
      extensions: [],
    },
  } as ReceiptPayment;
}

// Los textos en orden, con el importe pegado a su etiqueta cuando van en la misma altura.
function texts(lines: PdfLine[]): string[] {
  const result: string[] = [];
  let lastY: number | null = null;
  for (const line of lines) {
    if ('line' in line) continue;
    if (line.y === lastY) {
      result[result.length - 1] += ` | ${line.text}`;
    } else {
      result.push(line.text);
    }
    lastY = line.y;
  }
  return result;
}

describe('receiptReference', () => {
  it('is the first 8 characters of the payment id in capitals', () => {
    expect(receiptReference(PAYMENT_ID)).toBe('1B2C3D4E');
  });
});

describe('receiptLines', () => {
  it('lists a paid payment with deposit, in order', () => {
    expect(texts(receiptLines(payment(), NOW))).toEqual([
      'Rentit',
      'Recibo de pago',
      'Referencia: 1B2C3D4E',
      'Fecha del pago: 10/12/2026',
      'Arrendatario: bruno',
      'Propietario: ana',
      'Objeto: Tienda de campaña para 4 personas',
      'Fechas del alquiler: del 20/12/2026 al 22/12/2026',
      'Desglose',
      'Alquiler | 24,00 €',
      'Entrega | 4,50 €',
      'Total | 28,50 €',
      'Fianza: 50,00 € · Retenida',
      'Recibo generado por Rentit el 13/12/2026. Sin IVA ni datos fiscales: es un recibo de la demo.',
    ]);
  });

  it('puts the label at x = 56 and the amount at x = 300, with the total in bold', () => {
    const lines = receiptLines(payment(), NOW).filter(
      (line): line is Extract<PdfLine, { text: string }> => 'text' in line,
    );
    const total = lines.filter(
      (line) => line.text === 'Total' || line.text === '28,50 €',
    );

    expect(total.map(({ x, bold }) => ({ x, bold }))).toEqual([
      { x: 56, bold: true },
      { x: 300, bold: true },
    ]);
    expect(receiptLines(payment(), NOW).some((line) => 'line' in line)).toBe(
      true,
    );
  });

  it('says «Sin fianza» when there is none', () => {
    const lines = texts(receiptLines(payment({ deposit: null }), NOW));

    expect(lines).toContain('Sin fianza');
    expect(lines.join('\n')).not.toContain('Fianza:');
  });

  it('uses the deposit label of the front', () => {
    const lines = texts(
      receiptLines(
        payment({ deposit: { amount: '30.00', status: 'released' } }),
        NOW,
      ),
    );

    expect(lines).toContain('Fianza: 30,00 € · Liberada');
  });

  it('adds the cancellation with its penalty and refund', () => {
    const lines = texts(
      receiptLines(
        payment({
          status: 'cancelled',
          rental: '16.00',
          delivery: '0.00',
          cancellation: { penalty: '5.60', refund: '10.40' },
        }),
        NOW,
      ),
    );

    expect(lines).toEqual(
      expect.arrayContaining([
        'Reserva cancelada',
        'Penalización | 5,60 €',
        'Reembolso | 10,40 €',
      ]),
    );
  });

  it('a cancellation for not choosing another delivery refunds everything without penalty', () => {
    const lines = texts(
      receiptLines(
        payment({ status: 'cancelled', rental: '20.00', delivery: '4.50' }),
        NOW,
      ),
    );

    expect(lines).toEqual(
      expect.arrayContaining([
        'Reserva cancelada',
        'Penalización | 0,00 €',
        'Reembolso | 24,50 €',
      ]),
    );
  });

  it('a payment that is not cancelled has no penalty nor refund', () => {
    const lines = texts(receiptLines(payment(), NOW)).join('\n');

    expect(lines).not.toContain('Reserva cancelada');
    expect(lines).not.toContain('Penalización');
    expect(lines).not.toContain('Reembolso');
  });

  it('adds the refunded rider fee when another delivery was chosen', () => {
    const lines = texts(
      receiptLines(payment({ deliveryMode: 'home', deliveryFee: '4.50' }), NOW),
    );

    expect(lines).toContain('Te devolvimos 4,50 € de la entrega por rider.');
  });

  it('writes the payment date in Spanish time', () => {
    const lines = texts(
      receiptLines(payment({ createdAt: '2026-12-31T23:30:00.000Z' }), NOW),
    );

    expect(lines).toContain('Fecha del pago: 01/01/2027');
  });

  // Bug #743 en develop: la fecha del pago es la del cobro (paidAt), como en «Mis pagos»,
  // no la de la solicitud. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('uses the charge date (paidAt) like «Mis pagos», not the request date', () => {
    const lines = texts(
      receiptLines(
        payment({
          createdAt: '2026-12-01T10:00:00.000Z',
          paidAt: '2026-12-05T10:00:00.000Z',
        }),
        NOW,
      ),
    );

    expect(lines).toContain('Fecha del pago: 05/12/2026');
  });

  it('falls back to the request date if a payment has no charge date', () => {
    const lines = texts(
      receiptLines(
        payment({ createdAt: '2026-12-01T10:00:00.000Z', paidAt: null }),
        NOW,
      ),
    );

    expect(lines).toContain('Fecha del pago: 01/12/2026');
  });

  it('splits a long title into lines of 70 characters', () => {
    const long = payment();
    long.reservation.item.title =
      'Tienda de campaña familiar para cuatro personas con avance y suelo cosido incluido en una bolsa XXXL';

    const lines = texts(receiptLines(long, NOW));

    const start = lines.findIndex((line) => line.startsWith('Objeto: '));
    expect(lines[start]).toBe(
      'Objeto: Tienda de campaña familiar para cuatro personas con avance y',
    );
    expect(lines[start + 1]).toBe('suelo cosido incluido en una bolsa XXXL');
  });
});
