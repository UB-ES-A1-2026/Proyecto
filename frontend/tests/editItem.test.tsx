import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import { uploadItemPhoto } from '../src/services/photoService';
import { renderRoute } from './renderRoute';

vi.mock('../src/services/photoService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/photoService')>();
  return { ...actual, uploadItemPhoto: vi.fn() };
});

const SESSION_KEY = 'rentit.session';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

const LIST = [
  {
    id: 'o1',
    title: 'Taladro percutor',
    dailyPrice: '5.50',
    neighborhood: 'Gràcia',
    status: 'published',
  },
];

const ITEM = {
  id: 'o1',
  title: 'Taladro percutor',
  description: 'Taladro con maletín y brocas.',
  dailyPrice: '5.50',
  deposit: '20.00',
  status: 'published',
  neighborhood: 'Gràcia',
  homeDelivery: true,
  riderDelivery: false,
  pickupPointDelivery: false,
  address: 'Carrer de Verdi, 12',
  photos: [],
};

// GET /api/barrios (US-05.01, #307).
const NEIGHBORHOODS = ['Gràcia', 'Sant Antoni', 'Sants'];

const error = (field: string) => `El campo "${field}" no es correcto, revísalo.`;

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function mockFetch(handler: Handler) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => handler(String(input), init));
}

// La lista y el objeto responden bien; el PATCH lo responde `onSave` y el GET del objeto, `onLoad`.
function mockItemApi({
  onSave = () => Response.json(ITEM),
  onLoad = () => Response.json(ITEM),
}: { onSave?: Handler; onLoad?: Handler } = {}) {
  return mockFetch((url, init) => {
    if (url.endsWith('/usuarios/me/objetos')) return Response.json(LIST);
    if (url.endsWith('/barrios')) return Response.json(NEIGHBORHOODS);
    return init?.method === 'PATCH' ? onSave(url, init) : onLoad(url, init);
  });
}

async function openEditor() {
  const user = userEvent.setup();
  const view = renderRoute('/mis-objetos');
  const editButton = await screen.findByRole('button', { name: 'Editar Taladro percutor' });
  await user.click(editButton);
  const dialog = await screen.findByRole('dialog', { name: 'Editar objeto' });
  return { user, view, editButton, dialog };
}

async function openForm() {
  const opened = await openEditor();
  const { dialog } = opened;
  await within(dialog).findByDisplayValue('Taladro percutor');
  return {
    ...opened,
    title: within(dialog).getByLabelText('Nombre'),
    dailyPrice: within(dialog).getByLabelText('Precio por día (€)'),
    save: within(dialog).getByRole('button', { name: 'Guardar' }),
  };
}

beforeEach(() => localStorage.setItem(SESSION_KEY, JSON.stringify(SESSION)));
afterEach(() => localStorage.clear());

