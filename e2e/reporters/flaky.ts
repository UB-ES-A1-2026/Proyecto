// Tarea #759 (TR-11): enseña los tests que solo pasan al reintentar. Generado con asistencia de IA – revisado por Alex Matos, 14/12/2026
import { appendFileSync } from 'node:fs';
import type { FullResult, Reporter, Suite } from '@playwright/test/reporter';

// Con `retries: 2`, un test inestable acaba en verde y nadie lo ve. Este reporter lo saca como aviso
// de GitHub (anotación amarilla en el run) y como tabla en el resumen del job, sin cambiar el
// resultado: el CI sigue en verde, pero ya no se esconde.
class FlakyReporter implements Reporter {
  private suite: Suite | undefined;

  onBegin(_config: unknown, suite: Suite) {
    this.suite = suite;
  }

  onEnd(_result: FullResult) {
    const flaky = (this.suite?.allTests() ?? []).filter((test) => test.outcome() === 'flaky');
    if (flaky.length === 0) return;

    for (const test of flaky) {
      const where = `${test.location.file.split('/e2e/')[1] ?? test.location.file}:${test.location.line}`;
      const retries = test.results.length - 1;
      console.log(
        `::warning file=e2e/${where.split(':')[0]},line=${test.location.line},title=Test inestable::` +
          `${test.titlePath().slice(2).join(' › ')} solo pasó tras ${retries} reintento(s)`,
      );
    }

    const summary = process.env.GITHUB_STEP_SUMMARY;
    if (!summary) return;
    const rows = flaky.map((test) => {
      const file = test.location.file.split('/e2e/')[1] ?? test.location.file;
      const title = test.titlePath().slice(2).join(' › ').replaceAll('|', '\\|');
      return `| \`${file}:${test.location.line}\` | ${title} | ${test.results.length - 1} |`;
    });
    appendFileSync(
      summary,
      [
        '### Tests e2e inestables (pasan solo al reintentar)',
        '',
        '| Fichero | Test | Reintentos |',
        '| --- | --- | --- |',
        ...rows,
        '',
        'El informe de Playwright (artefacto `informe-playwright`) lleva la traza del primer fallo.',
        '',
      ].join('\n'),
    );
  }
}

export default FlakyReporter;
