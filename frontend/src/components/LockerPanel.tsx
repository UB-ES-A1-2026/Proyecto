// Armario del punto de recogida (US-05.03, #641), según el wireframe validado por Kai el 13/12 y el
// contrato de #68. Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
// También la vuelta (US-05.08, #647; wireframe validado por Kai el 13/12, contrato en #592): con el
// alquiler en curso, quien alquila lo devuelve en el armario y el propietario lo saca, y eso lo
// finaliza. Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
// Y, para el arrendatario con el objeto dentro, el código para abrir la taquilla (US-05.07, tarea #660).
// Generado con asistencia de IA – revisado por Max, 14/12/2026
import { useEffect, useId, useRef, useState } from 'react';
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
  isLockerExpired,
  isReturnLeg,
  LOCKER_EXPIRED_MESSAGE,
  LOCKER_PHOTOS_MESSAGE,
  lockerView,
  NO_LOCKERS_PATTERN,
} from '../utils/deliveryTracking';
import { Icon } from './Icon';
import { LockerCodePanel } from './LockerCodePanel';
import { Modal } from './Modal';

const UNEXPECTED_MESSAGE = 'Ha ocurrido un error inesperado.';

// setTimeout no admite esperas más largas (unos 24 días).
const MAX_TIMEOUT = 2_147_483_647;

type Action = 'request' | 'deposit' | 'release' | 'collect';

// El error del bloque. `keepOnReload`: llega con una recarga pedida por el propio error (fotos o
// 2 horas) y tiene que seguir a la vista cuando llegue el seguimiento nuevo.
type PanelError = { message: string; keepOnReload: boolean };

type LockerPanelProps = {
  tracking: DeliveryTracking;
  token: string;
  // Al empezar una acción, para que la página quite sus avisos.
  onStart: () => void;
  // La acción ha ido bien: la página pinta el seguimiento nuevo y, si hay, el aviso de éxito (y le
  // pasa el foco).
  onUpdated: (tracking: DeliveryTracking, message: string | null) => void;
  // Un 409 que no es de este bloque (el estado ha cambiado): «Este paso ya no está disponible».
  onOutdated: () => void;
  onReload: () => void;
  onUnauthorized: () => void;
};

