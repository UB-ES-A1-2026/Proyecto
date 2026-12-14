// Tarea #770: avisos de la devolución con rider (US-05.10, #733).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { describe, expect, it } from 'vitest';
import { returnTripChanged } from '../../src/services/reservationNotices.js';

const reservation = {
  id: 'reserva-1',
  item: {
    title: 'Máquina de raclette',
    owner: { id: 'ana-id', username: 'ana' },
  },
  renter: { id: 'bruno-id', username: 'bruno' },
};

describe('returnTripChanged', () => {
  it('tells only the owner that the renter has asked for a rider', () => {
    expect(returnTripChanged(reservation, 'requested')).toEqual([
      {
        userId: 'ana-id',
        type: 'delivery_status',
        message: 'bruno ha pedido un rider para devolverte Máquina de raclette',
        reservationId: 'reserva-1',
      },
    ]);
  });

  it('tells only the owner that the renter no longer needs the rider', () => {
    expect(returnTripChanged(reservation, 'cancelled')).toEqual([
      {
        userId: 'ana-id',
        type: 'delivery_status',
        message: 'bruno ya no necesita rider para devolver Máquina de raclette',
        reservationId: 'reserva-1',
      },
    ]);
  });

  // Tarea #775: los pasos del rider de la vuelta (US-10.05, #734), a las dos personas.
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it.each([
    ['assigned', 'Un rider ha aceptado la devolución de Máquina de raclette'],
    ['picked_up', 'El rider ha recogido Máquina de raclette para devolverlo'],
    ['on_the_way', 'Máquina de raclette vuelve de camino'],
    [
      'delivered',
      'Se ha devuelto Máquina de raclette. El alquiler ha finalizado.',
    ],
  ] as const)('tells both of them when the return is %s', (change, message) => {
    expect(returnTripChanged(reservation, change)).toEqual(
      ['bruno-id', 'ana-id'].map((userId) => ({
        userId,
        type: 'delivery_status',
        message,
        reservationId: 'reserva-1',
      })),
    );
  });
});
