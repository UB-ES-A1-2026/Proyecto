// Mejora #756: esqueletos de carga en «Confirmar y pagar» y en «Entrega de…». Generado con asistencia de IA – revisado por Max, 14/12/2026
import { screen } from '@testing-library/react';
import type { InitialEntry } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u2', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

// La API nunca responde: la pantalla se queda cargando.
function neverRespond() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => undefined));
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe.each([
  [
    '«Confirmar y pagar»',
    {
      pathname: '/objetos/taladro-1/solicitar',
      search: '?inicio=2027-11-10&fin=2027-11-12',
      // La entrega elegida en la ficha viaja en el estado del historial.
      state: { delivery: { mode: 'home' } },
    },
    '.confirm-rental',
    'Cargando el resumen…',
  ],
  ['«Entrega de…»', { pathname: '/entregas/r1' }, '.tracking', 'Cargando la entrega…'],
] satisfies [string, InitialEntry, string, string][])(
  'esqueleto de carga de %s (#756)',
  (_name, path, selector, statusText) => {
    it('mientras carga enseña un esqueleto con aria-busy y no el texto «Cargando…»', () => {
      localStorage.setItem('rentit.session', JSON.stringify(SESSION));
      neverRespond();

      const { container } = renderRoute(path);

      const page = container.querySelector(selector);
      expect(page).toHaveAttribute('aria-busy', 'true');
      expect(page?.querySelectorAll('.skeleton').length).toBeGreaterThan(2);
      // Solo lo lee el lector de pantalla: a la vista no hay texto de carga.
      expect(screen.getByRole('status')).toHaveTextContent(statusText);
      expect(page?.querySelector('p.field-hint')).toBeNull();
      expect(screen.getByRole('status')).toHaveClass('manage-visually-hidden');
    });
  },
);
