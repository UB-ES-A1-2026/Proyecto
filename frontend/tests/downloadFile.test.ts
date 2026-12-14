// Tarea #762 (US-07.03). Generado con asistencia de IA – revisado por Max, 14/12/2026
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob } from '../src/utils/downloadFile';

afterEach(() => vi.restoreAllMocks());

describe('downloadBlob', () => {
  it('hace clic en un enlace con `download` y libera la URL', () => {
    const create = vi.fn(() => 'blob:rentit/1');
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    const clicked: { href: string; download: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ href: this.href, download: this.download });
    });
    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });

    downloadBlob(blob, 'recibo-rentit-P1.pdf');

    expect(create).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([{ href: 'blob:rentit/1', download: 'recibo-rentit-P1.pdf' }]);
    expect(revoke).toHaveBeenCalledWith('blob:rentit/1');
    expect(document.querySelector('a[download]')).toBeNull();
  });
});
