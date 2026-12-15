// Generado con asistencia de IA (Claude)
import { apiRequest } from './apiClient';

// Seguimiento de US-05.02 (#67) con la API de T13 (#288, Francesc). Los componentes usan
// DeliveryTracking; este archivo la saca de la respuesta de la API (ApiDeliveryTracking).

// Con rider: assigned → picked_up → on_the_way → delivered (pending mientras no hay rider).
// Sin rider (domicilio o punto de recogida): pending → delivered.
export type DeliveryStatus = 'pending' | 'assigned' | 'picked_up' | 'on_the_way' | 'delivered';

// Después de la entrega, la lista sigue con los estados del alquiler. «in_locker»: el objeto ya está en
// el armario del punto de recogida (US-05.03, #641); «returned_to_locker»: quien alquila lo ha devuelto
// en el armario (US-05.08, #647). La API no los tiene como estado: salen de `locker`.
export type TrackingStep =
  DeliveryStatus | 'in_locker' | 'in_progress' | 'returned_to_locker' | 'finished';

// «cancelled»: se canceló con la entrega por hacer (US-04.05, #406).
export type TrackingReservationStatus = 'paid' | 'in_progress' | 'finished' | 'cancelled';

export type DeliveryMode = 'rider' | 'home' | 'pickup_point';

// Quién mira el seguimiento: cada uno ve botones distintos.
export type TrackingRole = 'renter' | 'owner' | 'rider';

// Tramo de la taquilla: «outbound», el propietario la deja y quien alquila la recoge (US-05.03);
// «return», quien alquila la devuelve y el propietario la saca (US-05.08, #647; contrato en #592).
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
export type LockerLeg = 'outbound' | 'return';

// Taquilla del armario del punto de recogida (US-05.03, #641; contrato en #68). Generado con asistencia
// de IA (Claude) – pendiente de revisar por Kai.
export type DeliveryLocker = {
  leg: LockerLeg;
  number: number;
  // `id`: para la URL de la pantalla del armario en el QR (US-05.07, #591). Tarea #660: añadido el id.
  // Generado con asistencia de IA – revisado por Max, 14/12/2026
  pickupPoint: { id: string; name: string; address: string };
  assignedAt: string;
  // Hasta cuándo se le guarda a quien la pidió si no la usa (2 h desde que la pide).
  expiresAt: string;
  // Cuándo pulsó «Ya lo he dejado»; null mientras solo la tiene guardada.
  depositedAt: string | null;
};

// Devolución con rider (US-05.10, #733; contrato en #733). Tarea #771: tipos de la vuelta. Generado con
// asistencia de IA – revisado por Max, 14/12/2026.
// Lo que se puede pedir: solo al arrendatario, con la reserva en curso, modo rider y sin vuelta. `fee`
// es la de la ida («5.00») y `pickupAddress`, la dirección de la ida (la casa del arrendatario).
export type ReturnRequest = { fee: string; pickupAddress: string };

// La vuelta pedida: pending → assigned → picked_up → on_the_way → delivered. `steps`: los pasos con su
// hora (null si aún no han llegado). `mine`: quien mira es el rider de la vuelta; `code`: solo al
// propietario, hasta entregarse. Los dos últimos los usa #734 (US-10.05).
export type ReturnTrip = {
  status: DeliveryStatus;
  steps: { status: DeliveryStatus; at: string | null }[];
  fee: string;
  requestedAt: string;
  rider: { id: string; username: string } | null;
  mine: boolean;
  code: string | null;
};

export type DeliveryTracking = {
  reservationId: string;
  role: TrackingRole;
  item: { id: string; title: string };
  startDate: string;
  endDate: string;
  reservationStatus: TrackingReservationStatus;
  mode: DeliveryMode;
  // «HH:MM-HH:MM», o null si es «Lo antes posible» o no hay rider.
  slot: string | null;
  renter: { username: string };
  owner: { username: string };
  // Sin rider, dónde se recoge el objeto. Solo lo recibe el arrendatario.
  pickupAddress: string | null;
  deliveryStatus: DeliveryStatus;
  // Los estados alcanzados, en orden, con su hora.
  history: { status: TrackingStep; at: string }[];
  // Solo para el arrendatario, con rider y antes de «Entregada».
  deliveryCode: string | null;
  // Si el propietario ya ha confirmado las fotos del estado (US-09.02, #464). Sin ellas, ni «Ya tengo
  // el objeto» ni la recogida del rider funcionan.
  deliveryPhotosConfirmed: boolean;
  // Ida: el propietario, desde que pide la taquilla hasta que se saca el objeto; el arrendatario, solo
  // con el objeto dentro y la reserva sin cancelar. Vuelta (reserva en curso): al revés. El rider, nunca.
  locker: DeliveryLocker | null;
  // Devolución con rider (US-05.10, #733): nunca vienen las dos a la vez.
  returnRequest: ReturnRequest | null;
  returnTrip: ReturnTrip | null;
};

