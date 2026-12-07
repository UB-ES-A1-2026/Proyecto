// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Icon, type IconName } from '../src/components/Icon';
import { renderRoute } from './renderRoute';

// US-03.07 (#533, #538): la ficha de un objeto sin fotos lleva un hueco bajo con el icono de su categoría.

function iconOf(element: Element): string {
  const icon = element.querySelector<HTMLElement>('.icon');
  expect(icon).not.toBeNull();
  return icon!.style.getPropertyValue('--icon-url');
}

// Los SVG se incrustan como data URI: se compara con el que genera <Icon> para ese nombre.
function iconUrl(name: IconName): string {
  const { container, unmount } = render(<Icon name={name} />);
  const url = container.querySelector<HTMLElement>('.icon')!.style.getPropertyValue('--icon-url');
  unmount();
  return url;
}

function mockItem(categoryName: string, photos: { id: string; url: string }[]) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    Response.json({
      id: 'o1',
      title: 'Taladro',
      description: 'Con función percutora.',
      dailyPrice: '5.00',
      deposit: '0.00',
      neighborhood: 'Gràcia',
      status: 'published',
      category: { id: 'c1', name: categoryName },
      photos,
      homeDelivery: false,
      riderDelivery: false,
      pickupPointDelivery: false,
      owner: { id: 'u2', username: 'bruno', photo: null },
      createdAt: '2026-10-30T12:00:00.000Z',
    }),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ficha de un objeto sin foto (US-03.07)', () => {
  it('sin fotos el hueco lleva el icono de la categoría y el texto', async () => {
    mockItem('Herramientas y bricolaje', []);

    renderRoute('/objetos/o1');

    const empty = (await screen.findByText('Este objeto no tiene fotos.')).closest(
      '.item-gallery-empty',
    )!;
    expect(iconOf(empty)).toBe(iconUrl('build'));
  });

  it('con una categoría desconocida usa el icono genérico de categoría', async () => {
    mockItem('Categoría inventada', []);

    renderRoute('/objetos/o1');

    const empty = (await screen.findByText('Este objeto no tiene fotos.')).closest(
      '.item-gallery-empty',
    )!;
    expect(iconOf(empty)).toBe(iconUrl('category'));
  });

  it('con fotos se ve la galería y no el hueco', async () => {
    mockItem('Herramientas y bricolaje', [{ id: 'f1', url: 'https://example.test/f1.jpg' }]);

    const { container } = renderRoute('/objetos/o1');

    await screen.findByRole('img', { name: 'Foto 1 de Taladro' });
    expect(container.querySelector('.item-gallery-empty')).toBeNull();
    expect(screen.queryByText('Este objeto no tiene fotos.')).toBeNull();
  });

  it('el hueco sin fotos es más bajo que la galería con fotos', () => {
    const css = readFileSync('src/styles/item.css', 'utf8');
    const ratio = (selector: string) => {
      const block = css.split(`${selector} {`)[1].split('}')[0];
      const [w, h] = /aspect-ratio:\s*(\d+)\s*\/\s*(\d+)/.exec(block)!.slice(1).map(Number);
      return w / h;
    };

    // Más ancho que alto a igual anchura = más bajo.
    expect(ratio('.item-gallery-empty')).toBeGreaterThan(ratio('.item-gallery-main'));
  });
});
