// Generado con asistencia de IA – revisado por Danyal, 01/11/2026
// Tarea #779: chip y notas de la ampliación (US-04.06, #65). Generado con asistencia de IA – revisado por Max, 14/12/2026
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';
import {
  DELIVERY_MODE_LABELS,
  formatSlot,
  type ReservationDelivery,
} from '../services/deliveryService';
import { INCIDENT_TYPE_LABELS } from '../services/incidentService';
import {
  DEPOSIT_STATUS_LABELS,
  type ExtensionStatus,
  type Rating,
  type RentalExtension,
  type Reservation,
  type ReservationStatus,
} from '../services/reservationService';
import { TRACKABLE_STATUSES } from '../utils/deliveryChoice';
import { getDeliveryOfferState } from '../utils/deliveryOffer';
import { statusLabels, statusStyles, UNKNOWN_STATUS_STYLE } from '../utils/reservationStatus';
import { Icon, type IconName } from './Icon';
import { StarsDisplay } from './StarRating';

const shortDateFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const longDateFormatter = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' });
// Plazo para responder a una solicitud: «15 de noviembre a las 10:30». La fecha y la hora se
// formatean por separado porque, juntas, cada versión de ICU las une de una forma.
const deadlineDateFormatter = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });
const deadlineTimeFormatter = new Intl.DateTimeFormat('es-ES', {
  hour: '2-digit',
  minute: '2-digit',
});

function formatDeadline(date: string): string {
  const deadline = new Date(date);
  return `${deadlineDateFormatter.format(deadline)} a las ${deadlineTimeFormatter.format(deadline)}`;
}
const priceFormatter = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
});

