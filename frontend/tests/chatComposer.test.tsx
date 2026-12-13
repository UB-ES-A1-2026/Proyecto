// Mejora #716: el campo de mensaje crece sin barra de scroll hasta unas 6 líneas y solo entonces la
// enseña. Generado con asistencia de IA – revisado por Max, 13/12/2026
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatComposer } from '../src/components/ChatComposer';

// jsdom no calcula alturas: se simula lo que mide el navegador. El tope (6 líneas) lo pone el CSS,
// aquí 200 px; el borde son los 2 px que separan offsetHeight de clientHeight.
function mockLayout(contentHeight: () => number) {
  vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(contentHeight);
  vi.spyOn(HTMLTextAreaElement.prototype, 'offsetHeight', 'get').mockReturnValue(42);
  vi.spyOn(HTMLTextAreaElement.prototype, 'clientHeight', 'get').mockReturnValue(40);
}

function Composer() {
  const [value, setValue] = useState('');
  return <ChatComposer value={value} onChange={setValue} onSubmit={() => undefined} error={null} />;
}

function renderComposer() {
  render(<Composer />);
  const input = screen.getByRole('textbox', { name: 'Mensaje' });
  input.style.maxHeight = '200px';
  return input;
}

afterEach(() => vi.restoreAllMocks());

describe('Campo de mensaje (mejora #716)', () => {
  it('con poco texto mide lo que el texto más el borde y no enseña la barra de scroll', () => {
    mockLayout(() => 40);
    const input = renderComposer();

    fireEvent.change(input, { target: { value: 'Hola' } });

    // Con el borde incluido el texto cabe entero: antes faltaban 2 px y salía la barra.
    expect(input.style.height).toBe('42px');
    expect(input.style.overflowY).toBe('hidden');
  });

  it('crece con cada línea sin barra de scroll mientras quepa en el tope', () => {
    let height = 40;
    mockLayout(() => height);
    const input = renderComposer();

    height = 158;
    fireEvent.change(input, { target: { value: 'Una\nDos\nTres\nCuatro\nCinco' } });

    expect(input.style.height).toBe('160px');
    expect(input.style.overflowY).toBe('hidden');
  });

  it('pasado el tope de unas 6 líneas enseña la barra de scroll', () => {
    let height = 40;
    mockLayout(() => height);
    const input = renderComposer();

    height = 320;
    fireEvent.change(input, {
      target: { value: 'Una\nDos\nTres\nCuatro\nCinco\nSeis\nSiete\nOcho' },
    });

    expect(input.style.overflowY).toBe('auto');

    // Al borrar texto vuelve a caber y la barra desaparece.
    height = 40;
    fireEvent.change(input, { target: { value: 'Una' } });
    expect(input.style.overflowY).toBe('hidden');
  });
});
