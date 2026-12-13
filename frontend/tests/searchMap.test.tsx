// El mapa de Leaflet de verdad (US-03.04, #659), en jsdom: pins con su nombre, clic y atribución.
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SearchMap from '../src/components/SearchMap';

const PINS = [
  { neighborhood: 'Gràcia', lat: 41.401, lng: 2.157, count: 3 },
  { neighborhood: 'Sants', lat: 41.375, lng: 2.134, count: 1 },
];

describe('SearchMap', () => {
  it('dibuja un pin por barrio con el número, el nombre en el título y la atribución de OpenStreetMap', () => {
    const { container } = render(
      <SearchMap pins={PINS} selected="Sants" onSelect={vi.fn()} onTilesError={vi.fn()} />,
    );

    const gracia = screen.getByTitle('Gràcia: 3 objetos');
    expect(gracia).toHaveTextContent('3');
    expect(screen.getByTitle('Sants: 1 objeto').querySelector('.is-selected')).not.toBeNull();
    expect(gracia.querySelector('.is-selected')).toBeNull();
    expect(container.querySelector('.leaflet-control-attribution')).toHaveTextContent(
      'OpenStreetMap',
    );
  });

  it('al pulsar un pin avisa con su barrio', () => {
    const onSelect = vi.fn();
    render(<SearchMap pins={PINS} selected={null} onSelect={onSelect} onTilesError={vi.fn()} />);

    fireEvent.click(screen.getByTitle('Gràcia: 3 objetos'));

    expect(onSelect).toHaveBeenCalledWith('Gràcia');
  });

  it('sin pins se ve Barcelona y no hay marcadores', () => {
    const { container } = render(
      <SearchMap pins={[]} selected={null} onSelect={vi.fn()} onTilesError={vi.fn()} />,
    );

    expect(container.querySelector('.leaflet-marker-icon')).toBeNull();
  });

  it('si las primeras teselas fallan avisa una sola vez', () => {
    const onTilesError = vi.fn();
    const { container } = render(
      <SearchMap pins={PINS} selected={null} onSelect={vi.fn()} onTilesError={onTilesError} />,
    );

    // En jsdom el mapa no mide nada y solo pide una tesela: se le hace fallar varias veces.
    const tile = container.querySelector('img.leaflet-tile')!;
    for (let attempt = 0; attempt < 3; attempt += 1) fireEvent.error(tile);
    expect(onTilesError).not.toHaveBeenCalled();
    for (let attempt = 0; attempt < 3; attempt += 1) fireEvent.error(tile);

    expect(onTilesError).toHaveBeenCalledTimes(1);
  });

  it('si alguna tesela ya ha cargado, los fallos sueltos no quitan el mapa', () => {
    const onTilesError = vi.fn();
    const { container } = render(
      <SearchMap pins={PINS} selected={null} onSelect={vi.fn()} onTilesError={onTilesError} />,
    );

    const tile = container.querySelector('img.leaflet-tile')!;
    fireEvent.load(tile);
    for (let attempt = 0; attempt < 6; attempt += 1) fireEvent.error(tile);

    expect(onTilesError).not.toHaveBeenCalled();
  });
});
