// Vista «Mapa» de «Buscar» (US-03.04, #659; contrato en #59). El mapa de Leaflet se sustituye por
// botones (uno por pin) para probar la página sin teselas; el mapa real tiene su propio test.
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MapPin } from '../src/services/searchService';
import { renderRoute } from './renderRoute';

vi.mock('../src/services/neighborhoodService', () => ({
  getNeighborhoods: () => Promise.resolve(['Gràcia', 'Les Corts', 'Sants']),
}));

vi.mock('../src/services/categoryService', () => ({
  getCategories: () =>
    Promise.resolve([{ id: '11111111-1111-4111-8111-111111111111', name: 'Deporte' }]),
}));

vi.mock('../src/components/SearchMap', () => ({
  default: ({
    pins,
    selected,
    onSelect,
    onTilesError,
  }: {
    pins: MapPin[];
    selected: string | null;
    onSelect: (name: string) => void;
    onTilesError: () => void;
  }) => (
    <div data-testid="mapa">
      {pins.map((pin) => (
        <button
          key={pin.neighborhood}
          type="button"
          data-selected={pin.neighborhood === selected}
          onClick={() => onSelect(pin.neighborhood)}
        >
          Pin {pin.neighborhood} {pin.count}
        </button>
      ))}
      <button type="button" onClick={onTilesError}>
        Fallan las teselas
      </button>
    </div>
  ),
}));

const API = 'http://localhost:3000/api';
const CATEGORY = '11111111-1111-4111-8111-111111111111';

function item(id: number, neighborhood = 'Gràcia') {
  return {
    id: `item-${id}`,
    title: `Objeto ${id}`,
    dailyPrice: '5',
    neighborhood,
    category: { id: CATEGORY, name: 'Deporte' },
    photo: null,
  };
}

const MAP = {
  pins: [
    { neighborhood: 'Gràcia', lat: 41.401, lng: 2.157, count: 21 },
    { neighborhood: 'Les Corts', lat: 41.388, lng: 2.124, count: 1 },
  ],
  total: 23,
  unmapped: 1,
};

type Handler = (url: URL) => Response | Promise<Response>;

function mockApi(handler: Handler) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input));
    return handler(url);
  });
}

