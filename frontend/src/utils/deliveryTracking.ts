// Generado con asistencia de IA (Claude)
import type {
  DeliveryLocker,
  DeliveryStatus,
  DeliveryTracking,
  RiderStep,
  TrackingReservationStatus,
  TrackingStep,
} from '../services/deliveryTrackingService';

// Textos y lista de estados del seguimiento (US-05.02, #67), según el wireframe validado.

export const STEP_LABELS: Record<TrackingStep, string> = {
  pending: 'Pendiente de entrega',
  assigned: 'Asignada',
  picked_up: 'Recogida',
  on_the_way: 'En camino',
  delivered: 'Entregada',
  in_locker: 'En el armario',
  in_progress: 'En curso',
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

function stepLabel(tracking: DeliveryTracking, step: TrackingStep): string {
  if (step === 'pending' && tracking.mode === 'rider') return RIDER_PENDING_LABEL;
  if (step === 'in_locker') return lockerStepLabel(tracking);
  return STEP_LABELS[step];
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
  if (delivered) steps.push('in_progress', 'finished');

  let current: TrackingStep =
    tracking.reservationStatus === 'paid' || tracking.reservationStatus === 'cancelled'
      ? tracking.deliveryStatus
      : tracking.reservationStatus;
  if (inLocker) current = 'in_locker';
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

// Qué enseña el bloque: pedir una taquilla, la taquilla guardada o, con la reserva cancelada y el
// objeto dentro, recogerlo. null: nada (con el objeto dentro, ya lo dice la lista de pasos).
export type LockerView = 'request' | 'assigned' | 'collect';

// La taquilla guardada ya ha pasado su hora (sin el objeto dentro): se enseña como caducada sin
// esperar a que la API lo diga al pulsar.
export function isLockerExpired(locker: DeliveryLocker | null, now: number = Date.now()): boolean {
  return !!locker && !locker.depositedAt && Date.parse(locker.expiresAt) <= now;
}

export function lockerView(tracking: DeliveryTracking): LockerView | null {
  if (tracking.role !== 'owner' || tracking.mode !== 'pickup_point') return null;
  const { locker, reservationStatus, deliveryStatus } = tracking;
  if (reservationStatus === 'cancelled') return locker?.depositedAt ? 'collect' : null;
  if (reservationStatus !== 'paid' || deliveryStatus !== 'pending') return null;
  if (!locker) return 'request';
  return locker.depositedAt ? null : 'assigned';
}