// Respuesta de la API de T13 (GET /api/entregas/:id y las acciones): `steps` son todos los pasos del
// modo, en orden, con su hora o null si aún no ha llegado.
export type ApiDeliveryTracking = {
  reservationId: string;
  role: TrackingRole;
  item: { id: string; title: string };
  startDate: string;
  endDate: string;
  reservationStatus: TrackingReservationStatus;
  mode: DeliveryMode;
  // «HH:MM-HH:MM» o «asap» con rider; null sin rider.
  slot: string | null;
  renter: { id: string; username: string };
  owner: { id: string; username: string };
  pickupAddress: string | null;
  status: DeliveryStatus;
  steps: { status: DeliveryStatus; at: string | null }[];
  returnedAt: string | null;
  rider: { id: string; username: string } | null;
  deliveryCode: string | null;
  deliveryPhotosConfirmed: boolean;
  // Opcional hasta que el backend de US-05.03 lo envíe: sin él, no hay taquilla. `leg` es de US-05.08:
  // si aún no llega, se deduce del estado (en curso = vuelta).
  locker?: (Omit<DeliveryLocker, 'leg'> & { leg?: LockerLeg }) | null;
  // Opcionales hasta que el backend de US-05.10 (#770) los envíe: sin ellos, no hay vuelta con rider.
  returnRequest?: ReturnRequest | null;
  returnTrip?: ReturnTrip | null;
};

// De la respuesta de la API a lo que pinta la vista: los pasos alcanzados con su hora y, después
// de entregar, «En curso» (empieza al entregar) y «Finalizada» (al devolver).
export function toDeliveryTracking(api: ApiDeliveryTracking): DeliveryTracking {
  const history: DeliveryTracking['history'] = api.steps.flatMap(({ status, at }) =>
    at ? [{ status, at }] : [],
  );
  const deliveredAt = api.steps.find((step) => step.status === 'delivered')?.at ?? null;
  if (
    (api.reservationStatus === 'in_progress' || api.reservationStatus === 'finished') &&
    deliveredAt
  ) {
    history.push({ status: 'in_progress', at: deliveredAt });
  }
  if (api.returnedAt) history.push({ status: 'finished', at: api.returnedAt });
  const locker: DeliveryLocker | null = api.locker
    ? {
        ...api.locker,
        // Finalizada con taquilla: la de la vuelta, que el propietario aún no ha sacado (bug #738).
        leg:
          api.locker.leg ??
          (api.reservationStatus === 'in_progress' || api.reservationStatus === 'finished'
            ? 'return'
            : 'outbound'),
      }
    : null;
  if (locker?.depositedAt) {
    history.push({
      status: locker.leg === 'return' ? 'returned_to_locker' : 'in_locker',
      at: locker.depositedAt,
    });
  }

  return {
    reservationId: api.reservationId,
    role: api.role,
    item: api.item,
    startDate: api.startDate,
    endDate: api.endDate,
    reservationStatus: api.reservationStatus,
    mode: api.mode,
    slot: api.slot === 'asap' ? null : api.slot,
    renter: { username: api.renter.username },
    owner: { username: api.owner.username },
    pickupAddress: api.pickupAddress,
    deliveryStatus: api.status,
    history,
    deliveryCode: api.deliveryCode,
    deliveryPhotosConfirmed: api.deliveryPhotosConfirmed,
    locker,
    returnRequest: api.returnRequest ?? null,
    returnTrip: api.returnTrip ?? null,
  };
}

// Lo que puede marcar el rider, en orden.
export type RiderStep = 'picked_up' | 'on_the_way' | 'delivered';

function trackingPath(reservationId: string): string {
  return `/entregas/${encodeURIComponent(reservationId)}`;
}

async function trackingRequest(
  path: string,
  options: Parameters<typeof apiRequest>[1],
): Promise<DeliveryTracking> {
  return toDeliveryTracking(await apiRequest<ApiDeliveryTracking>(path, options));
}

// GET /api/entregas/:id (el id es el de la reserva). 403 si no es tuya y 404 si no existe.
export function getDeliveryTracking(
  token: string,
  reservationId: string,
): Promise<DeliveryTracking> {
  return trackingRequest(trackingPath(reservationId), { token });
}

// El rider avanza al estado siguiente; para «Entregada» hace falta el código del arrendatario
// (400 con field "code" si no es correcto, y se bloquea a los 5 intentos).
export function advanceDelivery(
  token: string,
  reservationId: string,
  status: RiderStep,
  code?: string,
): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/estado`, {
    method: 'POST',
    token,
    body: code === undefined ? { status } : { status, code },
  });
}

// Sin rider, el arrendatario marca «Ya tengo el objeto»: la entrega pasa a «Entregada».
export function confirmItemReceived(
  token: string,
  reservationId: string,
): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/recibida`, { method: 'POST', token });
}

