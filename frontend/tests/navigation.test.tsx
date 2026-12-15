import { screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';
import { withIdleStream } from './trackingFixtures';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

function mainNav() {
  return within(screen.getByRole('navigation', { name: 'Principal' }));
}

afterEach(() => localStorage.clear());

describe('layout y navegación (#21)', () => {
  it('sin sesión la cabecera enlaza a iniciar sesión y a crear cuenta', () => {
    renderRoute('/');

    expect(mainNav().getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      '/login',
    );
    expect(mainNav().getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute(
      'href',
      '/registro',
    );
    expect(mainNav().queryByRole('link', { name: 'Mi perfil' })).not.toBeInTheDocument();
    expect(mainNav().queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument();
  });

  it('con sesión la cabecera enlaza al perfil público propio y no muestra «Cerrar sesión», que está en él', () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));

    renderRoute('/');

    expect(mainNav().getByRole('link', { name: 'Mi perfil' })).toHaveAttribute(
      'href',
      '/usuarios/u1',
    );
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument();
    expect(mainNav().queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument();
    expect(mainNav().queryByRole('link', { name: 'Crear cuenta' })).not.toBeInTheDocument();
  });

  it('el enlace «Mis solicitudes» solo aparece con sesión', () => {
    const { unmount } = renderRoute('/');
    expect(mainNav().queryByRole('link', { name: 'Mis solicitudes' })).not.toBeInTheDocument();
    unmount();

    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    renderRoute('/');

    expect(mainNav().getByRole('link', { name: 'Mis solicitudes' })).toHaveAttribute(
      'href',
      '/mis-solicitudes',
    );
  });

  it('navega a mis solicitudes con sesión', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      withIdleStream(() => Response.json({ sent: [], received: [] })),
    );
    const { router } = renderRoute('/');

    await userEvent.setup().click(mainNav().getByRole('link', { name: 'Mis solicitudes' }));

    expect(router.state.location.pathname).toBe('/mis-solicitudes');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mis solicitudes' }),
    ).toBeInTheDocument();
  });

  it('navega entre login y registro desde la cabecera', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/');

    await user.click(mainNav().getByRole('link', { name: 'Crear cuenta' }));
    expect(router.state.location.pathname).toBe('/registro');
    expect(screen.getByRole('heading', { level: 1, name: 'Crear cuenta' })).toBeInTheDocument();

    await user.click(mainNav().getByRole('link', { name: 'Iniciar sesión' }));
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeInTheDocument();
  });

  it('navega al perfil con sesión', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    // El perfil pide /usuarios/:id (US-01.4); aquí solo interesa la navegación.
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}));
    const { router } = renderRoute('/');

    await userEvent.setup().click(mainNav().getByRole('link', { name: 'Mi perfil' }));

    expect(router.state.location.pathname).toBe('/usuarios/u1');
    expect(screen.getByText('Cargando el perfil…')).toBeInTheDocument();
  });

  it('marca el enlace de la página actual', () => {
    renderRoute('/registro');

    expect(mainNav().getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(mainNav().getByRole('link', { name: 'Iniciar sesión' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('el logo vuelve a la home', () => {
    renderRoute('/registro');

    expect(screen.getByRole('link', { name: 'Rentit' })).toHaveAttribute('href', '/');
  });

  it('sin sesión no muestra el enlace para publicar un objeto', () => {
    renderRoute('/');

    expect(mainNav().queryByRole('link', { name: 'Publicar objeto' })).not.toBeInTheDocument();
  });

  it('con sesión muestra las secciones sin «Publicar objeto», que está en «Mis objetos»', () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    renderRoute('/');

    const links = mainNav()
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(links).toEqual([
      'Inicio',
      'Mis objetos',
      'Mis solicitudes',
      'Mensajes',
      'Mis favoritos',
      'Mi perfil',
    ]);
    expect(mainNav().getByRole('link', { name: 'Mis favoritos' })).toHaveAttribute(
      'href',
      '/favoritos',
    );
  });

  it('solo el admin ve «Panel», antes de «Mi perfil»', () => {
    localStorage.setItem(
      'rentit.session',
      JSON.stringify({ ...SESSION, user: { ...SESSION.user, role: 'admin' } }),
    );
    renderRoute('/');

    const links = mainNav()
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(links).toEqual([
      'Inicio',
      'Mis objetos',
      'Mis solicitudes',
      'Mensajes',
      'Mis favoritos',
      'Panel',
      'Mi perfil',
    ]);
    expect(mainNav().getByRole('link', { name: 'Panel' })).toHaveAttribute('href', '/admin');
  });

  // Bug #751: avatar siempre redondo y barra móvil del admin con etiquetas de una línea.
  it('las pestañas con nombre largo llevan su nombre completo y uno corto para el móvil', () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    renderRoute('/');

    for (const [name, short] of [
      ['Mis objetos', 'Objetos'],
      ['Mis solicitudes', 'Solicitudes'],
      ['Mis favoritos', 'Favoritos'],
    ]) {
      const link = mainNav().getByRole('link', { name });
      expect(link).toHaveAttribute('aria-label', name);
      expect(link.querySelector('.nav-text')).toHaveAttribute('data-short', short);
    }
  });

  it('el admin esconde «Mis favoritos» en la barra del móvil; quien no es admin, no', () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    const { unmount } = renderRoute('/');
    expect(mainNav().getByRole('link', { name: 'Mis favoritos' })).not.toHaveClass(
      'nav-admin-hidden',
    );
    unmount();

    localStorage.setItem(
      'rentit.session',
      JSON.stringify({ ...SESSION, user: { ...SESSION.user, role: 'admin' } }),
    );
    renderRoute('/');
    expect(mainNav().getByRole('link', { name: 'Mis favoritos' })).toHaveClass('nav-admin-hidden');
  });

  it('el CSS no deja que el avatar se aplaste y esconde los iconos de los enlaces hasta 900 px', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    const profile = css.slice(css.indexOf('.app-nav .nav-profile {'));
    expect(profile.slice(0, profile.indexOf('}'))).toMatch(/flex: none;/);
    expect(css).toMatch(
      /max-width: 900px\) \{\s*\.app-nav \.nav-link:not\(\.nav-profile\) \.nav-icon \{\s*display: none;/,
    );
    expect(css).toMatch(/\.app-nav \.nav-admin-hidden \{\s*display: none;/);
  });
});
