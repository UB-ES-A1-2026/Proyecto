// Generado con asistencia de IA (Claude)
import type {
  DeliveryLocker,
  DeliveryStatus,
  DeliveryTracking,
  ReturnTrip,
  RiderStep,
  TrackingReservationStatus,
  TrackingStep,
} from '../services/deliveryTrackingService';
import { formatPrice } from './rental';

// Textos y lista de estados del seguimiento (US-05.02, #67), según el wireframe validado.

export const STEP_LABELS: Record<TrackingStep, string> = {
  pending: 'Pendiente de entrega',
  assigned: 'Asignada',
  picked_up: 'Recogida',
  on_the_way: 'En camino',
  delivered: 'Entregada',
  in_locker: 'En el armario',
  in_progress: 'En curso',
  returned_to_locker: 'Devuelto en el armario',
  finished: 'Finalizada',
};

// Con rider y sin rider asignado todavía.
const RIDER_PENDING_LABEL = 'Buscando rider';

export const RESERVATION_STATUS_LABELS: Record<TrackingReservationStatus, string> = {
  paid: 'Pagada',
  in_progress: 'En curso',
  finished: 'Finalizada',
  cancelled: 'Cancelada',
};

// «En el armario · taquilla 3»; quien alquila ve también dónde: «… de Biblioteca Jaume Fuster».
export function lockerStepLabel(tracking: Pick<DeliveryTracking, 'locker' | 'role'>): string {
  const { locker } = tracking;
  if (!locker) return STEP_LABELS.in_locker;
  // Igual para las dos personas (wireframe validado por Kai, 13/12).
  return `${STEP_LABELS.in_locker} · taquilla ${locker.number}`;
}

// Devuelto en el armario (US-05.08, #647): quien alquila ve «… · esperando a ana» (texto de la
// historia); el propietario, el número de taquilla. Generado con asistencia de IA (Claude) – pendiente de
// revisar por Kai.
export function returnedStepLabel(
  tracking: Pick<DeliveryTracking, 'locker' | 'role' | 'owner'>,
): string {
  const label = STEP_LABELS.returned_to_locker;
  if (tracking.role === 'renter') return `${label} · esperando a ${tracking.owner.username}`;
  return tracking.locker ? `${label} · taquilla ${tracking.locker.number}` : label;
}

function stepLabel(tracking: DeliveryTracking, step: TrackingStep): string {
  if (step === 'pending' && tracking.mode === 'rider') return RIDER_PENDING_LABEL;
  if (step === 'in_locker') return lockerStepLabel(tracking);
  if (step === 'returned_to_locker') return returnedStepLabel(tracking);
  return STEP_LABELS[step];
}

// El objeto ya está devuelto en el armario y el propietario aún no lo ha sacado (US-05.08, #647).
// Desde el bug #738 dejarlo finaliza el alquiler: la reserva ya está «Finalizada» (o «En curso» si
// se dejó antes del arreglo). Generado con asistencia de IA – revisado por Alex, 14/12/2026
export function isReturnedToLocker(tracking: DeliveryTracking): boolean {
  const { mode, reservationStatus, locker } = tracking;
  return (
    mode === 'pickup_point' &&
    (reservationStatus === 'in_progress' || reservationStatus === 'finished') &&
    locker?.leg === 'return' &&
    !!locker.depositedAt
  );
}

export type StepState = 'done' | 'current' | 'todo';

export type StepView = { step: TrackingStep; label: string; state: StepState; at: string | null };

const RIDER_STEPS: TrackingStep[] = ['assigned', 'picked_up', 'on_the_way', 'delivered'];
const NO_RIDER_STEPS: TrackingStep[] = ['pending', 'delivered'];

export function isDelivered(tracking: DeliveryTracking): boolean {
  return (
    tracking.deliveryStatus === 'delivered' ||
    tracking.reservationStatus === 'in_progress' ||
    tracking.reservationStatus === 'finished'
  );
}