// Con rider y antes de «Entregada», el arrendatario genera un código nuevo (por ejemplo, si se ha
// bloqueado tras 5 intentos): el anterior deja de valer y el rider vuelve a tener 5 intentos.
export function requestNewDeliveryCode(
  token: string,
  reservationId: string,
): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/codigo`, { method: 'POST', token });
}

// «He devuelto el objeto»: el alquiler pasa de «En curso» a «Finalizada».
export function returnItem(token: string, reservationId: string): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/devuelta`, { method: 'POST', token });
}

// Devolución con rider (US-05.10, #733). Tarea #771. Generado con asistencia de IA – revisado por Max,
// 14/12/2026. Ninguna lleva cuerpo y las dos devuelven el seguimiento completo.

// «Sí, pedir un rider»: crea la petición «Buscando rider» (201). 409 si ya hay una, o si el alquiler no
// está en curso o no es por rider.
export function requestReturnRider(
  token: string,
  reservationId: string,
): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/vuelta`, { method: 'POST', token });
}

// «Sí, cancelar el rider»: la borra si ningún rider la ha aceptado (200); si ya tiene rider, 409.
export function cancelReturnRider(token: string, reservationId: string): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/vuelta`, { method: 'DELETE', token });
}

// Tarea #776 (US-10.05, #734). Generado con asistencia de IA – revisado por Max, 14/12/2026.
// El rider de la vuelta avanza: Recogida → En camino → Devuelta. Para «Devuelta» hace falta `code`, el
// de 6 cifras que solo ve el propietario (400 con field "code" si es erróneo o falta; 409 con field
// "code" si se bloqueó tras 5 intentos).
export function advanceReturn(
  token: string,
  reservationId: string,
  status: RiderStep,
  code?: string,
): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/vuelta/estado`, {
    method: 'POST',
    token,
    body: code === undefined ? { status } : { status, code },
  });
}

// El propietario genera un código de devolución nuevo (p. ej. si se bloqueó): el anterior deja de valer.
export function renewReturnCode(token: string, reservationId: string): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/vuelta/codigo`, { method: 'POST', token });
}

// Armario del punto de recogida (US-05.03, #641; contrato en #68). Ninguna lleva cuerpo y todas
// devuelven el seguimiento completo. Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.

// «Dejar en el armario» (propietario, reserva pagada) o «Devolver en el armario» (quien alquila, reserva
// en curso, US-05.08): la app le guarda la taquilla libre de número más bajo durante 2 h. Pedirla otra
// vez devuelve la misma. 409 sin fotos confirmadas (solo en la ida) o sin taquillas libres.
export function requestLocker(token: string, reservationId: string): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/taquilla`, { method: 'POST', token });
}

// «Ya lo he dejado»: el objeto queda en la taquilla y se avisa a la otra persona.
export function confirmLockerDeposit(
  token: string,
  reservationId: string,
): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/taquilla/depositada`, {
    method: 'POST',
    token,
  });
}

// «Ya no lo dejaré en el armario»: suelta la taquilla antes de dejar nada.
export function releaseLocker(token: string, reservationId: string): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/taquilla`, { method: 'DELETE', token });
}

// «Ya lo he recogido»: el propietario saca el objeto de la taquilla, con la reserva cancelada (US-05.03)
// o devuelto en el armario (US-05.08: el alquiler pasa a «Finalizada»).
export function collectFromLocker(token: string, reservationId: string): Promise<DeliveryTracking> {
  return trackingRequest(`${trackingPath(reservationId)}/taquilla/recogida`, {
    method: 'POST',
    token,
  });
}

// Código del armario (US-05.07, #591; contrato en #591). Tarea #660: generado con asistencia de IA –
// revisado por Max, 14/12/2026.
export type LockerCode = {
  // «K7PM-Q2XD»: 8 caracteres sin 0, O, 1 ni I, en dos grupos de 4.
  code: string;
  // Vale 30 minutos desde que se pide.
  expiresAt: string;
  locker: { number: number; pickupPoint: { id: string; name: string; address: string } };
};

// «Mostrar el código» / «Pedir otro código»: genera un código nuevo para abrir la taquilla en la
// pantalla del armario y el anterior deja de valer. Solo el arrendatario, en la ida y con el objeto
// dentro: 403 a los demás y 409 «El objeto todavía no está en el armario.».
export function requestLockerCode(token: string, reservationId: string): Promise<LockerCode> {
  return apiRequest<LockerCode>(`${trackingPath(reservationId)}/taquilla/codigo`, {
    method: 'POST',
    token,
  });
}
