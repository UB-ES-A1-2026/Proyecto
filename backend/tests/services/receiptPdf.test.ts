// Tarea #761: generador del PDF del recibo (US-07.03, #594), puro y sin BD. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import { describe, expect, it } from 'vitest';
import {
  buildPdf,
  encodeWinAnsi,
  wrapText,
} from '../../src/services/receiptPdf.js';

function textOf(pdf: Buffer): string {
  return pdf.toString('latin1');
}

describe('buildPdf', () => {
  const pdf = buildPdf([
    { text: 'Rentit', x: 56, y: 780, size: 22, bold: true },
    { text: 'Total', x: 56, y: 700, size: 11 },
    { line: [56, 690, 539, 690] },
  ]);
  const text = textOf(pdf);

  it('starts with the PDF 1.4 header and ends with %%EOF', () => {
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('has one A4 page, the two standard fonts in WinAnsi and an uncompressed stream', () => {
    expect(text).toContain('/MediaBox [0 0 595 842]');
    expect(text).toContain('/Count 1');
    expect(text).toContain('/BaseFont /Helvetica ');
    expect(text).toContain('/BaseFont /Helvetica-Bold ');
    expect(text.match(/\/Encoding \/WinAnsiEncoding/g)).toHaveLength(2);
    expect(text).not.toContain('/Filter');
    expect(text).toContain('/Title (Recibo de Rentit)');
  });

  it('puts each text whole in a single Tj, with its font and position', () => {
    expect(text).toContain('/F2 22 Tf 56 780 Td (Rentit) Tj');
    expect(text).toContain('/F1 11 Tf 56 700 Td (Total) Tj');
    expect(text).toContain('56 690 m 539 690 l S');
  });

  it('points each xref entry at its object and startxref at the xref', () => {
    const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');

    const [, first, count] = /xref\n(\d+) (\d+)\n/.exec(text)!;
    expect(Number(first)).toBe(0);
    const entries = text
      .slice(startxref)
      .split('\n')
      .slice(2, 2 + Number(count));
    expect(entries[0]).toBe('0000000000 65535 f ');
    for (const [index, entry] of entries.entries()) {
      // Cada entrada mide 20 bytes con el salto de línea.
      expect(entry).toHaveLength(19);
      if (index === 0) continue;
      const offset = Number(entry.slice(0, 10));
      expect(text.slice(offset).startsWith(`${index} 0 obj`)).toBe(true);
    }
    expect(text).toContain(`/Size ${count}`);
  });

  it('declares the real byte length of the content stream', () => {
    const length = Number(/\/Length (\d+) >>\nstream\n/.exec(text)?.[1]);
    const start = text.indexOf('stream\n') + 'stream\n'.length;
    expect(text.slice(start + length)).toMatch(/^\nendstream/);
  });

  it('escapes backslashes and parentheses', () => {
    const escaped = textOf(
      buildPdf([{ text: 'a (b) c\\d', x: 56, y: 700, size: 11 }]),
    );

    expect(escaped).toContain('(a \\(b\\) c\\\\d) Tj');
  });
});

describe('encodeWinAnsi', () => {
  it('writes € as 0x80 and accents as Latin-1', () => {
    expect([...encodeWinAnsi('€')]).toEqual([0x80]);
    expect([...encodeWinAnsi('á')]).toEqual([0xe1]);
    expect([...encodeWinAnsi('ñ·«»')]).toEqual([0xf1, 0xb7, 0xab, 0xbb]);
    expect([...encodeWinAnsi('–—‘’“”…')]).toEqual([
      0x96, 0x97, 0x91, 0x92, 0x93, 0x94, 0x85,
    ]);
  });

  it('turns whatever is not in WinAnsi into a single ?', () => {
    expect(encodeWinAnsi('ok 🎉 Ж').toString('latin1')).toBe('ok ? ?');
  });

  it('keeps the bytes in the PDF', () => {
    const pdf = buildPdf([
      { text: 'Penalización 5,60 €', x: 56, y: 700, size: 11 },
    ]);
    const bytes = Buffer.from('(Penalizaci\xf3n 5,60 \x80) Tj', 'latin1');

    expect(pdf.includes(bytes)).toBe(true);
  });
});

describe('wrapText', () => {
  it('leaves short texts in one line', () => {
    expect(wrapText('Tienda de campaña', 70)).toEqual(['Tienda de campaña']);
  });

  it('splits a 100-character title without cutting words', () => {
    const title =
      'Tienda de campaña familiar para cuatro personas con avance y suelo cosido incluido en una bolsa XXXL';
    expect(title).toHaveLength(100);

    const lines = wrapText(title, 70);

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((line) => line.length <= 70)).toBe(true);
    expect(lines.join(' ')).toBe(title);
    for (const line of lines) {
      expect(title.split(' ')).toEqual(expect.arrayContaining(line.split(' ')));
    }
  });

  it('cuts a word longer than the line only when it has to', () => {
    expect(wrapText('a'.repeat(75), 70)).toEqual([
      'a'.repeat(70),
      'a'.repeat(5),
    ]);
  });
});
