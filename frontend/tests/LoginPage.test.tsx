import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';

const EMAIL_ERROR = 'El campo "correo electrónico" no es correcto, revísalo.';
const PASSWORD_ERROR = 'El campo "contraseña" no es correcto, revísalo.';

function renderLogin() {
  const user = userEvent.setup();
  renderRoute('/login');
  return {
    user,
    email: screen.getByLabelText('Correo electrónico'),
    password: screen.getByLabelText('Contraseña'),
    submit: screen.getByRole('button', { name: 'Iniciar sesión' }),
  };
}

describe('formulario de inicio de sesión (US-01.2)', () => {
  it('muestra los campos de correo electrónico y contraseña', () => {
    const { email, password, submit } = renderLogin();

    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(email).toHaveAttribute('type', 'email');
    expect(password).toHaveAttribute('type', 'password');
    expect(submit).toBeInTheDocument();
  });

  it('marca el correo si está vacío', async () => {
    const { user, email, password, submit } = renderLogin();

    await user.type(password, 'Rentit2026');
    await user.click(submit);

    expect(screen.getByText(EMAIL_ERROR)).toBeInTheDocument();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveFocus();
  });

  it('marca el correo si no tiene un formato válido', async () => {
    const { user, email, password, submit } = renderLogin();

    await user.type(email, 'ana-sin-arroba');
    await user.type(password, 'Rentit2026');
    await user.click(submit);

    expect(screen.getByText(EMAIL_ERROR)).toBeInTheDocument();
    expect(email).toHaveAttribute('aria-invalid', 'true');
  });

  it('marca la contraseña si está vacía', async () => {
    const { user, email, password, submit } = renderLogin();

    await user.type(email, 'ana@rentit.test');
    await user.click(submit);

    expect(screen.getByText(PASSWORD_ERROR)).toBeInTheDocument();
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(email).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('no muestra errores si los dos campos son válidos', async () => {
    const { user, email, password, submit } = renderLogin();

    await user.type(email, '  ana@rentit.test ');
    await user.type(password, 'Rentit2026');
    await user.click(submit);

    expect(screen.queryByText(EMAIL_ERROR)).not.toBeInTheDocument();
    expect(screen.queryByText(PASSWORD_ERROR)).not.toBeInTheDocument();
  });

  it('borra el error de un campo cuando el usuario lo corrige', async () => {
    const { user, email, password, submit } = renderLogin();

    await user.type(password, 'Rentit2026');
    await user.click(submit);
    expect(screen.getByText(EMAIL_ERROR)).toBeInTheDocument();

    await user.type(email, 'ana@rentit.test');

    expect(screen.queryByText(EMAIL_ERROR)).not.toBeInTheDocument();
    expect(email).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('permite mostrar y ocultar la contraseña', async () => {
    const { user, password } = renderLogin();

    await user.type(password, 'Rentit2026');
    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(password).toHaveValue('Rentit2026');

    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
    expect(password).toHaveAttribute('type', 'password');
  });

  it('enlaza con el registro, y el registro con el login', async () => {
    const { user } = renderLogin();

    await user.click(screen.getByRole('link', { name: 'Regístrate' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Crear cuenta' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Inicia sesión' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeInTheDocument();
  });
});

// Bug #750: con la sesión abierta, /login y /registro llevan al inicio.
describe('con la sesión ya iniciada (#750)', () => {
  const SESSION = {
    token: 'token-de-prueba',
    expiresAt: '2099-01-01T00:00:00.000Z',
    user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
  };

  beforeEach(() => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json([]));
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it.each(['/login', '/registro'])(
    '%s lleva al inicio en vez de enseñar el formulario',
    async (path) => {
      const { router } = renderRoute(path);

      await waitFor(() => expect(router.state.location.pathname).toBe('/'));
      expect(screen.queryByRole('heading', { name: 'Iniciar sesión' })).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Crear cuenta' })).not.toBeInTheDocument();
    },
  );

  // «Cerrar sesión» navega al login antes de borrar la sesión: en ese instante no hay que redirigir.
  it('si llega desde «Cerrar sesión» (aún con sesión), enseña el formulario', async () => {
    const { router } = renderRoute({ pathname: '/login', state: { loggedOut: true } });

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });
});
