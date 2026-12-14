// Generado con asistencia de IA – revisado por Danyal, 01/11/2026
import { apiRequest } from './apiClient';
import type { ReservationDelivery } from './deliveryService';
import type { OfferableMode } from './deliveryOfferService';
import type { Incident } from './incidentService';

// «expired» (Caducada): el propietario no respondió a tiempo y se liberó el importe bloqueado
// (pago al solicitar, US-07.01 #286).
export type ReservationStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'cancelled'
  | 'expired'
  | 'paid'
  | 'in_progress'
  | 'finished';

// Quién canceló una reserva, cuándo y con qué penalización (US-04.05, #309). Los importes llegan
// como texto porque Prisma serializa Decimal así.
export type Cancellation = {
  by: { id: string; username: string };
  at: string;
  penaltyPercent: number;
  penaltyAmount: string;
  refundAmount: string;
};

// Estado de la fianza que envía la API en «Mis solicitudes» (US-09.01, #456).
export type DepositStatus = 'pending' | 'held' | 'released' | 'charged' | 'collected' | 'returned';

export const DEPOSIT_STATUS_LABELS: Record<DepositStatus, string> = {
  pending: 'Pendiente',
  held: 'Retenida',
  released: 'Liberada',
  charged: 'Ejecutada',
  // ADR 0003: para el usuario, la fianza cobrada de un alquiler largo también está «Retenida».
  collected: 'Retenida',
  returned: 'Devuelta',
};

// Tarea #779: ampliación de un alquiler en curso (US-04.06, #65). Generado con asistencia de IA – revisado por Max, 14/12/2026
// «pending»: el importe está bloqueado; «accepted»: cobrado y la fecha de fin ya es la nueva;
// «rejected» y «expired»: liberado (US-04.10, #590).
export type ExtensionStatus = 'pending' | 'accepted' | 'rejected' | 'expired';

// La última ampliación pedida de la reserva. Las fechas, «AAAA-MM-DD»; el importe, texto con 2
// decimales; expiresAt (ISO), hasta cuándo puede responder el propietario, solo si está pendiente.
export type RentalExtension = {
  id: string;
  previousEndDate: string;
  newEndDate: string;
  extraDays: number;
  amount: string;
  status: ExtensionStatus;
  expiresAt: string | null;
  createdAt: string;
  respondedAt: string | null;
};

export type Reservation = {
  id: string;
  // dailyPrice (texto con 2 decimales): para «{N} días más × {precio}» (US-04.06).
  item: { id: string; title: string; dailyPrice?: string };
  startDate: string;
  endDate: string;
  totalPrice: string;
  // Pago al solicitar (US-07.01, #286). Opcionales hasta que el backend los envíe.
  // Fianza del objeto, como texto («15.00»).
  deposit?: string;
  // Coste de la entrega con rider (US-05.01). Mientras no venga, no hay entrega que pagar.
  deliveryAmount?: string;
  // Hasta cuándo puede responder el propietario a una solicitud pendiente (ISO).
  expiresAt?: string | null;
  status: ReservationStatus;
  renter: { id: string; username: string };
  owner: { id: string; username: string };
  createdAt: string;
  // Modo, hora y destino de la entrega (US-05.01, #282); null en las anteriores a la historia.
  delivery?: ReservationDelivery | null;
  // Valoración que la persona de la sesión ha hecho de esta reserva, o null si aún no la ha
  // valorado (US-08.01, #339).
  myRating: Rating | null;
  // Valoración que el propietario ha puesto al inquilino, para que la vea en «Enviadas», o null si
  // aún no lo ha valorado (US-08.02, #298 y #299).
  receivedRating: Rating | null;
  // Solo en las canceladas (US-04.05, #309). Opcional hasta que el backend (#308) lo envíe.
  cancellation?: Cancellation | null;
  // Por qué se canceló sin que lo pidiera nadie: «item_withdrawn» (objeto retirado) o, en US-05.04,
  // «delivery_not_chosen» (el arrendatario no eligió otra entrega a tiempo).
  cancellationReason?: CancellationReason | null;
  // Solo en «Recibidas» (US-05.04, #479): lo que necesita el propietario para ofrecer otra entrega.
  // Aceptada o pagada, por rider, sin rider, sin oferta y a menos de 24 h del inicio.
  noRider?: boolean;
  // Es el propietario y noRider: enseña «Ofrecer otra entrega».
  canOfferDelivery?: boolean;
  // El objeto tiene dirección: «Recoger en casa del propietario» se puede marcar.
  canOfferHome?: boolean;
  // Otra entrega que ofrece el propietario, o null si no ha ofrecido nada.
  deliveryOffer?: DeliveryOffer | null;
  // Solo en «Enviadas» (US-05.05, #480): es el arrendatario, hay una oferta sin elegir y la
  // reserva aún no ha empezado: enseña «Elegir otra entrega».
  canChooseDelivery?: boolean;
  // US-09.01 (#456). Opcionales hasta que el backend (PR #461) los envíe. La incidencia del
  // alquiler o null (en las dos listas, la abra quien la abra); si quien mira puede pulsar «Abrir
  // incidencia» (el propietario en «Recibidas» y, con la US-09.04 (#449), el arrendatario en
  // «Enviadas»); y la fianza (null sin pago o sin fianza).
  incident?: Incident | null;
  canOpenIncident?: boolean;
  // US-09.05 (#469). Opcional hasta que el backend (S3-T13) lo envíe: si quien mira puede pulsar
  // «Ha vuelto en buen estado» (solo el propietario).
  canMarkGoodCondition?: boolean;
  depositStatus?: DepositStatus | null;
  // Solo en «Recibidas» (US-05.03, #646): cancelada con el objeto aún en el armario, hasta que el
  // propietario lo saca. Enseña «Ver entrega» para llegar a «Recoger del armario».
  lockerToCollect?: boolean;
  // US-04.06 (#65): la última ampliación, en cualquier estado, o null si nunca se ha pedido (en las
  // dos listas); y si quien mira puede pulsar «Pedir más días» (siempre false en «Recibidas»).
  extension?: RentalExtension | null;
  canRequestExtension?: boolean;
};

