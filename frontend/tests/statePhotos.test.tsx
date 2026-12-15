// Fotos del estado en «Entrega de {objeto}»: antes de entregar (US-09.02, #77; tarea #464) y al
// devolverlo (US-09.03, #448; tarea #498).
// La subida de cada foto (redimensionar con <canvas> y los tres pasos) se prueba en
// photoService.test.ts; aquí se sustituye uploadStatePhoto para probar la pantalla.
// Generado con asistencia de IA (Claude) – pendiente de revisión
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import type { DeliveryTracking } from '../src/services/deliveryTrackingService';
import { uploadStatePhoto, type StatePhoto } from '../src/services/photoService';
import type { StatePhotoPhase } from '../src/services/statePhotoService';
import { renderRoute } from './renderRoute';
import { apiTracking, pickupTracking, sseResponse, tracking } from './trackingFixtures';

vi.mock('../src/services/photoService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/photoService')>()),
  uploadStatePhoto: vi.fn(),
}));

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

function photo(
  order: number,
  url: string | null = `https://bucket.test/${order}.webp`,
): StatePhoto {
  return { id: `p${order}`, order, url, createdAt: '2026-11-25T09:15:00.000Z' };
}

function phase(overrides: Partial<StatePhotoPhase> = {}): StatePhotoPhase {
  return { photos: [], confirmedAt: null, canEdit: true, ...overrides };
}

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

// Simula la API: el seguimiento y las fotos. Las acciones de las fotos van por `photos`.
function mockApi(view: () => DeliveryTracking, photos: Handler, received?: Handler) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/eventos/stream')) return sseResponse().response;
    if (url.includes('/fotos')) return photos(url, init);
    if (url.endsWith('/recibida') && received) return received(url, init);
    return Response.json(apiTracking(view()));
  });
}

function photoCalls(fetchMock: ReturnType<typeof mockApi>, method: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => String(url).includes('/fotos') && (init?.method ?? 'GET') === method,
  );
}

const ownerView = (overrides: Partial<DeliveryTracking> = {}) =>
  pickupTracking({
    role: 'owner',
    pickupAddress: null,
    deliveryPhotosConfirmed: false,
    ...overrides,
  });

beforeEach(() => localStorage.setItem('rentit.session', JSON.stringify(SESSION)));

afterEach(() => {
  vi.mocked(uploadStatePhoto).mockReset();
  localStorage.clear();
});

