// Qué avisos de la campana genera cada cambio de una solicitud (US-06.03, #71, «Qué genera una
// notificación»). Solo arma los textos y los destinatarios; los guarda notificationService.
// Nadie recibe aviso de lo que acaba de hacer él mismo (decisión del 01/12 en la tarea #466).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import type { NewNotification } from './notificationService.js';
import { formatDateRange } from './reservationEmails.js';

// Lo mínimo de una reserva para avisar: quién la pide, de quién es el objeto y cuál.
export interface NoticeReservation {
  id: string;
  item: { title: string; owner: { id: string; username: string } };
  renter: { id: string; username: string };
}

// Al propietario: le llega una solicitud nueva.
export function requestReceived(
  reservation: NoticeReservation,
): NewNotification[] {
  const { id, item, renter } = reservation;
  return [
    {
      userId: item.owner.id,
      type: 'request_received',
      message: `${renter.username} te ha enviado una solicitud de ${item.title}`,
      reservationId: id,
    },
  ];
}

// Al arrendatario: aceptan su solicitud.
export function requestAccepted(
  reservation: NoticeReservation,
): NewNotification[] {
  return [
    {
      userId: reservation.renter.id,
      type: 'request_accepted',
      message: `Han aceptado tu solicitud de ${reservation.item.title}`,
      reservationId: reservation.id,
    },
  ];
}

// Al arrendatario: rechazan su solicitud, también cuando se cierra al aceptar otra con las mismas
// fechas.
export function requestRejected(
  reservations: { id: string; renterId: string }[],
  itemTitle: string,
): NewNotification[] {
  return reservations.map(({ id, renterId }) => ({
    userId: renterId,
    type: 'request_rejected',
    message: `Han rechazado tu solicitud de ${itemTitle}`,
    reservationId: id,
  }));
}

// A la otra parte: quien no ha cancelado.
export function requestCancelled(
  reservation: NoticeReservation,
  cancelledById: string,
): NewNotification[] {
  const { id, item, renter } = reservation;
  const byRenter = cancelledById === renter.id;
  const actor = byRenter ? renter.username : item.owner.username;
  return [
    {
      userId: byRenter ? item.owner.id : renter.id,
      type: 'request_cancelled',
      message: `${actor} ha cancelado la solicitud de ${item.title}`,
      reservationId: id,
    },
  ];
}

// Al arrendatario: el admin retira el objeto y su solicitud se cancela (US-11.03). No se avisa al
// propietario: ve el motivo de la retirada en «Mis objetos».
export function requestCancelledByWithdrawal(
  reservations: { id: string; renterId: string }[],
  itemTitle: string,
): NewNotification[] {
  return reservations.map(({ id, renterId }) => ({
    userId: renterId,
    type: 'request_cancelled',
    message: `Se ha retirado ${itemTitle} y tu solicitud se ha cancelado.`,
    reservationId: id,
  }));
}

// Cambios de la entrega (US-05.02). Los del rider llegan a los dos; «Ya tengo el objeto» y «He
// devuelto el objeto» los marca el arrendatario, así que solo avisan al propietario, con los
// mismos textos que los correos de US-06.04 (#447).
export type DeliveryNotice =
  | 'assigned'
  | 'picked_up'
  | 'on_the_way'
  | 'delivered'
  | 'received'
  | 'returned';

export function deliveryChanged(
  reservation: NoticeReservation,
  change: DeliveryNotice,
): NewNotification[] {
  const { id, item, renter } = reservation;
  const toBoth = (message: string): NewNotification[] =>
    [renter.id, item.owner.id].map((userId) => ({
      userId,
      type: 'delivery_status',
      message,
      reservationId: id,
    }));
  const toOwner = (message: string): NewNotification[] => [
    {
      userId: item.owner.id,
      type: 'delivery_status',
      message,
      reservationId: id,
    },
  ];

  switch (change) {
    case 'assigned':
      return toBoth(`Un rider ha aceptado la entrega de ${item.title}`);
    case 'picked_up':
      return toBoth(`El rider ha recogido ${item.title}`);
    case 'on_the_way':
      return toBoth(`${item.title} va de camino`);
    case 'delivered':
      return toBoth(`Se ha entregado ${item.title}`);
    case 'received':
      return toOwner(`${renter.username} ya tiene tu ${item.title}`);
    case 'returned':
      return toOwner(`${renter.username} ha devuelto tu ${item.title}`);
  }
}