function parseLocalDate(date: string): Date {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatShortDate(date: string): string {
  const parts = shortDateFormatter.formatToParts(parseLocalDate(date));
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value.replace(/\.$/, '') ?? '';
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  return `${day} ${month}. ${year}`;
}

function formatShortDateRange(startDate: string, endDate: string): string {
  if (startDate.slice(0, 10) === endDate.slice(0, 10)) return formatShortDate(startDate);

  const start = shortDateFormatter.formatToParts(parseLocalDate(startDate));
  const end = shortDateFormatter.formatToParts(parseLocalDate(endDate));
  const getPart = (parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  const sameMonthAndYear =
    getPart(start, 'month') === getPart(end, 'month') &&
    getPart(start, 'year') === getPart(end, 'year');

  if (sameMonthAndYear) {
    const month = getPart(start, 'month').replace(/\.$/, '');
    return `${getPart(start, 'day')}–${getPart(end, 'day')} ${month}. ${getPart(start, 'year')}`;
  }
  return `${formatShortDate(startDate)}–${formatShortDate(endDate)}`;
}

function formatLongDate(date: string): string {
  return longDateFormatter.format(parseLocalDate(date));
}

function ReservationFact({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <p className="reservation-fact">
      <Icon name={icon} />
      <span>{children}</span>
    </p>
  );
}

// Desglose del importe (decisión de Marc, 12/11, US-05.01): alquiler, entrega si la hay, y total.
// totalPrice es solo el alquiler; la tarifa del rider llega en delivery.fee.
function deliveryFee(reservation: Reservation): number {
  return reservation.delivery?.fee ? Number(reservation.delivery.fee) : 0;
}

// Lo que se bloquea al solicitar y se cobra al aceptar: alquiler + tarifa del rider (US-07.01 con
// US-05.01, bug #372). Es el «Total» del desglose.
function chargedTotal(reservation: Reservation): number {
  return Number(reservation.totalPrice) + deliveryFee(reservation);
}

function formatAmounts(reservation: Reservation): string {
  const rental = Number(reservation.totalPrice);
  const fee = deliveryFee(reservation);
  const parts = [`Alquiler: ${priceFormatter.format(rental)}`];
  if (fee > 0) parts.push(`Entrega: ${priceFormatter.format(fee)}`);
  parts.push(`Total: ${priceFormatter.format(chargedTotal(reservation))}`);
  return parts.join(' · ');
}

// Modo de entrega y destino de una solicitud (US-05.01, #282). Las direcciones solo llegan a
// quien puede verlas (reglas del backend), así que aquí se enseña lo que venga.
function DeliveryFacts({
  delivery,
  status,
  role,
}: {
  delivery: ReservationDelivery;
  status: ReservationStatus;
  role: 'sent' | 'received';
}) {
  if (delivery.mode === 'rider') {
    const fee = delivery.fee ? ` · ${priceFormatter.format(Number(delivery.fee))}` : '';
    return (
      <>
        <ReservationFact icon="pedal_bike">
          {DELIVERY_MODE_LABELS.rider} · {formatSlot(delivery.slot)}
          {fee}
        </ReservationFact>
        {delivery.deliveryAddress ? (
          <ReservationFact icon="pin_drop">
            A: {delivery.deliveryAddress}
            {delivery.deliveryNeighborhood ? ` (${delivery.deliveryNeighborhood})` : ''}
          </ReservationFact>
        ) : (
          delivery.deliveryNeighborhood && (
            <ReservationFact icon="pin_drop">
              Barrio de entrega: {delivery.deliveryNeighborhood}
            </ReservationFact>
          )
        )}
      </>
    );
  }

  if (delivery.mode === 'pickup_point') {
    return (
      <ReservationFact icon="pin_drop">
        {DELIVERY_MODE_LABELS.pickup_point}
        {delivery.pickupPoint
          ? `: ${delivery.pickupPoint.name} · ${delivery.pickupPoint.address}`
          : ''}
      </ReservationFact>
    );
  }

  // Recogida en casa: el arrendatario ve la dirección cuando la aceptan; mientras está pendiente,
  // el aviso. El propietario ya sabe dónde vive.
  let detail = '';
  if (delivery.ownerAddress) detail = ` · ${delivery.ownerAddress}`;
  else if (role === 'sent' && status === 'pending') {
    detail = ' · La dirección se mostrará cuando acepten la solicitud.';
  }
  return (
    <ReservationFact icon="home">
      {DELIVERY_MODE_LABELS.home}
      {detail}
    </ReservationFact>
  );
}

function RatingSummary({ title, rating }: { title: string; rating: Rating }) {
  return (
    <div className="reservation-rating-summary">
      <p className="reservation-rating-title">{title}</p>
      <StarsDisplay score={rating.score} />
      {rating.comment && <p className="reservation-rating-comment">«{rating.comment}»</p>}
    </div>
  );
}

// Objeto, fechas y estado: la cabecera de la tarjeta, la fila de la lista y el título del detalle.
function ReservationSummary({
  reservation,
  status,
  badge,
  actionChip,
  incidentOpen = false,
  extensionPending = false,
}: {
  reservation: Reservation;
  status: string;
  badge: string;
  // Algo que hacer en la solicitud: «Sin rider» o «Esperando elección» (US-05.04) y «Elige otra
  // entrega» (US-05.05).
  actionChip?: { label: string; tone: 'accent' | 'neutral' } | null;
  // Hay una incidencia abierta (mejora #713; generado con asistencia de IA (Claude) – pendiente de
  // revisar por Kai).
  incidentOpen?: boolean;
  // El arrendatario ha pedido más días y el propietario aún no ha respondido (US-04.06, #65).
  extensionPending?: boolean;
}) {
  return (
    <>
      <span className="reservation-card-summary">
        <span className="reservation-card-title">{reservation.item.title}</span>{' '}
        <span className="manage-visually-hidden">·</span>{' '}
        <span className="reservation-card-dates">
          {formatShortDateRange(reservation.startDate, reservation.endDate)}
        </span>
      </span>{' '}
      <span className="manage-visually-hidden">·</span>{' '}
      <span className="reservation-card-badges">
        <span key={reservation.status} className={`badge ${badge} reservation-card-status`}>
          {status}
        </span>
        {actionChip && (
          <>
            {' '}
            <span className="manage-visually-hidden">·</span>{' '}
            <span className={`badge delivery-chip is-${actionChip.tone}`}>{actionChip.label}</span>
          </>
        )}
        {incidentOpen && (
          <>
            {' '}
            <span className="manage-visually-hidden">·</span>{' '}
            <span className="badge delivery-chip is-accent">Incidencia abierta</span>
          </>
        )}
        {extensionPending && (
          <>
            {' '}
            <span className="manage-visually-hidden">·</span>{' '}
            <span className="badge delivery-chip is-accent">Ampliación pendiente</span>
          </>
        )}
      </span>
    </>
  );
}

export function ReservationCard({
  reservation,
  role,
  children,
  justCancelled = false,
  view = 'toggle',
  selected = false,
  onSelect,
  deliveryOffer,
  hideTrackLink = false,
  requested = false,
  defaultExpanded = false,
}: {
  reservation: Reservation;
  role: 'sent' | 'received';
  children?: ReactNode;
  // Se acaba de cancelar desde esta tarjeta: el botón que abrió la ventana ya no está, así que el
  // foco va al texto de la cancelación (US-04.05, #309).
  justCancelled?: boolean;
  // Lista y detalle (decisión de Kai, 20/11): «toggle» despliega el detalle en la tarjeta, como
  // siempre; «row» es una fila de la lista que elige la reserva; «detail» la enseña entera.
  view?: 'toggle' | 'row' | 'detail';
  selected?: boolean;
  onSelect?: () => void;
  // Línea de tiempo y aviso de «otra entrega» (US-05.04, #509), encima de los datos.
  deliveryOffer?: ReactNode;
  // El resumen de «otra entrega» ya lleva su «Ver entrega» (US-05.05, #510).
  hideTrackLink?: boolean;
  // La del aviso de la campana (US-06.03, #481): sale desplegada y a la vista.
  requested?: boolean;
  // Desplegada al abrirse la lista: «Ver solicitud» de la conversación (US-06.01).
  defaultExpanded?: boolean;
}) {
  const [expandedState, setExpanded] = useState(requested || defaultExpanded);
  const expanded = view === 'detail' || (view === 'toggle' && expandedState);
  const cancellationRef = useRef<HTMLParagraphElement>(null);
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (requested) cardRef.current?.scrollIntoView?.({ block: 'center' });
  }, [requested]);

  const incidentRef = useRef<HTMLParagraphElement>(null);
  const hadIncident = useRef(Boolean(reservation.incident));

  useEffect(() => {
    if (justCancelled) cancellationRef.current?.focus();
  }, [justCancelled]);

  // Al abrir una incidencia, el botón desaparece: el foco va al aviso de «Incidencia abierta»
  // (US-09.01, #468).
  const hasIncident = Boolean(reservation.incident);
  useEffect(() => {
    if (hasIncident && !hadIncident.current) incidentRef.current?.focus();
    hadIncident.current = hasIncident;
  }, [hasIncident]);

  // Al pedir más días, el botón desaparece: el foco va a la nota «Ampliación pendiente…» (US-04.06).
  const extensionPending = reservation.extension?.status === 'pending';
  const extensionRef = useRef<HTMLParagraphElement>(null);
  const hadPendingExtension = useRef(extensionPending);
  useEffect(() => {
    if (extensionPending && !hadPendingExtension.current) extensionRef.current?.focus();
    hadPendingExtension.current = extensionPending;
  }, [extensionPending]);
  const detailId = useId();
  const status =
    statusLabels[reservation.status as ReservationStatus] ?? String(reservation.status);
  const statusStyle = statusStyles[reservation.status as ReservationStatus] ?? UNKNOWN_STATUS_STYLE;
  const requester = role === 'sent' ? reservation.owner.username : reservation.renter.username;
  const offerState = role === 'received' ? getDeliveryOfferState(reservation) : null;
  // El arrendatario tiene que elegir otra entrega (US-05.05, #510).
  const mustChoose =
    role === 'sent' && Boolean(reservation.canChooseDelivery && reservation.deliveryOffer);
  const actionChip =
    offerState === 'notice'
      ? ({ label: 'Sin rider', tone: 'accent' } as const)
      : offerState === 'waiting'
        ? ({ label: 'Esperando elección', tone: 'neutral' } as const)
        : mustChoose
          ? ({ label: 'Elige otra entrega', tone: 'accent' } as const)
          : null;
  const incidentOpen = reservation.incident?.status === 'open';
  const requesterLabel = role === 'sent' ? 'Propietario' : 'Solicitada por';
  // Con la reserva cancelada y el objeto aún en el armario del punto de recogida, el propietario
  // tiene que entrar a recogerlo (US-05.03, #641): lo dice `lockerToCollect` (API de #646).
  // Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
  const canTrack =
    TRACKABLE_STATUSES.includes(reservation.status) ||
    (role === 'received' && reservation.status === 'cancelled' && !!reservation.lockerToCollect);

  return (
    <article ref={cardRef} className={`reservation-card card${selected ? ' is-selected' : ''}`}>
      {view === 'detail' ? (
        <div className="reservation-card-toggle reservation-card-heading">
          <ReservationSummary
            reservation={reservation}
            status={status}
            badge={statusStyle.badge}
            incidentOpen={incidentOpen}
            extensionPending={extensionPending}
          />
        </div>
      ) : (
        // El botón se lee «<objeto> · <fechas> · <estado>»: los puntos solo son para el lector.
        <button
          type="button"
          className="reservation-card-toggle"
          aria-expanded={view === 'toggle' ? expanded : undefined}
          aria-controls={view === 'toggle' ? detailId : undefined}
          aria-pressed={view === 'row' ? selected : undefined}
          onClick={() => (view === 'row' ? onSelect?.() : setExpanded((isExpanded) => !isExpanded))}
        >
          <ReservationSummary
            reservation={reservation}
            status={status}
            badge={statusStyle.badge}
            actionChip={actionChip}
            incidentOpen={incidentOpen}
            extensionPending={extensionPending}
          />
          <span className="reservation-card-chevron">
            <Icon name="keyboard_arrow_down" />
          </span>
        </button>
      )}
      {view !== 'row' && (
        <div id={detailId} className="reservation-card-detail" hidden={!expanded}>
          <div className="reservation-card-clip">
            <div className="reservation-card-body">
              {deliveryOffer}
              <div className="reservation-facts">
                <ReservationFact icon="inventory_2">
                  Objeto:{' '}
                  <Link to={`/objetos/${reservation.item.id}`}>{reservation.item.title}</Link>
                </ReservationFact>
                <ReservationFact icon="event">
                  {reservation.startDate === reservation.endDate
                    ? `Fecha: ${formatLongDate(reservation.startDate)}`
                    : `Fechas: Del ${formatLongDate(reservation.startDate)} al ${formatLongDate(reservation.endDate)}`}
                </ReservationFact>
                <ReservationFact icon="payments">{formatAmounts(reservation)}</ReservationFact>
                <ReservationFact icon={statusStyle.icon}>Estado: {status}</ReservationFact>
                <ReservationFact icon="person">
                  {requesterLabel}: {requester}
                </ReservationFact>
                {reservation.delivery && (
                  <DeliveryFacts
                    delivery={reservation.delivery}
                    status={reservation.status}
                    role={role}
                  />
                )}
                <ReservationFact icon="schedule">
                  Enviada el {longDateFormatter.format(new Date(reservation.createdAt))}
                </ReservationFact>
              </div>
              {/* Pago al solicitar (US-07.01, #286): mientras espera respuesta, el importe está
                bloqueado en la tarjeta de quien la pidió y se cobra si el propietario acepta. Solo
                con plazo (expiresAt): las pendientes del flujo anterior no tienen nada bloqueado. */}
              {reservation.status === 'pending' && reservation.expiresAt && (
                <p className="reservation-payment-note">
                  <Icon name="lock" size="1.125rem" />
                  <span>
                    {role === 'sent'
                      ? `Hemos bloqueado ${priceFormatter.format(chargedTotal(reservation))} en tu tarjeta. Se cobran si ${reservation.owner.username} acepta; si no, se liberan.`
                      : `Si la aceptas, se cobran ${priceFormatter.format(chargedTotal(reservation))} al momento; si la rechazas, se liberan.`}
                    {role === 'sent'
                      ? ` Tiene hasta el ${formatDeadline(reservation.expiresAt)} para responder.`
                      : ` Responde antes del ${formatDeadline(reservation.expiresAt)}: si no, caduca.`}
                  </span>
                </p>
              )}
              {reservation.status === 'expired' && (
                <p className="reservation-payment-note">
                  <Icon name="schedule" size="1.125rem" />
                  <span>
                    {role === 'sent'
                      ? `${reservation.owner.username} no respondió a tiempo. Hemos liberado el importe bloqueado.`
                      : 'No respondiste a tiempo y la solicitud ha caducado.'}
                  </span>
                </p>
              )}
              {role === 'sent' && reservation.extension && (
                <ExtensionNote
                  reservation={reservation}
                  extension={reservation.extension}
                  noteRef={extensionRef}
                />
              )}
              {!hideTrackLink && canTrack && (
                <Link
                  to={`/entregas/${reservation.id}`}
                  className="button-secondary reservation-track"
                >
                  <Icon name="pin_drop" />
                  Ver entrega
                </Link>
              )}
              {/* Valorar al terminar: quien la pidió valora el alquiler (US-08.01, #296) y el
                  propietario, al inquilino (US-08.02, #299). Una vez valorado, se ve la valoración en
                  lugar de «Valorar». */}
              {reservation.status === 'finished' && (
                <div className="reservation-rating">
                  {reservation.myRating ? (
                    <RatingSummary title="Tu valoración" rating={reservation.myRating} />
                  ) : (
                    <Link
                      to={`/mis-solicitudes/${encodeURIComponent(reservation.id)}/valorar`}
                      className="button-primary"
                      aria-label={
                        role === 'sent'
                          ? `Valorar el alquiler de ${reservation.item.title}`
                          : `Valorar a ${reservation.renter.username} por el alquiler de ${reservation.item.title}`
                      }
                    >
                      <Icon name="star" />
                      {role === 'sent' ? 'Valorar' : `Valorar a ${reservation.renter.username}`}
                    </Link>
                  )}
                  {/* US-08.02: el inquilino ve la que le ha puesto el propietario. */}
                  {role === 'sent' && reservation.receivedRating && (
                    <RatingSummary
                      title="Valoración recibida"
                      rating={reservation.receivedRating}
                    />
                  )}
                </div>
              )}
              {reservation.status === 'cancelled' && reservation.cancellation && (
                <p
                  ref={cancellationRef}
                  role="status"
                  tabIndex={-1}
                  className="reservation-cancellation"
                >
                  <Icon name="do_not_disturb_on" size="1.125rem" />
                  <span>{cancellationText(reservation, role)}</span>
                </p>
              )}
              {/* US-09.01 (#468): el propietario ve la incidencia abierta y el estado de la fianza.
                  US-09.04 (#449): el arrendatario también ve «Incidencia abierta», la haya abierto él
                  o el propietario, pero no la fianza (el pago lo decide el admin, US-11.04).
                  Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026. */}
              {reservation.incident && (
                <p ref={incidentRef} role="status" tabIndex={-1} className="reservation-incident">
                  <Icon name="warning" size="1.125rem" />
                  <span>
                    Incidencia abierta · {INCIDENT_TYPE_LABELS[reservation.incident.type]}
                    {role === 'received' && reservation.depositStatus && (
                      <>
                        <br />
                        Fianza: {DEPOSIT_STATUS_LABELS[reservation.depositStatus]}
                      </>
                    )}
                  </span>
                </p>
              )}
              {/* US-09.05 (#469): sin incidencia, la fianza de un alquiler finalizado. */}
              {reservation.status === 'finished' &&
                !reservation.incident &&
                reservation.depositStatus && (
                  <p className="reservation-deposit">
                    Fianza: <strong>{DEPOSIT_STATUS_LABELS[reservation.depositStatus]}</strong>
                  </p>
                )}
              {children}
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

// La última ampliación en la tarjeta del arrendatario (US-04.06, #65): pendiente, con lo bloqueado y
// el plazo del propietario; respondida (US-04.10, #590), solo mientras el alquiler sigue en curso.
function ExtensionNote({
  reservation,
  extension,
  noteRef,
}: {
  reservation: Reservation;
  extension: RentalExtension;
  noteRef: RefObject<HTMLParagraphElement | null>;
}) {
  const owner = reservation.owner.username;
  const until = formatLongDate(extension.newEndDate);

  if (extension.status === 'pending') {
    return (
      <p ref={noteRef} role="status" tabIndex={-1} className="reservation-payment-note">
        <Icon name="lock" size="1.125rem" />
        <span>
          <strong>Ampliación pendiente hasta el {until}.</strong> Hemos bloqueado{' '}
          {priceFormatter.format(Number(extension.amount))} en tu tarjeta. Se cobran si {owner}{' '}
          acepta; si no, se liberan.
          {extension.expiresAt &&
            ` Tiene hasta el ${formatDeadline(extension.expiresAt)} para responder.`}
        </span>
      </p>
    );
  }
  if (reservation.status !== 'in_progress') return null;

  const answers = {
    accepted: {
      icon: 'check_circle',
      text: `${owner} ha aceptado la ampliación: lo tienes hasta el ${until}.`,
    },
    rejected: {
      icon: 'cancel',
      text: `${owner} no ha aceptado la ampliación hasta el ${until}. Hemos liberado el importe.`,
    },
    expired: {
      icon: 'schedule',
      text: `${owner} no respondió a tiempo a la ampliación hasta el ${until}. Hemos liberado el importe.`,
    },
  } as const satisfies Record<
    Exclude<ExtensionStatus, 'pending'>,
    { icon: IconName; text: string }
  >;
  const answer = answers[extension.status];
  return (
    <p className="reservation-payment-note">
      <Icon name={answer.icon} size="1.125rem" />
      <span>{answer.text}</span>
    </p>
  );
}

// Quién canceló, cuándo, la compensación por las molestias y lo devuelto (US-04.05, #309), según
// quién lo mira.
function cancellationText(reservation: Reservation, role: 'sent' | 'received'): string {
  const cancellation = reservation.cancellation;
  if (!cancellation) return '';
  const date = longDateFormatter.format(new Date(cancellation.at));
  const byRenter = cancellation.by.id === reservation.renter.id;
  const byMe = (role === 'sent') === byRenter;
  const compensation = Number(cancellation.penaltyAmount);
  const refund = Number(cancellation.refundAmount);
  const compensationText = `${priceFormatter.format(compensation)} (${cancellation.penaltyPercent} %)`;
  const who = byMe
    ? `La cancelaste tú el ${date}.`
    : `La canceló ${cancellation.by.username} el ${date}.`;

  // Gratis: solo quién y cuándo (y lo devuelto, si había pago).
  if (compensation === 0) {
    const refundText =
      refund > 0 && role === 'sent' ? ` Te hemos devuelto ${priceFormatter.format(refund)}.` : '';
    return `${who}${refundText}`;
  }
  if (byRenter) {
    return role === 'sent'
      ? `${who} Compensación a ${reservation.owner.username} por las molestias: ${compensationText}. Te hemos devuelto ${priceFormatter.format(refund)}.`
      : `${who} Recibes ${compensationText} como compensación por las molestias.`;
  }
  // Si cancela el propietario, la compensación solo queda registrada a su cargo: en este sprint no
  // se cobra ni se paga (#64). Por eso ninguna de las dos tarjetas dice «recibes» (20/11).
  const registered = `La compensación por las molestias, ${compensationText}, queda registrada a cargo de`;
  return role === 'sent'
    ? `${who} Te hemos devuelto todo lo que pagaste (${priceFormatter.format(refund)}). ${registered} ${reservation.owner.username}; de momento no se cobra.`
    : `${who} A ${reservation.renter.username} se le ha devuelto todo (${priceFormatter.format(refund)}). La compensación por las molestias, ${compensationText}, queda registrada a tu cargo; de momento no se cobra.`;
}
