// Pedir la verificación de identidad desde el perfil propio (US-01.5, #49): el botón, la insignia
// pendiente, el motivo del rechazo y la ventana con la foto del documento.
// Tarea #765: tests. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import type { OwnVerification, PublicProfile } from '../src/services/userService';
import { requestIdentityVerification } from '../src/services/verificationService';
import { renderRoute } from './renderRoute';

vi.mock('../src/services/verificationService', () => ({
  requestIdentityVerification: vi.fn(),
}));

const SESSION_KEY = 'rentit.session';
const VERIFY = 'Verificar mi identidad';
const PENDING = 'Verificación pendiente';

function session(role = 'user', extra: Record<string, unknown> = {}) {
  return {
    token: 'token-de-irene',
    expiresAt: '2099-01-01T00:00:00.000Z',
    user: { id: 'u1', username: 'irene', email: 'irene@rentit.test', role, ...extra },
  };
}

function profile(overrides: Partial<PublicProfile> = {}): PublicProfile {
  return {
    id: 'u1',
    username: 'irene',
    bio: 'Vecina del Poblenou.',
    photo: null,
    memberSince: '2026-12-02T10:00:00.000Z',
    rating: { average: null, count: 0 },
    items: [],
    isOwnProfile: true,
    verification: null,
    verified: false,
    ...overrides,
  };
}

const PENDING_VERIFICATION: OwnVerification = {
  status: 'pending',
  rejectionReason: null,
  requestedAt: '2026-12-14T10:00:00.000Z',
};

// La API del perfil (y lo que pidan la cabecera o la campana, que aquí no importa).
function mockProfileApi(...responses: PublicProfile[]) {
  let call = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).includes('/api/usuarios/')) {
      const next = responses[Math.min(call, responses.length - 1)];
      call += 1;
      return Response.json(next);
    }
    return Response.json([]);
  });
}

function profileRequests(fetchMock: ReturnType<typeof mockProfileApi>) {
  return fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/usuarios/'));
}

function signIn(value = session()) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(value));
}

async function openDialog() {
  const user = userEvent.setup({ applyAccept: false });
  await user.click(await screen.findByRole('button', { name: VERIFY }));
  const dialog = await screen.findByRole('dialog', { name: VERIFY });
  return { user, dialog: within(dialog) };
}

const PNG = new File(['png'], 'dni-irene.png', { type: 'image/png' });
const GIF = new File(['gif'], 'dni.gif', { type: 'image/gif' });

beforeEach(() => {
  // jsdom no trae estas dos: la ventana las usa para la vista previa del documento.
  URL.createObjectURL = vi.fn(() => 'blob:documento');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.mocked(requestIdentityVerification).mockReset();
});