// Tarea #770: cambios de la devolución con rider (US-05.10, #733). Pedirla y cancelarla las hace el
// arrendatario, así que solo avisan al propietario. Los pasos del rider (US-10.05, #734, tarea
// #775) avisan a los dos, como los de la ida. Generado con asistencia de IA – revisado por Alex, 14/12/2026
export type ReturnTripNotice =
  | 'requested'
  | 'cancelled'
  | 'assigned'
  | 'picked_up'
  | 'on_the_way'
  | 'delivered';

export function returnTripChanged(
  reservation: NoticeReservation,
  change: ReturnTripNotice,
): NewNotification[] {
  const { id, item, renter } = reservation;
  const to = (userIds: string[], message: string): NewNotification[] =>
    userIds.map((userId) => ({
      userId,
      type: 'delivery_status',
      message,
      reservationId: id,
    }));
  const both = [renter.id, item.owner.id];

  switch (change) {
    case 'requested':
      return to(
        [item.owner.id],
        `${renter.username} ha pedido un rider para devolverte ${item.title}`,
      );
    case 'cancelled':
      return to(
        [item.owner.id],
        `${renter.username} ya no necesita rider para devolver ${item.title}`,
      );
    case 'assigned':
      return to(both, `Un rider ha aceptado la devolución de ${item.title}`);
    case 'picked_up':
      return to(both, `El rider ha recogido ${item.title} para devolverlo`);
    case 'on_the_way':
      return to(both, `${item.title} vuelve de camino`);
    case 'delivered':
      return to(
        both,
        `Se ha devuelto ${item.title}. El alquiler ha finalizado.`,
      );
  }
}

// Al arrendatario: el propietario ha dejado el objeto en el armario del punto de recogida
// (US-05.03, #646). Lleva a «Enviadas», como el resto de avisos de la entrega.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
export function lockerDeposited(
  reservation: NoticeReservation,
  pickupPointName: string,
): NewNotification[] {
  const { id, item, renter } = reservation;
  return [
    {
      userId: renter.id,
      type: 'delivery_status',
      message: `${item.title} ya está en el armario de ${pickupPointName}`,
      reservationId: id,
    },
  ];
}

// Vuelta del armario (US-05.08, #650). Al propietario: el arrendatario ha dejado el objeto en el
// armario. Lleva a «Recibidas».
export function lockerReturned(
  reservation: NoticeReservation,
  pickupPointName: string,
): NewNotification[] {
  const { id, item, renter } = reservation;
  return [
    {
      userId: item.owner.id,
      type: 'delivery_status',
      message: `${renter.username} ha dejado ${item.title} en el armario de ${pickupPointName}`,
      reservationId: id,
    },
  ];
}

// Al arrendatario: el propietario ha sacado del armario el objeto que devolvió y el alquiler ha
// terminado.
export function lockerCollected(
  reservation: NoticeReservation,
): NewNotification[] {
  const { id, item, renter } = reservation;
  return [
    {
      userId: renter.id,
      type: 'delivery_status',
      message: `${item.owner.username} ya ha recogido ${item.title}`,
      reservationId: id,
    },
  ];
}

// A quien valoran (US-08.01 y US-08.02).
export function ratingReceived(
  reservation: NoticeReservation,
  authorId: string,
): NewNotification[] {
  const { id, item, renter } = reservation;
  const byRenter = authorId === renter.id;
  const author = byRenter ? renter.username : item.owner.username;
  return [
    {
      userId: byRenter ? item.owner.id : renter.id,
      type: 'rating_received',
      message: `${author} te ha valorado por el alquiler de ${item.title}`,
      reservationId: id,
    },
  ];
}

// Al arrendatario: el propietario abre una incidencia en su alquiler (US-09.01, #76).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
export function incidentOpened(reservation: {
  id: string;
  renterId: string;
  item: { title: string; owner: { username: string } };
}): NewNotification[] {
  const { id, renterId, item } = reservation;
  return [
    {
      userId: renterId,
      type: 'incident_opened',
      message: `${item.owner.username} ha abierto una incidencia en el alquiler de ${item.title}`,
      reservationId: id,
    },
  ];
}