// Lo que, si cambia por tiempo real, deja viejo el error que se estaba enseñando.
function stateKey(tracking: DeliveryTracking): string {
  const { reservationStatus, deliveryStatus, deliveryPhotosConfirmed, locker } = tracking;
  return JSON.stringify([reservationStatus, deliveryStatus, deliveryPhotosConfirmed, locker]);
}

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
  const [error, setError] = useState<PanelError | null>(null);
  const [dialog, setDialog] = useState<'deposit' | 'collect' | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [seenKey, setSeenKey] = useState(() => stateKey(tracking));
  // El estado de React tarda un render: esto para el segundo clic de un doble clic.
  const running = useRef(false);
  // Tras una acción, si el foco se ha quedado en <body> (el botón pulsado ya no está), va al título.
  const focusAfterAction = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const errorId = useId();
  const { locker } = tracking;

  // El estado ha cambiado (tiempo real u otra recarga): el error de antes ya no vale, salvo el que
  // pidió esa recarga.
  const key = stateKey(tracking);
  if (key !== seenKey) {
    setSeenKey(key);
    if (error) setError(error.keepOnReload ? { ...error, keepOnReload: false } : null);
  }

  // A su hora, la taquilla guardada pasa a caducada sin que nadie pulse nada.
  const expiresAt = locker && !locker.depositedAt ? Date.parse(locker.expiresAt) : null;
  useEffect(() => {
    if (expiresAt === null || expiresAt <= now) return undefined;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(expiresAt - now + 50, MAX_TIMEOUT));
    return () => clearTimeout(timer);
  }, [expiresAt, now]);

  useEffect(() => {
    if (!focusAfterAction.current) return;
    focusAfterAction.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) titleRef.current?.focus();
  });

  const view = lockerView(tracking);
  if (!view) return null;
  if (view === 'code') {
    return (
      <LockerCodePanel
        tracking={tracking}
        token={token}
        onStart={onStart}
        onReload={onReload}
        onUnauthorized={onUnauthorized}
      />
    );
  }

  const { reservationId, item, renter, owner } = tracking;
  const expired = view === 'assigned' && isLockerExpired(locker, now);
  // Vuelta (US-05.08): la otra persona es el propietario y no hacen falta fotos. Desde el bug #738 el
  // alquiler acaba al dejarlo; recogerlo solo deja la taquilla libre. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  const returning = isReturnLeg(tracking);
  const other = returning ? owner.username : renter.username;

  async function run(action: Action) {
    if (running.current) return;
    running.current = true;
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
          `Listo. Hemos avisado a ${other} para que lo recoja.`,
        );
      } else if (action === 'release') {
        onUpdated(
          await releaseLocker(token, reservationId),
          `Hemos liberado la taquilla ${number}.`,
        );
      } else {
        onUpdated(
          await collectFromLocker(token, reservationId),
          returning
            ? `Listo. La taquilla ${number} ya está libre.`
            : `Listo. La taquilla ${number} ya está libre.`,
        );
      }
    } catch (requestError) {
      handleError(requestError);
    } finally {
      running.current = false;
      focusAfterAction.current = true;
      setBusy(null);
      setDialog(null);
    }
  }

  function handleError(requestError: unknown) {
    if (!(requestError instanceof ApiError)) {
      setError({ message: UNEXPECTED_MESSAGE, keepOnReload: false });
      return;
    }
    if (requestError.status === 401) {
      onUnauthorized();
      return;
    }
    const { message } = requestError;
    if (requestError.status !== 409) {
      setError({ message, keepOnReload: false });
    } else if (message === LOCKER_PHOTOS_MESSAGE || message === LOCKER_EXPIRED_MESSAGE) {
      // La pantalla estaba desfasada (otra pestaña, o pasaron las 2 h): se dice por qué y se recarga.
      setError({ message, keepOnReload: true });
      onReload();
    } else if (NO_LOCKERS_PATTERN.test(message)) {
      // No se asigna nada y la pantalla no cambia (criterio 4).
      setError({ message, keepOnReload: false });
    } else {
      onOutdated();
    }
  }

  const errorMessage = error?.message ?? null;
  const errorLine = errorMessage && (
    <p id={errorId} role="alert" className="field-error">
      {errorMessage}
    </p>
  );
  const describedByError = errorMessage ? errorId : undefined;
  const title = (text: string) => (
    <h2 id={titleId} ref={titleRef} tabIndex={-1}>
      {text}
    </h2>
  );

  // Quien lo ha devuelto en el armario: dónde lo ha dejado, por si tiene que volver (US-05.08).
  if (view === 'returned' && locker) {
    return (
      <p className="tracking-address">
        <Icon name="location_on" />
        <span>
          Taquilla {locker.number} de {locker.pickupPoint.name}, {locker.pickupPoint.address}
        </span>
      </p>
    );
  }

  if (view === 'collect' && locker) {
    return (
      <section className="tracking-locker" aria-labelledby={titleId}>
        {title('Recoger del armario')}
        <p>
          <strong>
            {item.title} {returning ? 'está' : 'sigue'} en la taquilla {locker.number} de{' '}
            {locker.pickupPoint.name}.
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
          aria-describedby={describedByError}
          onClick={() => setDialog('collect')}
        >
          Ya lo he recogido
        </button>
        {dialog === 'collect' && (
          <Modal
            title="Ya lo he recogido"
            onClose={() => setDialog(null)}
            closeDisabled={busy !== null}
          >
            <ConfirmBody
              question={`¿Has recogido el objeto de la taquilla ${locker.number}? No se puede deshacer`}
              text={
                returning
                  ? `El alquiler de «${item.title}» ya está finalizado desde que ${renter.username} lo dejó, y las 48 h para revisar cómo ha vuelto cuentan desde entonces. La taquilla quedará libre.`
                  : 'La taquilla quedará libre para otra persona.'
              }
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

  if (view === 'assigned' && locker && !expired) {
    return (
      <section className="tracking-locker" aria-labelledby={titleId}>
        {title('Armario del punto de recogida')}
        <p role="status">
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
            aria-describedby={describedByError}
            onClick={() => setDialog('deposit')}
          >
            Ya lo he dejado
          </button>
          <button
            type="button"
            className="button-secondary tracking-action"
            disabled={busy !== null}
            aria-describedby={describedByError}
            onClick={() => void run('release')}
          >
            {busy === 'release' ? 'Liberando…' : 'Ya no lo dejaré en el armario'}
          </button>
        </div>
        {dialog === 'deposit' && (
          <Modal
            title="Ya lo he dejado"
            onClose={() => setDialog(null)}
            closeDisabled={busy !== null}
          >
            <ConfirmBody
              question={`¿Has dejado el objeto en la taquilla ${locker.number}? No se puede deshacer`}
              text={
                returning
                  ? `${other} recibirá un aviso para recogerlo en ${locker.pickupPoint.name}. Al dejarlo, el alquiler pasa a «Finalizada».`
                  : `${other} recibirá un aviso para recoger «${item.title}» en ${locker.pickupPoint.name}.`
              }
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

  // Pedir una taquilla (también cuando la guardada ha pasado su hora). En la ida, sin las fotos del
  // estado (US-09.02), desactivado y con el motivo; la vuelta no las pide (contrato de #592).
  const waitingPhotos = !returning && !tracking.deliveryPhotosConfirmed;
  const showPhotosLine = waitingPhotos && errorMessage !== LOCKER_PHOTOS_MESSAGE;
  const showExpiredLine = expired && errorMessage !== LOCKER_EXPIRED_MESSAGE;
  const hintId = `${errorId}-aviso`;
  const hint = showPhotosLine
    ? LOCKER_PHOTOS_MESSAGE
    : showExpiredLine
      ? LOCKER_EXPIRED_MESSAGE
      : null;
  return (
    <section className="tracking-locker" aria-labelledby={titleId}>
      {title('Armario del punto de recogida')}
      {returning ? (
        <>
          <p>
            Devuelve el objeto en una taquilla del punto de recogida y {other} lo recogerá cuando
            quiera.
          </p>
          {tracking.pickupAddress && (
            <p className="tracking-locker-address">
              <Icon name="location_on" />
              <span>{tracking.pickupAddress}</span>
            </p>
          )}
        </>
      ) : (
        <p>
          Si no quieres quedar con {other}, deja el objeto en una taquilla del punto de recogida
          para que lo recoja cuando quiera.
        </p>
      )}
      {hint && (
        <p id={hintId} className="field-error">
          {hint}
        </p>
      )}
      {errorLine}
      <button
        type="button"
        className="button-primary tracking-action"
        disabled={busy !== null || waitingPhotos}
        aria-describedby={
          [hint ? hintId : null, describedByError ?? null].filter(Boolean).join(' ') || undefined
        }
        onClick={() => void run('request')}
      >
        {busy === 'request'
          ? 'Buscando taquilla…'
          : returning
            ? 'Devolver en el armario'
            : 'Dejar en el armario'}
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
