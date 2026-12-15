// Devolución con rider (US-05.10, #733), según el wireframe aprobado el 14/12 y el contrato de #733.
// Tarea #771: lo que ve el arrendatario (pedir, cancelar, pasos) y el propietario mientras tanto.
// Tarea #776 (US-10.05, #734): el formulario del rider de la vuelta (Recogida / En camino / Devuelta
// con el código) y el código del propietario con «Generar un código nuevo». Generado con asistencia
// de IA – revisado por Max, 14/12/2026.
import { useId, useState, type FormEvent } from 'react';
import type { DeliveryTracking, ReturnTrip, RiderStep } from '../services/deliveryTrackingService';
import {
  buildReturnSteps,
  formatDeliveryCode,
  formatFee,
  nextRiderStep,
  RETURN_STEP_LABELS,
} from '../utils/deliveryTracking';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { StepList } from './StepList';

type ReturnRiderPanelProps = {
  tracking: DeliveryTracking;
  // Hay una acción en marcha en la página: los botones se desactivan y dicen «Guardando…».
  submitting: boolean;
  // Las acciones van por `runAction` de la página (los 409 salen como `actionError`); la promesa se
  // resuelve al terminar, vaya bien o mal, y entonces se cierra la ventana.
  onRequest: () => Promise<void>;
  onCancel: () => Promise<void>;
  // «He devuelto el objeto» con la petición pendiente: abre la ventana de la página.
  onReturned: () => void;
  // El rider de la vuelta avanza un paso (con el código para «Devuelta»).
  onAdvance: (step: RiderStep, code?: string) => Promise<void>;
  // El propietario pide un código nuevo; la página enseña el aviso de éxito.
  onRenewCode: () => Promise<void>;
  // Error del código que viene de la API (erróneo, 5 intentos…); se enseña en su campo.
  codeError: string | null;
  onCodeChange: () => void;
};

const RETURN_CODE_FORMAT_MESSAGE = 'Escribe las 6 cifras del código de devolución.';

type Dialog = 'request' | 'cancel';

const DIALOGS: Record<Dialog, { title: string; question: string; confirm: string; back: string }> =
  {
    request: {
      title: 'Pedir un rider para devolverlo',
      question: '¿Pedimos un rider?',
      confirm: 'Sí, pedir un rider',
      back: 'Cancelar',
    },
    cancel: {
      title: '¿Ya no necesitas rider?',
      question: '¿Cancelamos el rider?',
      confirm: 'Sí, cancelar el rider',
      back: 'Volver',
    },
  };