export type CancellationReason = 'item_withdrawn' | 'delivery_not_chosen';

export type DeliveryOffer = {
  modes: OfferableMode[];
  offeredAt: string;
  // Tarifa del rider devuelta al elegir (texto con 2 decimales); null si aún no se ha elegido o no
  // había nada que devolver.
  refundedDeliveryAmount?: string | null;
};

export type Rating = {
  score: number;
  comment: string | null;
  createdAt: string;
};

export type MyReservations = {
  sent: Reservation[];
  received: Reservation[];
};

export function getMyReservations(token: string): Promise<MyReservations> {
  return apiRequest<MyReservations>('/usuarios/me/reservas', { token });
}

// Lo que costaría cancelar hoy (GET /reservas/:id/cancelacion, contrato propuesto para #308).
// La penalización la calcula el backend, con la misma fecha de España con la que cancela.
export type CancellationPreview = {
  daysUntilStart: number;
  penaltyPercent: number;
  penaltyAmount: string;
  refundAmount: string;
  // Pendiente o aceptada sin pago: gratis.
  free: boolean;
  // Pendiente con el importe bloqueado: al cancelar se libera.
  releasesHold: boolean;
};

export function getCancellationPreview(token: string, id: string): Promise<CancellationPreview> {
  return apiRequest<CancellationPreview>(`/reservas/${encodeURIComponent(id)}/cancelacion`, {
    token,
  });
}

// Cancela la reserva (POST /reservas/:id/cancelar). Responde con la reserva «cancelled» y su
// `cancellation`. Errores: 403, 404, 409 (ya no se puede cancelar) y 502 (falló el reembolso: la
// reserva no cambia).
export function cancelReservation(token: string, id: string): Promise<Reservation> {
  return apiRequest<Reservation>(`/reservas/${encodeURIComponent(id)}/cancelar`, {
    method: 'POST',
    token,
  });
}

// El propietario dice que el objeto ha vuelto en buen estado (POST /reservas/:id/buen-estado, sin
// cuerpo; US-09.05, #469). Libera la fianza al momento y responde con la reserva actualizada, con
// la misma forma que en «Mis solicitudes». Errores: 403 (no es el propietario), 404, 409 (con
// incidencia, pasadas las 48 h o fianza ya liberada) y 502 (falló Stripe: nada cambia).
export function markGoodCondition(token: string, id: string): Promise<Reservation> {
  return apiRequest<Reservation>(`/reservas/${encodeURIComponent(id)}/buen-estado`, {
    method: 'POST',
    token,
  });
}
