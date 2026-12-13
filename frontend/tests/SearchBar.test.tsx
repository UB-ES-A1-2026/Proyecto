import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';

function mockApi() {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) =>
      /\/(categorias|barrios)$/.test(String(input))
        ? Response.json([])
        : Response.json({ items: [], page: 1, pageSize: 20, total: 0 }),
    );
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('SearchBar', () => {
  it.each(['', '   '])('no navega ni busca cuando el campo contiene %j', async (value) => {
    const fetchMock = mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/');
    // La home pide las categorías y las novedades al abrirse: pulsar «Buscar» no añade nada.
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    if (value) {
      await user.type(screen.getByRole('searchbox', { name: '¿Qué quieres alquilar?' }), value);
    }
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.search).toBe('');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('recorta los extremos y navega con la búsqueda', async () => {
    mockApi();
    const user = userEvent.setup();
    const { router } = renderRoute('/');

    await user.type(screen.getByRole('searchbox', { name: '¿Qué quieres alquilar?' }), ' taladro ');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(router.state.location.pathname).toBe('/buscar');
    expect(router.state.location.search).toBe('?q=taladro');
  });

  // Mejora «la búsqueda se actualiza sola»: en /buscar los resultados siguen al texto.
  describe('en la página de resultados', () => {
    it('busca solo, unos 300 ms después de la última tecla y sin llenar el historial', async () => {
      mockApi();
      const user = userEvent.setup();
      const { router } = renderRoute('/buscar?q=taladro');
      const input = screen.getByRole('searchbox', { name: '¿Qué quieres alquilar?' });

      await user.clear(input);
      await user.type(input, 'sierra');
      expect(router.state.location.search).toBe('?q=taladro');

      await waitFor(() => expect(router.state.location.search).toBe('?q=sierra'));
      // Con replace, la búsqueda automática no añade entradas al historial.
      expect(router.state.historyAction).toBe('REPLACE');
      expect(input).toHaveValue('sierra');
    });

    it('con el campo vacío vuelve al estado sin búsqueda', async () => {
      mockApi();
      const user = userEvent.setup();
      const { router } = renderRoute('/buscar?q=taladro');

      await user.clear(screen.getByRole('searchbox', { name: '¿Qué quieres alquilar?' }));

      await waitFor(() => expect(router.state.location.search).toBe(''));
      expect(await screen.findByRole('heading', { name: 'Buscar objetos' })).toBeInTheDocument();
    });

    it('mantiene los filtros y quita la página al cambiar el texto', async () => {
      mockApi();
      const user = userEvent.setup();
      const { router } = renderRoute('/buscar?q=taladro&maxPrice=10&page=2');

      await user.type(screen.getByRole('searchbox', { name: '¿Qué quieres alquilar?' }), 's');

      await waitFor(() => expect(router.state.location.search).toBe('?q=taladros&maxPrice=10'));
    });
  });
});