// Los estados en orden: los de la entrega y, cuando ya se ha entregado, los del alquiler. Los hechos
// van con ✔, el actual con ● y los que faltan con ○. «Finalizada» es el último: va con ✔.
export function buildSteps(tracking: DeliveryTracking): StepView[] {
  const delivered = isDelivered(tracking);
  // Con el objeto en el armario (US-05.03, #641), entre «Pendiente de entrega» y «Entregada». Al
  // sacarlo, la API devuelve `locker: null` y el paso deja de salir.
  const inLocker = !delivered && tracking.mode === 'pickup_point' && !!tracking.locker?.depositedAt;
  let steps: TrackingStep[];
  if (tracking.mode === 'rider') {
    steps = tracking.deliveryStatus === 'pending' ? ['pending', ...RIDER_STEPS] : [...RIDER_STEPS];
  } else if (inLocker) {
    steps = ['pending', 'in_locker', 'delivered'];
  } else {
    // Una vez entregado, «Pendiente de entrega» ya no aporta nada (pantalla 6 del wireframe).
    steps = delivered ? ['delivered'] : [...NO_RIDER_STEPS];
  }
  // Devuelto en el armario (US-05.08, #647), entre «En curso» y «Finalizada». Desde el bug #738 la
  // reserva ya está «Finalizada» al dejarlo; al sacarlo, la API devuelve `locker: null`.
  const returnedToLocker = isReturnedToLocker(tracking);
  if (delivered) {
    steps.push(
      'in_progress',
      ...(returnedToLocker ? ['returned_to_locker' as const] : []),
      'finished',
    );
  }

  let current: TrackingStep =
    tracking.reservationStatus === 'paid' || tracking.reservationStatus === 'cancelled'
      ? tracking.deliveryStatus
      : tracking.reservationStatus;
  if (inLocker) current = 'in_locker';
  // Con el alquiler ya finalizado (bug #738), «Devuelto en el armario» queda hecho y el actual es
  // «Finalizada»; solo un objeto dejado antes del arreglo sigue «En curso» esperando al propietario.
  if (returnedToLocker && tracking.reservationStatus === 'in_progress') {
    current = 'returned_to_locker';
  }
  const currentIndex = steps.indexOf(current);

  return steps.map((step, index) => {
    let state: StepState = 'todo';
    if (index < currentIndex) state = 'done';
    else if (index === currentIndex) state = step === 'finished' ? 'done' : 'current';
    const reached = tracking.history.filter((entry) => entry.status === step);
    return {
      step,
      label: stepLabel(tracking, step),
      state,
      at: state === 'todo' ? null : (reached[reached.length - 1]?.at ?? null),
    };
  });
}

// El rider solo puede marcar el estado siguiente: no se salta ni se vuelve atrás (criterio 1).
export function nextRiderStep(status: DeliveryStatus): RiderStep | null {
  if (status === 'assigned') return 'picked_up';
  if (status === 'picked_up') return 'on_the_way';
  if (status === 'on_the_way') return 'delivered';
  return null;
}

const stepTimeFormatter = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

// «18/11/2026, 10:02», en la hora de quien lo mira.
export function formatStepTime(iso: string): string {
  return stepTimeFormatter.format(new Date(iso));
}

// Plazo tras «He devuelto el objeto» para las fotos de la devolución (US-09.03, #498): el mismo en que
// se puede abrir una incidencia. Generado con asistencia de IA (Claude) – pendiente de revisión
const RETURN_REVIEW_MS = 48 * 60 * 60 * 1000;

// Cuándo acaba; null si el objeto no se ha devuelto.
export function returnDeadline({ history }: Pick<DeliveryTracking, 'history'>): string | null {
  const returnedAt = history.find(({ status }) => status === 'finished')?.at;
  return returnedAt ? new Date(Date.parse(returnedAt) + RETURN_REVIEW_MS).toISOString() : null;
}

export function isReturnOpen(tracking: DeliveryTracking, now: number): boolean {
  const deadline = returnDeadline(tracking);
  return (
    tracking.reservationStatus === 'finished' && deadline !== null && now < Date.parse(deadline)
  );
}

// «482193» → «482 193»: se lee mejor en voz alta al rider.
export function formatDeliveryCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

const dayFormatter = new Intl.DateTimeFormat('es-ES', { day: 'numeric', timeZone: 'UTC' });
const monthFormatter = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'UTC' });
const yearFormatter = new Intl.DateTimeFormat('es-ES', { year: 'numeric', timeZone: 'UTC' });

function dateParts(isoDate: string) {
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return {
    day: dayFormatter.format(date),
    month: monthFormatter.format(date).replace(/\.$/, ''),
    year: yearFormatter.format(date),
  };
}

