// «Alquileres por semana» del Resumen (US-11.07, #658): wireframe docs/wireframes/US-11.07-grafico-semanas
// y contrato de #596. Gráfico de barras en SVG hecho a mano, sin librerías.
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { useEffect, useId, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import {
  formatWeekDay,
  getWeeklyRentals,
  isWeeklyRentals,
  weekEnd,
  type WeekRentals,
} from '../services/adminWeeklyRentalsService';

// Textos de la historia y del wireframe.
export const NO_RENTALS = 'Todavía no hay alquileres.';
export const LOAD_ERROR = 'No hemos podido cargar el gráfico.';

type LoadState =
  { status: 'loading' } | { status: 'error' } | { status: 'success'; weeks: WeekRentals[] };

// Medidas del gráfico en px. El ancho va en porcentajes (sin viewBox) para que el texto no encoja
// con la pantalla: en el móvil las barras se estrechan y los números se leen al mismo tamaño.
const HEIGHT = 200;
const BASELINE = 168;
const MAX_BAR = 132;
const RADIUS = 4;
const MIN_BAR = 3;

const pluralRentals = (count: number) => (count === 1 ? '1 alquiler' : `${count} alquileres`);

function describe(weeks: WeekRentals[], total: number): string {
  const first = formatWeekDay(weeks[0].weekStart);
  const last = formatWeekDay(weekEnd(weeks[weeks.length - 1].weekStart));
  const top = weeks.reduce((best, week) => (week.rentals > best.rentals ? week : best), weeks[0]);
  return (
    `Gráfico de barras: ${pluralRentals(total)} en las últimas ${weeks.length} semanas, ` +
    `del ${first} al ${last}. La semana con más es la del ${formatWeekDay(top.weekStart)}, ` +
    `con ${pluralRentals(top.rentals)}. Las cifras de cada semana están en la tabla de debajo.`
  );
}

function Chart({ weeks, total }: { weeks: WeekRentals[]; total: number }) {
  const titleId = useId();
  const descId = useId();
  const max = Math.max(...weeks.map((week) => week.rentals), 1);
  const slot = 100 / weeks.length;
  const barWidth = slot * 0.56;

  return (
    <svg
      className="weekly-chart"
      width="100%"
      height={HEIGHT}
      role="img"
      aria-labelledby={titleId}
      aria-describedby={descId}
    >
      <title id={titleId}>Alquileres por semana</title>
      <desc id={descId}>{describe(weeks, total)}</desc>
      {weeks.map((week, index) => {
        // Una semana con algún alquiler siempre tiene barra, aunque sea mucho menor que la mayor.
        const height =
          week.rentals > 0 ? Math.max(MIN_BAR, Math.round((week.rentals / max) * MAX_BAR)) : 0;
        const x = index * slot + (slot - barWidth) / 2;
        const center = `${(index * slot + slot / 2).toFixed(3)}%`;
        // Esquinas redondeadas solo arriba: un rectángulo redondeado y otro recto que tapa las
        // esquinas de abajo, apoyadas en la línea base.
        const square = Math.min(height / 2, RADIUS);
        return (
          <g key={week.weekStart}>
            {height > 0 && (
              <>
                <rect
                  className="weekly-chart-bar"
                  x={`${x.toFixed(3)}%`}
                  y={BASELINE - height}
                  width={`${barWidth.toFixed(3)}%`}
                  height={height}
                  rx={RADIUS}
                />
                <rect
                  className="weekly-chart-bar"
                  x={`${x.toFixed(3)}%`}
                  y={BASELINE - square}
                  width={`${barWidth.toFixed(3)}%`}
                  height={square}
                />
              </>
            )}
            <text className="weekly-chart-value" x={center} y={BASELINE - height - 8}>
              {week.rentals}
            </text>
            <text className="weekly-chart-label" x={center} y={BASELINE + 22}>
              {formatWeekDay(week.weekStart)}
            </text>
          </g>
        );
      })}
      <line className="weekly-chart-axis" x1="0" x2="100%" y1={BASELINE} y2={BASELINE} />
    </svg>
  );
}

function WeeksTable({ weeks }: { weeks: WeekRentals[] }) {
  return (
    <details className="weekly-table">
      <summary>Ver las cifras en una tabla</summary>
      <table>
        <caption className="manage-visually-hidden">Alquileres por semana</caption>
        <thead>
          <tr>
            <th scope="col">Semana</th>
            <th scope="col">Alquileres</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, index) => (
            <tr key={week.weekStart}>
              <th scope="row">
                Del {formatWeekDay(week.weekStart)} al {formatWeekDay(weekEnd(week.weekStart))}
                {index === weeks.length - 1 && ' (esta semana)'}
              </th>
              <td>{week.rentals}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

// Panel propio, con su propia petición: si falla, el resto del Resumen sigue funcionando.
export function WeeklyRentalsPanel() {
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  // AdminRoute ya deja fuera a quien no es admin. Con la sesión caducada o la cuenta bloqueada
  // (401) se cierra la sesión, como en el resto del panel; cualquier otro fallo, aviso en el panel.
  useEffect(() => {
    if (!token) return;
    let ignore = false;
    getWeeklyRentals(token)
      .then((data) => {
        if (ignore) return;
        setState(
          isWeeklyRentals(data) && data.weeks.length > 0
            ? { status: 'success', weeks: data.weeks }
            : { status: 'error' },
        );
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 401) clearSession();
        else setState({ status: 'error' });
      });
    return () => {
      ignore = true;
    };
  }, [token, clearSession]);

  const total =
    state.status === 'success' ? state.weeks.reduce((sum, week) => sum + week.rentals, 0) : 0;

  return (
    <section className="admin-panel card weekly-panel" aria-labelledby="admin-semanas">
      <header className="admin-panel-header">
        <h2 id="admin-semanas">Alquileres por semana</h2>
      </header>
      {state.status === 'loading' && (
        <div role="status">
          <p className="manage-visually-hidden">Cargando el gráfico…</p>
          <div className="skeleton admin-panel-skeleton" aria-hidden="true" />
        </div>
      )}
      {state.status === 'error' && <p className="admin-panel-empty">{LOAD_ERROR}</p>}
      {state.status === 'success' &&
        (total === 0 ? (
          <p className="admin-panel-empty">{NO_RENTALS}</p>
        ) : (
          <>
            <p className="weekly-panel-subtitle">
              Últimas {state.weeks.length} semanas, por el día en que empieza cada alquiler ·{' '}
              {total} en total
            </p>
            <Chart weeks={state.weeks} total={total} />
            <WeeksTable weeks={state.weeks} />
          </>
        ))}
    </section>
  );
}
