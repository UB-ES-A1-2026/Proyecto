// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 31/10/2026
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FilterKey } from '../src/components/filterParams';
import { NoResultsWithFilters, SearchFilters } from '../src/components/SearchFilters';

const CATEGORIES = [
  { id: 'c-deporte', name: 'Deporte' },
  { id: 'c-herramientas', name: 'Herramientas y bricolaje' },
];
const NEIGHBORHOODS = ['Gràcia', 'Les Corts', 'Sants'];

// La página de resultados (#115) aún no existe: se montan los componentes en /buscar
// y se comprueba en el router qué filtros escriben en la URL.
function renderFilters(entry: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/buscar',
        element: (
          <>
            <SearchFilters />
            <NoResultsWithFilters />
          </>
        ),
      },
    ],
    { initialEntries: [entry] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

function currentParams(router: ReturnType<typeof renderFilters>) {
  return new URLSearchParams(router.state.location.search);
}

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).endsWith('/categorias')) return Response.json(CATEGORIES);
    if (String(input).endsWith('/barrios')) return Response.json(NEIGHBORHOODS);
    return Response.json({ error: 'No encontrado' }, { status: 404 });
  });
});

afterEach(() => vi.restoreAllMocks());

describe('panel de filtros (US-03.02, #118)', () => {
  // Criterio 1. El CSS no se carga aquí: que el panel se vea siempre en escritorio y se oculte en
  // móvil según data-open lo comprueba el e2e (filtrar-objetos.spec.ts).
  it('el panel tiene categoría, precio máximo y barrio sin tener que abrirlo', () => {
    renderFilters('/buscar?q=taladro');

    const panel = within(screen.getByRole('form', { name: 'Filtros' }));
    expect(panel.getByLabelText('Categoría')).toBeInTheDocument();
    expect(panel.getByLabelText('Precio máximo (€/día)')).toBeInTheDocument();
    expect(panel.getByLabelText('Barrio')).toBeInTheDocument();
  });

  it('en móvil, el botón «Filtros» abre y cierra el panel', async () => {
    const user = userEvent.setup();
    renderFilters('/buscar?q=taladro');
    const panel = screen.getByRole('form', { name: 'Filtros' });
    const toggle = screen.getByRole('button', { name: 'Filtros' });

    expect(panel).toHaveAttribute('data-open', 'false');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', panel.id);

    await user.click(toggle);
    expect(panel).toHaveAttribute('data-open', 'true');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(toggle);
    expect(panel).toHaveAttribute('data-open', 'false');
  });

  it('muestra los filtros de la URL y los actualiza si cambian, sin montar otro panel', async () => {
    const user = userEvent.setup();
    renderFilters('/buscar?q=taladro&maxPrice=10&neighborhood=Gràcia');
    const panel = screen.getByRole('form', { name: 'Filtros' });
    await screen.findByRole('option', { name: 'Gràcia' });
    expect(screen.getByLabelText('Precio máximo (€/día)')).toHaveValue('10');
    expect(screen.getByLabelText('Barrio')).toHaveValue('Gràcia');

    await user.click(screen.getByRole('button', { name: 'Quitar filtro Hasta 10 €/día' }));

    expect(screen.getByLabelText('Precio máximo (€/día)')).toHaveValue('');
    expect(screen.getByLabelText('Barrio')).toHaveValue('Gràcia');
    expect(screen.getByRole('form', { name: 'Filtros' })).toBe(panel);
  });

  it('muestra el precio del filtro con coma decimal', () => {
    renderFilters('/buscar?q=taladro&maxPrice=4.5');

    expect(
      screen.getByRole('button', { name: 'Quitar filtro Hasta 4,5 €/día' }),
    ).toBeInTheDocument();
  });

  it('si solo cambia la búsqueda, no se pierde lo escrito en el panel', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro');

    await screen.findByRole('option', { name: 'Sants' });
    // Una distancia sin barrio no se aplica (sigue solo en el panel).
    await user.selectOptions(screen.getByLabelText('Distancia'), 'Hasta 3 km');
    await act(() => router.navigate('/buscar?q=escalera'));

    expect(screen.getByLabelText('Distancia')).toHaveValue('3');
  });

  // Criterio 2
  it('la categoría ofrece «Todas» y las categorías de la API', async () => {
    const user = userEvent.setup();
    renderFilters('/buscar?q=taladro');

    await user.click(screen.getByRole('button', { name: 'Filtros' }));

    const category = within(screen.getByLabelText('Categoría'));
    expect(await category.findByRole('option', { name: 'Deporte' })).toBeInTheDocument();
    const options = category.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Todas', 'Deporte', 'Herramientas y bricolaje']);
  });

  // Criterios 3 y 4
  it('aplica varios filtros a la vez en la URL, mantiene la búsqueda y deja el panel abierto', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro&page=2');

    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    await screen.findByRole('option', { name: 'Deporte' });
    await screen.findByRole('option', { name: 'Gràcia' });
    await user.selectOptions(screen.getByLabelText('Categoría'), 'Deporte');
    await user.type(screen.getByLabelText('Precio máximo (€/día)'), '7,5');
    await user.selectOptions(screen.getByLabelText('Barrio'), 'Gràcia');

    await waitFor(() => expect(currentParams(router).get('neighborhood')).toBe('Gràcia'));
    const params = currentParams(router);
    expect(params.get('q')).toBe('taladro');
    expect(params.get('categoryId')).toBe('c-deporte');
    expect(params.get('maxPrice')).toBe('7.5');
    expect(params.get('neighborhood')).toBe('Gràcia');
    expect(params.has('maxDistanceKm')).toBe(false);
    expect(params.has('page')).toBe(false);
    expect(screen.getByRole('form', { name: 'Filtros' })).toHaveAttribute('data-open', 'true');
    expect(screen.getByRole('button', { name: 'Filtros (3)' })).toBeInTheDocument();
  });

  // Mejora «los filtros se aplican solos»
  it('ya no tiene botón «Aplicar filtros» y cada desplegable se aplica al cambiarlo', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro');
    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    await screen.findByRole('option', { name: 'Deporte' });

    expect(screen.queryByRole('button', { name: 'Aplicar filtros' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Categoría'), 'Deporte');

    await waitFor(() =>
      expect(router.state.location.search).toBe('?q=taladro&categoryId=c-deporte'),
    );
  });

  it('el precio máximo espera unos 300 ms tras la última tecla y aplica una sola vez', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro');
    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    const navigations: string[] = [];
    router.subscribe((state) => navigations.push(state.location.search));

    await user.type(screen.getByLabelText('Precio máximo (€/día)'), '12,5');
    expect(router.state.location.search).toBe('?q=taladro');

    await waitFor(() => expect(router.state.location.search).toBe('?q=taladro&maxPrice=12.5'));
    expect(navigations.filter((search) => search.includes('maxPrice'))).toHaveLength(1);
    // Lo escrito no cambia al aplicarlo («12,5» no pasa a «12.5» mientras se escribe).
    expect(screen.getByLabelText('Precio máximo (€/día)')).toHaveValue('12,5');
  });

  it('Intro en el precio lo aplica sin esperar', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro');
    await user.click(screen.getByRole('button', { name: 'Filtros' }));

    await user.type(screen.getByLabelText('Precio máximo (€/día)'), '9{Enter}');

    expect(router.state.location.search).toBe('?q=taladro&maxPrice=9');
  });

  it('con un precio máximo no válido muestra el error y no cambia la URL', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro');

    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    const price = screen.getByLabelText('Precio máximo (€/día)');
    await user.type(price, '-5');

    expect(
      await screen.findByText('El campo "precio máximo" no es correcto, revísalo.'),
    ).toBeInTheDocument();
    expect(price).toHaveAttribute('aria-invalid', 'true');
    expect(router.state.location.search).toBe('?q=taladro');

    await user.type(price, '0');
    expect(price).toHaveAttribute('aria-invalid', 'false');
    expect(router.state.location.search).toBe('?q=taladro');
  });

  it('muestra un chip por filtro activo y la ✕ quita solo ese filtro', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro&categoryId=c-deporte&maxPrice=10');

    const chips = within(screen.getByRole('list', { name: 'Filtros activos' }));
    expect(await chips.findByRole('button', { name: 'Quitar filtro Deporte' })).toBeInTheDocument();
    await user.click(chips.getByRole('button', { name: 'Quitar filtro Hasta 10 €/día' }));

    const params = currentParams(router);
    expect(params.get('categoryId')).toBe('c-deporte');
    expect(params.has('maxPrice')).toBe(false);
  });

  // Criterio 5
  it('«Limpiar filtros» quita todos los filtros y mantiene la búsqueda', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro&categoryId=c-deporte&maxPrice=10');

    const chips = within(screen.getByRole('list', { name: 'Filtros activos' }));
    await user.click(chips.getByRole('button', { name: 'Limpiar filtros' }));

    expect(router.state.location.search).toBe('?q=taladro');
    expect(screen.queryByRole('list', { name: 'Filtros activos' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filtros' })).toBeInTheDocument();
  });

  it('«Limpiar filtros» del panel vacía los campos y la URL', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro&maxPrice=10');

    await user.click(screen.getByRole('button', { name: 'Filtros (1)' }));
    expect(screen.getByLabelText('Precio máximo (€/día)')).toHaveValue('10');
    await user.click(
      within(screen.getByRole('form', { name: 'Filtros' })).getByRole('button', {
        name: 'Limpiar filtros',
      }),
    );

    expect(screen.getByLabelText('Precio máximo (€/día)')).toHaveValue('');
    expect(router.state.location.search).toBe('?q=taladro');
  });

  it('el error del precio se anuncia al lector de pantalla', async () => {
    const user = userEvent.setup();
    renderFilters('/buscar?q=taladro');

    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    await user.type(screen.getByLabelText('Precio máximo (€/día)'), 'diez');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El campo "precio máximo" no es correcto, revísalo.',
    );
  });

  it('una categoría de la URL que no existe no cuenta como filtro ni se vuelve a enviar', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro&categoryId=no-existe&maxPrice=10');

    expect(await screen.findByRole('button', { name: 'Filtros (1)' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Quitar filtro Categoría/ }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Filtros (1)' }));
    expect(screen.getByLabelText('Categoría')).toHaveValue('');
    await user.selectOptions(screen.getByLabelText('Barrio'), 'Sants');

    await waitFor(() => expect(currentParams(router).get('neighborhood')).toBe('Sants'));
    expect(currentParams(router).has('categoryId')).toBe(false);
    expect(currentParams(router).get('maxPrice')).toBe('10');
  });

  it('un precio no válido en la URL no aparece como filtro activo', () => {
    renderFilters('/buscar?q=taladro&maxPrice=abc');

    expect(screen.getByRole('button', { name: 'Filtros' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Filtros activos' })).not.toBeInTheDocument();
  });

  it('si no se pueden cargar las categorías, avisa y deja usar el resto de filtros', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    renderFilters('/buscar?q=taladro');

    await user.click(screen.getByRole('button', { name: 'Filtros' }));

    expect(await screen.findByText('No se han podido cargar las categorías.')).toBeInTheDocument();
    expect(screen.getByLabelText('Precio máximo (€/día)')).toBeEnabled();
  });

  it('sin resultados por los filtros ofrece limpiarlos; sin filtros no dice nada', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro&maxPrice=2');

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('No hay objetos que cumplan estos filtros.');
    await user.click(within(status).getByRole('button', { name: 'Limpiar filtros' }));

    expect(router.state.location.search).toBe('?q=taladro');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

// US-03.08 (#629): «Barrio» como lista y «Distancia». Generado con asistencia de IA (Claude) –
// revisado por Kai Oliveros, 13/12/2026.
describe('barrio y distancia (US-03.08, #629)', () => {
  async function openPanel(user: ReturnType<typeof userEvent.setup>, toggleName = 'Filtros') {
    await user.click(screen.getByRole('button', { name: toggleName }));
    await screen.findByRole('option', { name: 'Sants' });
  }

  // Criterio 1
  it('«Barrio» es la lista de barrios y «Distancia» empieza en «Solo este barrio»', async () => {
    const user = userEvent.setup();
    renderFilters('/buscar?q=');
    await openPanel(user);

    const neighborhood = within(screen.getByLabelText('Barrio'));
    expect(neighborhood.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Todos',
      ...NEIGHBORHOODS,
    ]);
    const distance = screen.getByLabelText('Distancia');
    expect(distance).toHaveValue('');
    expect(
      within(distance)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Solo este barrio', 'Hasta 1 km', 'Hasta 3 km', 'Hasta 5 km']);
  });

  it('aplica el barrio y la distancia en la URL y los enseña en un solo chip', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=');
    await openPanel(user);

    await user.selectOptions(screen.getByLabelText('Barrio'), 'Sants');
    await user.selectOptions(screen.getByLabelText('Distancia'), 'Hasta 3 km');

    await waitFor(() =>
      expect(router.state.location.search).toBe('?neighborhood=Sants&maxDistanceKm=3'),
    );
    const chips = within(screen.getByRole('list', { name: 'Filtros activos' }));
    expect(
      chips.getByRole('button', { name: 'Quitar filtro Sants · hasta 3 km' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filtros (1)' })).toBeInTheDocument();
  });

  it('con «Solo este barrio» filtra solo por el barrio, sin distancia', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=');
    await openPanel(user);

    await user.selectOptions(screen.getByLabelText('Barrio'), 'Sants');

    await waitFor(() => expect(router.state.location.search).toBe('?neighborhood=Sants'));
    expect(screen.getByRole('button', { name: 'Quitar filtro Sants' })).toBeInTheDocument();
  });

  // Criterio 4
  it('una distancia sin barrio muestra el error debajo de «Barrio», lo enfoca y no busca', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro');
    await openPanel(user);

    await user.selectOptions(screen.getByLabelText('Distancia'), 'Hasta 3 km');

    const neighborhood = screen.getByLabelText('Barrio');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Elige un barrio para filtrar por distancia.',
    );
    expect(neighborhood).toHaveAttribute('aria-invalid', 'true');
    expect(neighborhood).toHaveAccessibleDescription('Elige un barrio para filtrar por distancia.');
    expect(neighborhood).toHaveFocus();
    expect(router.state.location.search).toBe('?q=taladro');

    await user.selectOptions(neighborhood, 'Gràcia');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(neighborhood).toHaveAttribute('aria-invalid', 'false');
    await waitFor(() =>
      expect(router.state.location.search).toBe(
        '?q=taladro&neighborhood=Gr%C3%A0cia&maxDistanceKm=3',
      ),
    );
  });

  it('el error desaparece también al volver a «Solo este barrio»', async () => {
    const user = userEvent.setup();
    renderFilters('/buscar?q=taladro');
    await openPanel(user);

    await user.selectOptions(screen.getByLabelText('Distancia'), 'Hasta 5 km');
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Distancia'), 'Solo este barrio');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('la ✕ del chip quita el barrio y la distancia a la vez', async () => {
    const user = userEvent.setup();
    const router = renderFilters(
      '/buscar?q=taladro&neighborhood=Sants&maxDistanceKm=3&maxPrice=10',
    );

    await user.click(
      await screen.findByRole('button', { name: 'Quitar filtro Sants · hasta 3 km' }),
    );

    expect(router.state.location.search).toBe('?q=taladro&maxPrice=10');
    expect(screen.getByLabelText('Barrio')).toHaveValue('');
    expect(screen.getByLabelText('Distancia')).toHaveValue('');
  });

  it('«Limpiar filtros» del panel quita también la distancia', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=&neighborhood=Sants&maxDistanceKm=5');
    await openPanel(user, 'Filtros (1)');
    expect(screen.getByLabelText('Barrio')).toHaveValue('Sants');
    expect(screen.getByLabelText('Distancia')).toHaveValue('5');

    await user.click(
      within(screen.getByRole('form', { name: 'Filtros' })).getByRole('button', {
        name: 'Limpiar filtros',
      }),
    );

    expect(router.state.location.search).toBe('?q=');
    expect(screen.getByLabelText('Barrio')).toHaveValue('');
    expect(screen.getByLabelText('Distancia')).toHaveValue('');
  });

  it('un barrio de la URL que no está en la lista no cuenta como filtro, ni su distancia', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro&neighborhood=grac&maxDistanceKm=3&maxPrice=10');

    expect(await screen.findByRole('button', { name: 'Filtros (1)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Quitar filtro grac/ })).not.toBeInTheDocument();

    await openPanel(user, 'Filtros (1)');
    expect(screen.getByLabelText('Barrio')).toHaveValue('');
    expect(screen.getByLabelText('Distancia')).toHaveValue('');

    await waitFor(() => expect(router.state.location.search).toBe('?q=taladro&maxPrice=10'));
  });

  it('«Limpiar filtros» del panel vacía barrio y distancia y los quita de la URL', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=taladro');
    await openPanel(user);

    await user.selectOptions(screen.getByLabelText('Barrio'), 'Sants');
    await user.selectOptions(screen.getByLabelText('Distancia'), 'Hasta 3 km');
    await user.click(
      within(screen.getByRole('form', { name: 'Filtros' })).getByRole('button', {
        name: 'Limpiar filtros',
      }),
    );

    expect(screen.getByLabelText('Barrio')).toHaveValue('');
    expect(screen.getByLabelText('Distancia')).toHaveValue('');
    expect(router.state.location.search).toBe('?q=taladro');
  });

  it('la ✕ de otro chip mantiene el barrio y la distancia', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?q=&maxPrice=10&neighborhood=Sants&maxDistanceKm=3');

    await user.click(await screen.findByRole('button', { name: 'Quitar filtro Hasta 10 €/día' }));

    expect(router.state.location.search).toBe('?neighborhood=Sants&maxDistanceKm=3');
    expect(
      screen.getByRole('button', { name: 'Quitar filtro Sants · hasta 3 km' }),
    ).toBeInTheDocument();
  });

  it('volver a «Solo este barrio» con una distancia aplicada deja solo el barrio', async () => {
    const user = userEvent.setup();
    const router = renderFilters('/buscar?neighborhood=Sants&maxDistanceKm=3');
    await openPanel(user, 'Filtros (1)');

    await user.selectOptions(screen.getByLabelText('Distancia'), 'Solo este barrio');

    await waitFor(() => expect(router.state.location.search).toBe('?neighborhood=Sants'));
    expect(screen.getByRole('button', { name: 'Quitar filtro Sants' })).toBeInTheDocument();
  });

  it('un barrio de la URL que no está en la lista se quita de la URL al llegar la lista', async () => {
    const router = renderFilters('/buscar?q=taladro&neighborhood=grac&maxDistanceKm=3');

    await waitFor(() => expect(router.state.location.search).toBe('?q=taladro'));
  });

  it('si no se pueden cargar los barrios, el de la URL se sigue viendo y es el que se aplica', async () => {
    vi.mocked(fetch).mockImplementation(async (input) =>
      String(input).endsWith('/categorias')
        ? Response.json(CATEGORIES)
        : Response.json({ error: 'Error interno del servidor.' }, { status: 500 }),
    );
    const user = userEvent.setup();
    const router = renderFilters('/buscar?neighborhood=Sants&maxDistanceKm=3&maxPrice=10');

    await user.click(screen.getByRole('button', { name: 'Filtros (2)' }));
    expect(await screen.findByText('No se han podido cargar los barrios.')).toBeInTheDocument();
    expect(screen.getByLabelText('Barrio')).toHaveDisplayValue('Sants');
    await user.clear(screen.getByLabelText('Precio máximo (€/día)'));

    await waitFor(() =>
      expect(router.state.location.search).toBe('?neighborhood=Sants&maxDistanceKm=3'),
    );
  });

  it('si no se pueden cargar los barrios, avisa y deja usar el resto de filtros', async () => {
    vi.mocked(fetch).mockImplementation(async (input) =>
      String(input).endsWith('/categorias')
        ? Response.json(CATEGORIES)
        : Response.json({ error: 'Error interno del servidor.' }, { status: 500 }),
    );
    const user = userEvent.setup();
    renderFilters('/buscar?q=taladro');

    await user.click(screen.getByRole('button', { name: 'Filtros' }));

    expect(await screen.findByText('No se han podido cargar los barrios.')).toBeInTheDocument();
    expect(screen.getByLabelText('Precio máximo (€/día)')).toBeEnabled();
  });
});

// Bug #749: «Reintentar» junto a cada desplegable que no ha cargado.
describe('reintentar las listas del panel (#749)', () => {
  it('«Reintentar» vuelve a pedir las categorías y el desplegable se llena', async () => {
    let categoriesCalls = 0;
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input).endsWith('/categorias')) {
        categoriesCalls += 1;
        return categoriesCalls === 1
          ? Response.json({ error: 'caído' }, { status: 503 })
          : Response.json(CATEGORIES);
      }
      return Response.json([]);
    });
    const user = userEvent.setup();
    renderFilters('/buscar?q=taladro');

    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No se han podido cargar las categorías.');
    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));

    expect(
      await within(screen.getByLabelText('Categoría')).findByRole('option', {
        name: CATEGORIES[0]?.name,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('No se han podido cargar las categorías.')).not.toBeInTheDocument();
  });

  it('«Reintentar» vuelve a pedir los barrios y el desplegable se llena', async () => {
    let neighborhoodsCalls = 0;
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input).endsWith('/categorias')) return Response.json(CATEGORIES);
      neighborhoodsCalls += 1;
      return neighborhoodsCalls === 1
        ? Response.json({ error: 'caído' }, { status: 503 })
        : Response.json(['Sants', 'Gràcia']);
    });
    const user = userEvent.setup();
    renderFilters('/buscar?q=taladro');

    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No se han podido cargar los barrios.');
    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));

    expect(
      await within(screen.getByLabelText('Barrio')).findByRole('option', { name: 'Sants' }),
    ).toBeInTheDocument();
  });
});