// Al propietario: el arrendatario ha abierto una incidencia con el alquiler en curso (US-09.04, #642).
// Lleva a «Recibidas», como el resto de avisos de sus alquileres.
export function incidentOpenedByRenter(reservation: {
  id: string;
  renter: { username: string };
  item: { ownerId: string; title: string };
}): NewNotification[] {
  const { id, renter, item } = reservation;
  return [
    {
      userId: item.ownerId,
      type: 'incident_opened',
      message: `${renter.username} ha abierto una incidencia en el alquiler de ${item.title}`,
      reservationId: id,
    },
  ];
}

// Al propietario: ningún rider ha aceptado la entrega a 24 h del inicio (US-05.04, #306).
export function noRiderAccepted(
  reservation: NoticeReservation,
): NewNotification[] {
  return [
    {
      userId: reservation.item.owner.id,
      type: 'delivery_no_rider',
      message: `Ningún rider ha aceptado la entrega de ${reservation.item.title}`,
      reservationId: reservation.id,
    },
  ];
}

// Al arrendatario: el propietario le ofrece otra entrega en lugar del rider (US-05.04, #306).
export function deliveryOffered(
  reservation: NoticeReservation,
): NewNotification[] {
  const { id, item, renter } = reservation;
  return [
    {
      userId: renter.id,
      type: 'delivery_offered',
      message: `${item.owner.username} te ofrece otra entrega para ${item.title}`,
      reservationId: id,
    },
  ];
}

// Cómo se dice cada modo que se puede elegir en los avisos al propietario.
const CHOSEN_MODE_LABEL = {
  home: 'recogida en tu domicilio',
  pickup_point: 'punto de recogida',
} as const;

// Al propietario: el arrendatario ha elegido una de las otras entregas (US-05.05, #446).
export function deliveryChosen(
  reservation: NoticeReservation,
  mode: keyof typeof CHOSEN_MODE_LABEL,
  pointName?: string,
): NewNotification[] {
  const { id, item, renter } = reservation;
  const chosen =
    mode === 'pickup_point' && pointName
      ? `el punto de recogida ${pointName}`
      : CHOSEN_MODE_LABEL[mode];
  return [
    {
      userId: item.owner.id,
      type: 'delivery_chosen',
      message: `${renter.username} ha elegido ${chosen} para ${item.title}.`,
      reservationId: id,
    },
  ];
}

// A los dos: la reserva se ha cancelado porque el arrendatario no ha elegido la otra entrega antes
// del inicio, y se le devuelve todo (US-05.05, #446).
export function deliveryNotChosen(
  reservation: NoticeReservation,
  refunded: boolean,
): NewNotification[] {
  const { id, item, renter } = reservation;
  return [
    {
      userId: renter.id,
      type: 'delivery_not_chosen',
      message: `Se ha cancelado tu solicitud de ${item.title} porque no elegiste la entrega.${refunded ? ' Te hemos devuelto todo.' : ''}`,
      reservationId: id,
    },
    {
      userId: item.owner.id,
      type: 'delivery_not_chosen',
      message: `Se ha cancelado la solicitud de ${item.title} porque ${renter.username} no ha elegido la entrega.`,
      reservationId: id,
    },
  ];
}

// A los dos: la reserva estaba pagada y su inicio pasó sin que se entregara el objeto, así que se
// ha cancelado sola y se devuelve todo al arrendatario (bug #736). Es una cancelación más
// («solicitud cancelada»), pero sin que la pida nadie: cada uno ve por qué.
// Bug #736: aviso de la cancelación sin entrega. Generado con asistencia de IA – revisado por Alex, 14/12/2026
export function requestCancelledWithoutDelivery(
  reservation: NoticeReservation,
  refunded: boolean,
): NewNotification[] {
  const { id, item, renter } = reservation;
  return [
    {
      userId: renter.id,
      type: 'request_cancelled',
      message: `Se ha cancelado tu solicitud de ${item.title} porque no se entregó antes del inicio.${refunded ? ' Te hemos devuelto todo.' : ''}`,
      reservationId: id,
    },
    {
      userId: item.owner.id,
      type: 'request_cancelled',
      message: `Se ha cancelado la solicitud de ${item.title} de ${renter.username} porque no se entregó antes del inicio.`,
      reservationId: id,
    },
  ];
}

// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
// A las dos personas: un admin resuelve la incidencia (US-11.04, #450, tarea #457), con la decisión
// sobre la fianza y su comentario. El mensaje cabe en `mensaje` (varchar 300): si el comentario es
// largo, se recorta con «…».
export const MAX_NOTICE_LENGTH = 300;

// Recorta por caracteres (no por unidades UTF-16), para no partir un emoji ni pasar del límite de
// la columna, que cuenta caracteres.
function withComment(prefix: string, comment: string): string {
  const room = MAX_NOTICE_LENGTH - Array.from(prefix).length - 2;
  const chars = Array.from(comment);
  const quoted =
    chars.length <= room ? comment : `${chars.slice(0, room - 1).join('')}…`;
  return `${prefix}«${quoted}»`;
}

export function incidentResolved(
  reservation: NoticeReservation,
  decision: 'refund_renter' | 'pay_owner',
  comment: string,
): NewNotification[] {
  const { id, item, renter } = reservation;
  const owner = item.owner;
  const start = `Incidencia de ${item.title} resuelta: `;
  const [toOwner, toRenter] =
    decision === 'refund_renter'
      ? [
          `la fianza se devuelve a ${renter.username}. `,
          'te devolvemos la fianza. ',
        ]
      : ['la fianza es para ti. ', `la fianza es para ${owner.username}. `];
  return [
    {
      userId: owner.id,
      type: 'incident_resolved',
      message: withComment(start + toOwner, comment),
      reservationId: id,
    },
    {
      userId: renter.id,
      type: 'incident_resolved',
      message: withComment(start + toRenter, comment),
      reservationId: id,
    },
  ];
}

// Al arrendatario: el propietario dice que el objeto ha vuelto en buen estado y se libera la
// fianza antes de las 48 h (US-09.05, #477). Si ya se había cobrado, se le devuelve.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
export function depositReleased(
  reservation: {
    id: string;
    renterId: string;
    item: { title: string; owner: { username: string } };
  },
  refunded: boolean,
): NewNotification[] {
  const { id, renterId, item } = reservation;
  const deposit = refunded
    ? 'Te hemos devuelto la fianza.'
    : 'Tu fianza está liberada.';
  return [
    {
      userId: renterId,
      type: 'deposit_released',
      message: `${item.owner.username} ha confirmado que ${item.title} ha vuelto en buen estado. ${deposit}`,
      reservationId: id,
    },
  ];
}

// Tarea #778: aviso de la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Al propietario: el arrendatario pide quedarse el objeto más días (US-04.06, #65). La fecha, como
// en los correos: «16 de diciembre de 2026».
export function extensionRequested(
  reservation: NoticeReservation,
  newEndDate: Date,
): NewNotification[] {
  const { id, item, renter } = reservation;
  return [
    {
      userId: item.owner.id,
      type: 'extension_requested',
      message: `${renter.username} quiere quedarse ${item.title} hasta ${formatDateRange(newEndDate, newEndDate)}`,
      reservationId: id,
    },
  ];
}

// Tarea #781: avisos de la respuesta a la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Al arrendatario: el propietario acepta que se quede el objeto más días (US-04.10, #590). Lleva a
// «Enviadas», como el resto de avisos al arrendatario.
export function extensionAccepted(
  reservation: NoticeReservation,
  newEndDate: Date,
): NewNotification[] {
  const { id, item, renter } = reservation;
  return [
    {
      userId: renter.id,
      type: 'extension_accepted',
      message: `${item.owner.username} ha aceptado que te quedes ${item.title} hasta ${formatDateRange(newEndDate, newEndDate)}`,
      reservationId: id,
    },
  ];
}

// Al arrendatario: el propietario rechaza la ampliación (US-04.10, #590). Al caducar no hay aviso.
export function extensionRejected(
  reservation: NoticeReservation,
): NewNotification[] {
  const { id, item, renter } = reservation;
  return [
    {
      userId: renter.id,
      type: 'extension_rejected',
      message: `${item.owner.username} no puede ampliar el alquiler de ${item.title}`,
      reservationId: id,
    },
  ];
}