// «18–20 nov. 2026», como en «Mis solicitudes».
export function formatDateRange(startDate: string, endDate: string): string {
  const start = dateParts(startDate);
  const end = dateParts(endDate);
  if (startDate.slice(0, 10) === endDate.slice(0, 10)) {
    return `${start.day} ${start.month}. ${start.year}`;
  }
  if (start.month === end.month && start.year === end.year) {
    return `${start.day}–${end.day} ${start.month}. ${start.year}`;
  }
  return `${start.day} ${start.month}. ${start.year}–${end.day} ${end.month}. ${end.year}`;
}

export function describeMode(tracking: Pick<DeliveryTracking, 'mode' | 'slot'>): string {
  if (tracking.mode === 'rider') {
    const when = tracking.slot ? `Franja ${tracking.slot.replace('-', '–')}` : 'Lo antes posible';
    return `Entrega por rider · ${when}`;
  }
  if (tracking.mode === 'home') return 'Recoger en casa del propietario';
  return 'Punto de recogida';
}

// Las taquillas están en Barcelona: la hora es la de allí, mire quien lo mire.
const lockerTimeFormatter = new Intl.DateTimeFormat('es-ES', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Madrid',
});

// «12:40»: hasta cuándo se guarda la taquilla (US-05.03, #641), en la hora de Barcelona.
export function formatLockerTime(iso: string): string {
  return lockerTimeFormatter.format(new Date(iso));
}

// Armario del punto de recogida (US-05.03, #641). Generado con asistencia de IA (Claude) – pendiente de
// revisar por Kai.
export const LOCKER_PHOTOS_MESSAGE = 'Primero sube las fotos del estado del objeto.';
export const LOCKER_EXPIRED_MESSAGE =
  'Ya no tienes ninguna taquilla guardada: han pasado 2 horas. Pide otra.';
export const NO_LOCKERS_PATTERN = /^No quedan taquillas libres en .+\. Inténtalo más tarde\.$/;

// Qué enseña el bloque: pedir una taquilla, la taquilla guardada, recogerlo (reserva cancelada con el
// objeto dentro, o devuelto en el armario), a quien lo ha devuelto, dónde está ('returned') o, al
// arrendatario con el objeto dentro en la ida, el código para abrirla ('code', US-05.07). null: nada
// (con el objeto dentro, al propietario ya se lo dice la lista de pasos).
export type LockerView = 'request' | 'assigned' | 'collect' | 'returned' | 'code';

// En curso, el armario es el de la vuelta (US-05.08, #647): lo usa quien alquila y lo saca el propietario.
// Finalizada con la taquilla de la vuelta aún activa, también: el alquiler acaba al dejarlo y el
// propietario lo saca después (bug #738). Generado con asistencia de IA – revisado por Alex, 14/12/2026
export function isReturnLeg(
  tracking: Pick<DeliveryTracking, 'reservationStatus' | 'locker'>,
): boolean {
  return (
    tracking.reservationStatus === 'in_progress' ||
    (tracking.reservationStatus === 'finished' && tracking.locker?.leg === 'return')
  );
}

// En un punto de recogida solo se devuelve en el armario (decisión de Kai, 13/12): la API responde
// este 409 a «He devuelto el objeto».
export const RETURN_IN_LOCKER_MESSAGE =
  'En un punto de recogida, el objeto se devuelve en el armario.';

// Bug #737: el objeto no se entrega antes de la fecha de inicio. La API responde 409 «El alquiler
// empieza el 8 de diciembre de 2026: hasta ese día no se puede entregar el objeto.» a «Ya tengo el
// objeto» y a «Recogida» del rider: se enseña tal cual, no como un paso que ya no está disponible.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
export function isNotStartedMessage(message: string): boolean {
  return /^El alquiler empieza el .+: hasta ese día no se puede entregar el objeto\.$/.test(
    message,
  );
}

// La taquilla guardada ya ha pasado su hora (sin el objeto dentro): se enseña como caducada sin
// esperar a que la API lo diga al pulsar.
export function isLockerExpired(locker: DeliveryLocker | null, now: number = Date.now()): boolean {
  return !!locker && !locker.depositedAt && Date.parse(locker.expiresAt) <= now;
}

