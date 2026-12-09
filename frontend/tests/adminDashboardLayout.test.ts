// Generado con asistencia de IA (Claude)
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Vitest no procesa el CSS, así que se lee el archivo tal cual (se ejecuta desde frontend/).
const css = readFileSync('src/styles/admin.css', 'utf8');

function rule(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`No existe la regla ${selector}`);
  return css.slice(start, css.indexOf('}', start));
}

// Bug #551: a 360 px los paneles del resumen medían 368 px y la página se desbordaba en horizontal.
describe('resumen del panel de admin en pantallas estrechas', () => {
  it('las columnas de los paneles nunca exigen más que el ancho disponible', () => {
    const columns = /grid-template-columns:\s*([^;]+);/.exec(rule('.admin-panels'))?.[1] ?? '';
    // Un mínimo fijo (minmax(22rem, 1fr)) es mayor que el ancho útil de un móvil de 360 px.
    expect(columns).toMatch(/minmax\(\s*min\(\s*[\d.]+rem\s*,\s*100%\s*\)\s*,\s*1fr\s*\)/);
  });
});
