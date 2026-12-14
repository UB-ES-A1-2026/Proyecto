// Caducidad de las ampliaciones pendientes (US-04.06, #65; la completa US-04.10, #590): sin tarea
// programada, como las solicitudes (#343). Se caducan al leer «Mis solicitudes» (cualquiera de las
// dos partes) y al pedir otra; después se suelta el bloqueo de mejor esfuerzo. Sin aviso: el
// arrendatario lo ve en su tarjeta.
// Tarea #781: con releaseOrRefund, una que se cobró al aceptar sin llegar a confirmarse se reembolsa.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Tarea #778: caducidad perezosa de la ampliación. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { expireOverdueExtensionsWhere } from '../repositories/rentalExtensionRepository.js';
import { releaseOrRefund } from './paymentGateway.js';
import { spanishToday } from './rentalExtension.js';
import { releaseHoldsBestEffort } from './reservationExpiry.js';

// Las ampliaciones vencidas de las reservas en que el usuario es arrendatario o propietario.
export async function expireOverdueExtensions(
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  const references = await expireOverdueExtensionsWhere(
    { OR: [{ renterId: userId }, { item: { ownerId: userId } }] },
    { now, today: spanishToday(now) },
  );
  await releaseHoldsBestEffort(references, releaseOrRefund);
}

// La ampliación vencida de una reserva, antes de pedir otra.
export async function expireOverdueExtensionOf(
  reservationId: string,
  now: Date = new Date(),
): Promise<void> {
  const references = await expireOverdueExtensionsWhere(
    { id: reservationId },
    { now, today: spanishToday(now) },
  );
  await releaseHoldsBestEffort(references, releaseOrRefund);
}