function defaultHandler(url: URL): Response {
  if (url.pathname === '/api/objetos/mapa') return Response.json(MAP);
  const neighborhood = url.searchParams.get('neighborhood');
  const page = Number(url.searchParams.get('page') ?? '1');
  if (neighborhood === 'Gràcia') {
    const all = Array.from({ length: 21 }, (_, index) => item(index + 1));
    return Response.json({
      items: all.slice((page - 1) * 20, page * 20),
      page,
      pageSize: 20,
      total: 21,
    });
  }
  if (neighborhood === 'Les Corts') {
    return Response.json({ items: [item(99, 'Les Corts')], page: 1, pageSize: 20, total: 1 });
  }
  return Response.json({ items: [item(1)], page: 1, pageSize: 20, total: 1 });
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('SearchPage: vista «Mapa» (US-03.04)', () => {
  it('«Mapa» pone la vista en la URL sin perder la búsqueda ni los filtros, y «Lista» vuelve', async () => {
    const fetchMock = mockApi(defaultHandler);
    const user = userEvent.setup();
    const { router } = renderRoute(`/buscar?q=bici&categoryId=${CATEGORY}&page=2`);

    expect(await screen.findByRole('button', { name: 'Lista' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Mapa' }));

    expect(router.state.location.search).toBe(`?q=bici&categoryId=${CATEGORY}&vista=mapa`);
    expect(screen.getByRole('button', { name: 'Mapa' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('23 objetos encontrados')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `${API}/objetos/mapa?q=bici&categoryId=${CATEGORY}`,
      expect.objectContaining({ method: 'GET' }),
    );

    await user.click(screen.getByRole('button', { name: 'Lista' }));
    expect(router.state.location.search).toBe(`?q=bici&categoryId=${CATEGORY}`);
    expect(await screen.findByText('1 objeto encontrado')).toBeInTheDocument();
  });

  it('enseña un pin por barrio, la lista de barrios con su número y el aviso de los que no salen', async () => {
    mockApi(defaultHandler);
    renderRoute('/buscar?q=&vista=mapa');

    expect(await screen.findByRole('button', { name: 'Pin Gràcia 21' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pin Les Corts 1' })).toBeInTheDocument();
    const neighborhoods = screen.getByRole('group', { name: 'Barrios con resultados' });
    expect(
      within(neighborhoods).getByRole('button', { name: 'Gràcia: 21 objetos' }),
    ).toHaveTextContent('Gràcia · 21');
    expect(
      within(neighborhoods).getByRole('button', { name: 'Les Corts: 1 objeto' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('1 objeto no sale en el mapa porque su barrio no está en la lista.'),
    ).toBeInTheDocument();
  });

  it('con distancia, el mapa la manda a la API y las tarjetas de un pin solo su barrio', async () => {
    const fetchMock = mockApi(defaultHandler);
    const user = userEvent.setup();
    renderRoute('/buscar?neighborhood=Sants&maxDistanceKm=3&vista=mapa');

    await user.click(await screen.findByRole('button', { name: 'Pin Gràcia 21' }));
    await screen.findByRole('region', { name: 'Gràcia · 21 objetos' });

    expect(fetchMock).toHaveBeenCalledWith(
      `${API}/objetos/mapa?neighborhood=Sants&maxDistanceKm=3`,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      `${API}/objetos?neighborhood=Gr%C3%A0cia`,
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('en el mapa, un filtro y el texto de la búsqueda se aplican solos y llegan a la API', async () => {
    const fetchMock = mockApi(defaultHandler);
    const user = userEvent.setup();
    const { router } = renderRoute('/buscar?q=bici&vista=mapa');
    await screen.findByRole('button', { name: 'Pin Gràcia 21' });

    await user.selectOptions(screen.getByLabelText('Categoría'), 'Deporte');
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `${API}/objetos/mapa?q=bici&categoryId=${CATEGORY}`,
        expect.objectContaining({ method: 'GET' }),
      ),
    );

    const search = screen.getByRole('searchbox', { name: '¿Qué quieres alquilar?' });
    await user.clear(search);
    await user.type(search, 'sierra');
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `${API}/objetos/mapa?q=sierra&categoryId=${CATEGORY}`,
        expect.objectContaining({ method: 'GET' }),
      ),
    );
    expect(router.state.location.search).toContain('vista=mapa');
  });

  it('al pulsar un pin salen las tarjetas de ese barrio con los mismos filtros, y «Ver más» añade las siguientes', async () => {
    const fetchMock = mockApi(defaultHandler);
    const user = userEvent.setup();
    renderRoute(`/buscar?q=bici&categoryId=${CATEGORY}&vista=mapa`);

    await user.click(await screen.findByRole('button', { name: 'Pin Gràcia 21' }));

    const region = await screen.findByRole('region', { name: 'Gràcia · 21 objetos' });
    expect(within(region).getAllByRole('listitem')).toHaveLength(20);
    expect(fetchMock).toHaveBeenCalledWith(
      `${API}/objetos?q=bici&categoryId=${CATEGORY}&neighborhood=Gr%C3%A0cia`,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(screen.getByRole('button', { name: 'Gràcia: 21 objetos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Pin Gràcia 21' })).toHaveAttribute(
      'data-selected',
      'true',
    );
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Gràcia · 21 objetos' })).toHaveFocus(),
    );

    await user.click(screen.getByRole('button', { name: 'Ver más' }));
    await waitFor(() => expect(within(region).getAllByRole('listitem')).toHaveLength(21));
    expect(fetchMock).toHaveBeenCalledWith(
      `${API}/objetos?q=bici&page=2&categoryId=${CATEGORY}&neighborhood=Gr%C3%A0cia`,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(screen.queryByRole('button', { name: 'Ver más' })).toBeNull();
  });

  it('el botón de un barrio de la lista hace lo mismo que su pin, y otro barrio cambia las tarjetas', async () => {
    mockApi(defaultHandler);
    const user = userEvent.setup();
    renderRoute('/buscar?q=&vista=mapa');

    await user.click(await screen.findByRole('button', { name: 'Les Corts: 1 objeto' }));
    expect(await screen.findByRole('link', { name: 'Objeto 99' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Les Corts · 1 objeto' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Gràcia: 21 objetos' }));
    expect(await screen.findByRole('heading', { name: 'Gràcia · 21 objetos' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Objeto 99' })).toBeNull();
  });

  it('un filtro nuevo recarga el mapa y olvida el barrio pulsado', async () => {
    const fetchMock = mockApi(defaultHandler);
    const user = userEvent.setup();
    const { router } = renderRoute('/buscar?q=&vista=mapa');

    await user.click(await screen.findByRole('button', { name: 'Pin Gràcia 21' }));
    expect(await screen.findByRole('region', { name: 'Gràcia · 21 objetos' })).toBeInTheDocument();

    await router.navigate('/buscar?maxPrice=10&vista=mapa');

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `${API}/objetos/mapa?maxPrice=10`,
        expect.objectContaining({ method: 'GET' }),
      ),
    );
    expect(await screen.findByRole('button', { name: 'Pin Gràcia 21' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Gràcia/ })).toBeNull();
  });

  it('sin resultados enseña el mismo aviso que la lista y el mapa sin pins', async () => {
    mockApi((url) =>
      url.pathname === '/api/objetos/mapa'
        ? Response.json({ pins: [], total: 0, unmapped: 0 })
        : Response.json({ items: [], page: 1, pageSize: 20, total: 0 }),
    );
    renderRoute('/buscar?q=zzzz&vista=mapa');

    expect(
      await screen.findByText('No hemos encontrado ningún objeto para «zzzz».'),
    ).toBeInTheDocument();
    expect(await screen.findByTestId('mapa')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Pin / })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Barrios con resultados' })).toBeNull();
  });

  it('sin resultados con filtros ofrece «Limpiar filtros», como la lista', async () => {
    mockApi(() => Response.json({ pins: [], total: 0, unmapped: 0 }));
    renderRoute('/buscar?q=&maxPrice=1&vista=mapa');

    expect(
      await screen.findByText('No hay objetos que cumplan estos filtros.'),
    ).toBeInTheDocument();
  });

  it('si la API del mapa falla: «No se ha podido cargar el mapa.» y «Ver la lista» vuelve a la lista', async () => {
    mockApi((url) =>
      url.pathname === '/api/objetos/mapa'
        ? Response.json({ error: 'Ha ocurrido un error inesperado.' }, { status: 500 })
        : Response.json({ items: [item(1)], page: 1, pageSize: 20, total: 1 }),
    );
    const user = userEvent.setup();
    const { router } = renderRoute('/buscar?q=bici&vista=mapa');

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido cargar el mapa.');
    await user.click(screen.getByRole('button', { name: 'Ver la lista' }));

    expect(router.state.location.search).toBe('?q=bici');
    expect(await screen.findByRole('link', { name: 'Objeto 1' })).toBeInTheDocument();
  });

  it('sin conexión también dice «No se ha podido cargar el mapa.»', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    renderRoute('/buscar?q=bici&vista=mapa');

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido cargar el mapa.');
  });

  it('un 400 de un filtro enseña el mensaje de la API, como la lista', async () => {
    mockApi(() =>
      Response.json(
        { error: 'El campo "búsqueda" no es correcto, revísalo.', field: 'q' },
        { status: 400 },
      ),
    );
    renderRoute('/buscar?q=bici&vista=mapa');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El campo "búsqueda" no es correcto, revísalo.',
    );
  });

  it('si las teselas no cargan, el mismo aviso', async () => {
    mockApi(defaultHandler);
    const user = userEvent.setup();
    renderRoute('/buscar?q=&vista=mapa');

    await user.click(await screen.findByRole('button', { name: 'Fallan las teselas' }));

    expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido cargar el mapa.');
    expect(screen.getByRole('button', { name: 'Ver la lista' })).toBeInTheDocument();
  });

  it('si fallan las tarjetas de un barrio lo dice, y volver a pulsarlo lo reintenta', async () => {
    let fail = true;
    mockApi((url) => {
      if (url.pathname === '/api/objetos/mapa') return Response.json(MAP);
      if (fail) return Response.json({ error: 'Error.' }, { status: 500 });
      return defaultHandler(url);
    });
    const user = userEvent.setup();
    renderRoute('/buscar?q=&vista=mapa');

    await user.click(await screen.findByRole('button', { name: 'Les Corts: 1 objeto' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar los objetos de este barrio. Inténtalo de nuevo.',
    );

    fail = false;
    await user.click(screen.getByRole('button', { name: 'Les Corts: 1 objeto' }));
    expect(await screen.findByRole('link', { name: 'Objeto 99' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('si falla «Ver más» lo dice y deja las tarjetas que ya había', async () => {
    mockApi((url) => {
      if (url.searchParams.get('page') === '2') {
        return Response.json({ error: 'Error.' }, { status: 500 });
      }
      return defaultHandler(url);
    });
    const user = userEvent.setup();
    renderRoute('/buscar?q=&vista=mapa');

    await user.click(await screen.findByRole('button', { name: 'Pin Gràcia 21' }));
    const region = await screen.findByRole('region', { name: 'Gràcia · 21 objetos' });
    await user.click(within(region).getByRole('button', { name: 'Ver más' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar más objetos. Inténtalo de nuevo.',
    );
    expect(within(region).getAllByRole('listitem')).toHaveLength(20);
  });

  it('sin búsqueda ni filtros no hay botones de vista', () => {
    vi.spyOn(globalThis, 'fetch');
    renderRoute('/buscar?vista=mapa');

    expect(screen.queryByRole('button', { name: 'Mapa' })).toBeNull();
  });
});
