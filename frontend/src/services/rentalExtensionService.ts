// Pedir más días de un alquiler en curso (US-04.06, #65). Contrato de la API en el comentario
// «Contrato de la API» de #65 (backend, tarea #778).
// Tarea #779: servicio de la ampliación. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { apiRequest } from './apiClient';
import type { Reservation } from './reservationService';

// POST /api/reservas/:id/ampliacion { endDate } (la nueva fecha de fin, «AAAA-MM-DD»). El importe
// lo calcula el servidor y lo bloquea en la tarjeta guardada del alquiler, sin volver a pedirla.
// Responde 201 con la reserva como sale en «Enviadas», ya con `extension` pendiente y
// `canRequestExtension: false`. Errores: 400 (field «endDate»: fecha que falta, no posterior a la
// actual o periodo demasiado largo), 402 y 502 (no se ha podido bloquear: se puede reintentar),
// 403, 404, 409 (no está en curso o ya hay una pendiente; con field «endDate», fechas ocupadas).
export function requestExtension(
  token: string,
  reservationId: string,
  endDate: string,
): Promise<Reservation> {
  return apiRequest<Reservation>(`/reservas/${encodeURIComponent(reservationId)}/ampliacion`, {
    method: 'POST',
    token,
    body: { endDate },
  });
}

// Tarea #782: responder a la ampliación (US-04.10, #590). Generado con asistencia de IA – revisado por Max, 14/12/2026
// POST /api/reservas/:id/ampliacion/aceptar y /rechazar, sin cuerpo y solo el propietario. Las dos
// responden 200 con la reserva como sale en «Recibidas» (con `extension.status` «accepted» o
// «rejected»; al aceptar, ya con la fecha de fin nueva). Errores: 403, 404, 409 (sin ampliación
// pendiente o caducada; al aceptar, con field «endDate», otra reserva ocupa los días: sigue
// pendiente y solo se puede rechazar) y 502 (falla el cobro o la liberación: sigue pendiente).
export function acceptExtension(token: string, reservationId: string): Promise<Reservation> {
  return apiRequest<Reservation>(
    `/reservas/${encodeURIComponent(reservationId)}/ampliacion/aceptar`,
    { method: 'POST', token },
  );
}

export function rejectExtension(token: string, reservationId: string): Promise<Reservation> {
  return apiRequest<Reservation>(
    `/reservas/${encodeURIComponent(reservationId)}/ampliacion/rechazar`,
    { method: 'POST', token },
  );
}
