// Fotos del estado antes de entregar en «Entrega de {objeto}» (US-09.02, #77; tarea #464).
// La subida de cada foto (redimensionar con <canvas> y los tres pasos) se prueba en
// photoService.test.ts; aquí se sustituye uploadStatePhoto para probar la pantalla.
// Generado con asistencia de IA (Claude) – pendiente de revisión
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