describe('Fotos de la entrega: propietario (US-09.02)', () => {
  it('explica por qué son obligatorias y no deja confirmar sin ninguna', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(ownerView, () => Response.json({ delivery: phase() }));

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('heading', { name: 'Fotos de la entrega' })).toBeVisible();
    expect(
      screen.getByText(
        'Antes de entregar el objeto, sube de 1 a 5 fotos de cómo está. Hasta que las confirmes, bruno no podrá marcar «Ya tengo el objeto».',
      ),
    ).toBeVisible();
    expect(screen.getByText('0 de 5')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Confirmar fotos' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Sube al menos una foto.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(photoCalls(fetchMock, 'POST')).toHaveLength(0);
  });

  it('con rider, dice que el rider no podrá recogerlo', async () => {
    mockApi(
      () =>
        tracking({
          role: 'owner',
          deliveryStatus: 'assigned',
          deliveryCode: null,
          deliveryPhotosConfirmed: false,
        }),
      () => Response.json({ delivery: phase() }),
    );

    renderRoute('/entregas/r1');

    expect(
      await screen.findByText(/Hasta que las confirmes, el rider no podrá recogerlo\./),
    ).toBeVisible();
  });

  it('sube las fotos de una en una, rechaza otro formato y deja reintentar la que falla', async () => {
    // Con «Todos los archivos» en el selector se puede elegir otro formato.
    const user = userEvent.setup({ applyAccept: false });
    mockApi(ownerView, () => Response.json({ delivery: phase() }));
    vi.mocked(uploadStatePhoto)
      .mockResolvedValueOnce(photo(1))
      .mockRejectedValueOnce(
        new ApiError(599, 'No se ha podido subir la foto. Inténtalo de nuevo.', 'photos'),
      )
      .mockResolvedValueOnce(photo(2));

    renderRoute('/entregas/r1');
    const picker = await screen.findByLabelText('Subir fotos');
    await user.upload(picker, [
      new File(['a'], 'taladro1.jpg', { type: 'image/jpeg' }),
      new File(['b'], 'taladro2.png', { type: 'image/png' }),
      new File(['c'], 'manual.pdf', { type: 'application/pdf' }),
    ]);

    expect(
      await screen.findByText('No se ha podido subir la foto. Inténtalo de nuevo.'),
    ).toBeVisible();
    expect(screen.getByRole('img', { name: 'Foto 1 del estado del objeto' })).toBeVisible();
    expect(screen.getByText('taladro2.png')).toBeVisible();
    expect(
      screen.getByText('«manual.pdf»: Solo se pueden subir fotos JPG, PNG o WebP.'),
    ).toBeVisible();
    expect(screen.getByText('1 de 5')).toBeVisible();
    // La del PDF no se intenta subir.
    expect(vi.mocked(uploadStatePhoto)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(uploadStatePhoto).mock.calls.map(([id, file]) => [id, file.name])).toEqual([
      ['r1', 'taladro1.jpg'],
      ['r1', 'taladro2.png'],
    ]);

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('img', { name: 'Foto 2 del estado del objeto' })).toBeVisible();
    expect(screen.queryByText('taladro2.png')).not.toBeInTheDocument();
    expect(screen.getByText('2 de 5')).toBeVisible();
  });

  it('mientras se sube una foto no se puede confirmar', async () => {
    const user = userEvent.setup();
    mockApi(ownerView, () => Response.json({ delivery: phase() }));
    vi.mocked(uploadStatePhoto).mockReturnValue(new Promise(() => {}));

    renderRoute('/entregas/r1');
    await user.upload(await screen.findByLabelText('Subir fotos'), [
      new File(['a'], 'taladro1.jpg', { type: 'image/jpeg' }),
    ]);

    expect(await screen.findByRole('button', { name: 'Subiendo…' })).toBeDisabled();
    expect(screen.getByLabelText('Subir fotos')).toBeDisabled();
  });

  it('no deja pasar de 5 fotos', async () => {
    const user = userEvent.setup();
    mockApi(ownerView, () =>
      Response.json({ delivery: phase({ photos: [photo(1), photo(2), photo(3), photo(4)] }) }),
    );
    vi.mocked(uploadStatePhoto).mockResolvedValueOnce(photo(5));

    renderRoute('/entregas/r1');
    await user.upload(await screen.findByLabelText('Subir fotos'), [
      new File(['a'], 'a.jpg', { type: 'image/jpeg' }),
      new File(['b'], 'b.jpg', { type: 'image/jpeg' }),
    ]);

    expect(await screen.findByText('5 de 5')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Ya hay 5 fotos, que es el máximo.');
    expect(vi.mocked(uploadStatePhoto)).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Subir fotos')).toBeDisabled();
  });

  it('quita una foto antes de confirmar', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(ownerView, (_url, init) =>
      init?.method === 'DELETE'
        ? new Response(null, { status: 204 })
        : Response.json({ delivery: phase({ photos: [photo(1), photo(2)] }) }),
    );

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Quitar la foto 1' }));

    await waitFor(() =>
      expect(
        screen.queryByRole('img', { name: 'Foto 1 del estado del objeto' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('img', { name: 'Foto 2 del estado del objeto' })).toBeVisible();
    const [[url]] = photoCalls(fetchMock, 'DELETE');
    expect(url).toBe('http://localhost:3000/api/entregas/r1/fotos/entrega/p1');
  });

  it('confirma las fotos tras avisar de que no se pueden cambiar, y quedan con su hora', async () => {
    const user = userEvent.setup();
    let view = ownerView();
    let photos = phase({ photos: [photo(1), photo(2)] });
    const fetchMock = mockApi(
      () => view,
      (_url, init) => {
        if (init?.method === 'POST') {
          view = ownerView({ deliveryPhotosConfirmed: true });
          photos = phase({
            photos: [photo(1), photo(2)],
            confirmedAt: '2026-11-25T09:16:00.000Z',
            canEdit: false,
          });
        }
        return Response.json({ delivery: photos });
      },
    );

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Confirmar fotos' }));
    const dialog = screen.getByRole('dialog', { name: 'Confirmar fotos' });
    expect(
      within(dialog).getByText('¿Confirmas estas 2 fotos? Después ya no se pueden cambiar'),
    ).toBeVisible();
    expect(
      within(dialog).getByText(
        'bruno las verá en su «Ver entrega» y ya podrá marcar que tiene el objeto.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Sí, confirmar' }));

    expect(
      await screen.findByText('Fotos confirmadas. Ya puedes entregar el objeto.'),
    ).toBeVisible();
    expect(screen.getByText(/^Confirmadas el 25\/11\/2026, \d{2}:16$/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Quitar/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Subir fotos')).not.toBeInTheDocument();
    const [[url]] = photoCalls(fetchMock, 'POST');
    expect(url).toBe('http://localhost:3000/api/entregas/r1/fotos/entrega/confirmar');
  });
});

describe('Fotos de la entrega: arrendatario y rider (US-09.02)', () => {
  it('sin las fotos, el arrendatario lo ve avisado y no puede marcar «Ya tengo el objeto»', async () => {
    const fetchMock = mockApi(
      () => pickupTracking({ deliveryPhotosConfirmed: false }),
      () => Response.json({ delivery: phase() }),
    );

    renderRoute('/entregas/r1');

    expect(
      await screen.findByText(
        'ana todavía no ha subido las fotos del estado. Cuando las confirme, podrás marcar que ya tienes el objeto.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ya tengo el objeto' })).toBeDisabled();
    // Aún no hay nada que enseñarle: no se piden.
    expect(photoCalls(fetchMock, 'GET')).toHaveLength(0);
  });

  it('con las fotos confirmadas, el arrendatario las ve y ya puede marcarlo', async () => {
    mockApi(
      () => pickupTracking(),
      () =>
        Response.json({
          delivery: phase({
            photos: [photo(1)],
            confirmedAt: '2026-11-25T09:16:00.000Z',
            canEdit: false,
          }),
        }),
    );

    renderRoute('/entregas/r1');

    expect(
      await screen.findByRole('img', { name: 'Foto 1 del estado del objeto' }),
    ).toHaveAttribute('src', 'https://bucket.test/1.webp');
    expect(screen.getByText(/^Confirmadas por ana el 25\/11\/2026/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ya tengo el objeto' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Confirmar fotos' })).not.toBeInTheDocument();
    expect(screen.queryByText(/todavía no ha subido las fotos/)).not.toBeInTheDocument();
  });

  it('si la imagen de una foto no carga, sale su hueco y no una imagen rota', async () => {
    mockApi(
      () => pickupTracking(),
      () =>
        Response.json({
          delivery: phase({
            photos: [photo(1)],
            confirmedAt: '2026-11-25T09:16:00.000Z',
            canEdit: false,
          }),
        }),
    );

    renderRoute('/entregas/r1');
    fireEvent.error(await screen.findByRole('img', { name: 'Foto 1 del estado del objeto' }));

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('Foto 1')).toBeVisible();
  });

  it('si aun así la API dice que faltan las fotos (409), enseña ese texto', async () => {
    const user = userEvent.setup();
    mockApi(
      () => pickupTracking(),
      () => Response.json({ delivery: phase({ photos: [photo(1)], canEdit: false }) }),
      () =>
        Response.json(
          { error: 'El propietario todavía no ha subido las fotos del estado.' },
          { status: 409 },
        ),
    );

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Ya tengo el objeto' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo tengo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El propietario todavía no ha subido las fotos del estado.',
    );
    expect(screen.queryByText(/Este paso ya no está disponible/)).not.toBeInTheDocument();
  });

  // Bug #737: antes de la fecha de inicio la API responde 409 con el motivo, y se enseña tal cual.
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('antes de la fecha de inicio (409), dice cuándo empieza el alquiler', async () => {
    const user = userEvent.setup();
    const message =
      'El alquiler empieza el 8 de diciembre de 2036: hasta ese día no se puede entregar el objeto.';
    mockApi(
      () => pickupTracking(),
      () => Response.json({ delivery: phase({ photos: [photo(1)], canEdit: false }) }),
      () => Response.json({ error: message }, { status: 409 }),
    );

    renderRoute('/entregas/r1');
    await user.click(await screen.findByRole('button', { name: 'Ya tengo el objeto' }));
    await user.click(screen.getByRole('button', { name: 'Sí, ya lo tengo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText(/Este paso ya no está disponible/)).not.toBeInTheDocument();
  });

  it('el rider no puede recogerlo sin las fotos, ni las pide', async () => {
    const fetchMock = mockApi(
      () =>
        tracking({
          role: 'rider',
          deliveryStatus: 'assigned',
          deliveryCode: null,
          deliveryPhotosConfirmed: false,
        }),
      () => Response.json({ delivery: phase() }),
    );

    renderRoute('/entregas/r1');

    expect(
      await screen.findByText(
        'El propietario todavía no ha subido las fotos del estado. Espera a que las confirme antes de ir a recogerlo.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Marcar como Recogida' })).toBeDisabled();
    expect(photoCalls(fetchMock, 'GET')).toHaveLength(0);
  });
});

