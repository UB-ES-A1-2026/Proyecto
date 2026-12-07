// Generado con asistencia de IA (Claude) – revisado por Max Nicolau, 04/12/2026
import { formatHoursLeft } from '../utils/deliveryTimeline';
import { Icon } from './Icon';

// Línea de tiempo de la entrega de una reserva que se quedó sin rider (US-05.04, #509). La
// reutiliza US-05.05 (#446) para el arrendatario.
export type DeliveryTimelineStep = 'searching' | 'no_rider' | 'offered' | 'chosen';

type StepDefinition = { key: DeliveryTimelineStep; label: string; shortLabel?: string };

const STEPS: StepDefinition[] = [
  { key: 'searching', label: 'Buscando rider', shortLabel: 'Rider' },
  { key: 'no_rider', label: 'Sin rider' },
  { key: 'offered', label: 'Otra entrega', shortLabel: 'Otra' },
  { key: 'chosen', label: 'Elegida' },
];

type StepState = 'done' | 'current' | 'upcoming' | 'final' | 'failed';

const STATE_TEXT: Record<StepState, string> = {
  done: 'completado',
  current: 'paso actual',
  upcoming: 'pendiente',
  final: 'completado',
  failed: 'no se eligió ninguna entrega',
};

type DeliveryTimelineProps = {
  // Paso en el que está la entrega. Los anteriores salen completados.
  current: DeliveryTimelineStep;
  // Horas que faltan hasta el inicio: se enseñan junto a «Sin rider» («Sin rider · 18 h»).
  hoursLeft?: number | null;
  // Cancelada sola porque el arrendatario no eligió: acaba en el paso fallido «Sin elegir» (✕) y
  // `current` se ignora.
  failed?: boolean;
};

function Dot({ state, index }: { state: StepState; index: number }) {
  if (state === 'done' || state === 'final') return <Icon name="check" size="0.8rem" />;
  if (state === 'failed') return <Icon name="close" size="0.8rem" />;
  return <>{state === 'current' && STEPS[index]?.key === 'no_rider' ? '!' : index + 1}</>;
}

export function DeliveryTimeline({ current, hoursLeft, failed = false }: DeliveryTimelineProps) {
  const currentIndex = STEPS.findIndex((step) => step.key === current);

  // Con la cancelación sola, los dos primeros pasos están hechos y el último es «Sin elegir».
  const steps: { definition: StepDefinition; state: StepState; index: number }[] = failed
    ? [
        { definition: STEPS[0], state: 'done', index: 0 },
        { definition: STEPS[1], state: 'done', index: 1 },
        { definition: { key: 'chosen', label: 'Sin elegir' }, state: 'failed', index: 2 },
      ]
    : STEPS.map((definition, index) => ({
        definition,
        index,
        state:
          index < currentIndex
            ? 'done'
            : index > currentIndex
              ? 'upcoming'
              : definition.key === 'chosen'
                ? 'final'
                : 'current',
      }));

  return (
    <ol className="delivery-timeline" aria-label="Estado de la entrega">
      {steps.map(({ definition, state, index }) => (
        <li
          key={definition.key}
          className={`delivery-step is-${state}`}
          aria-current={state === 'current' ? 'step' : undefined}
        >
          <span className="delivery-step-dot" aria-hidden="true">
            <Dot state={state} index={index} />
          </span>
          <span className="delivery-step-label">
            <span className={definition.shortLabel ? 'delivery-step-long' : undefined}>
              {definition.label}
            </span>
            {definition.shortLabel && (
              <span className="delivery-step-short" aria-hidden="true">
                {definition.shortLabel}
              </span>
            )}
            {definition.key === 'no_rider' && hoursLeft != null && !failed && (
              <span className="delivery-step-hours">
                <span aria-hidden="true"> · </span>
                {formatHoursLeft(hoursLeft)}
              </span>
            )}
          </span>
          <span className="manage-visually-hidden">: {STATE_TEXT[state]}</span>
        </li>
      ))}
    </ol>
  );
}
