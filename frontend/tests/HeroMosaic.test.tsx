// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HeroMosaic } from '../src/components/HeroMosaic';

describe('mosaico de la portada (US-03.06, #532)', () => {
  it('es decorativo: contenedor aria-hidden y seis fotos con alt vacío y srcset por anchura', () => {
    const { container } = render(<HeroMosaic />);
    const art = container.querySelector('.home-hero-art');
    const images = container.querySelectorAll('img');

    expect(art).toHaveAttribute('aria-hidden', 'true');
    expect(images).toHaveLength(6);
    images.forEach((image) => {
      expect(image).toHaveAttribute('alt', '');
      expect(image.getAttribute('srcset')).toMatch(/ 480w, .+ 960w$/);
      expect(image).toHaveAttribute('sizes', '(max-width: 900px) 30vw, 160px');
      expect(image).toHaveAttribute('width', '480');
      expect(image).toHaveAttribute('height', '480');
    });
    expect(container.querySelectorAll('.home-hero-chip')).toHaveLength(6);
  });

  it('marca tres fotos para la tira del móvil', () => {
    const { container } = render(<HeroMosaic />);
    expect(container.querySelectorAll('.home-hero-tile-strip')).toHaveLength(3);
  });

  it('si una foto falla, se oculta y queda el cuadro con su icono', () => {
    const { container } = render(<HeroMosaic />);
    const first = container.querySelector('img')!;

    fireEvent.error(first);

    expect(container.querySelectorAll('img')).toHaveLength(5);
    const fallback = container.querySelector('.home-hero-tile.is-fallback');
    expect(fallback).not.toBeNull();
    expect(fallback!.querySelector('.home-hero-chip')).toBeNull();
    expect(fallback!.querySelector('svg, span, img, i')).not.toBeNull();
  });

  it('lo que se descarga (la de 480 px de cada foto) pesa menos de 200 KB en total', () => {
    // Con `sizes`, el navegador elige la de 480 px aunque la pantalla sea de alta densidad:
    // un cuadro mide unos 155 px en el ordenador y unos 90 px en el móvil.
    const dir = join(import.meta.dirname, '../src/assets/hero');
    const files = readdirSync(dir).filter((name) => /^hero-\d\.webp$/.test(name));
    const total = files.reduce((sum, name) => sum + statSync(join(dir, name)).size, 0);

    expect(files).toHaveLength(6);
    expect(total).toBeLessThan(200 * 1024);
  });
});
