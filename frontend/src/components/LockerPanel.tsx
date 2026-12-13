// Armario del punto de recogida (US-05.03, #641), según el wireframe validado por Kai el 13/12 y el
// contrato de #68. Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { useId, useState } from 'react';
import { ApiError } from '../services/apiClient';
import {
  collectFromLocker,
  confirmLockerDeposit,
  releaseLocker,
  requestLocker,
  type DeliveryTracking,
} from '../services/deliveryTrackingService';
import {
  formatLockerTime,
  LOCKER_EXPIRED_MESSAGE,
  LOCKER_PHOTOS_MESSAGE,
  lockerView,
  NO_LOCKERS_PATTERN,
} from '../utils/deliveryTracking';
import { Icon } from './Icon';
import { Modal } from './Modal';

const UNEXPECTED_MESSAGE = 'Ha ocurrido un error inesperado.';

type Action = 'request' | 'deposit' | 'release' | 'collect';

type LockerPanelProps = {
  tracking: DeliveryTracking;
  token: string;
  // Al empezar una acción, para que la página quite sus avisos.
  onStart: () => void;
  // La acción ha ido bien: la página pinta el seguimiento nuevo y, si hay, el aviso de éxito.
  onUpdated: (tracking: DeliveryTracking, message: string | null) => void;
  // Un 409 que no es de este bloque (el estado ha cambiado): «Este paso ya no está disponible».
  onOutdated: () => void;
  onReload: () => void;
  onUnauthorized: () => void;
};