describe('errores de la API en su campo (US-03.08, #629)', () => {
  function renderWithError(entry: string, field: FilterKey, message: string) {
    const router = createMemoryRouter(
      [{ path: '/buscar', element: <SearchFilters serverError={{ field, message }} /> }],
      { initialEntries: [entry] },
    );
    render(<RouterProvider router={router} />);
  }

  it.each([
    ['neighborhood', 'Barrio', 'Elige un barrio para filtrar por distancia.'],
    ['maxDistanceKm', 'Distancia', 'El campo "distancia" no es correcto, revísalo.'],
    ['maxPrice', 'Precio máximo (€/día)', 'El campo "precio máximo" no es correcto, revísalo.'],
    ['categoryId', 'Categoría', 'El campo "categoría" no es correcto, revísalo.'],
  ] as const)('un 400 de «%s» sale debajo de «%s»', (field, label, message) => {
    renderWithError('/buscar?q=taladro', field, message);

    const input = screen.getByLabelText(label);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(message);
  });

  it.each([
    ['neighborhood', 'Barrio', 'Gràcia', 'Elige un barrio para filtrar por distancia.'],
    ['maxDistanceKm', 'Distancia', 'Hasta 5 km', 'El campo "distancia" no es correcto, revísalo.'],
  ] as const)(
    'el 400 de «%s» deja de verse al cambiar «%s»',
    async (field, label, option, message) => {
      const user = userEvent.setup();
      renderWithError('/buscar?q=taladro', field, message);
      await screen.findByRole('option', { name: 'Gràcia' });

      const select = screen.getByLabelText(label);
      expect(select).toHaveAccessibleDescription(message);
      await user.selectOptions(select, option);

      expect(select).toHaveAttribute('aria-invalid', 'false');
      expect(screen.queryByText(message)).not.toBeInTheDocument();
    },
  );

  it('el error de la API del campo no se anuncia otra vez (sin role="alert")', () => {
    renderWithError(
      '/buscar?q=taladro',
      'neighborhood',
      'El campo "barrio" no es correcto, revísalo.',
    );

    expect(screen.getByText('El campo "barrio" no es correcto, revísalo.')).not.toHaveAttribute(
      'role',
    );
  });

  it('el error de la API deja de verse al cambiar su campo', async () => {
    const user = userEvent.setup();
    renderWithError(
      '/buscar?q=taladro',
      'maxPrice',
      'El campo "precio máximo" no es correcto, revísalo.',
    );

    await user.type(screen.getByLabelText('Precio máximo (€/día)'), '5');

    expect(screen.getByLabelText('Precio máximo (€/día)')).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByText(/precio máximo/)).not.toBeInTheDocument();
  });
});
