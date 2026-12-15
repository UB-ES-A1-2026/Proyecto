// Tarea #768: panel de verificaciones (US-11.06, #586). Generado con asistencia de IA – revisado por Max, 14/12/2026
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  VerificationDetail,
  VerificationSummary,
} from '../src/services/adminVerificationService';
import { renderRoute } from './renderRoute';

const ADMIN = {
  token: 'token-de-admin',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'a1', username: 'admin', email: 'admin@rentit.test', role: 'admin' },
};

function summary(overrides: Partial<VerificationSummary> = {}): VerificationSummary {
  return {
    id: 'v1',
    user: { id: 'u1', username: 'irene' },
    createdAt: '2026-12-10T12:00:00.000Z',
    ...overrides,
  };
}

function detail(overrides: Partial<VerificationDetail> = {}): VerificationDetail {
  return {
    ...summary(),
    status: 'pending',
    photo: 'https://fotos.test/documento.jpg',
    reviewedAt: null,
    rejectionReason: null,
    ...overrides,
  };
}

const LIST = [
  summary(),
  summary({
    id: 'v2',
    user: { id: 'u2', username: 'lucia' },
    createdAt: '2026-12-11T09:00:00.000Z',
  }),
];

type Options = {
  list?: VerificationSummary[];
  listResponse?: Response;
  detailBody?: VerificationDetail;
  postResponse?: Response;
};

function mockApi(options: Options = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (init?.method === 'POST') return options.postResponse ?? Response.json(detail());
    if (/\/admin\/verificaciones\/[^/]+$/.test(url)) {
      return Response.json(options.detailBody ?? detail());
    }
    if (url.endsWith('/admin/verificaciones')) {
      return options.listResponse ?? Response.json({ verifications: options.list ?? LIST });
    }
    return Response.json([]);
  });
}

function signIn() {
  localStorage.setItem('rentit.session', JSON.stringify(ADMIN));
}

