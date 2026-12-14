// Bug #809: en «Buscar» con la API caída, un solo aviso y un solo «Reintentar» (el de la vista de
// error), que vuelve a pedir también las listas del panel. Generado con asistencia de IA – revisado
// por Max, 14/12/2026.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';

const CATEGORIES = [{ id: 'c-herramientas', name: 'Herramientas' }];
const NEIGHBORHOODS = ['Gràcia', 'Sants'];
const SEARCH_RESPONSE = {
  items: [
    {
      id: 'item-1',
      title: 'Taladro percutor',
      dailyPrice: '5',
      neighborhood: 'Gràcia',
      category: { id: 'c-herramientas', name: 'Herramientas' },
      photo: null,
    },
  ],
  page: 1,
  pageSize: 20,
  total: 1,
};

// `down` decide qué responde 500. Cuenta las peticiones de la búsqueda y de cada lista.
function mockApi(down: { search: boolean; categories: boolean; neighborhoods: boolean }) {
  const calls = { search: 0, categories: 0, neighborhoods: 0 };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const { pathname } = new URL(String(input));
    const fail = () => Response.json({ error: 'Error interno' }, { status: 500 });
    if (pathname.endsWith('/categorias')) {
      calls.categories += 1;
      return down.categories ? fail() : Response.json(CATEGORIES);
    }
    if (pathname.endsWith('/barrios')) {
      calls.neighborhoods += 1;
      return down.neighborhoods ? fail() : Response.json(NEIGHBORHOODS);
    }
    if (pathname.endsWith('/api/objetos')) {
      calls.search += 1;
      return down.search ? fail() : Response.json(SEARCH_RESPONSE);
    }
    return Response.json({ error: 'No encontrado.' }, { status: 404 });
  });
  return calls;
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('«Buscar» con la API caída (bug #809)', () => {
  it('enseña un solo aviso y un solo «Reintentar», que también vuelve a pedir las listas', async () => {
    const down = { search: true, categories: true, neighborhoods: true };
    const calls = mockApi(down);
    const user = userEvent.setup();

    renderRoute('/buscar?q=taladro');

    expect(
      await screen.findByText(
        'No hemos podido cargar los resultados. Inténtalo de nuevo más tarde.',
      ),
    ).toBeInTheDocument();
    // Las listas también han fallado, pero sus avisos no compiten con el de la página.
    await waitFor(() => expect(calls.categories + calls.neighborhoods).toBe(2));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByText('No se han podido cargar las categorías.')).not.toBeInTheDocument();
    expect(screen.queryByText('No se han podido cargar los barrios.')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Reintentar' })).toHaveLength(1);

    // Vuelve la API: el único «Reintentar» recupera los resultados y los dos desplegables.
    Object.assign(down, { search: false, categories: false, neighborhoods: false });
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('link', { name: 'Taladro percutor' })).toBeInTheDocument();
    expect(
      await within(screen.getByLabelText('Categoría')).findByRole('option', {
        name: 'Herramientas',
      }),
    ).toBeInTheDocument();
    expect(
      await within(screen.getByLabelText('Barrio')).findByRole('option', { name: 'Sants' }),
    ).toBeInTheDocument();
    expect(calls).toEqual({ search: 2, categories: 2, neighborhoods: 2 });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('si la búsqueda carga y solo falla una lista, su aviso sigue junto al desplegable', async () => {
    const calls = mockApi({ search: false, categories: true, neighborhoods: false });
    const user = userEvent.setup();

    renderRoute('/buscar?q=taladro');

    expect(await screen.findByRole('link', { name: 'Taladro percutor' })).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No se han podido cargar las categorías.');

    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => expect(calls.categories).toBe(2));
    // Solo se vuelve a pedir la lista, no la búsqueda.
    expect(calls.search).toBe(1);
  });
});
