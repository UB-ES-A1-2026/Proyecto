// Generado con asistencia de IA (Claude) – pendiente de revisar por Max
import { describe, expect, it } from 'vitest';
import type { Reservation } from '../src/services/reservationService';
import {
  appendUnique,
  dayKey,
  formatDayLabel,
  formatReservationAmount,
  formatReservationRange,
  groupByDay,
  markRuns,
  mergeMessages,
  pickReservation,
  type ChatMessage,
} from '../src/utils/chat';

function message(id: string, overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    key: id,
    id,
    text: `texto ${id}`,
    sentAt: '2026-12-01T18:00:00.000Z',
    authorId: 'u1',
    authorName: 'ana',
    status: 'sent',
    ...overrides,
  };
}

function reservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'r1',
    item: { id: 'i1', title: 'Taladro' },
    startDate: '2026-12-08',
    endDate: '2026-12-10',
    totalPrice: '18.00',
    status: 'accepted',
    renter: { id: 'u2', username: 'bruno' },
    owner: { id: 'u1', username: 'ana' },
    createdAt: '2026-12-01T10:00:00.000Z',
    myRating: null,
    receivedRating: null,
    ...overrides,
  };
}

describe('agrupar mensajes', () => {
  it('groupByDay separa por día natural y respeta el orden', () => {
    const blocks = groupByDay([
      message('a', { sentAt: '2026-12-01T10:00:00' }),
      message('b', { sentAt: '2026-12-01T22:00:00' }),
      message('c', { sentAt: '2026-12-02T09:00:00' }),
    ]);

    expect(blocks.map((block) => block.messages.map((m) => m.id))).toEqual([['a', 'b'], ['c']]);
    expect(blocks[0].dayKey).toBe(dayKey('2026-12-01T10:00:00'));
  });

  it('markRuns marca el primero y el último de cada racha de la misma persona', () => {
    const marked = markRuns([
      message('a', { authorId: 'u1' }),
      message('b', { authorId: 'u1' }),
      message('c', { authorId: 'u2' }),
    ]);

    expect(marked.map((m) => [m.first, m.last])).toEqual([
      [true, false],
      [false, true],
      [true, true],
    ]);
  });
});

describe('mezclar mensajes', () => {
  it('conserva los que se están enviando o han fallado, al final, y no duplica por id', () => {
    const merged = mergeMessages(
      [message('m1'), message('m2')],
      [
        message('m1'),
        message('local-1', {
          id: undefined,
          status: 'sending',
          sentAt: '2026-12-01T17:00:00.000Z',
        }),
        message('local-2', { id: undefined, status: 'failed' }),
      ],
    );

    expect(merged.map((m) => m.key)).toEqual(['m1', 'm2', 'local-1', 'local-2']);
  });

  it('conserva los llegados por el canal que la recarga aún no trae', () => {
    const merged = mergeMessages([message('m1')], [message('m1'), message('m9')]);

    expect(merged.map((m) => m.id)).toEqual(['m1', 'm9']);
  });

  it('mantiene la clave de lo que ya estaba en pantalla (no se vuelve a montar)', () => {
    const merged = mergeMessages([message('m1')], [message('m1', { key: 'local-1' })]);

    expect(merged[0].key).toBe('local-1');
  });

  it('quita el envío fallido o pendiente que el servidor ya guardó (misma persona, mismo texto, a la hora o después)', () => {
    const local = (key: string, status: 'failed' | 'sending', text = 'Hola') =>
      message(key, {
        id: undefined,
        status,
        text,
        authorId: 'u2',
        sentAt: '2026-12-01T18:00:00.000Z',
      });
    const saved = message('m9', {
      text: 'Hola',
      authorId: 'u2',
      sentAt: '2026-12-01T18:00:01.000Z',
    });

    const merged = mergeMessages(
      [saved],
      [
        local('a', 'failed'),
        local('b', 'sending'),
        // Otro texto: sigue pendiente.
        local('c', 'failed', 'Otra cosa'),
      ],
    );

    expect(merged.map((m) => m.key)).toEqual(['m9', 'c']);
  });

  it('no quita un envío pendiente si el mensaje del servidor es anterior o de otra persona', () => {
    const pending = message('p', {
      id: undefined,
      status: 'sending',
      text: 'Hola',
      authorId: 'u2',
      sentAt: '2026-12-01T18:05:00.000Z',
    });
    const older = message('m1', {
      text: 'Hola',
      authorId: 'u2',
      sentAt: '2026-12-01T18:00:00.000Z',
    });
    const theirs = message('m2', {
      text: 'Hola',
      authorId: 'u1',
      sentAt: '2026-12-01T18:06:00.000Z',
    });

    expect(mergeMessages([older, theirs], [pending]).map((m) => m.key)).toEqual(['m1', 'm2', 'p']);
  });

  it('appendUnique no añade dos veces el mismo id', () => {
    const list = [message('m1')];

    expect(appendUnique(list, message('m1'))).toBe(list);
    expect(appendUnique(list, message('m2'))).toHaveLength(2);
  });
});

describe('fechas', () => {
  const now = new Date('2026-12-07T12:00:00');

  it('formatDayLabel: «Hoy», «Ayer», «1 dic.» y con año si es de otro', () => {
    expect(formatDayLabel('2026-12-07T09:00:00', now)).toBe('Hoy');
    expect(formatDayLabel('2026-12-06T09:00:00', now)).toBe('Ayer');
    expect(formatDayLabel('2026-12-01T09:00:00', now)).toMatch(/^1 dic\.?$/);
    expect(formatDayLabel('2025-12-01T09:00:00', now)).toMatch(/^1 dic\.? 2025$/);
  });

  it('formatReservationRange: mismo mes, distinto mes y un solo día', () => {
    expect(formatReservationRange('2026-12-08', '2026-12-10')).toBe('8–10 dic. 2026');
    expect(formatReservationRange('2026-11-30', '2026-12-02')).toBe('30 nov. 2026–2 dic. 2026');
    expect(formatReservationRange('2026-12-08', '2026-12-08')).toBe('8 dic. 2026');
  });

  it('formatReservationAmount suma la entrega con rider', () => {
    expect(formatReservationAmount(reservation())).toMatch(/18,00\s*€/);
    expect(
      formatReservationAmount(
        reservation({
          delivery: { mode: 'rider', fee: '3.50' } as Reservation['delivery'],
        }),
      ),
    ).toMatch(/21,50\s*€/);
  });
});

describe('pickReservation', () => {
  it('solo las de este objeto y estas dos personas; prefiere la viva y la más reciente', () => {
    const picked = pickReservation(
      [
        reservation({ id: 'otro-objeto', item: { id: 'i2', title: 'Otro' } }),
        reservation({ id: 'otra-persona', renter: { id: 'u3', username: 'carla' } }),
        reservation({
          id: 'vieja-finalizada',
          status: 'finished',
          createdAt: '2026-12-05T10:00:00.000Z',
        }),
        reservation({ id: 'viva-antigua', createdAt: '2026-11-01T10:00:00.000Z' }),
        reservation({
          id: 'viva-reciente',
          status: 'pending',
          createdAt: '2026-12-03T10:00:00.000Z',
        }),
      ],
      'i1',
      'u1',
      'u2',
    );

    expect(picked?.id).toBe('viva-reciente');
  });

  it('sin reserva entre ellos, null', () => {
    expect(pickReservation([], 'i1', 'u1', 'u2')).toBeNull();
  });
});