describe('ventana de edición de un objeto (US-02.02, #109)', () => {
  it('«Editar» abre la ventana, pide el objeto con el token y rellena el formulario', async () => {
    // El objeto no llega hasta que se llama a `respond`, para ver el estado de carga.
    let respond = () => {};
    const loaded = new Promise<void>((resolve) => (respond = resolve));
    const fetchMock = mockItemApi({ onLoad: () => loaded.then(() => Response.json(ITEM)) });
    const { dialog } = await openEditor();

    expect(within(dialog).getByText('Cargando el objeto…')).toBeInTheDocument();
    respond();
    expect(await within(dialog).findByLabelText('Nombre')).toHaveValue('Taladro percutor');
    expect(within(dialog).getByLabelText('Descripción')).toHaveValue(
      'Taladro con maletín y brocas.',
    );
    expect(within(dialog).getByLabelText('Precio por día (€)')).toHaveValue('5,50');
    expect(within(dialog).getByLabelText('Fianza (€)')).toHaveValue('20,00');

    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('http://localhost:3000/api/objetos/o1');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('al guardar envía los cambios, cierra la ventana y actualiza la lista', async () => {
    const fetchMock = mockItemApi({
      onSave: () => Response.json({ ...ITEM, title: 'Taladro Bosch', dailyPrice: '7.25' }),
    });
    const { user, title, dailyPrice, save } = await openForm();

    await user.clear(title);
    await user.type(title, '  Taladro Bosch  ');
    await user.clear(dailyPrice);
    await user.type(dailyPrice, '7,25');
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('Los cambios se han guardado.');
    expect(screen.getByRole('heading', { name: 'Taladro Bosch' })).toBeInTheDocument();
    expect(screen.getByText(/7,25\s€/)).toBeInTheDocument();

    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(patch?.[0]).toBe('http://localhost:3000/api/objetos/o1');
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({
      title: 'Taladro Bosch',
      description: 'Taladro con maletín y brocas.',
      dailyPrice: 7.25,
      deposit: 20,
    });
  });

  it.each([
    ['Nombre', '', 'nombre'],
    ['Nombre', 'a'.repeat(101), 'nombre'],
    ['Descripción', '   ', 'descripción'],
    ['Precio por día (€)', '0', 'precio por día'],
    ['Precio por día (€)', 'cinco', 'precio por día'],
    ['Precio por día (€)', '5,555', 'precio por día'],
    ['Fianza (€)', '-3', 'fianza'],
    // Bug #742: lo que Stripe puede cobrar o retener (de 0,50 € a 999.999,99 €).
    ['Precio por día (€)', '0,49', 'precio por día'],
    ['Precio por día (€)', '1000000', 'precio por día'],
    ['Fianza (€)', '0,30', 'fianza'],
    ['Fianza (€)', '1000000', 'fianza'],
  ])('si «%s» vale «%s» muestra el error y no llama a la API', async (label, value, field) => {
    const fetchMock = mockItemApi();
    const { user, dialog, save } = await openForm();
    const input = within(dialog).getByLabelText(label);

    await user.clear(input);
    if (value) await user.type(input, value);
    await user.click(save);

    expect(within(dialog).getByText(error(field))).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveFocus();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });

  // Bug #742: Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('explica los límites del precio y de la fianza bajo cada campo', async () => {
    mockItemApi();
    const { dialog } = await openForm();

    expect(within(dialog).getByLabelText('Precio por día (€)')).toHaveAccessibleDescription(
      'De 0,50 € a 999.999,99 €, con hasta 2 decimales. Por ejemplo, 5,50.',
    );
    expect(within(dialog).getByLabelText('Fianza (€)')).toHaveAccessibleDescription(
      '0 si no pides fianza. Si la pides, de 0,50 € a 999.999,99 €.',
    );
  });

  it('el error desaparece al corregir el campo', async () => {
    mockItemApi();
    const { user, dialog, title, save } = await openForm();

    await user.clear(title);
    await user.click(save);
    expect(within(dialog).getByText(error('nombre'))).toBeInTheDocument();

    await user.type(title, 'Taladro');
    expect(within(dialog).queryByText(error('nombre'))).not.toBeInTheDocument();
  });

  it('muestra en su campo el error que devuelve la API y no cierra la ventana', async () => {
    mockItemApi({
      onSave: () =>
        Response.json({ error: 'Precio no válido', field: 'dailyPrice' }, { status: 400 }),
    });
    const { user, dialog, dailyPrice, save } = await openForm();

    await user.click(save);

    expect(await within(dialog).findByText(error('precio por día'))).toBeInTheDocument();
    expect(dailyPrice).toHaveAttribute('aria-invalid', 'true');
    expect(save).toBeEnabled();
  });

  it('muestra un aviso general si la API falla sin indicar campo', async () => {
    mockItemApi({
      onSave: () => Response.json({ error: 'No puedes editar este objeto.' }, { status: 403 }),
    });
    const { user, dialog, save } = await openForm();

    await user.click(save);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'No puedes editar este objeto.',
    );
  });

  it('si el objeto no existe muestra el error en la ventana', async () => {
    mockItemApi({
      onLoad: () => Response.json({ error: 'Objeto no encontrado' }, { status: 404 }),
    });
    const { user, dialog } = await openEditor();

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Objeto no encontrado');
    expect(within(dialog).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('si la sesión ya no es válida (401) la borra y vuelve al login', async () => {
    mockItemApi({
      onLoad: () =>
        Response.json(
          { error: 'Sesión no válida o caducada. Inicia sesión de nuevo.' },
          { status: 401 },
        ),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/mis-objetos');

    await user.click(await screen.findByRole('button', { name: 'Editar Taladro percutor' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it.each([
    ['el botón «Cancelar»', 'Cancelar'],
    ['el botón de cerrar de la cabecera', 'Cerrar ventana'],
  ])('%s cierra la ventana sin guardar y devuelve el foco a «Editar»', async (_, name) => {
    const fetchMock = mockItemApi();
    const { user, dialog, editButton } = await openForm();

    await user.click(within(dialog).getByRole('button', { name }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(editButton).toHaveFocus();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });
});

describe('añadir fotos al editar (US-02.02, #51)', () => {
  const jpeg = (name: string) => new File(['foto'], name, { type: 'image/jpeg' });

  async function openWithPhoto(file: File | File[]) {
    const opened = await openForm();
    await opened.user.upload(within(opened.dialog).getByLabelText('Añadir fotografías'), file);
    return opened;
  }

  beforeEach(() => {
    vi.mocked(uploadItemPhoto).mockReset().mockResolvedValue({
      id: 'photo-1',
      key: 'objetos/o1/photo-1.webp',
      order: 1,
      url: 'https://example.test/photo.webp',
    });
    // jsdom no implementa las URL temporales de las miniaturas.
    URL.createObjectURL = vi.fn((file: Blob | MediaSource) =>
      file instanceof File ? `blob:${file.name}` : 'blob:foto',
    );
    URL.revokeObjectURL = vi.fn();
  });

  it('enseña la miniatura y el nombre de las fotos elegidas junto a las que ya tiene', async () => {
    const photos = [{ id: 'p1', url: 'https://example.test/1' }];
    mockItemApi({ onLoad: () => Response.json({ ...ITEM, photos }) });
    const { dialog } = await openWithPhoto(jpeg('nueva.jpg'));

    expect(within(dialog).getByRole('img', { name: 'Foto 1 de Taladro percutor' })).toHaveAttribute(
      'src',
      'https://example.test/1',
    );
    expect(within(dialog).getByRole('img', { name: 'Vista previa de nueva.jpg' })).toHaveAttribute(
      'src',
      'blob:nueva.jpg',
    );
    expect(within(dialog).getByText('nueva.jpg')).toBeInTheDocument();
  });

  it('guarda los cambios y después sube las fotos elegidas', async () => {
    const fetchMock = mockItemApi();
    const file = jpeg('nueva.jpg');
    const { user, save } = await openWithPhoto(file);

    await user.click(save);

    expect(await screen.findByRole('status')).toHaveTextContent('Los cambios se han guardado.');
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true);
    expect(uploadItemPhoto).toHaveBeenCalledWith('o1', file, 'token-de-prueba');
  });

  it('la fila de «Mis objetos» muestra la foto recién subida', async () => {
    mockItemApi();
    const { user, save } = await openWithPhoto(jpeg('nueva.jpg'));

    await user.click(save);

    await screen.findByRole('status');
    expect(document.querySelector('.item-photo img')).toHaveAttribute(
      'src',
      'https://example.test/photo.webp',
    );
  });

  it('sin fotos elegidas no sube nada', async () => {
    mockItemApi();
    const { user, save } = await openForm();

    await user.click(save);

    await screen.findByRole('status');
    expect(uploadItemPhoto).not.toHaveBeenCalled();
  });

  it('si falla una foto, cierra la ventana y avisa de que los cambios sí se han guardado', async () => {
    mockItemApi();
    vi.mocked(uploadItemPhoto).mockRejectedValue(new ApiError(503, 'Sin almacenamiento.'));
    const { user, save } = await openWithPhoto(jpeg('nueva.jpg'));

    await user.click(save);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Los cambios se han guardado, pero alguna foto no se ha podido subir.',
    );
    expect(screen.queryByRole('dialog', { name: 'Editar objeto' })).not.toBeInTheDocument();
  });

  it('no deja pasar de 5 fotos contando las que ya tiene', async () => {
    const photos = [1, 2, 3, 4].map((n) => ({ id: `p${n}`, url: `https://example.test/${n}` }));
    mockItemApi({ onLoad: () => Response.json({ ...ITEM, photos }) });
    const { dialog } = await openWithPhoto([jpeg('a.jpg'), jpeg('b.jpg')]);

    expect(within(dialog).getByText(error('fotografías'))).toBeInTheDocument();
    expect(within(dialog).getByText(/Tiene 4 de 5 fotos/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/a\.jpg/)).not.toBeInTheDocument();
  });

  it('permite quitar una foto elegida antes de guardar', async () => {
    mockItemApi();
    const { user, save, dialog } = await openWithPhoto(jpeg('nueva.jpg'));

    await user.click(within(dialog).getByRole('button', { name: 'Quitar nueva.jpg' }));
    expect(within(dialog).queryByText('nueva.jpg')).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:nueva.jpg');
    await user.click(save);

    await screen.findByRole('status');
    expect(uploadItemPhoto).not.toHaveBeenCalled();
  });
});

describe('apartado «Entrega» al editar (US-05.01, #307)', () => {
  const patchBody = (fetchMock: ReturnType<typeof mockFetch>) =>
    JSON.parse(
      String(fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')?.[1]?.body),
    ) as Record<string, unknown>;

  const mode = (dialog: HTMLElement, name: string) =>
    within(within(dialog).getByRole('group', { name: 'Entrega' })).getByRole('checkbox', { name });

  it('carga el barrio, los modos y la dirección guardados', async () => {
    mockItemApi();
    const { dialog } = await openForm();

    expect(within(dialog).getByLabelText('Barrio')).toHaveValue('Gràcia');
    expect(mode(dialog, 'Recoger en casa del propietario')).toBeChecked();
    expect(mode(dialog, 'Entrega por rider')).not.toBeChecked();
    expect(mode(dialog, 'Punto de recogida')).not.toBeChecked();
    expect(within(dialog).getByLabelText('Dirección')).toHaveValue('Carrer de Verdi, 12');
  });

  it('un barrio que no está en la lista empieza vacío y obliga a elegir uno', async () => {
    const old = { ...ITEM, neighborhood: 'Vila de Gràcia' };
    const fetchMock = mockItemApi({
      onLoad: () => Response.json(old),
      onSave: () => Response.json({ ...old, neighborhood: 'Sants' }),
    });
    const { user, dialog, save } = await openForm();
    const barrio = within(dialog).getByLabelText('Barrio');

    expect(barrio).toHaveValue('');
    expect(
      within(dialog).getByText(
        'Antes ponía «Vila de Gràcia», que no está en la lista. Elige el barrio de la lista.',
      ),
    ).toBeInTheDocument();

    await user.click(save);
    expect(within(dialog).getByText(error('barrio'))).toBeInTheDocument();
    expect(barrio).toHaveFocus();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);

    await user.selectOptions(barrio, 'Sants');
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(patchBody(fetchMock)).toEqual({
      title: 'Taladro percutor',
      description: 'Taladro con maletín y brocas.',
      dailyPrice: 5.5,
      deposit: 20,
      neighborhood: 'Sants',
    });
  });

  it('solo envía los modos que cambian y oculta la dirección con solo punto de recogida', async () => {
    const fetchMock = mockItemApi();
    const { user, dialog, save } = await openForm();

    await user.click(mode(dialog, 'Punto de recogida'));
    await user.click(mode(dialog, 'Recoger en casa del propietario'));
    expect(within(dialog).queryByLabelText('Dirección')).not.toBeInTheDocument();
    expect(
      within(dialog).getByText('Solo punto de recogida: no hace falta tu dirección.'),
    ).toBeInTheDocument();
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const body = patchBody(fetchMock);
    expect(body).toMatchObject({ homeDelivery: false, pickupPointDelivery: true });
    expect(body).not.toHaveProperty('riderDelivery');
    expect(body).not.toHaveProperty('address');
    expect(body).not.toHaveProperty('neighborhood');
  });

  it('sin ningún modo marcado avisa y no guarda', async () => {
    const fetchMock = mockItemApi();
    const { user, dialog, save } = await openForm();

    await user.click(mode(dialog, 'Recoger en casa del propietario'));
    await user.click(save);

    expect(within(dialog).getByText('Elige al menos un modo de entrega.')).toBeInTheDocument();
    expect(mode(dialog, 'Recoger en casa del propietario')).toHaveFocus();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });

  it('un objeto antiguo sin dirección pide añadirla al guardar con domicilio o rider', async () => {
    const fetchMock = mockItemApi({ onLoad: () => Response.json({ ...ITEM, address: null }) });
    const { user, dialog, save } = await openForm();

    expect(
      within(dialog).getByText(
        'Añade tu dirección: sin ella, nadie puede elegir «Recoger en casa del propietario».',
      ),
    ).toBeInTheDocument();
    await user.click(save);

    expect(within(dialog).getByText(error('dirección'))).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Dirección')).toHaveFocus();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);

    await user.type(within(dialog).getByLabelText('Dirección'), '  Carrer Gran, 3  ');
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(patchBody(fetchMock)).toMatchObject({ address: 'Carrer Gran, 3' });
  });

  it('muestra en su campo el error de dirección que devuelve la API', async () => {
    mockItemApi({
      onSave: () => Response.json({ error: error('dirección'), field: 'address' }, { status: 400 }),
    });
    const { user, dialog, save } = await openForm();

    await user.click(save);

    expect(await within(dialog).findByText(error('dirección'))).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Dirección')).toHaveAttribute('aria-invalid', 'true');
  });

  it('si no se pueden cargar los barrios lo dice en la ventana', async () => {
    mockFetch((url) => {
      if (url.endsWith('/usuarios/me/objetos')) return Response.json(LIST);
      if (url.endsWith('/barrios')) return Response.json({ error: 'caído' }, { status: 503 });
      return Response.json(ITEM);
    });
    const { dialog } = await openEditor();

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'No se han podido cargar los barrios.',
    );
  });
});

// Bug #749: si fallan los barrios, la ventana ofrece «Reintentar» en vez de quedarse sin salida.
it('«Reintentar» vuelve a pedir los barrios y abre el formulario', async () => {
  let neighborhoodsCalls = 0;
  mockFetch((url) => {
    if (url.endsWith('/usuarios/me/objetos')) return Response.json(LIST);
    if (url.endsWith('/barrios')) {
      neighborhoodsCalls += 1;
      return neighborhoodsCalls === 1
        ? Response.json({ error: 'caído' }, { status: 503 })
        : Response.json(NEIGHBORHOODS);
    }
    return Response.json(ITEM);
  });
  const { user, dialog } = await openEditor();

  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'No se han podido cargar los barrios.',
  );
  await user.click(within(dialog).getByRole('button', { name: 'Reintentar' }));

  expect(await within(dialog).findByDisplayValue('Taladro percutor')).toBeInTheDocument();
  expect(within(dialog).getByLabelText('Barrio')).toHaveDisplayValue('Gràcia');
});

describe('franjas de «Entrega por rider» al editar (US-02.05, #613)', () => {
  const RIDER_ITEM = { ...ITEM, riderDelivery: true, riderSlots: ['17:00-19:00', '19:00-21:00'] };

  const patchBody = (fetchMock: ReturnType<typeof mockFetch>) =>
    JSON.parse(
      String(fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')?.[1]?.body),
    ) as Record<string, unknown>;

  const slots = (dialog: HTMLElement) =>
    within(within(dialog).getByRole('group', { name: 'Franjas en que puedes entregar' }));

  it('salen como estén guardadas', async () => {
    mockItemApi({ onLoad: () => Response.json(RIDER_ITEM) });
    const { dialog } = await openForm();

    expect(slots(dialog).getByRole('checkbox', { name: '09:00-11:00' })).not.toBeChecked();
    expect(slots(dialog).getByRole('checkbox', { name: '15:00-17:00' })).not.toBeChecked();
    expect(slots(dialog).getByRole('checkbox', { name: '17:00-19:00' })).toBeChecked();
    expect(slots(dialog).getByRole('checkbox', { name: '19:00-21:00' })).toBeChecked();
  });

  it('un objeto antiguo sin franjas las tiene todas marcadas y no las envía si no cambian', async () => {
    const fetchMock = mockItemApi({
      onLoad: () => Response.json({ ...ITEM, riderDelivery: true }),
    });
    const { user, dialog, save } = await openForm();

    for (const box of slots(dialog).getAllByRole('checkbox')) expect(box).toBeChecked();
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(patchBody(fetchMock)).not.toHaveProperty('riderSlots');
  });

  it('envía las franjas solo si cambian', async () => {
    const fetchMock = mockItemApi({ onLoad: () => Response.json(RIDER_ITEM) });
    const { user, dialog, save } = await openForm();

    await user.click(slots(dialog).getByRole('checkbox', { name: '15:00-17:00' }));
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(patchBody(fetchMock)).toMatchObject({
      riderSlots: ['15:00-17:00', '17:00-19:00', '19:00-21:00'],
    });
  });

  it('sin ninguna franja avisa, pone el foco en la primera y no guarda', async () => {
    const fetchMock = mockItemApi({ onLoad: () => Response.json(RIDER_ITEM) });
    const { user, dialog, save } = await openForm();

    await user.click(slots(dialog).getByRole('checkbox', { name: '17:00-19:00' }));
    await user.click(slots(dialog).getByRole('checkbox', { name: '19:00-21:00' }));
    await user.click(save);

    expect(within(dialog).getByText('Elige al menos una franja de entrega.')).toBeInTheDocument();
    expect(slots(dialog).getByRole('checkbox', { name: '09:00-11:00' })).toHaveFocus();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });

  it('al quitar «Entrega por rider» se esconden y no se envían', async () => {
    const fetchMock = mockItemApi({ onLoad: () => Response.json(RIDER_ITEM) });
    const { user, dialog, save } = await openForm();

    await user.click(slots(dialog).getByRole('checkbox', { name: '17:00-19:00' }));
    await user.click(
      within(within(dialog).getByRole('group', { name: 'Entrega' })).getByRole('checkbox', {
        name: 'Entrega por rider',
      }),
    );
    expect(
      within(dialog).queryByRole('group', { name: 'Franjas en que puedes entregar' }),
    ).not.toBeInTheDocument();
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(patchBody(fetchMock)).toMatchObject({ riderDelivery: false });
    expect(patchBody(fetchMock)).not.toHaveProperty('riderSlots');
  });
});
