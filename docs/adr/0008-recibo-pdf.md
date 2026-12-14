# ADR 0008 · Recibo de un pago en PDF, generado a mano y sin librería

- **Estado:** Aceptado (13/12/2026).
- **Fecha:** 13/12/2026
- **Responsable:** Alex (tarea #761 de US-07.03, #594)
- **Relacionado:** [ADR 0003](0003-pagos-y-fianza.md) (pagos y fianza), US-07.02 «Mis pagos» (#73), US-07.03 (#594) con su contrato de la API, US-04.10 ampliación del alquiler (#590)

> Tarea #761: generado con asistencia de IA – revisado por Alex, 14/12/2026.

## Contexto

US-07.03 pide que el arrendatario descargue desde «Mis pagos» el recibo de cada pago en PDF: Rentit, la fecha del pago, los dos nombres de usuario, el objeto, las fechas, el desglose, la fianza con su estado y, si se canceló, la penalización y el reembolso. La historia dice que el PDF se genera en el servidor y que la librería, si hace falta, es nueva y hay que acordarla. AGENTS.md: «No añadas dependencias nuevas… sin que la tarea lo diga explícitamente».

Es una sola página de texto con unas líneas, sin imágenes ni tablas largas. Los tests (Vitest y Playwright) tienen que poder leer el texto del PDF sin otra librería.

## Opciones

| Opción | A favor | En contra |
|---|---|---|
| **A. PDF mínimo escrito a mano** (`backend/src/services/receiptPdf.ts`) | Ninguna dependencia. Fuentes estándar del PDF (Helvetica y Helvetica-Bold, sin incrustar). Contenido sin comprimir: el texto se lee con `toString('latin1')`. | Hay que escribir bien la tabla `xref` y codificar el texto en WinAnsi. Sin ajuste de línea automático. |
| B. `pdfkit` (+ `@types/pdfkit`) | Conocida; fuentes, imágenes y saltos de línea. | Dependencia nueva con varias transitivas (`fontkit`, `linebreak`, `png-js`…); comprime por defecto (los tests necesitarían `compress: false`); demasiado para una página de texto. |
| C. Generarlo en el navegador (`window.print`, `jsPDF`) | Sin backend. | La historia dice que se genera en el servidor; `jsPDF` es otra dependencia; `print()` no descarga un archivo con nombre. |

## Decisión

**Opción A.** `buildPdf(lines)` es una función pura que devuelve un `Buffer`:

1. **Estructura.** PDF 1.4, una página A4 (`/MediaBox [0 0 595 842]`): Catalog, Pages, Page, dos `/Font` Type1 (`/Helvetica` y `/Helvetica-Bold`) con `/Encoding /WinAnsiEncoding`, un stream de contenido **sin `/Filter`** y un `/Info` con `/Title (Recibo de Rentit)`. La `xref` lleva las posiciones en bytes reales (entradas de 20 bytes), después `trailer`, `startxref` y `%%EOF`.
2. **Texto.** Cada texto va entero en un solo `(…) Tj`, así los e2e lo encuentran. Se escapan `\`, `(` y `)`. Codificación WinAnsi (Windows-1252): Latin-1 tal cual (tildes, `ñ`, `«»`, `·`), `€` → `0x80`, `–` `—` `‘’` `“”` `…` a sus bytes, y cualquier otro carácter (emojis, alfabetos no latinos) → `?`.
3. **Líneas largas.** El título del objeto (hasta 100 caracteres) se parte en palabras a 70 caracteres por línea (`wrapText`).
4. **Capas.** `paymentHistoryRoutes.ts` → `paymentReceiptController.ts` (valida el UUID) → `paymentReceiptService.ts` (permisos, textos y posiciones) → `paymentHistoryRepository.findPaymentForReceipt`. Los importes salen de `toPaymentHistoryEntry`, los mismos que «Mis pagos».

## Consecuencias

- **Cero dependencias** nuevas en `package.json` y un archivo de unas 170 líneas con sus tests (`tests/services/receiptPdf.test.ts` comprueba la cabecera, la `xref`, los escapes y la codificación).
- **Caracteres fuera de WinAnsi** (nombres de usuario o títulos con emojis o alfabetos no latinos) salen como `?`. Aceptable para la demo; para soportarlos habría que incrustar una fuente TrueType, y entonces conviene la opción B.
- **Sin ajuste automático**: si el recibo crece (pagos extra de la ampliación, US-04.10, o varias páginas), hay que mover las posiciones a mano o pasar a `pdfkit` (con `compress: false` para que los tests sigan leyendo el texto). El contrato de la API no cambiaría.
- **Visores.** Una `xref` mal calculada hace que algunos visores digan que el PDF está dañado; por eso hay un test que comprueba cada posición, y el PDF se ha abierto con Poppler (`pdftotext`, `pdftoppm`) y con el motor de Vista Previa de macOS.
