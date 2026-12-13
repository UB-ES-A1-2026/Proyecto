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

// US-11.02 (#635): seis cifras en dos filas de tres en el ordenador (desde 1024 px), dos columnas en
// tablet y una en el móvil. La cifra encoge con su tarjeta para que un importe largo quepa.
// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 13/12/2026
function metricsColumnsAt(maxWidth: number): string | undefined {
  const re = new RegExp(
    `@media \\(max-width: ${maxWidth}px\\) \\{\\s*\\.admin-metrics \\{\\s*grid-template-columns:\\s*([^;]+);`,
  );
  return re.exec(css)?.[1];
}

describe('cifras del resumen', () => {
  it('en el ordenador van en tres columnas', () => {
    expect(rule('.admin-metrics')).toMatch(
      /grid-template-columns:\s*repeat\(\s*3\s*,\s*minmax\(\s*0\s*,\s*1fr\s*\)\s*\)/,
    );
  });

  it('por debajo de 1024 px, dos columnas; en el móvil (760 px), una', () => {
    expect(metricsColumnsAt(1023)).toMatch(/^repeat\(\s*2\s*,\s*minmax\(\s*0\s*,\s*1fr\s*\)\s*\)$/);
    expect(metricsColumnsAt(760)).toMatch(/^minmax\(\s*0\s*,\s*1fr\s*\)$/);
  });

  it('la cifra encoge con el ancho de su tarjeta, hasta el tamaño de siempre', () => {
    expect(rule('.admin-metric.card')).toMatch(/container-type:\s*inline-size/);
    expect(rule('.admin-metric-value')).toMatch(
      /font-size:\s*clamp\(\s*[\d.]+rem\s*,\s*[\d.]+cqi\s*,\s*2\.5rem\s*\)/,
    );
  });

  it('solo las cifras que son enlaces cambian el borde al pasar el ratón', () => {
    expect(rule('.admin-metric.card[href]:hover')).toMatch(/border-color/);
    expect(css).not.toMatch(/\n\.admin-metric\.card:hover\s*\{/);
  });
});
