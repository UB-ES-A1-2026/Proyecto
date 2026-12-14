// Tarea #761: PDF mínimo del recibo (US-07.03, #594), escrito a mano y sin dependencias (ADR 0008).
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
//
// Una página A4 con las fuentes estándar del PDF (Helvetica y Helvetica-Bold, sin incrustar) en
// WinAnsiEncoding y el contenido SIN comprimir: cada texto va entero en un `(…) Tj`, así los
// tests y los e2e lo leen con un `toString('latin1')`, sin otra librería.

export type PdfLine =
  | { text: string; x: number; y: number; size: number; bold?: boolean }
  | { line: [number, number, number, number] };

// Caracteres de WinAnsi (Windows-1252) fuera de Latin-1, con su byte.
const WIN_ANSI_EXTRA: Record<string, number> = {
  '€': 0x80,
  '‚': 0x82,
  ƒ: 0x83,
  '„': 0x84,
  '…': 0x85,
  '†': 0x86,
  '‡': 0x87,
  ˆ: 0x88,
  '‰': 0x89,
  Š: 0x8a,
  '‹': 0x8b,
  Œ: 0x8c,
  Ž: 0x8e,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
  '˜': 0x98,
  '™': 0x99,
  š: 0x9a,
  '›': 0x9b,
  œ: 0x9c,
  ž: 0x9e,
  Ÿ: 0x9f,
};

const QUESTION_MARK = 0x3f;

// Texto → bytes WinAnsi. Latin-1 imprimible tal cual; lo que no existe en WinAnsi (emojis,
// alfabetos no latinos, controles) sale como «?», uno por carácter.
export function encodeWinAnsi(text: string): Buffer {
  const bytes: number[] = [];
  for (const character of text) {
    const code = character.codePointAt(0)!;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      bytes.push(code);
    } else {
      bytes.push(WIN_ANSI_EXTRA[character] ?? QUESTION_MARK);
    }
  }
  return Buffer.from(bytes);
}

const BACKSLASH = 0x5c;
const ESCAPED = new Set([BACKSLASH, 0x28, 0x29]); // \ ( )

// Cadena literal del PDF: `(…)` con `\`, `(` y `)` escapados.
function pdfString(text: string): Buffer {
  const bytes: number[] = [0x28];
  for (const byte of encodeWinAnsi(text)) {
    if (ESCAPED.has(byte)) {
      bytes.push(BACKSLASH);
    }
    bytes.push(byte);
  }
  bytes.push(0x29);
  return Buffer.from(bytes);
}

// Parte un texto en líneas de como mucho `width` caracteres sin cortar palabras; una palabra más
// larga que la línea se corta solo porque no hay otro remedio.
export function wrapText(text: string, width: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > width) {
      if (current) {
        lines.push(current);
        current = '';
      }
      lines.push(word.slice(0, width));
      word = word.slice(width);
    }
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= width) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function contentStream(lines: PdfLine[]): Buffer {
  const parts = lines.map((line) => {
    if ('line' in line) {
      const [x1, y1, x2, y2] = line.line;
      return Buffer.from(`0.5 w ${x1} ${y1} m ${x2} ${y2} l S\n`, 'latin1');
    }
    const font = line.bold ? 'F2' : 'F1';
    return Buffer.concat([
      Buffer.from(
        `BT /${font} ${line.size} Tf ${line.x} ${line.y} Td `,
        'latin1',
      ),
      pdfString(line.text),
      Buffer.from(' Tj ET\n', 'latin1'),
    ]);
  });
  return Buffer.concat(parts);
}

// Construye el PDF completo. Función pura: sin BD ni Express.
export function buildPdf(lines: PdfLine[]): Buffer {
  const content = contentStream(lines);
  const objects: Buffer[] = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>', 'latin1'),
    Buffer.from(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ' +
        '/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
      'latin1',
    ),
    Buffer.from(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      'latin1',
    ),
    Buffer.from(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      'latin1',
    ),
    Buffer.concat([
      Buffer.from(`<< /Length ${content.length} >>\nstream\n`, 'latin1'),
      content,
      Buffer.from('\nendstream', 'latin1'),
    ]),
    Buffer.from('<< /Title (Recibo de Rentit) /Producer (Rentit) >>', 'latin1'),
  ];

  // Cabecera con un comentario de bytes altos: avisa de que el archivo es binario.
  const chunks: Buffer[] = [
    Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1'),
  ];
  let position = chunks[0].length;
  const offsets: number[] = [];
  for (const [index, body] of objects.entries()) {
    const object = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`, 'latin1'),
      body,
      Buffer.from('\nendobj\n', 'latin1'),
    ]);
    offsets.push(position);
    chunks.push(object);
    position += object.length;
  }

  // Cada entrada de la xref mide exactamente 20 bytes: 10 + espacio + 5 + espacio + 1 + « \n».
  const size = objects.length + 1;
  const xref = [
    'xref',
    `0 ${size}`,
    '0000000000 65535 f ',
    ...offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${size} /Root 1 0 R /Info 7 0 R >>`,
    'startxref',
    String(position),
    '%%EOF',
    '',
  ].join('\n');
  chunks.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(chunks);
}
