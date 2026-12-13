// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/11/2026
// Apartado «Entrega» de publicar y editar un objeto (US-05.01, T27 #307). Lo comparten
// PublishItemPage y EditItemDialog, con los mismos textos y reglas que el backend (#321).
import type { IconName } from '../components/Icon';

export type DeliveryModes = {
  homeDelivery: boolean;
  riderDelivery: boolean;
  pickupPointDelivery: boolean;
};

// Nombres validados en el wireframe de US-05.01 (12/11/2026).
export const DELIVERY_MODE_LABELS: Record<keyof DeliveryModes, string> = {
  homeDelivery: 'Recoger en casa del propietario',
  riderDelivery: 'Entrega por rider',
  pickupPointDelivery: 'Punto de recogida',
};

export const DELIVERY_MODE_ICONS: Record<keyof DeliveryModes, IconName> = {
  homeDelivery: 'home',
  riderDelivery: 'directions_bike',
  pickupPointDelivery: 'pin_drop',
};

export const DELIVERY_MODE_FIELDS = Object.keys(DELIVERY_MODE_LABELS) as (keyof DeliveryModes)[];

export const ADDRESS_MAX = 200;
export const NO_DELIVERY_MODE_ERROR = 'Elige al menos un modo de entrega.';
export const ADDRESS_ERROR = 'El campo "dirección" no es correcto, revísalo.';
export const DELIVERY_HINT = 'Marca todas las formas que ofreces. El arrendatario elegirá una.';
export const ADDRESS_HINT =
  'Solo la ves tú. Si el arrendatario elige recogerlo en tu casa, la verá cuando aceptes su solicitud; con rider, solo la ve el rider.';
export const PICKUP_ONLY_HINT = 'Solo punto de recogida: no hace falta tu dirección.';

// La dirección solo hace falta (y solo se ve) con recogida en casa o con rider.
export function needsAddress(modes: DeliveryModes): boolean {
  return modes.homeDelivery || modes.riderDelivery;
}

// Franjas en que el propietario acepta entregas por rider (US-02.05, #613): las seis de 2 horas de
// la solicitud (deliverySlots.ts del backend). Por defecto, todas; los objetos antiguos, también.
export const DELIVERY_SLOTS: readonly string[] = [
  '09:00-11:00',
  '11:00-13:00',
  '13:00-15:00',
  '15:00-17:00',
  '17:00-19:00',
  '19:00-21:00',
];
export const RIDER_SLOTS_LABEL = 'Franjas en que puedes entregar';
export const RIDER_SLOTS_HINT =
  'Quita las horas en que no estás en casa. Valen para todos los días.';
export const NO_RIDER_SLOT_ERROR = 'Elige al menos una franja de entrega.';

// En el orden del día y sin valores que no sean franjas, para comparar y para enviarlas.
export function sortRiderSlots(slots: readonly string[]): string[] {
  return DELIVERY_SLOTS.filter((slot) => slots.includes(slot));
}

// Las franjas seguidas se juntan (wireframe US-02.05, pantalla 5): «de 17:00 a 21:00»,
// «de 09:00 a 11:00 y de 17:00 a 21:00». Sin lista (objeto antiguo), todas.
export function formatRiderSlots(slots: readonly string[] | null | undefined): string {
  const ranges: [string, string][] = [];
  for (const slot of sortRiderSlots(slots ?? DELIVERY_SLOTS)) {
    const [start, end] = slot.split('-');
    const last = ranges.at(-1);
    if (last && last[1] === start) last[1] = end;
    else ranges.push([start, end]);
  }
  const parts = ranges.map(([start, end]) => `de ${start} a ${end}`);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}`;
}

export type DeliveryErrors = { deliveryModes?: string; address?: string; riderSlots?: string };

export function validateDelivery(
  modes: DeliveryModes,
  address: string,
  riderSlots: readonly string[] = DELIVERY_SLOTS,
): DeliveryErrors {
  const errors: DeliveryErrors = {};
  if (!modes.homeDelivery && !modes.riderDelivery && !modes.pickupPointDelivery) {
    errors.deliveryModes = NO_DELIVERY_MODE_ERROR;
  }
  const trimmed = address.trim();
  if (needsAddress(modes) && (trimmed.length === 0 || trimmed.length > ADDRESS_MAX)) {
    errors.address = ADDRESS_ERROR;
  }
  if (modes.riderDelivery && sortRiderSlots(riderSlots).length === 0) {
    errors.riderSlots = NO_RIDER_SLOT_ERROR;
  }
  return errors;
}