// ---------- US-09.03 ----------
const HOUR = 60 * 60 * 1000;

// Un alquiler devuelto hace esas horas.
function returned(role: 'owner' | 'renter', hoursAgo: number): DeliveryTracking {
  return pickupTracking({
    role,
    pickupAddress: null,
    deliveryStatus: 'delivered',
    reservationStatus: 'finished',
    history: [
      { status: 'delivered', at: '2026-11-25T10:00:00.000Z' },
      { status: 'in_progress', at: '2026-11-25T10:00:00.000Z' },
      { status: 'finished', at: new Date(Date.now() - hoursAgo * HOUR).toISOString() },
    ],
  });
}

const DELIVERY = phase({
  photos: [photo(1)],
  confirmedAt: '2026-11-25T09:16:00.000Z',
  canEdit: false,
});
const UNTIL = '2026-12-12T17:20:00.000Z';
const openReturn = (photos: StatePhoto[] = []) => phase({ photos, editableUntil: UNTIL });
const closedReturn = (photos: StatePhoto[] = [], confirmedAt: string | null = null) =>
  phase({ photos, confirmedAt, canEdit: false, editableUntil: null });
const INCIDENT_LINK = 'Abre una incidencia en «Mis solicitudes»';

function mockReturn(
  view: DeliveryTracking,
  returnPhase: () => StatePhotoPhase,
  post?: () => Response,
) {
  return mockApi(
    () => view,
    (_url, init) =>
      init?.method === 'POST' && post
        ? post()
        : Response.json({ delivery: DELIVERY, return: returnPhase() }),
  );
}