export function LockerPanel({
  tracking,
  token,
  onStart,
  onUpdated,
  onOutdated,
  onReload,
  onUnauthorized,
}: LockerPanelProps) {
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'deposit' | 'collect' | null>(null);
  const titleId = useId();
  const errorId = useId();
  const view = lockerView(tracking);
  if (!view) return null;

  const { reservationId, locker, item, renter } = tracking;

  async function run(action: Action) {
    if (busy) return;
    setBusy(action);
    setError(null);
    onStart();
    const number = locker?.number;
    try {
      if (action === 'request') {
        onUpdated(await requestLocker(token, reservationId), null);
      } else if (action === 'deposit') {
        onUpdated(
          await confirmLockerDeposit(token, reservationId),
          `Listo. Hemos avisado a ${renter.username} para que lo recoja.`,
        );
      } else if (action === 'release') {
        onUpdated(
          await releaseLocker(token, reservationId),
          `Hemos liberado la taquilla ${number}.`,
        );
      } else {
        onUpdated(
          await collectFromLocker(token, reservationId),
          `Listo. La taquilla ${number} ya está libre.`,
        );
      }
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setBusy(null);
      setDialog(null);
    }
  }

  function handleError(requestError: unknown) {
    if (!(requestError instanceof ApiError)) {
      setError(UNEXPECTED_MESSAGE);
      return;
    }
    if (requestError.status === 401) {
      onUnauthorized();
      return;
    }
    const { message } = requestError;
    if (requestError.status !== 409) {
      setError(message);
    } else if (message === LOCKER_PHOTOS_MESSAGE || message === LOCKER_EXPIRED_MESSAGE) {
      // La pantalla estaba desfasada (otra pestaña, o pasaron las 2 h): se dice por qué y se recarga.
      setError(message);
      onReload();
    } else if (NO_LOCKERS_PATTERN.test(message)) {
      // No se asigna nada y la pantalla no cambia (criterio 4).
      setError(message);
    } else {
      onOutdated();
    }
  }

  const errorLine = error && (
    <p id={errorId} role="alert" className="field-error">
      {error}
    </p>
  );

  if (view === 'collect' && locker) {
    return (
      <section className="tracking-locker" aria-labelledby={titleId}>
        <h2 id={titleId}>Recoger del armario</h2>
        <p>
          <strong>
            {item.title} sigue en la taquilla {locker.number} de {locker.pickupPoint.name}.
          </strong>
        </p>
        <p className="tracking-locker-address">
          <Icon name="location_on" />
          <span>{locker.pickupPoint.address}</span>
        </p>
        {errorLine}
        <button
          type="button"
          className="button-primary tracking-action"
          disabled={busy !== null}
          onClick={() => setDialog('collect')}
        >
          Ya lo he recogido
        </button>
        {dialog === 'collect' && (
          <Modal
            title="Ya lo he recogido"
            onClose={() => !busy && setDialog(null)}
            closeDisabled={busy !== null}
          >
            <ConfirmBody
              question={`¿Has recogido el objeto de la taquilla ${locker.number}? No se puede deshacer`}
              text="La taquilla quedará libre para otra persona."
              confirm="Sí, ya lo he recogido"
              busy={busy !== null}
              onConfirm={() => void run('collect')}
              onCancel={() => setDialog(null)}
            />
          </Modal>
        )}
      </section>
    );
  }

  if (view === 'assigned' && locker) {
    return (
      <section className="tracking-locker" aria-labelledby={titleId}>
        <h2 id={titleId}>Armario del punto de recogida</h2>
        <p>
          <strong>
            Deja {item.title} en la taquilla {locker.number} de {locker.pickupPoint.name}.
          </strong>
        </p>
        <p className="tracking-locker-address">
          <Icon name="location_on" />
          <span>{locker.pickupPoint.address}</span>
        </p>
        <p className="field-hint">
          Te la guardamos hasta las {formatLockerTime(locker.expiresAt)}. Si no la usas, se libera
          sola.
        </p>
        {errorLine}
        <div className="tracking-locker-actions">
          <button
            type="button"
            className="button-primary tracking-action"
            disabled={busy !== null}
            onClick={() => setDialog('deposit')}
          >
            Ya lo he dejado
          </button>
          <button
            type="button"
            className="button-secondary tracking-action"
            disabled={busy !== null}
            onClick={() => void run('release')}
          >
            {busy === 'release' ? 'Liberando…' : 'Ya no lo dejaré en el armario'}
          </button>
        </div>
        {dialog === 'deposit' && (
          <Modal
            title="Ya lo he dejado"
            onClose={() => !busy && setDialog(null)}
            closeDisabled={busy !== null}
          >
            <ConfirmBody
              question={`¿Has dejado el objeto en la taquilla ${locker.number}? No se puede deshacer`}
              text={`${renter.username} recibirá un aviso para recoger «${item.title}» en ${locker.pickupPoint.name}.`}
              confirm="Sí, ya lo he dejado"
              busy={busy !== null}
              onConfirm={() => void run('deposit')}
              onCancel={() => setDialog(null)}
            />
          </Modal>
        )}
      </section>
    );
  }

  // Pedir una taquilla. Sin las fotos del estado (US-09.02), desactivado y con el motivo.
  const waitingPhotos = !tracking.deliveryPhotosConfirmed;
  const showPhotosLine = waitingPhotos && error !== LOCKER_PHOTOS_MESSAGE;
  return (
    <section className="tracking-locker" aria-labelledby={titleId}>
      <h2 id={titleId}>Armario del punto de recogida</h2>
      <p>
        Si no quieres quedar con {renter.username}, deja el objeto en una taquilla del punto de
        recogida y lo recogerá cuando quiera.
      </p>
      {showPhotosLine && (
        <p id={`${errorId}-fotos`} className="field-error">
          {LOCKER_PHOTOS_MESSAGE}
        </p>
      )}
      {errorLine}
      <button
        type="button"
        className="button-primary tracking-action"
        disabled={busy !== null || waitingPhotos}
        aria-describedby={
          [showPhotosLine ? `${errorId}-fotos` : null, error ? errorId : null]
            .filter(Boolean)
            .join(' ') || undefined
        }
        onClick={() => void run('request')}
      >
        {busy === 'request' ? 'Buscando taquilla…' : 'Dejar en el armario'}
      </button>
    </section>
  );
}

function ConfirmBody({
  question,
  text,
  confirm,
  busy,
  onConfirm,
  onCancel,
}: {
  question: string;
  text: string;
  confirm: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <>
      <div className="withdraw-notice">
        <span className="withdraw-notice-icon">
          <Icon name="warning" size="1.5rem" />
        </span>
        <div>
          <p className="withdraw-notice-question">{question}</p>
          <p className="withdraw-notice-text">{text}</p>
        </div>
      </div>
      <div className="form-actions">
        <button type="button" className="button-primary" disabled={busy} onClick={onConfirm}>
          {busy ? 'Guardando…' : confirm}
        </button>
        <button type="button" className="button-secondary" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </>
  );
}
