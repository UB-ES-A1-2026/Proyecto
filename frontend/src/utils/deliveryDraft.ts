// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/11/2026
// Estado del paso «Entrega» de la solicitud de alquiler (US-05.01, #282), compartido entre
// RentalRequest y DeliveryStep.
import type { DeliveryMode, PickupPoint } from '../services/deliveryService';

// Lo que el usuario lleva elegido. Vive en RentalRequest para no perderlo al volver atrás.
export type DeliveryDraft = {
  mode: DeliveryMode | '';
  slot: string;
  address: string;
  neighborhood: string;
  pickupPointId: string;
};

export const EMPTY_DELIVERY_DRAFT: DeliveryDraft = {
  mode: '',
  slot: '',
  address: '',
  neighborhood: '',
  pickupPointId: '',
};

// Lo que pasa al resumen: ya validado y con los datos que hay que enseñar.
export type DeliverySelection =
  | { mode: 'home' }
  | { mode: 'pickup_point'; pickupPoint: PickupPoint }
  | { mode: 'rider'; slot: string; address: string; neighborhood: string; fee: string };

// Errores por campo, con los mismos nombres que el `field` de la API.
export type DeliveryErrors = Partial<
  Record<
    'deliveryMode' | 'slot' | 'deliveryAddress' | 'deliveryNeighborhood' | 'pickupPointId',
    string
  >
>;

export const DELIVERY_ERROR_FIELDS: readonly (keyof DeliveryErrors)[] = [
  'deliveryMode',
  'slot',
  'deliveryAddress',
  'deliveryNeighborhood',
  'pickupPointId',
];

// US-05.06 (#587): generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026.
// El borrador con el que se vuelve al paso «Entrega» desde «Confirmar y pagar» cuando la API rechaza
// un campo de la entrega. Si el rechazado es la hora (p. ej. «Esa hora de entrega no está
// disponible.»), se vacía para que se elija otra.
export function draftFromSelection(
  selection: DeliverySelection,
  rejectedField?: keyof DeliveryErrors,
): DeliveryDraft {
  const draft: DeliveryDraft = { ...EMPTY_DELIVERY_DRAFT, mode: selection.mode };
  if (selection.mode === 'pickup_point') {
    draft.pickupPointId = rejectedField === 'pickupPointId' ? '' : selection.pickupPoint.id;
  } else if (selection.mode === 'rider') {
    draft.slot = rejectedField === 'slot' ? '' : selection.slot;
    draft.address = selection.address;
    draft.neighborhood = selection.neighborhood;
  }
  return draft;
}

export function isDeliveryErrorField(field: string | undefined): field is keyof DeliveryErrors {
  return DELIVERY_ERROR_FIELDS.some((deliveryField) => deliveryField === field);
}
