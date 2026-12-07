// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { readFileSync } from 'node:fs';
import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Icon, type IconName } from '../src/components/Icon';
import { ItemPhotoPlaceholder } from '../src/components/ItemPhotoPlaceholder';
import { renderRoute } from './renderRoute';

// US-03.07 (#533, #538): un objeto sin foto se ve igual en toda la app.

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};
const ADMIN = { ...SESSION, user: { ...SESSION.user, role: 'admin' } };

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

const TOOLS = 'Herramientas y bricolaje';

function mockApi(handler: (url: string) => unknown) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
    Response.json(handler(String(input))),
  );
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('ItemPhotoPlaceholder', () => {
  it('enseña el icono de la categoría y se anuncia como «Sin foto»', () => {
    render(<ItemPhotoPlaceholder categoryName={TOOLS} />);

    const placeholder = screen.getByRole('img', { name: 'Sin foto' });
    expect(iconOf(placeholder)).toBe(iconUrl('build'));
  });

  it('con una categoría desconocida usa el icono genérico de categoría', () => {
    render(<ItemPhotoPlaceholder categoryName="Categoría inventada" />);

    expect(iconOf(screen.getByRole('img', { name: 'Sin foto' }))).toBe(iconUrl('category'));
  });

  it('sin categoría usa el icono genérico de imagen', () => {
    render(<ItemPhotoPlaceholder />);

    expect(iconOf(screen.getByRole('img', { name: 'Sin foto' }))).toBe(iconUrl('image'));
  });

  it('con texto lo enseña bajo el icono, legible para el lector de pantalla', () => {
    render(
      <ItemPhotoPlaceholder categoryName={TOOLS}>
        <p>Este objeto no tiene fotos.</p>
      </ItemPhotoPlaceholder>,
    );

    expect(screen.getByText('Este objeto no tiene fotos.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('objeto sin foto en cada pantalla (US-03.07)', () => {
  it('portada: la tarjeta sin foto lleva el icono de su categoría', async () => {
    mockApi((url) =>
      url.includes('/categorias')
        ? [{ id: 'c1', name: TOOLS }]
        : {
            items: [
              {
                id: 'o1',
                title: 'Taladro',
                dailyPrice: '5.00',
                neighborhood: 'Gràcia',
                category: { id: 'c1', name: TOOLS },
                photo: null,
              },
            ],
            page: 1,
            pageSize: 20,
            total: 1,
          },
    );

    renderRoute('/buscar?q=a');

    const card = (await screen.findByRole('link', { name: 'Taladro' })).closest('li')!;
    expect(card.querySelector('.item-photo-placeholder')).not.toBeNull();
    expect(iconOf(within(card).getByRole('img', { name: 'Sin foto' }))).toBe(iconUrl('build'));
  });

  it('perfil público: la tarjeta sin foto usa el mismo marcador', async () => {
    mockApi(() => ({
      id: 'u1',
      username: 'ana',
      bio: null,
      photo: null,
      memberSince: '2026-10-18T10:00:00.000Z',
      rating: { average: null, count: 0 },
      items: [
        {
          id: 'o1',
          title: 'Taladro',
          dailyPrice: '6.00',
          neighborhood: 'Gràcia',
          category: { id: 'c1', name: TOOLS },
          photo: null,
        },
      ],
      isOwnProfile: false,
    }));

    renderRoute('/usuarios/u1');

    const card = (await screen.findByRole('link', { name: 'Taladro' })).closest('li')!;
    expect(card.querySelector('.item-photo-placeholder')).not.toBeNull();
    expect(iconOf(card)).toBe(iconUrl('build'));
    // La categoría solo sirve para el icono: el texto de la tarjeta no cambia.
    expect(within(card).queryByText(/Gràcia · /)).toBeNull();
    expect(within(card).getByText('Gràcia')).toBeInTheDocument();
  });

  it('«Mis objetos»: la fila sin foto usa el mismo marcador y la que tiene foto, no', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));
    mockApi(() => [
      {
        id: 'o1',
        title: 'Taladro',
        dailyPrice: '5',
        neighborhood: 'Gràcia',
        category: { id: 'c1', name: TOOLS },
        status: 'published',
      },
      {
        id: 'o2',
        title: 'Escalera',
        dailyPrice: '3',
        neighborhood: 'Sants',
        status: 'published',
        photo: 'https://example.test/escalera.webp',
      },
    ]);

    renderRoute('/mis-objetos');

    const rows = await screen.findAllByRole('listitem');
    const placeholder = rows[0].querySelector('.item-photo .item-photo-placeholder')!;
    expect(placeholder).not.toBeNull();
    expect(iconOf(placeholder)).toBe(iconUrl('build'));
    expect(rows[1].querySelector('.item-photo-placeholder')).toBeNull();
    expect(rows[1].querySelector('.item-photo img')).toHaveAttribute(
      'src',
      'https://example.test/escalera.webp',
    );
  });

  it('panel de admin: la miniatura sin foto lleva el icono de su categoría', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(ADMIN));
    mockApi((url) =>
      url.includes('/admin/riders')
        ? []
        : url.includes('/categorias')
          ? [{ id: 'c1', name: TOOLS }]
          : {
              items: [
                {
                  id: 'o1',
                  title: 'Taladro',
                  dailyPrice: '5.00',
                  neighborhood: 'Gràcia',
                  category: { id: 'c1', name: TOOLS },
                  photo: null,
                },
              ],
              page: 1,
              pageSize: 20,
              total: 1,
            },
    );

    renderRoute('/admin/objetos');

    const title = await screen.findByText('Taladro', { selector: '.admin-cell-title' });
    const thumb = title.parentElement!.querySelector('.admin-row-thumb')!;
    expect(thumb.querySelector('.item-photo-placeholder')).not.toBeNull();
    expect(iconOf(thumb)).toBe(iconUrl('build'));
  });

  it('ficha: sin fotos el hueco lleva el icono de la categoría y el texto, y es más bajo', async () => {
    mockApi(() => ({
      id: 'o1',
      title: 'Taladro',
      description: 'Con función percutora.',
      dailyPrice: '5.00',
      deposit: '0.00',
      neighborhood: 'Gràcia',
      status: 'published',
      category: { id: 'c1', name: TOOLS },
      photos: [],
      homeDelivery: false,
      riderDelivery: false,
      pickupPointDelivery: false,
      owner: { id: 'u2', username: 'bruno', photo: null },
      createdAt: '2026-10-30T12:00:00.000Z',
    }));

    renderRoute('/objetos/o1');

    const text = await screen.findByText('Este objeto no tiene fotos.');
    const empty = text.closest('.item-gallery-empty')!;
    expect(empty.classList.contains('item-photo-placeholder')).toBe(true);
    expect(iconOf(empty)).toBe(iconUrl('build'));
  });

  it('ficha: con fotos no sale el marcador', async () => {
    mockApi(() => ({
      id: 'o1',
      title: 'Taladro',
      description: 'Con función percutora.',
      dailyPrice: '5.00',
      deposit: '0.00',
      neighborhood: 'Gràcia',
      status: 'published',
      category: { id: 'c1', name: TOOLS },
      photos: [{ id: 'f1', url: 'https://example.test/f1.jpg' }],
      homeDelivery: false,
      riderDelivery: false,
      pickupPointDelivery: false,
      owner: { id: 'u2', username: 'bruno', photo: null },
      createdAt: '2026-10-30T12:00:00.000Z',
    }));

    const { container } = renderRoute('/objetos/o1');

    await screen.findByRole('img', { name: 'Foto 1 de Taladro' });
    expect(container.querySelector('.item-photo-placeholder')).toBeNull();
    expect(screen.queryByText('Este objeto no tiene fotos.')).toBeNull();
  });
});

describe('estilos del marcador (US-03.07)', () => {
  const styles = (name: string) => readFileSync(`src/styles/${name}.css`, 'utf8');

  it('el hueco de la ficha sin fotos es más bajo que la galería con fotos', () => {
    const ratio = (css: string, selector: string) => {
      const block = css.split(`${selector} {`)[1].split('}')[0];
      const [w, h] = /aspect-ratio:\s*(\d+)\s*\/\s*(\d+)/.exec(block)!.slice(1).map(Number);
      return w / h;
    };
    const item = styles('item');

    // Más ancho que alto a igual anchura = más bajo.
    expect(ratio(item, '.item-gallery-empty')).toBeGreaterThan(ratio(item, '.item-gallery-main'));
  });
});
