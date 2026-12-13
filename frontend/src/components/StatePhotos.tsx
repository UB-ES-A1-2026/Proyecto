// Las fotos del estado del objeto en «Entrega de {objeto}»: las de la entrega (US-09.02, #77) y, con
// el alquiler finalizado, las de la devolución al lado para compararlas (US-09.03, #448; tarea #498).
// Wireframes: docs/wireframes/US-09.02-check-in-out y US-09.03-fotos-devolucion.
// Generado con asistencia de IA (Claude) – pendiente de revisión
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import type { DeliveryTracking } from '../services/deliveryTrackingService';
import {
  getStatePhotos,
  type PhotoPhase,
  type StatePhotoPhase,
  type StatePhotos as StatePhotosData,
} from '../services/statePhotoService';
import { formatStepTime, returnDeadline } from '../utils/deliveryTracking';
import { Icon } from './Icon';
import { MAX_PHOTOS, StatePhotoBlock } from './StatePhotoBlock';

const LOAD_ERROR_MESSAGE = 'No hemos podido cargar las fotos del estado del objeto.';

type StatePhotosProps = {
  tracking: DeliveryTracking;
  // Si aún no han pasado 48 h desde la devolución.
  returnOpen: boolean;
  // Tras «Confirmar fotos», para que el seguimiento se ponga al día.
  onConfirmed: () => void;
};

export function StatePhotos({ tracking, returnOpen, onConfirmed }: StatePhotosProps) {
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const { reservationId, role, mode, deliveryPhotosConfirmed } = tracking;
  const owner = tracking.owner.username;
  const renter = tracking.renter.username;
  const finished = tracking.reservationStatus === 'finished';
  const isOwner = role === 'owner';
  const [photos, setPhotos] = useState<StatePhotosData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  // Solo vale la última respuesta: si se piden dos seguidas, la antigua se ignora.
  const lastRequest = useRef(0);
  // Las de la devolución no salen en el seguimiento: cuando avisa de un cambio, el arrendatario las
  // vuelve a pedir. Una vez confirmadas ya no cambian, y el propietario es quien las cambia: ninguno
  // de los dos las vuelve a pedir en cada recarga (revisión de Marc en #503).
  const waitingReturn = role === 'renter' && finished && !photos?.return?.confirmedAt;
  const refreshKey = waitingReturn ? tracking : null;
  // El arrendatario solo ve las fotos ya confirmadas; el rider, ninguna (la API le da 403).
  const shouldLoad = isOwner || (role === 'renter' && (deliveryPhotosConfirmed || finished));

  const load = useCallback(() => {
    if (!token || !shouldLoad) return;
    const request = ++lastRequest.current;
    getStatePhotos(token, reservationId)
      .then((loaded) => {
        if (request !== lastRequest.current) return;
        setPhotos(loaded);
        setLoadFailed(false);
      })
      .catch((error: unknown) => {
        if (request !== lastRequest.current) return;
        if (error instanceof ApiError && error.status === 401) clearSession();
        else setLoadFailed(true);
      });
  }, [token, shouldLoad, reservationId, clearSession]);

  useEffect(() => {
    load();
  }, [load, deliveryPhotosConfirmed, finished, refreshKey]);

  const update = useCallback(
    (phase: PhotoPhase, change: (current: StatePhotoPhase) => StatePhotoPhase) => {
      // Una lista pedida antes de este cambio no lo traería.
      lastRequest.current += 1;
      setPhotos(
        (current) => current && { ...current, [phase]: current[phase] && change(current[phase]) },
      );
    },
    [],
  );

  if (!shouldLoad) return null;
  if (loadFailed && !photos) {
    return (
      <p role="alert" className="form-error manage-notice">
        <Icon name="error" />
        {LOAD_ERROR_MESSAGE}
      </p>
    );
  }
  if (!photos || !token) return null;

  const { delivery, return: returned } = photos;
  const deadline = returnDeadline(tracking);

  const blocked =
    mode === 'rider'
      ? 'el rider no podrá recogerlo'
      : `${renter} no podrá marcar «Ya tengo el objeto»`;
  const afterDelivery =
    mode === 'rider'
      ? `${renter} las verá en su «Ver entrega» y el rider ya podrá recogerlo.`
      : `${renter} las verá en su «Ver entrega» y ya podrá marcar que tiene el objeto.`;

  // Fuera del plazo de cambiarlas y sin ninguna (alquileres de antes de US-09.02): nada.
  const showDelivery =
    delivery.canEdit || (delivery.photos.length > 0 && (isOwner || delivery.confirmedAt !== null));
  // El propietario, desde que se lo devuelven; el arrendatario, cuando están confirmadas.
  const showReturn =
    returned !== undefined &&
    finished &&
    (isOwner ? deadline !== null || returned.photos.length > 0 : returned.confirmedAt !== null);

  function returnNote(phase: StatePhotoPhase): string | null {
    if (!isOwner || phase.canEdit || phase.confirmedAt !== null || !deadline) return null;
    const closed = returnOpen
      ? 'La fianza ya está resuelta: no se pueden subir fotos de la devolución.'
      : `El plazo para subir las fotos terminó el ${formatStepTime(deadline)}.`;
    return phase.photos.length > 0
      ? `${closed} No las confirmaste a tiempo: ${renter} no las ve.`
      : closed;
  }

  return (
    <div className="tracking-photo-phases">
      {showDelivery && (
        <StatePhotoBlock
          phase="delivery"
          title="Fotos de la entrega"
          data={delivery}
          token={token}
          reservationId={reservationId}
          confirmedBy={isOwner ? null : owner}
          intro={`Antes de entregar el objeto, sube de 1 a ${MAX_PHOTOS} fotos de cómo está. Hasta que las confirmes, ${blocked}.`}
          afterConfirm={afterDelivery}
          confirmedMessage="Fotos confirmadas. Ya puedes entregar el objeto."
          photoLabel={(order) => `Foto ${order} del estado del objeto`}
          onChange={update}
          onReload={load}
          onConfirmed={onConfirmed}
        />
      )}
      {showReturn && (
        <StatePhotoBlock
          phase="return"
          title="Fotos de la devolución"
          data={returned}
          token={token}
          reservationId={reservationId}
          confirmedBy={isOwner ? null : owner}
          intro={`Sube de 1 a ${MAX_PHOTOS} fotos de cómo ha vuelto el objeto, por si hay que demostrar un daño. Son opcionales.${
            returned.editableUntil
              ? ` Tienes hasta el ${formatStepTime(returned.editableUntil)}.`
              : ''
          }`}
          note={returnNote(returned)}
          afterConfirm={`${renter} las verá en su «Ver entrega».`}
          confirmedMessage="Fotos confirmadas."
          photoLabel={(order) => `Foto ${order} de la devolución`}
          onChange={update}
          onReload={load}
          onConfirmed={onConfirmed}
        >
          {isOwner &&
            returned.confirmedAt !== null &&
            returnOpen &&
            deadline &&
            // Con una incidencia abierta o la fianza resuelta no hay nada que abrir. Si la API aún no
            // lo dice, se enseña dentro del plazo.
            returned.canOpenIncident !== false && (
              <p>
                ¿Ha vuelto mal?{' '}
                <Link to={`/mis-solicitudes?solicitud=${encodeURIComponent(reservationId)}`}>
                  Abre una incidencia en «Mis solicitudes»
                </Link>{' '}
                antes del {formatStepTime(deadline)}.
              </p>
            )}
        </StatePhotoBlock>
      )}
    </div>
  );
}