export function ReturnRiderPanel({
  tracking,
  submitting,
  onRequest,
  onCancel,
  onReturned,
  onAdvance,
  onRenewCode,
  codeError,
  onCodeChange,
}: ReturnRiderPanelProps) {
  // El texto de la ventana se guarda al abrirla: si el seguimiento cambia mientras está abierta (al
  // pedirlo, el bloque pasa a «Devolución con rider»), no cambia.
  const [dialog, setDialog] = useState<{ kind: Dialog; text: string } | null>(null);
  const titleId = useId();
  const codeId = useId();
  const [code, setCode] = useState('');
  const [formatError, setFormatError] = useState<string | null>(null);
  const [renewing, setRenewing] = useState(false);
  const { returnRequest, returnTrip, item, owner, renter, role } = tracking;

  async function confirm(action: Dialog) {
    await (action === 'request' ? onRequest() : onCancel());
    setDialog(null);
  }

  function closeDialog() {
    if (!submitting) setDialog(null);
  }

  async function renewCode() {
    setRenewing(true);
    try {
      await onRenewCode();
    } finally {
      setRenewing(false);
    }
  }

  function handleAdvance(event: FormEvent<HTMLFormElement>, step: RiderStep) {
    event.preventDefault();
    if (step !== 'delivered') {
      void onAdvance(step);
      return;
    }
    const digits = code.replace(/\s/g, '');
    if (!/^\d{6}$/.test(digits)) {
      setFormatError(RETURN_CODE_FORMAT_MESSAGE);
      return;
    }
    setFormatError(null);
    void onAdvance('delivered', digits);
  }

  let block = null;
  if (role === 'renter' && returnRequest) {
    const fee = formatFee(returnRequest.fee);
    const requestText = `Un rider recogerá ${item.title} en ${returnRequest.pickupAddress} y se lo llevará a ${owner.username}. Tarifa: ${fee}.`;
    block = (
      <section className="tracking-return" aria-labelledby={titleId}>
        <h2 id={titleId}>Devolver con un rider</h2>
        <p>
          Un rider recoge el objeto en {returnRequest.pickupAddress} y se lo lleva a{' '}
          {owner.username}.
        </p>
        <p className="field-hint">
          Tarifa: <strong>{fee}</strong>. Se cobra con la tarjeta del alquiler cuando el rider lo
          entregue.
        </p>
        <button
          type="button"
          className="button-primary tracking-action"
          disabled={submitting}
          onClick={() => setDialog({ kind: 'request', text: requestText })}
        >
          Pedir un rider
        </button>
      </section>
    );
  } else if (returnTrip && role === 'rider') {
    // Solo el rider de la vuelta (`mine`): el de la ida no tiene nada que hacer aquí.
    const step = returnTrip.mine ? nextRiderStep(returnTrip.status) : null;
    const shownError = formatError ?? codeError;
    if (returnTrip.mine) {
      block = (
        <section className="tracking-return" aria-labelledby={titleId}>
          <h2 id={titleId}>Devolución con rider</h2>
          <StepList steps={buildReturnSteps(returnTrip)} />
          {step && (
            <form
              className="tracking-rider"
              onSubmit={(event) => handleAdvance(event, step)}
              noValidate
            >
              {step === 'delivered' && (
                <div className="form-field">
                  <label htmlFor={codeId}>Código de devolución</label>
                  <input
                    id={codeId}
                    name="code"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={7}
                    value={code}
                    aria-invalid={shownError ? true : undefined}
                    aria-describedby={`${codeId}-${shownError ? 'error' : 'hint'}`}
                    onChange={(event) => {
                      setCode(event.target.value);
                      setFormatError(null);
                      onCodeChange();
                    }}
                  />
                  {shownError ? (
                    <p id={`${codeId}-error`} className="field-error" role="alert">
                      {shownError}
                    </p>
                  ) : (
                    <p id={`${codeId}-hint`} className="field-hint">
                      Pídeselo al propietario ({owner.username}).
                    </p>
                  )}
                </div>
              )}
              <button
                type="submit"
                className="button-primary tracking-action"
                disabled={submitting}
              >
                {submitting ? 'Guardando…' : `Marcar como ${RETURN_STEP_LABELS[step]}`}
              </button>
            </form>
          )}
        </section>
      );
    }
  } else if (returnTrip) {
    block = (
      <section className="tracking-return" aria-labelledby={titleId}>
        <h2 id={titleId}>Devolución con rider</h2>
        <StepList steps={buildReturnSteps(returnTrip)} />
        <ReturnRider
          trip={returnTrip}
          where={role === 'renter' ? 'tu dirección' : `la dirección de ${renter.username}`}
        />
        {role === 'owner' && returnTrip.code && (
          <>
            <p className="tracking-code">
              Tu código de devolución: <strong>{formatDeliveryCode(returnTrip.code)}</strong>.
              Dáselo al rider cuando te traiga el objeto.
            </p>
            <p className="field-hint">¿El rider te dice que el código se ha bloqueado?</p>
            <button
              type="button"
              className="button-secondary tracking-action"
              disabled={submitting}
              onClick={() => void renewCode()}
            >
              {renewing ? 'Generando…' : 'Generar un código nuevo'}
            </button>
          </>
        )}
        {role === 'renter' && returnTrip.status === 'pending' && (
          <>
            <p className="field-hint">
              Si nadie lo acepta, puedes devolverlo tú y marcar «He devuelto el objeto».
            </p>
            <div className="tracking-return-actions">
              <button
                type="button"
                className="button-secondary tracking-action"
                disabled={submitting}
                onClick={() =>
                  setDialog({
                    kind: 'cancel',
                    text: 'El trabajo dejará de estar disponible para los riders.',
                  })
                }
              >
                Ya no necesito rider
              </button>
              <button
                type="button"
                className="button-secondary tracking-action"
                disabled={submitting}
                onClick={onReturned}
              >
                He devuelto el objeto
              </button>
            </div>
          </>
        )}
      </section>
    );
  }
  if (!block) return null;

  const texts = dialog ? DIALOGS[dialog.kind] : null;
  return (
    <>
      {block}
      {dialog && texts && (
        <Modal title={texts.title} onClose={closeDialog} closeDisabled={submitting}>
          <div className="withdraw-notice">
            <span className="withdraw-notice-icon">
              <Icon name="warning" size="1.5rem" />
            </span>
            <div>
              <p className="withdraw-notice-question">{texts.question}</p>
              <p className="withdraw-notice-text">{dialog.text}</p>
            </div>
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="button-primary"
              disabled={submitting}
              onClick={() => void confirm(dialog.kind)}
            >
              {submitting ? 'Guardando…' : texts.confirm}
            </button>
            <button
              type="button"
              className="button-secondary"
              disabled={submitting}
              onClick={closeDialog}
            >
              {texts.back}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

// Con rider asignado: quién es y dónde lo recogerá.
function ReturnRider({ trip, where }: { trip: ReturnTrip; where: string }) {
  if (!trip.rider) return null;
  return (
    <>
      <p>
        Rider: <strong>{trip.rider.username}</strong>
      </p>
      <p className="field-hint">
        {trip.rider.username} recogerá el objeto en {where}.
      </p>
    </>
  );
}
