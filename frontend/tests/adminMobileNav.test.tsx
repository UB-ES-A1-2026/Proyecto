// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';

const ADMIN = {
  token: 'token-de-admin',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'a1', username: 'admin', email: 'admin@rentit.test', role: 'admin' },
};

const PENDING = {
  id: 'r1',
  status: 'pending',
  createdAt: '2026-11-10T09:00:00.000Z',
  phone: '600123123',
  zone: 'Gràcia',
  vehicle: 'bike',
  days: ['monday'],
  slots: ['morning'],
  termsAcceptedAt: '2026-11-10T09:00:00.000Z',
  user: { id: 'u1', username: 'jordi', email: 'jordi@rentit.test' },
  reviewedAt: null,
  reviewedBy: null,
  rejectionReason: null,
  deliveriesCount: 0,
};

function mockApi() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/admin/riders')) return Response.json([PENDING]);
    if (url.includes('/objetos')) {
      return Response.json({ items: [], page: 1, pageSize: 20, total: 0 });
    }
    return Response.json([]);
  });
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('menú del panel de admin en el móvil (US-11.05)', () => {
  it('muestra todas las secciones, con el contador de pendientes, y marca solo la actual', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(ADMIN));
    mockApi();

    renderRoute('/admin/solicitudes');

    const menu = within(screen.getByRole('navigation', { name: 'Administración' }));
    // El contador de pendientes llega con la lista de solicitudes.
    expect(
      await menu.findByRole('link', { name: /Solicitudes\s*1\s*pendientes/ }),
    ).toBeInTheDocument();
    const links = menu.getAllByRole('link');
    const labels = links.map((link) => link.querySelector('.admin-nav-label')?.textContent);
    // Sin lista exacta: otras historias del panel (Usuarios, Incidencias) añaden secciones.
    expect(labels).toEqual(
      expect.arrayContaining([
        'Resumen',
        'Objetos',
        'Riders activos',
        'Solicitudes',
        'Verificaciones',
      ]),
    );

    const current = links.filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName(/Solicitudes/);
  });

  it('al pulsar otra sección, esa pasa a ser la actual', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(ADMIN));
    mockApi();
    const user = userEvent.setup();

    renderRoute('/admin');

    const menu = within(screen.getByRole('navigation', { name: 'Administración' }));
    expect(menu.getByRole('link', { name: 'Resumen' })).toHaveAttribute('aria-current', 'page');

    await user.click(menu.getByRole('link', { name: 'Riders activos' }));

    expect(menu.getByRole('link', { name: 'Riders activos' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(menu.getByRole('link', { name: 'Resumen' })).not.toHaveAttribute('aria-current');
  });
});

describe('estilos del menú del panel de admin', () => {
  // Vitest no procesa el CSS: se lee tal cual y se comprueba el bloque del móvil.
  const css = readFileSync('src/styles/admin.css', 'utf8');
  const mobile = css.match(/@media \(max-width: 760px\) \{\s*\.admin-sidebar \{[\s\S]*?\n\}\n/);

  it('a 760 px o menos, las secciones van en rejilla y no se desplazan en horizontal', () => {
    expect(mobile).not.toBeNull();
    const block = mobile?.[0] ?? '';
    expect(block).toMatch(/\.admin-nav \{[^}]*display: grid;/);
    expect(block).toMatch(/grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    expect(block).toMatch(/overflow-x: visible/);
  });

  it('en el ordenador el menú sigue siendo una columna', () => {
    const desktop = css.slice(css.indexOf('.admin-nav {'), css.indexOf('.admin-nav-link,'));
    expect(desktop).toContain('flex-direction: column');
  });
});