export function lockerView(tracking: DeliveryTracking): LockerView | null {
  if (tracking.mode !== 'pickup_point') return null;
  const { locker, reservationStatus, deliveryStatus } = tracking;
  if (isReturnLeg(tracking)) {
    if (locker && locker.leg !== 'return') return null;
    if (tracking.role === 'renter') {
      if (!locker) return 'request';
      return locker.depositedAt ? 'returned' : 'assigned';
    }
    // Tarea #661 (US-05.09, #593): el propietario saca el objeto devuelto con el código QR, como en la
    // ida; «Ya lo he recogido» solo queda en la ida cancelada. Generado con asistencia de IA – revisado por Max, 14/12/2026
    return tracking.role === 'owner' && locker?.depositedAt ? 'code' : null;
  }
  // Recoger con el código QR (US-05.07, #591; tarea #660): sustituye a «Ya tengo el objeto».
  if (
    tracking.role === 'renter' &&
    reservationStatus === 'paid' &&
    locker?.leg === 'outbound' &&
    locker.depositedAt
  ) {
    return 'code';
  }
  if (tracking.role !== 'owner') return null;
  if (reservationStatus === 'cancelled') return locker?.depositedAt ? 'collect' : null;
  if (reservationStatus !== 'paid' || deliveryStatus !== 'pending') return null;
  if (!locker) return 'request';
  return locker.depositedAt ? null : 'assigned';
}

// Devolución con rider (US-05.10, #733), según el wireframe aprobado el 14/12. Tarea #771. Generado con
// asistencia de IA – revisado por Max, 14/12/2026.
export const RETURN_STEP_LABELS: Record<DeliveryStatus, string> = {
  pending: 'Buscando rider',
  assigned: 'Asignada',
  picked_up: 'Recogida',
  on_the_way: 'En camino',
  delivered: 'Devuelta',
};

const RETURN_STEPS: DeliveryStatus[] = ['assigned', 'picked_up', 'on_the_way', 'delivered'];

// Los pasos de la vuelta: «Buscando rider» solo mientras nadie la ha aceptado (como en la ida) y sin
// hora (la API la manda con la de la petición, pero el wireframe no la enseña); los demás con la suya. «Devuelta» es el último: va con ✔.
export function buildReturnSteps(trip: Pick<ReturnTrip, 'status' | 'steps'>): StepView[] {
  const steps: DeliveryStatus[] =
    trip.status === 'pending' ? ['pending', ...RETURN_STEPS] : [...RETURN_STEPS];
  const currentIndex = steps.indexOf(trip.status);
  return steps.map((step, index) => {
    let state: StepState = 'todo';
    if (index < currentIndex) state = 'done';
    else if (index === currentIndex) state = step === 'delivered' ? 'done' : 'current';
    const at =
      state === 'todo' || step === 'pending'
        ? null
        : (trip.steps.find((entry) => entry.status === step)?.at ?? null);
    return { step, label: RETURN_STEP_LABELS[step], state, at };
  });
}

// «5.00» → «5,00 €».
export function formatFee(fee: string): string {
  return formatPrice(Number(fee));
}

export const RETURN_REQUESTED_MESSAGE = 'Hemos pedido un rider. Te avisaremos cuando lo acepte.';
export const RETURN_CANCELLED_MESSAGE = 'Hemos cancelado el rider de la devolución.';

// Los 409 de pedir, cancelar y «He devuelto el objeto» (contrato de #733 y API de #770, que añade el de
// cancelar sin petición, p. ej. ya cancelada desde otra pestaña): se enseña el texto de la API y se
// recarga el seguimiento.
export const RETURN_TRIP_CONFLICTS = [
  'Solo puedes pedir un rider para devolverlo con el alquiler en curso y entrega por rider.',
  'Ya has pedido un rider para devolver el objeto.',
  'Un rider ya ha aceptado la devolución: la marcará él al entregar el objeto.',
  'No has pedido ningún rider para devolver el objeto.',
];

// Código del armario (US-05.07, #591). Tarea #660: generado con asistencia de IA – revisado por Max,
// 14/12/2026.
export const LOCKER_NOT_IN_MESSAGE = 'El objeto todavía no está en el armario.';

// Lo que escribe o pega la persona, sin espacios ni guiones y en mayúsculas: «k7pm q2xd» → «K7PMQ2XD».
export function compactLockerCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase();
}

// «K7PMQ2XD» → «K7PM-Q2XD», como lo enseña la app. Si no son 8 caracteres, se deja como está.
export function formatLockerCode(code: string): string {
  const compact = compactLockerCode(code);
  return compact.length === 8 ? `${compact.slice(0, 4)}-${compact.slice(4)}` : code;
}

// La pantalla del armario de ese punto con el código ya escrito: es lo que lleva el QR.
export function lockerKioskPath(pickupPointId: string, code: string): string {
  const query = new URLSearchParams({ codigo: compactLockerCode(code) });
  return `/armario/${encodeURIComponent(pickupPointId)}?${query.toString()}`;
}
