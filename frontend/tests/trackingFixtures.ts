// Generado con asistencia de IA (Claude)
import type {
  ApiDeliveryTracking,
  DeliveryLocker,
  DeliveryStatus,
  DeliveryTracking,
} from '../src/services/deliveryTrackingService';

// Un seguimiento de ejemplo, tal como lo pinta la vista: entrega con rider, en camino.
export function tracking(overrides: Partial<DeliveryTracking> = {}): DeliveryTracking {
  return {
    reservationId: 'r1',
    role: 'renter',
    item: { id: 'item-1', title: 'Taladro percutor Bosch' },
    startDate: '2026-11-18',
    endDate: '2026-11-20',
    reservationStatus: 'paid',
    mode: 'rider',
    slot: null,
    renter: { username: 'bruno' },
    owner: { username: 'ana' },
    pickupAddress: null,
    deliveryStatus: 'on_the_way',
    history: [
      { status: 'assigned', at: '2026-11-18T09:02:00.000Z' },
      { status: 'picked_up', at: '2026-11-18T09:30:00.000Z' },
      { status: 'on_the_way', at: '2026-11-18T09:41:00.000Z' },
    ],
    deliveryCode: '482193',
    deliveryPhotosConfirmed: true,
    locker: null,
    ...overrides,
  };
}

// Sin rider (recoger en casa del propietario), pendiente de entrega.
export function pickupTracking(overrides: Partial<DeliveryTracking> = {}): DeliveryTracking {
  return tracking({
    item: { id: 'item-2', title: 'Bicicleta de paseo' },
    startDate: '2026-11-25',
    endDate: '2026-11-26',
    mode: 'home',
    pickupAddress: 'Carrer del Sol, 8, 2.º 1.ª',
    deliveryStatus: 'pending',
    history: [{ status: 'pending', at: '2026-11-20T10:00:00.000Z' }],
    deliveryCode: null,
    ...overrides,
  });
}

// El mismo seguimiento como lo devuelve la API de T13 (#288): todos los pasos del modo con su hora o
// null, «asap» para «Lo antes posible» y la hora de la devolución aparte.
export function apiTracking(view: DeliveryTracking): ApiDeliveryTracking {
  const modeSteps: DeliveryStatus[] =
    view.mode === 'rider'
      ? ['assigned', 'picked_up', 'on_the_way', 'delivered']
      : ['pending', 'delivered'];
  const timeOf = (status: string) =>
    view.history.filter((entry) => entry.status === status).at(-1)?.at ?? null;
  return {
    reservationId: view.reservationId,
    role: view.role,
    item: view.item,
    startDate: view.startDate,
    endDate: view.endDate,
    reservationStatus: view.reservationStatus,
    mode: view.mode,
    slot: view.mode === 'rider' ? (view.slot ?? 'asap') : null,
    renter: { id: 'u2', username: view.renter.username },
    owner: { id: 'u1', username: view.owner.username },
    pickupAddress: view.pickupAddress,
    status: view.deliveryStatus,
    steps: modeSteps.map((status) => ({ status, at: timeOf(status) })),
    returnedAt: timeOf('finished'),
    rider: view.mode === 'rider' ? { id: 'u3', username: 'dani' } : null,
    deliveryCode: view.deliveryCode,
    deliveryPhotosConfirmed: view.deliveryPhotosConfirmed,
    locker: view.locker,
  };
}

// Una respuesta del canal SSE que el test va llenando: `send` manda texto y `close` lo corta.
export function sseResponse() {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(streamController) {
      controller = streamController;
    },
  });
  return {
    response: new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }),
    send: (text: string) => controller?.enqueue(encoder.encode(text)),
    close: () => controller?.close(),
  };
}

// Las pantallas que escuchan el canal (mejora #754) abren `/eventos/stream` además de pedir sus datos:
// en los tests que responden a todo igual, el canal queda abierto y callado.
export function withIdleStream(
  handler: (input: RequestInfo | URL, init?: RequestInit) => Response | Promise<Response>,
) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
    String(input).endsWith('/eventos/stream') ? sseResponse().response : handler(input, init);
}

// Armario del punto de recogida (US-05.03, #641). Generado con asistencia de IA (Claude) – pendiente de
// revisar por Kai.
export const LOCKER: DeliveryLocker = {
  leg: 'outbound',
  number: 3,
  pickupPoint: { name: 'Biblioteca Jaume Fuster', address: 'Plaça de Lesseps, 20-22' },
  assignedAt: '2026-12-14T09:40:00.000Z',
  expiresAt: '2026-12-14T11:40:00.000Z',
  depositedAt: null,
};

export const DEPOSITED_LOCKER: DeliveryLocker = {
  ...LOCKER,
  depositedAt: '2026-12-14T10:05:00.000Z',
};

// La entrega del propietario de una reserva pagada en punto de recogida, con las fotos confirmadas.
export function lockerTracking(overrides: Partial<DeliveryTracking> = {}): DeliveryTracking {
  return pickupTracking({
    role: 'owner',
    item: { id: 'item-3', title: 'Bicicleta de montaña talla M' },
    startDate: '2026-12-15',
    endDate: '2026-12-17',
    mode: 'pickup_point',
    pickupAddress: null,
    history: [],
    ...overrides,
  });
}

// La vuelta (US-05.08, #647): la taquilla que pide quien alquila con el alquiler en curso, de 17:00 a
// 19:00 en Barcelona. Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
export const RETURN_LOCKER: DeliveryLocker = {
  leg: 'return',
  number: 2,
  pickupPoint: { name: 'Biblioteca Jaume Fuster', address: 'Plaça de Lesseps, 20-22' },
  assignedAt: '2026-12-17T16:00:00.000Z',
  expiresAt: '2026-12-17T18:00:00.000Z',
  depositedAt: null,
};

export const RETURNED_LOCKER: DeliveryLocker = {
  ...RETURN_LOCKER,
  depositedAt: '2026-12-17T16:05:00.000Z',
};

// La entrega de quien alquila con el alquiler en curso en punto de recogida (ya recogido).
export function returnTracking(overrides: Partial<DeliveryTracking> = {}): DeliveryTracking {
  return lockerTracking({
    role: 'renter',
    reservationStatus: 'in_progress',
    deliveryStatus: 'delivered',
    deliveryPhotosConfirmed: true,
    pickupAddress: 'Biblioteca Jaume Fuster, Plaça de Lesseps, 20-22',
    history: [
      { status: 'delivered', at: '2026-12-15T09:30:00.000Z' },
      { status: 'in_progress', at: '2026-12-15T09:30:00.000Z' },
    ],
    ...overrides,
  });
}

// Bug #738: quien alquila lo ha dejado en el armario y el alquiler ya está «Finalizada», aunque el
// propietario aún no lo haya sacado (la devolución es la hora del depósito). Generado con asistencia de IA – revisado por Alex, 14/12/2026
export function returnedTracking(overrides: Partial<DeliveryTracking> = {}): DeliveryTracking {
  const depositedAt = RETURNED_LOCKER.depositedAt!;
  return returnTracking({
    reservationStatus: 'finished',
    locker: RETURNED_LOCKER,
    history: [
      { status: 'delivered', at: '2026-12-15T09:30:00.000Z' },
      { status: 'in_progress', at: '2026-12-15T09:30:00.000Z' },
      { status: 'finished', at: depositedAt },
      { status: 'returned_to_locker', at: depositedAt },
    ],
    ...overrides,
  });
}
