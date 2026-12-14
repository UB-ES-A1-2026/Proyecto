// Generado con asistencia de IA (Claude)
// Lista de pasos del seguimiento (US-05.02, #67), sacada de DeliveryTrackingPage para que la use
// también la devolución con rider (US-05.10). Tarea #771: movida sin cambios. Generado con asistencia de
// IA – revisado por Max, 14/12/2026.
import { formatStepTime, type StepView } from '../utils/deliveryTracking';

const STEP_MARKS: Record<StepView['state'], { mark: string; text: string }> = {
  done: { mark: '✔', text: 'hecho' },
  current: { mark: '●', text: 'estado actual' },
  todo: { mark: '○', text: 'pendiente' },
};

export function StepList({ steps }: { steps: StepView[] }) {
  return (
    <ol className="tracking-steps">
      {steps.map((step) => (
        <li
          key={step.step}
          className={`tracking-step is-${step.state}`}
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          <span className="tracking-step-mark" aria-hidden="true">
            {STEP_MARKS[step.state].mark}
          </span>
          <span className="tracking-step-label">{step.label}</span>
          <span className="manage-visually-hidden"> ({STEP_MARKS[step.state].text})</span>
          {step.at && <span className="tracking-step-time"> · {formatStepTime(step.at)}</span>}
        </li>
      ))}
    </ol>
  );
}
