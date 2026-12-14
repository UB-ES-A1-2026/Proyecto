// Mejora #755: títulos por página, «Saltar al contenido» y foco al cambiar de ruta. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDocumentTitle } from '../src/hooks/useDocumentTitle';
import { renderRoute } from './renderRoute';

function Probe({ title }: { title?: string }) {
  useDocumentTitle(title);
  return null;
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('useDocumentTitle (#755)', () => {
  it('pone «<página> · Rentit» y cambia con la página', () => {
    const { rerender } = render(<Probe title="Ayuda" />);
    expect(document.title).toBe('Ayuda · Rentit');

    rerender(<Probe title="Mis solicitudes" />);
    expect(document.title).toBe('Mis solicitudes · Rentit');
  });

  it('sin título (cargando) deja solo «Rentit»', () => {
    render(<Probe />);
    expect(document.title).toBe('Rentit');
  });
});

describe('título de cada página (#755)', () => {
  it.each([
    ['/', 'Inicio · Rentit'],
    ['/login', 'Iniciar sesión · Rentit'],
    ['/registro', 'Crear cuenta · Rentit'],
    ['/ayuda', 'Ayuda · Rentit'],
    ['/hazte-rider', 'Hazte rider · Rentit'],
    ['/esto-no-existe', 'Página no encontrada · Rentit'],
  ])('%s -> %s', (path, title) => {
    renderRoute(path);
    expect(document.title).toBe(title);
  });

  it('al navegar a otra página cambia el título de la pestaña', async () => {
    renderRoute('/ayuda');
    expect(document.title).toBe('Ayuda · Rentit');

    await userEvent.setup().click(
      within(screen.getByRole('navigation', { name: 'Principal' })).getByRole('link', {
        name: 'Iniciar sesión',
      }),
    );

    expect(document.title).toBe('Iniciar sesión · Rentit');
  });
});

describe('«Saltar al contenido» y foco (#755)', () => {
  it('es el primer elemento enfocable y apunta al contenido principal', async () => {
    renderRoute('/ayuda');
    const skip = screen.getByRole('link', { name: 'Saltar al contenido' });
    const main = screen.getByRole('main');

    expect(skip).toHaveAttribute('href', '#main');
    expect(main).toHaveAttribute('id', 'main');
    expect(main).toHaveAttribute('tabindex', '-1');

    await userEvent.setup().tab();
    expect(skip).toHaveFocus();
  });

  it('al activarlo, el foco pasa al contenido', async () => {
    renderRoute('/ayuda');
    const user = userEvent.setup();

    await user.tab();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('al cambiar de ruta, el foco queda en el contenido', async () => {
    renderRoute('/ayuda');
    const main = screen.getByRole('main');
    expect(main).not.toHaveFocus();

    await userEvent.setup().click(
      within(screen.getByRole('navigation', { name: 'Principal' })).getByRole('link', {
        name: 'Iniciar sesión',
      }),
    );

    expect(main).toHaveFocus();
  });

  it('al cargar la primera página no roba el foco', () => {
    renderRoute('/ayuda');
    expect(screen.getByRole('main')).not.toHaveFocus();
  });
});