describe('Fotos de la devolución: propietario (US-09.03)', () => {
  it('las pide al lado de las de la entrega, como opcionales y con el plazo', async () => {
    const user = userEvent.setup();
    const fetchMock = mockReturn(returned('owner', 2), openReturn);

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('heading', { name: 'Fotos de la devolución' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Fotos de la entrega' })).toBeVisible();
    expect(screen.getByRole('img', { name: 'Foto 1 del estado del objeto' })).toBeVisible();
    expect(
      screen.getByText(
        /^Sube de 1 a 5 fotos de cómo ha vuelto el objeto, por si hay que demostrar un daño\. Son opcionales\. Tienes hasta el 12\/12\/2026, \d{2}:20\.$/,
      ),
    ).toBeVisible();
    // Solo se piden una vez para las dos fases.
    expect(photoCalls(fetchMock, 'GET')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Confirmar fotos' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Sube al menos una foto.');
    expect(photoCalls(fetchMock, 'POST')).toHaveLength(0);
  });

  it('se suben y se quitan en la fase de la devolución', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      () => returned('owner', 2),
      (_url, init) =>
        init?.method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ delivery: DELIVERY, return: openReturn() }),
    );
    vi.mocked(uploadStatePhoto).mockResolvedValueOnce(photo(1, 'https://bucket.test/vuelta.webp'));

    renderRoute('/entregas/r1');
    const file = new File(['a'], 'vuelta.jpg', { type: 'image/jpeg' });
    await user.upload(await screen.findByLabelText('Subir fotos'), file);

    expect(await screen.findByRole('img', { name: 'Foto 1 de la devolución' })).toHaveAttribute(
      'src',
      'https://bucket.test/vuelta.webp',
    );
    expect(vi.mocked(uploadStatePhoto)).toHaveBeenCalledWith(
      'r1',
      file,
      'token-de-prueba',
      'devolucion',
    );

    await user.click(screen.getByRole('button', { name: 'Quitar la foto 1' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('img', { name: 'Foto 1 de la devolución' }),
      ).not.toBeInTheDocument(),
    );
    const [[url]] = photoCalls(fetchMock, 'DELETE');
    expect(url).toBe('http://localhost:3000/api/entregas/r1/fotos/devolucion/p1');
    // La de la entrega sigue.
    expect(screen.getByRole('img', { name: 'Foto 1 del estado del objeto' })).toBeVisible();
  });

  it('al confirmar quedan con su hora y enlaza a «Mis solicitudes» para abrir una incidencia', async () => {
    const user = userEvent.setup();
    let current = openReturn([photo(1)]);
    const fetchMock = mockReturn(
      returned('owner', 2),
      () => current,
      () => {
        current = closedReturn([photo(1)], '2026-12-10T18:05:00.000Z');
        return Response.json({ delivery: DELIVERY, return: current });
      },
    );

    renderRoute('/entregas/r1');
    expect(await screen.findByRole('button', { name: 'Confirmar fotos' })).toBeVisible();
    expect(screen.queryByRole('link', { name: INCIDENT_LINK })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar fotos' }));
    const dialog = screen.getByRole('dialog', { name: 'Confirmar fotos' });
    expect(within(dialog).getByText('bruno las verá en su «Ver entrega».')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Sí, confirmar' }));

    expect(await screen.findByText('Fotos confirmadas.')).toBeVisible();
    expect(screen.getByText(/^Confirmadas el 10\/12\/2026, \d{2}:05$/)).toBeVisible();
    expect(screen.queryByLabelText('Subir fotos')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: INCIDENT_LINK })).toHaveAttribute(
      'href',
      '/mis-solicitudes?solicitud=r1',
    );
    const [[url]] = photoCalls(fetchMock, 'POST');
    expect(url).toBe('http://localhost:3000/api/entregas/r1/fotos/devolucion/confirmar');
  });

  it('si la API dice que ya no se puede abrir una incidencia, no la ofrece', async () => {
    mockReturn(returned('owner', 2), () => ({
      ...closedReturn([photo(1)], '2026-12-10T18:05:00.000Z'),
      canOpenIncident: false,
    }));

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('img', { name: 'Foto 1 de la devolución' })).toBeVisible();
    expect(screen.queryByRole('link', { name: INCIDENT_LINK })).not.toBeInTheDocument();
  });

  it('pasadas 48 h dice que el plazo ha terminado y no deja subir', async () => {
    mockReturn(returned('owner', 49), () => closedReturn());

    renderRoute('/entregas/r1');

    expect(
      await screen.findByText(/^El plazo para subir las fotos terminó el .+\.$/),
    ).toBeVisible();
    expect(screen.queryByLabelText('Subir fotos')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmar fotos' })).not.toBeInTheDocument();
  });

  it('si no las confirmó a tiempo, las ve y se le dice que el arrendatario no', async () => {
    mockReturn(returned('owner', 49), () => closedReturn([photo(1)]));

    renderRoute('/entregas/r1');

    expect(
      await screen.findByText(/No las confirmaste a tiempo: bruno no las ve\.$/),
    ).toBeVisible();
    expect(screen.getByRole('img', { name: 'Foto 1 de la devolución' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Quitar la foto 1' })).not.toBeInTheDocument();
  });

  it('confirmadas y fuera de plazo, ya no enlaza a la incidencia', async () => {
    mockReturn(returned('owner', 49), () => closedReturn([photo(1)], '2026-12-10T18:05:00.000Z'));

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('img', { name: 'Foto 1 de la devolución' })).toBeVisible();
    expect(screen.queryByRole('link', { name: INCIDENT_LINK })).not.toBeInTheDocument();
    expect(screen.queryByText(/El plazo para subir/)).not.toBeInTheDocument();
  });

  it('en plazo pero con la fianza resuelta, lo dice', async () => {
    mockReturn(returned('owner', 2), () => closedReturn());

    renderRoute('/entregas/r1');

    expect(
      await screen.findByText(
        'La fianza ya está resuelta: no se pueden subir fotos de la devolución.',
      ),
    ).toBeVisible();
    expect(screen.queryByLabelText('Subir fotos')).not.toBeInTheDocument();
  });

  it('si el plazo acaba a media subida, enseña el motivo y deja de ofrecer subirlas', async () => {
    const user = userEvent.setup();
    const message = 'Las fotos de la devolución se suben en las 48 h siguientes a la devolución.';
    let current = openReturn();
    mockReturn(returned('owner', 47), () => current);
    vi.mocked(uploadStatePhoto).mockImplementationOnce(async () => {
      current = closedReturn();
      throw new ApiError(409, message);
    });

    renderRoute('/entregas/r1');
    await user.upload(
      await screen.findByLabelText('Subir fotos'),
      new File(['a'], 'tarde.jpg', { type: 'image/jpeg' }),
    );

    await waitFor(() => expect(screen.queryByLabelText('Subir fotos')).not.toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
  });

  it('con el alquiler en curso todavía no salen', async () => {
    mockApi(
      () =>
        ownerView({
          deliveryStatus: 'delivered',
          reservationStatus: 'in_progress',
          deliveryPhotosConfirmed: true,
        }),
      () => Response.json({ delivery: DELIVERY, return: closedReturn() }),
    );

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('heading', { name: 'Fotos de la entrega' })).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Fotos de la devolución' }),
    ).not.toBeInTheDocument();
  });

  it('si la API no manda la devolución, la pantalla sigue con las de la entrega', async () => {
    mockApi(
      () => returned('owner', 2),
      () => Response.json({ delivery: DELIVERY }),
    );

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('heading', { name: 'Fotos de la entrega' })).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Fotos de la devolución' }),
    ).not.toBeInTheDocument();
  });
});

