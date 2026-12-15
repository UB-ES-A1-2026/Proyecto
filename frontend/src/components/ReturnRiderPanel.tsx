// Devolución con rider (US-05.10, #733), según el wireframe aprobado el 14/12 y el contrato de #733.
// Tarea #771: lo que ve el arrendatario (pedir, cancelar, pasos) y el propietario mientras tanto. El
// panel del rider y el código del propietario los añade #734 (US-10.05) aquí mismo. Generado con
// asistencia de IA – revisado por Max, 14/12/2026.
import { useId, useState } from 'react';
import type { DeliveryTracking, ReturnTrip } from '../services/deliveryTrackingService';
import { buildReturnSteps, formatFee } from '../utils/deliveryTracking';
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
};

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
}: ReturnRiderPanelProps) {
  // El texto de la ventana se guarda al abrirla: si el seguimiento cambia mientras está abierta (al
  // pedirlo, el bloque pasa a «Devolución con rider»), no cambia.
  const [dialog, setDialog] = useState<{ kind: Dialog; text: string } | null>(null);
  const titleId = useId();
  const { returnRequest, returnTrip, item, owner, renter, role } = tracking;

  async function confirm(action: Dialog) {
    await (action === 'request' ? onRequest() : onCancel());
    setDialog(null);
  }

  function closeDialog() {
    if (!submitting) setDialog(null);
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
  } else if (returnTrip && role !== 'rider') {
    // El rider de la vuelta (role 'rider', `mine`) lo pinta #734.
    block = (
      <section className="tracking-return" aria-labelledby={titleId}>
        <h2 id={titleId}>Devolución con rider</h2>
        <StepList steps={buildReturnSteps(returnTrip)} />
        <ReturnRider
          trip={returnTrip}
          where={role === 'renter' ? 'tu dirección' : `la dirección de ${renter.username}`}
        />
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
