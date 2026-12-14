// Mejora #757: una foto que no carga en la ficha no deja la imagen rota. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Icon, type IconName } from '../src/components/Icon';
import { renderRoute } from './renderRoute';

const PHOTOS = [
  { id: 'f1', url: 'https://example.test/f1.jpg' },
  { id: 'f2', url: 'https://example.test/f2.jpg' },
];

// Los SVG se incrustan como data URI: se compara con el que genera <Icon> para ese nombre.
function iconUrl(name: IconName): string {
  const { container, unmount } = render(<Icon name={name} />);
  const url = container.querySelector<HTMLElement>('.icon')!.style.getPropertyValue('--icon-url');
  unmount();
  return url;
}

function mockItem(photos: { id: string; url: string }[]) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    Response.json({
      id: 'o1',
      title: 'Taladro',
      description: 'Con función percutora.',
      dailyPrice: '5.00',
      deposit: '0.00',
      neighborhood: 'Gràcia',
      status: 'published',
      category: { id: 'c1', name: 'Herramientas y bricolaje' },
      photos,
      homeDelivery: false,
      riderDelivery: false,
      pickupPointDelivery: false,
      owner: { id: 'u2', username: 'bruno', photo: null },
      createdAt: '2026-10-30T12:00:00.000Z',
    }),
  );
}

async function renderItem(photos = PHOTOS) {
  mockItem(photos);
  const view = renderRoute('/objetos/o1');
  await screen.findByRole('img', { name: 'Foto 1 de Taladro' });
  return view;
}

afterEach(() => vi.restoreAllMocks());

describe('foto que no carga en la ficha (#757)', () => {
  it('con la foto rota enseña el hueco de «sin foto» y no la imagen rota', async () => {
    const { container } = await renderItem([PHOTOS[0]]);

    fireEvent.error(screen.getByRole('img', { name: 'Foto 1 de Taladro' }));

    const empty = container.querySelector('.item-gallery-empty')!;
    expect(empty).toBeInTheDocument();
    expect(within(empty as HTMLElement).getByText('No se ha podido cargar la foto.')).toBeVisible();
    expect(empty.querySelector<HTMLElement>('.icon')!.style.getPropertyValue('--icon-url')).toBe(
      iconUrl('build'),
    );
    expect(screen.queryByRole('img', { name: 'Foto 1 de Taladro' })).not.toBeInTheDocument();
    expect(container.querySelector('.item-gallery-photo')).toBeNull();
  });

  it('el hueco ocupa el mismo sitio que la galería, sin saltos de maquetación', async () => {
    const { container } = await renderItem([PHOTOS[0]]);

    fireEvent.error(screen.getByRole('img', { name: 'Foto 1 de Taladro' }));

    // El hueco va dentro de la caja 3 / 2 de la galería: no cambia su altura.
    expect(container.querySelector('.item-gallery-main .item-gallery-empty')).not.toBeNull();
  });

  it('una miniatura rota también enseña el hueco, y se puede seguir eligiendo', async () => {
    const user = userEvent.setup();
    const { container } = await renderItem();
    const thumbs = container.querySelectorAll('.item-gallery-thumb');
    expect(thumbs).toHaveLength(2);

    fireEvent.error(thumbs[1].querySelector('img')!);

    expect(thumbs[1].querySelector('img')).toBeNull();
    expect(thumbs[1].querySelector('.item-gallery-thumb-empty')).not.toBeNull();
    // La otra miniatura sigue con su foto.
    expect(thumbs[0].querySelector('img')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Ver foto 2' }));
    // La foto grande de la 2 no existe (se quitó al fallar): sale el hueco y no una imagen rota.
    expect(container.querySelector('.item-gallery-main .item-gallery-empty')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Ver foto 1' }));
    expect(screen.getByRole('img', { name: 'Foto 1 de Taladro' })).toBeInTheDocument();
    expect(container.querySelector('.item-gallery-main .item-gallery-empty')).toBeNull();
  });

  it('si falla la grande de la foto activa y hay otras, se puede pasar a otra', async () => {
    const user = userEvent.setup();
    const { container } = await renderItem();

    fireEvent.error(screen.getByRole('img', { name: 'Foto 1 de Taladro' }));
    expect(container.querySelector('.item-gallery-main .item-gallery-empty')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Ver foto 2' }));

    expect(screen.getByRole('img', { name: 'Foto 2 de Taladro' })).toBeInTheDocument();
    expect(container.querySelector('.item-gallery-main .item-gallery-empty')).toBeNull();
  });

  it('las fotos llevan width y height para que la maquetación no salte al cargar', async () => {
    const { container } = await renderItem();

    for (const img of container.querySelectorAll('.item-gallery-photo, .item-gallery-thumb img')) {
      expect(img).toHaveAttribute('width');
      expect(img).toHaveAttribute('height');
    }
    expect(container.querySelectorAll('.item-gallery-photo, .item-gallery-thumb img')).toHaveLength(
      4,
    );
  });
});
