// Generado con asistencia de IA (Claude) – pendiente de revisar por Max
import { Link } from 'react-router';
import type { Reservation } from '../services/reservationService';
import { formatReservationAmount, formatReservationRange } from '../utils/chat';
import { statusLabels, statusStyles, UNKNOWN_STATUS_STYLE } from '../utils/reservationStatus';
import { Icon } from './Icon';

type ChatContextCardProps = {
  item: { id: string; title: string };
  photo: string | null;
  // La reserva entre las dos personas sobre este objeto, si la hay.
  reservation: Reservation | null;
};

// Tarjeta fija de arriba de la conversación (opción B del product owner, 07/12): sobre qué
// objeto —y, si la hay, qué reserva— se está hablando. El objeto lleva a su ficha y la reserva, a
// «Mis solicitudes».
export function ChatContextCard({ item, photo, reservation }: ChatContextCardProps) {
  const status = reservation
    ? (statusLabels[reservation.status] ?? String(reservation.status))
    : null;
  const style = reservation
    ? (statusStyles[reservation.status] ?? UNKNOWN_STATUS_STYLE)
    : UNKNOWN_STATUS_STYLE;

  return (
    <section className="chat-context" aria-label="Objeto de la conversación">
      <span className="chat-context-thumb" aria-hidden="true">
        {photo ? <img src={photo} alt="" loading="lazy" /> : <Icon name="image" size="1.5rem" />}
      </span>
      <div className="chat-context-text">
        <Link to={`/objetos/${encodeURIComponent(item.id)}`} className="chat-context-title">
          {item.title}
        </Link>
        {reservation && (
          <p className="chat-context-meta">
            {formatReservationRange(reservation.startDate, reservation.endDate)}
            <span aria-hidden="true"> · </span>
            <span className="manage-visually-hidden">, </span>
            {formatReservationAmount(reservation)}
          </p>
        )}
      </div>
      {reservation && status ? (
        <>
          <span className={`badge ${style.badge} chat-context-status`}>
            <Icon name={style.icon} />
            {status}
          </span>
          <Link
            to="/mis-solicitudes"
            state={{ reservationId: reservation.id }}
            className="chat-context-link"
          >
            Ver solicitud
          </Link>
        </>
      ) : (
        <Link to={`/objetos/${encodeURIComponent(item.id)}`} className="chat-context-link">
          Ver objeto
        </Link>
      )}
    </section>
  );
}
