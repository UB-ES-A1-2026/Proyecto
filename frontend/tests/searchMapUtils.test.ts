// Utilidades del mapa de la búsqueda (US-03.04, #659). Generado con asistencia de IA (Claude) –
// pendiente de revisar por Kai.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchMap } from '../src/services/searchService';
import {
  countObjects,
  pinLabel,
  readView,
  unmappedMessage,
  writeView,
} from '../src/utils/searchMap';

afterEach(() => vi.restoreAllMocks());

describe('utilidades del mapa', () => {
  it('lee la vista de la URL: solo «mapa» es el mapa', () => {
    expect(readView(new URLSearchParams('vista=mapa'))).toBe('map');
    expect(readView(new URLSearchParams('vista=otra'))).toBe('list');
    expect(readView(new URLSearchParams(''))).toBe('list');
  });

  it('al pasar al mapa conserva los filtros y quita la página; al volver quita la vista', () => {
    const map = writeView(new URLSearchParams('q=bici&maxPrice=10&page=3'), 'map');
    expect(map.toString()).toBe('q=bici&maxPrice=10&vista=mapa');
    expect(writeView(map, 'list').toString()).toBe('q=bici&maxPrice=10');
  });

  it('textos en singular y plural', () => {
    expect(countObjects(1)).toBe('1 objeto');
    expect(countObjects(3)).toBe('3 objetos');
    expect(pinLabel({ neighborhood: 'Sants', lat: 0, lng: 0, count: 2 })).toBe('Sants: 2 objetos');
    expect(unmappedMessage(1)).toBe(
      '1 objeto no sale en el mapa porque su barrio no está en la lista.',
    );
    expect(unmappedMessage(4)).toBe(
      '4 objetos no salen en el mapa porque su barrio no está en la lista.',
    );
  });
});

describe('searchMap', () => {
  it('pide GET /api/objetos/mapa con los filtros, sin página ni vacíos', async () => {
    const data = { pins: [], total: 0, unmapped: 0 };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(data));

    await expect(
      searchMap({ q: 'bici', categoryId: ' ', maxPrice: '10', neighborhood: 'Gràcia' }),
    ).resolves.toEqual(data);

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/api/objetos/mapa?q=bici&maxPrice=10&neighborhood=Gr%C3%A0cia',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('sin filtros, sin interrogante', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ pins: [], total: 0, unmapped: 0 }));

    await searchMap({});

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/api/objetos/mapa',
      expect.anything(),
    );
  });
});
