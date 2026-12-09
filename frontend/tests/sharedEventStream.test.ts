// Una sola conexión al canal por pestaña (US-06.03, #481).
// Generado con asistencia de IA (Claude) – pendiente de revisión
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openEventStream, type EventStreamHandlers } from '../src/services/eventStreamService';
import { subscribeToEvents } from '../src/services/sharedEventStream';

vi.mock('../src/services/eventStreamService', () => ({ openEventStream: vi.fn() }));

const openMock = vi.mocked(openEventStream);
const EVENT = { id: '1', type: 'entrega.estado', data: {} };
let closes: ReturnType<typeof vi.fn<() => void>>[] = [];
let unsubscribes: (() => void)[] = [];

// Los avisos de la conexión real número `index`.
function connection(index = 0): EventStreamHandlers {
  return openMock.mock.calls[index]![1];
}

function listen(token = 'tok') {
  const handlers = {
    onEvent: vi.fn(),
    onOpen: vi.fn(),
    onFailure: vi.fn(),
    onUnauthorized: vi.fn(),
  };
  const stop = subscribeToEvents(token, handlers);
  unsubscribes.push(stop);
  return { ...handlers, stop };
}

beforeEach(() => {
  closes = [];
  openMock.mockReset().mockImplementation(() => {
    const close = vi.fn<() => void>();
    closes.push(close);
    return close;
  });
});

afterEach(() => {
  unsubscribes.forEach((stop) => stop());
  unsubscribes = [];
});

describe('subscribeToEvents', () => {
  it('dos que escuchan comparten la conexión, y se cierra cuando se va el último', () => {
    const bell = listen();
    const page = listen();
    expect(openMock).toHaveBeenCalledTimes(1);

    connection().onEvent(EVENT);
    expect(bell.onEvent).toHaveBeenCalledWith(EVENT);
    expect(page.onEvent).toHaveBeenCalledWith(EVENT);

    page.stop();
    page.stop();
    connection().onEvent(EVENT);
    expect(page.onEvent).toHaveBeenCalledTimes(1);
    expect(bell.onEvent).toHaveBeenCalledTimes(2);
    expect(closes[0]).not.toHaveBeenCalled();

    bell.stop();
    expect(closes[0]).toHaveBeenCalledTimes(1);

    listen();
    expect(openMock).toHaveBeenCalledTimes(2);
  });

  it('quien se suma después sabe cómo está la conexión', async () => {
    listen();
    connection().onOpen?.();
    const late = listen();
    await Promise.resolve();
    expect(late.onOpen).toHaveBeenCalledTimes(1);
    expect(late.onFailure).not.toHaveBeenCalled();

    connection().onFailure?.(3);
    const later = listen();
    await Promise.resolve();
    expect(later.onFailure).toHaveBeenCalledWith(3);
    expect(later.onOpen).not.toHaveBeenCalled();
  });

  it('si se va antes de saberlo, no se le avisa', async () => {
    listen();
    connection().onOpen?.();
    const late = listen();
    late.stop();
    await Promise.resolve();
    expect(late.onOpen).not.toHaveBeenCalled();
  });

  it('cada sesión tiene su conexión', () => {
    listen('ana');
    const bruno = listen('bruno');
    expect(openMock.mock.calls.map(([token]) => token)).toEqual(['ana', 'bruno']);

    connection(0).onEvent(EVENT);
    expect(bruno.onEvent).not.toHaveBeenCalled();
  });

  it('con la sesión caducada avisa a todos y no reutiliza esa conexión', () => {
    const bell = listen();
    const page = listen();
    connection().onUnauthorized?.();
    expect(bell.onUnauthorized).toHaveBeenCalledTimes(1);
    expect(page.onUnauthorized).toHaveBeenCalledTimes(1);

    listen();
    expect(openMock).toHaveBeenCalledTimes(2);
  });
});