describe('«Verificar mi identidad» en el perfil propio (US-01.5, #49)', () => {
  it('sin ninguna petición, sale el botón junto a «Editar perfil»', async () => {
    signIn();
    mockProfileApi(profile());

    renderRoute('/usuarios/u1');

    expect(await screen.findByRole('button', { name: VERIFY })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar perfil' })).toBeInTheDocument();
    expect(screen.queryByText(PENDING)).not.toBeInTheDocument();
  });

  it('en el perfil de otra persona no sale', async () => {
    signIn(session('user'));
    mockProfileApi(profile({ id: 'u2', username: 'ana', isOwnProfile: false }));

    renderRoute('/usuarios/u2');

    await screen.findByRole('heading', { level: 1, name: 'ana' });
    expect(screen.queryByRole('button', { name: VERIFY })).not.toBeInTheDocument();
  });

  it('un rider no lo ve en su perfil', async () => {
    signIn(session('user', { isRider: true, riderStatus: 'approved' }));
    mockProfileApi(profile());

    renderRoute('/usuarios/u1');

    await screen.findByRole('heading', { level: 1, name: 'irene' });
    expect(screen.queryByRole('button', { name: VERIFY })).not.toBeInTheDocument();
  });

  it('un admin no lo ve en su perfil', async () => {
    signIn(session('admin'));
    mockProfileApi(profile());

    renderRoute('/usuarios/u1');

    await screen.findByRole('heading', { level: 1, name: 'irene' });
    expect(screen.queryByRole('button', { name: VERIFY })).not.toBeInTheDocument();
  });

  it('con una petición pendiente sale «Verificación pendiente» y no el botón', async () => {
    signIn();
    mockProfileApi(profile({ verification: PENDING_VERIFICATION }));

    renderRoute('/usuarios/u1');

    expect(await screen.findByText(PENDING)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: VERIFY })).not.toBeInTheDocument();
  });

  it('rechazada: sale el motivo y otra vez el botón', async () => {
    signIn();
    mockProfileApi(
      profile({
        verification: {
          status: 'rejected',
          rejectionReason: 'La foto está borrosa y no se lee el nombre.',
          requestedAt: '2026-12-12T10:00:00.000Z',
        },
      }),
    );

    renderRoute('/usuarios/u1');

    expect(
      await screen.findByText(
        'No hemos podido verificar tu identidad: La foto está borrosa y no se lee el nombre.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: VERIFY })).toBeInTheDocument();
    expect(screen.queryByText(PENDING)).not.toBeInTheDocument();
  });

  it('ya verificada: la insignia «Verificado», sin el botón', async () => {
    signIn();
    mockProfileApi(profile({ verification: { ...PENDING_VERIFICATION, status: 'approved' } }));

    renderRoute('/usuarios/u1');

    expect(await screen.findByText('Verificado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: VERIFY })).not.toBeInTheDocument();
    expect(screen.queryByText(PENDING)).not.toBeInTheDocument();
  });
});

describe('ventana «Verificar mi identidad» (US-01.5, #49)', () => {
  it('enseña el texto de la historia y se cierra con «Cancelar» sin enviar nada', async () => {
    signIn();
    mockProfileApi(profile());
    renderRoute('/usuarios/u1');

    const { user, dialog } = await openDialog();

    expect(
      dialog.getByText(
        'Sube una foto de tu DNI, NIE o pasaporte. Solo la verá el equipo de Rentit para comprobar tu nombre.',
      ),
    ).toBeInTheDocument();
    expect(dialog.getByLabelText('Subir una foto')).toHaveAttribute(
      'accept',
      'image/jpeg,image/png,image/webp',
    );

    await user.click(dialog.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requestIdentityVerification).not.toHaveBeenCalled();
  });

  it('«Enviar» sin foto: «Sube una foto de tu documento.» y no llama a la API', async () => {
    signIn();
    mockProfileApi(profile());
    renderRoute('/usuarios/u1');
    const { user, dialog } = await openDialog();

    await user.click(dialog.getByRole('button', { name: 'Enviar' }));

    expect(dialog.getByRole('alert')).toHaveTextContent('Sube una foto de tu documento.');
    expect(dialog.getByLabelText('Subir una foto')).toHaveAttribute('aria-invalid', 'true');
    expect(requestIdentityVerification).not.toHaveBeenCalled();
  });

  it('un GIF: «Solo se pueden subir fotos JPG, PNG o WebP.» y no llama a la API', async () => {
    signIn();
    mockProfileApi(profile());
    renderRoute('/usuarios/u1');
    const { user, dialog } = await openDialog();

    await user.upload(dialog.getByLabelText('Subir una foto'), GIF);

    expect(dialog.getByRole('alert')).toHaveTextContent(
      'Solo se pueden subir fotos JPG, PNG o WebP.',
    );
    expect(dialog.queryByRole('img', { name: 'Foto de tu documento' })).not.toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: 'Enviar' }));
    expect(requestIdentityVerification).not.toHaveBeenCalled();
  });

  it('al elegir la foto se ve la vista previa y el botón pasa a «Cambiar la foto»', async () => {
    signIn();
    mockProfileApi(profile());
    renderRoute('/usuarios/u1');
    const { user, dialog } = await openDialog();

    await user.upload(dialog.getByLabelText('Subir una foto'), PNG);

    expect(dialog.getByRole('img', { name: 'Foto de tu documento' })).toHaveAttribute(
      'src',
      'blob:documento',
    );
    expect(dialog.getByText('dni-irene.png')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Cambiar la foto' })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: 'Subir una foto' })).not.toBeInTheDocument();
  });

  it('envío correcto: «Enviando…», se cierra, aviso y «Verificación pendiente» sin otra petición', async () => {
    signIn();
    const fetchMock = mockProfileApi(profile());
    let resolveRequest: (value: PublicProfile) => void = () => {};
    vi.mocked(requestIdentityVerification).mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );
    renderRoute('/usuarios/u1');
    const { user, dialog } = await openDialog();

    await user.upload(dialog.getByLabelText('Subir una foto'), PNG);
    await user.click(dialog.getByRole('button', { name: 'Enviar' }));

    expect(dialog.getByRole('button', { name: 'Enviando…' })).toBeDisabled();
    expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(requestIdentityVerification).toHaveBeenCalledWith(PNG, 'token-de-irene');

    resolveRequest(profile({ verification: PENDING_VERIFICATION }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Hemos enviado tu petición de verificación.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(PENDING)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: VERIFY })).not.toBeInTheDocument();
    expect(profileRequests(fetchMock)).toHaveLength(1);
  });

  it('si falla la subida al bucket, lo dice en la ventana y se puede reintentar', async () => {
    signIn();
    mockProfileApi(profile());
    vi.mocked(requestIdentityVerification).mockRejectedValue(
      new ApiError(500, 'No se ha podido subir la foto. Inténtalo de nuevo.', 'document'),
    );
    renderRoute('/usuarios/u1');
    const { user, dialog } = await openDialog();

    await user.upload(dialog.getByLabelText('Subir una foto'), PNG);
    await user.click(dialog.getByRole('button', { name: 'Enviar' }));

    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'No se ha podido subir la foto. Inténtalo de nuevo.',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Enviar' })).toBeEnabled();
  });

  it('otro error de la API (503) sale tal cual en la ventana', async () => {
    signIn();
    mockProfileApi(profile());
    vi.mocked(requestIdentityVerification).mockRejectedValue(
      new ApiError(503, 'La subida de fotos no está disponible en este momento.'),
    );
    renderRoute('/usuarios/u1');
    const { user, dialog } = await openDialog();

    await user.upload(dialog.getByLabelText('Subir una foto'), PNG);
    await user.click(dialog.getByRole('button', { name: 'Enviar' }));

    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'La subida de fotos no está disponible en este momento.',
    );
  });

  it('un error que no es de la API sale como error inesperado', async () => {
    signIn();
    mockProfileApi(profile());
    vi.mocked(requestIdentityVerification).mockRejectedValue(new Error('canvas'));
    renderRoute('/usuarios/u1');
    const { user, dialog } = await openDialog();

    await user.upload(dialog.getByLabelText('Subir una foto'), PNG);
    await user.click(dialog.getByRole('button', { name: 'Enviar' }));

    expect(await dialog.findByRole('alert')).toHaveTextContent('Ha ocurrido un error inesperado.');
  });

  it('409: cierra la ventana, avisa con el mensaje de la API y recarga el perfil', async () => {
    signIn();
    const fetchMock = mockProfileApi(profile(), profile({ verification: PENDING_VERIFICATION }));
    vi.mocked(requestIdentityVerification).mockRejectedValue(
      new ApiError(409, 'Ya has pedido la verificación: la estamos revisando.'),
    );
    renderRoute('/usuarios/u1');
    const { user, dialog } = await openDialog();

    await user.upload(dialog.getByLabelText('Subir una foto'), PNG);
    await user.click(dialog.getByRole('button', { name: 'Enviar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya has pedido la verificación: la estamos revisando.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText(PENDING)).toBeInTheDocument();
    expect(profileRequests(fetchMock)).toHaveLength(2);
  });

  it('401: la sesión ya no vale y se borra', async () => {
    signIn();
    mockProfileApi(profile());
    vi.mocked(requestIdentityVerification).mockRejectedValue(
      new ApiError(401, 'Tu sesión ha caducado.'),
    );
    renderRoute('/usuarios/u1');
    const { user, dialog } = await openDialog();

    await user.upload(dialog.getByLabelText('Subir una foto'), PNG);
    await user.click(dialog.getByRole('button', { name: 'Enviar' }));

    await waitFor(() => expect(localStorage.getItem(SESSION_KEY)).toBeNull());
  });
});
