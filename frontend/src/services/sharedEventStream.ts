// Una sola conexión al canal de tiempo real por pestaña (US-06.03, #481). La campana escucha en
// todas las pantallas y «Ver entrega» también: sin compartirla, cada pestaña abriría dos, y el
// backend admite 5 por usuario (MAX_STREAMS_PER_USER).
// Generado con asistencia de IA (Claude) – pendiente de revisión
import { openEventStream, type EventStreamHandlers } from './eventStreamService';

type SharedStream = {
  listeners: Set<EventStreamHandlers>;
  close: () => void;
  // Cómo está ahora, para quien se suma con la conexión ya hecha.
  open: boolean;
  failures: number;
};

// Por token: al cambiar de sesión no se reutiliza la conexión de la anterior.
const streams = new Map<string, SharedStream>();

function createStream(token: string): SharedStream {
  const stream: SharedStream = {
    listeners: new Set(),
    close: () => undefined,
    open: false,
    failures: 0,
  };
  const each = (notify: (listener: EventStreamHandlers) => void) =>
    [...stream.listeners].forEach(notify);

  stream.close = openEventStream(token, {
    onOpen: () => {
      stream.open = true;
      stream.failures = 0;
      each((listener) => listener.onOpen?.());
    },
    onFailure: (failures) => {
      stream.open = false;
      stream.failures = failures;
      each((listener) => listener.onFailure?.(failures));
    },
    onUnauthorized: () => {
      // Esta conexión ya no se reintenta: si alguien vuelve a escuchar, se abre otra.
      if (streams.get(token) === stream) streams.delete(token);
      each((listener) => listener.onUnauthorized?.());
    },
    onEvent: (event) => each((listener) => listener.onEvent(event)),
  });
  return stream;
}

// Escucha el canal con la conexión de esta pestaña: la abre si no la hay y la cierra cuando nadie
// escucha. Devuelve la función que deja de escuchar.
export function subscribeToEvents(token: string, handlers: EventStreamHandlers): () => void {
  let stream = streams.get(token);
  if (!stream) {
    stream = createStream(token);
    streams.set(token, stream);
  }
  const current = stream;
  // Una copia: así el mismo objeto puede escuchar dos veces sin pisarse.
  const listener = { ...handlers };
  current.listeners.add(listener);

  if (current.open || current.failures > 0) {
    // Después de devolver la función, como si la conexión se acabara de abrir o de cortar.
    queueMicrotask(() => {
      if (!current.listeners.has(listener)) return;
      if (current.open) listener.onOpen?.();
      else listener.onFailure?.(current.failures);
    });
  }

  return () => {
    // Dejar de escuchar dos veces no cierra la conexión de otro.
    if (!current.listeners.delete(listener) || current.listeners.size > 0) return;
    current.close();
    if (streams.get(token) === current) streams.delete(token);
  };
}
