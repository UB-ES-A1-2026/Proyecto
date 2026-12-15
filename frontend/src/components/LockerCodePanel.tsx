// Recoger el objeto del armario con el código QR (US-05.07, #591; tarea #660), según el wireframe
// aprobado el 14/12 y el contrato de #591. El arrendatario, con el objeto en la taquilla, pide el
// código; se enseña el QR (la URL de la pantalla del armario) y, debajo, el mismo código en grande.
// El código vive solo en el estado de este bloque: en la BD solo queda su hash, así que recargar o
// un cambio por tiempo real no generan otro. Generado con asistencia de IA – revisado por Max, 14/12/2026
// Tarea #661 (US-05.09, #593): también en la vuelta, para el propietario, con el aviso de las 48 h. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../services/apiClient';
import {
  requestLockerCode,
  type DeliveryTracking,
  type LockerCode,
} from '../services/deliveryTrackingService';
import {
  formatLockerCode,
  formatLockerTime,
  LOCKER_NOT_IN_MESSAGE,
  lockerKioskPath,
} from '../utils/deliveryTracking';
import { Icon } from './Icon';
import { QrCode } from './QrCode';

const UNEXPECTED_MESSAGE = 'Ha ocurrido un error inesperado.';

type LockerCodePanelProps = {
  tracking: DeliveryTracking;
  token: string;
  // Al pedir el código, para que la página quite sus avisos.
  onStart: () => void;
  // 409: el objeto ya no está en la taquilla (o aún no): se recarga el seguimiento.
  onReload: () => void;
  onUnauthorized: () => void;
};

export function LockerCodePanel({
  tracking,
  token,
  onStart,
  onReload,
  onUnauthorized,
}: LockerCodePanelProps) {
  const [code, setCode] = useState<LockerCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // El estado de React tarda un render: esto para el segundo clic de un doble clic.
  const running = useRef(false);
  const titleId = useId();
  const errorId = useId();
  const { item, locker } = tracking;

  // A la hora de `expiresAt`, el código pasa a caducado sin recargar.
  const expiresAt = code ? Date.parse(code.expiresAt) : null;
  useEffect(() => {
    if (expiresAt === null || expiresAt <= now) return undefined;
    const timer = setTimeout(() => setNow(Date.now()), expiresAt - now + 50);
    return () => clearTimeout(timer);
  }, [expiresAt, now]);

  if (!locker) return null;
  const expired = expiresAt !== null && expiresAt <= now;

  async function generate() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    onStart();
    try {
      const generated = await requestLockerCode(token, tracking.reservationId);
      setCode(generated);
      setNow(Date.now());
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        onUnauthorized();
        return;
      }
      if (requestError instanceof ApiError && requestError.status === 409) {
        // El propietario lo ha sacado o aún no lo ha dejado: se dice y se enseña lo que haya.
        setCode(null);
        setError(requestError.message || LOCKER_NOT_IN_MESSAGE);
        onReload();
        return;
      }
      setError(UNEXPECTED_MESSAGE);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const describedBy = error ? errorId : undefined;
  const generateButton = (text: string, className: string) => (
    <button
      type="button"
      className={`${className} tracking-action`}
      disabled={busy}
      aria-describedby={describedBy}
      onClick={() => void generate()}
    >
      {busy ? 'Generando el código…' : text}
    </button>
  );

  // En la vuelta (US-05.09) abrir la taquilla no cambia el alquiler: desde el bug #738 ya está
  // «Finalizada» desde que lo dejaron (si se dejó antes del arreglo, finaliza al abrir).
  const returnNote =
    locker.leg !== 'return'
      ? null
      : tracking.reservationStatus === 'finished'
        ? 'El alquiler ya está «Finalizada»: las 48 h para revisar cómo ha vuelto cuentan desde que lo dejaron.'
        : 'Cuando abras la taquilla, el alquiler pasará a «Finalizada» y tendrás 48 h para revisar cómo ha vuelto.';

  const pickupPointId = code?.locker.pickupPoint.id ?? locker.pickupPoint.id;
  const kioskPath = code ? lockerKioskPath(pickupPointId, code.code) : null;

  return (
    <section className="tracking-locker" aria-labelledby={titleId}>
      <h2 id={titleId}>Recoger del armario</h2>
      <p>
        <strong>
          {item.title} está en la taquilla {locker.number} de {locker.pickupPoint.name}.
        </strong>
      </p>
      <p className="tracking-locker-address">
        <Icon name="location_on" />
        <span>{locker.pickupPoint.address}</span>
      </p>

      {code && kioskPath && !expired ? (
        <>
          <div className="locker-code">
            <QrCode
              value={`${window.location.origin}${kioskPath}`}
              label={`Código QR para abrir la taquilla ${code.locker.number}`}
            />
            <p className="locker-code-text">{formatLockerCode(code.code)}</p>
          </div>
          <p className="field-hint">
            Válido hasta las {formatLockerTime(code.expiresAt)}. Escríbelo en la pantalla del
            armario o enséñale el QR.
          </p>
          <p className="field-hint">Si sales de esta página, tendrás que pedir otro.</p>
          {returnNote && <p className="field-hint">{returnNote}</p>}
          {error && (
            <p id={errorId} role="alert" className="field-error">
              {error}
            </p>
          )}
          <div className="tracking-locker-actions">
            {generateButton('Pedir otro código', 'button-secondary')}
            <a
              href={kioskPath}
              target="_blank"
              rel="noopener noreferrer"
              className="locker-code-link"
            >
              Ir a la pantalla del armario
            </a>
          </div>
        </>
      ) : expired ? (
        <>
          <p role="status" className="field-error">
            El código ha caducado. Pide otro para abrir la taquilla.
          </p>
          {error && (
            <p id={errorId} role="alert" className="field-error">
              {error}
            </p>
          )}
          {generateButton('Pedir otro código', 'button-secondary')}
        </>
      ) : (
        <>
          <p>Para abrirla, enseña el código QR o escribe el código en la pantalla del armario.</p>
          {error && (
            <p id={errorId} role="alert" className="field-error">
              {error}
            </p>
          )}
          {generateButton('Mostrar el código', 'button-primary')}
        </>
      )}
    </section>
  );
}
