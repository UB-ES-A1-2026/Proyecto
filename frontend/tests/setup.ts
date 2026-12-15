import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// jsdom no implementa showModal() ni close() de <dialog> (los usa Modal): basta con el atributo open.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute('open');
};

// La campana de la cabecera (US-06.03, #481) pide sus notificaciones y abre el canal de tiempo real en
// todas las pantallas con sesión: en los tests de las demás pantallas no se enseña, para que sus
// peticiones no se mezclen. Los de la campana la recuperan con vi.unmock.
// Generado con asistencia de IA (Claude) – pendiente de revisión
vi.mock('../src/components/NotificationBell', () => ({ NotificationBell: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