describe('Fotos de la devolución: arrendatario (US-09.03)', () => {
  it('no las ve hasta que se confirman, y entonces le llegan sin recargar', async () => {
    const sse = sseResponse();
    let current = closedReturn([photo(1)]);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/eventos/stream')) return sse.response;
      if (url.includes('/fotos')) return Response.json({ delivery: DELIVERY, return: current });
      return Response.json(apiTracking(returned('renter', 2)));
    });

    renderRoute('/entregas/r1');
    expect(await screen.findByRole('heading', { name: 'Fotos de la entrega' })).toBeVisible();
    expect(await screen.findByText('● Actualizado al momento')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Fotos de la devolución' })).toBeNull();

    current = closedReturn([photo(1)], '2026-12-10T18:05:00.000Z');
    act(() => sse.send('event: entrega.estado\ndata: {"reservationId":"r1"}\n\n'));

    expect(await screen.findByRole('heading', { name: 'Fotos de la devolución' })).toBeVisible();
    expect(screen.getByText(/^Confirmadas por ana el 10\/12\/2026, \d{2}:05$/)).toBeVisible();
    expect(screen.queryByRole('link', { name: INCIDENT_LINK })).not.toBeInTheDocument();
  });

  it('una vez confirmadas, no las vuelve a pedir en cada cambio del seguimiento', async () => {
    const sse = sseResponse();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/eventos/stream')) return sse.response;
      if (url.includes('/fotos')) {
        return Response.json({
          delivery: DELIVERY,
          return: closedReturn([photo(1)], '2026-12-10T18:05:00.000Z'),
        });
      }
      return Response.json(apiTracking(returned('renter', 2)));
    });
    const trackingCalls = () =>
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/entregas/r1')).length;

    renderRoute('/entregas/r1');
    expect(await screen.findByRole('heading', { name: 'Fotos de la devolución' })).toBeVisible();
    expect(await screen.findByText('● Actualizado al momento')).toBeVisible();
    const before = photoCalls(fetchMock, 'GET').length;
    const trackingBefore = trackingCalls();

    act(() => sse.send('event: entrega.estado\ndata: {"reservationId":"r1"}\n\n'));

    await waitFor(() => expect(trackingCalls()).toBeGreaterThan(trackingBefore));
    expect(photoCalls(fetchMock, 'GET')).toHaveLength(before);
  });

  it('en un alquiler sin fotos de la entrega también las ve', async () => {
    mockApi(
      () => ({ ...returned('renter', 60), deliveryPhotosConfirmed: false }),
      () =>
        Response.json({
          delivery: closedReturn(),
          return: closedReturn([photo(1)], '2026-12-10T18:05:00.000Z'),
        }),
    );

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('heading', { name: 'Fotos de la devolución' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Fotos de la entrega' })).toBeNull();
  });

  it('pasadas 48 h la pantalla ya no escucha el canal', async () => {
    const fetchMock = mockReturn(returned('renter', 49), () => closedReturn());

    renderRoute('/entregas/r1');

    expect(await screen.findByRole('heading', { name: 'Fotos de la entrega' })).toBeVisible();
    expect(screen.queryByText(/Actualizado al momento/)).not.toBeInTheDocument();
    await waitFor(() => {
      const signals = fetchMock.mock.calls
        .filter(([url]) => String(url).endsWith('/eventos/stream'))
        .map(([, init]) => init?.signal?.aborted);
      expect(signals).toEqual([true]);
    });
  });
});