async function openFirst(user: ReturnType<typeof userEvent.setup>) {
  renderRoute('/admin/verificaciones');
  const buttons = await screen.findAllByRole('button', { name: /^Revisar/ });
  await user.click(buttons[0]);
  await screen.findByRole('heading', { name: 'Verificación de irene' });
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('sección «Verificaciones» del panel (US-11.06, #586)', () => {
  it('el menú lleva a «Verificaciones» con el número de pendientes', async () => {
    signIn();
    mockApi();

    renderRoute('/admin/verificaciones');

    const link = within(screen.getByRole('navigation', { name: 'Administración' })).getByRole(
      'link',
      { name: /Verificaciones/ },
    );
    expect(link).toHaveAttribute('href', '/admin/verificaciones');
    await waitFor(() => expect(link).toHaveTextContent('Verificaciones2 pendientes'));
  });

  it('sin pendientes, el menú no lleva contador y la lista lo dice', async () => {
    signIn();
    mockApi({ list: [] });

    renderRoute('/admin/verificaciones');

    expect(await screen.findByText('No hay verificaciones pendientes.')).toBeInTheDocument();
    const link = within(screen.getByRole('navigation', { name: 'Administración' })).getByRole(
      'link',
      { name: /Verificaciones/ },
    );
    expect(link).toHaveTextContent(/^Verificaciones$/);
  });

  it('lista las pendientes en el orden de la API, con su fecha y «Revisar»', async () => {
    signIn();
    mockApi();

    renderRoute('/admin/verificaciones');

    expect(
      await screen.findByRole('heading', { name: 'Verificaciones de identidad' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Comprueba que el nombre del perfil coincide con el del documento.'),
    ).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText('irene')).toBeInTheDocument();
    expect(within(rows[1]).getByText(/Pedida el 10 dic 2026/)).toBeInTheDocument();
    expect(within(rows[2]).getByText('lucia')).toBeInTheDocument();
    expect(within(rows[2]).getByRole('button', { name: /Revisar/ })).toBeInTheDocument();
  });

  it('si falla la carga, lo dice', async () => {
    signIn();
    mockApi({ listResponse: Response.json({ error: 'Fallo' }, { status: 500 }) });

    renderRoute('/admin/verificaciones');

    expect(
      await screen.findByText(
        'No hemos podido cargar las verificaciones. Inténtalo de nuevo más tarde.',
      ),
    ).toBeInTheDocument();
  });

  it('el detalle enseña el nombre, «Ver perfil», la foto con su texto alternativo y las dos decisiones', async () => {
    signIn();
    mockApi();
    const user = userEvent.setup();

    await openFirst(user);

    expect(screen.getByRole('link', { name: 'Ver perfil' })).toHaveAttribute(
      'href',
      '/usuarios/u1',
    );
    expect(screen.getByRole('img', { name: 'Documento de identidad de irene' })).toHaveAttribute(
      'src',
      'https://fotos.test/documento.jpg',
    );
    expect(screen.getByRole('button', { name: 'Aprobar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rechazar' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Volver a Verificaciones' }));
    expect(
      await screen.findByRole('heading', { name: 'Verificaciones de identidad' }),
    ).toBeInTheDocument();
  });

  it('sin URL de la foto, o si no carga, sale «Foto no disponible»', async () => {
    signIn();
    mockApi({ detailBody: detail({ photo: null }) });
    const user = userEvent.setup();
    await openFirst(user);
    expect(screen.getByText('Foto no disponible')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  // Tarea #768: el documento es un DNI; la foto no manda el Referer al bucket.
  // Generado con asistencia de IA – revisado por Max, 14/12/2026
  it('la foto del documento no manda el Referer', async () => {
    signIn();
    mockApi();
    const user = userEvent.setup();
    await openFirst(user);

    expect(screen.getByRole('img', { name: 'Documento de identidad de irene' })).toHaveAttribute(
      'referrerpolicy',
      'no-referrer',
    );
  });

  it('si la imagen falla al cargar, sale «Foto no disponible»', async () => {
    signIn();
    mockApi();
    const user = userEvent.setup();
    await openFirst(user);

    fireEvent.error(screen.getByRole('img', { name: 'Documento de identidad de irene' }));

    expect(await screen.findByText('Foto no disponible')).toBeInTheDocument();
  });

  it('aprobar avisa, quita la petición de la lista y baja el contador', async () => {
    signIn();
    const fetchMock = mockApi({ postResponse: Response.json(detail({ status: 'approved' })) });
    const user = userEvent.setup();
    await openFirst(user);

    await user.click(screen.getByRole('button', { name: 'Aprobar' }));

    expect(await screen.findByText('Has verificado a irene.')).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(within(rows[1]).getByText('lucia')).toBeInTheDocument();
    const link = within(screen.getByRole('navigation', { name: 'Administración' })).getByRole(
      'link',
      { name: /Verificaciones/ },
    );
    expect(link).toHaveTextContent('Verificaciones1 pendientes');
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(post?.[0]).toBe('http://localhost:3000/api/admin/verificaciones/v1/aprobar');
  });

  it('rechazar sin motivo da error y no llama a la API', async () => {
    signIn();
    const fetchMock = mockApi();
    const user = userEvent.setup();
    await openFirst(user);

    await user.click(screen.getByRole('button', { name: 'Rechazar' }));
    // Tarea #768: al pulsar «Rechazar» el foco pasa al motivo. Generado con asistencia de IA – revisado por Max, 14/12/2026
    expect(screen.getByLabelText('Motivo del rechazo')).toHaveFocus();
    expect(screen.getByText('Lo verá irene. Hasta 500 caracteres.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Motivo del rechazo'), '   ');
    await user.click(screen.getByRole('button', { name: 'Rechazar verificación' }));

    expect(screen.getByText('Explica el motivo del rechazo.')).toBeInTheDocument();
    expect(screen.getByLabelText('Motivo del rechazo')).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);

    // «Volver» deja las dos decisiones otra vez.
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.getByRole('button', { name: 'Aprobar' })).toBeInTheDocument();
  });

  it('rechazar con motivo lo manda recortado y avisa', async () => {
    signIn();
    const fetchMock = mockApi({ postResponse: Response.json(detail({ status: 'rejected' })) });
    const user = userEvent.setup();
    await openFirst(user);

    await user.click(screen.getByRole('button', { name: 'Rechazar' }));
    await user.type(screen.getByLabelText('Motivo del rechazo'), '  La foto no se lee  ');
    await user.click(screen.getByRole('button', { name: 'Rechazar verificación' }));

    expect(await screen.findByText('Has rechazado la verificación de irene.')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(2);
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(post?.[0]).toBe('http://localhost:3000/api/admin/verificaciones/v1/rechazar');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ reason: 'La foto no se lee' });
  });

  it('un 409 vuelve a la lista con «Esta petición ya está resuelta.» y la recarga', async () => {
    signIn();
    const fetchMock = mockApi({
      postResponse: Response.json({ error: 'Esta petición ya está resuelta.' }, { status: 409 }),
    });
    const user = userEvent.setup();
    await openFirst(user);
    const listCalls = () =>
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/admin/verificaciones')).length;
    const before = listCalls();

    await user.click(screen.getByRole('button', { name: 'Aprobar' }));

    expect(await screen.findByText('Esta petición ya está resuelta.')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Verificaciones de identidad' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(listCalls()).toBe(before + 1));
  });

  it('otro error se enseña en el detalle', async () => {
    signIn();
    mockApi({ postResponse: Response.json({ error: 'No se pudo.' }, { status: 500 }) });
    const user = userEvent.setup();
    await openFirst(user);

    await user.click(screen.getByRole('button', { name: 'Aprobar' }));

    expect(await screen.findByText('No se pudo.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Verificación de irene' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aprobar' })).toBeEnabled();
  });
});
