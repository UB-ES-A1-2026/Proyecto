// Generado con asistencia de IA (Claude)
import type { RentalDates } from '../components/RentalRequest';
import {
  isDeliveryErrorField,
  type DeliveryDraft,
  type DeliveryErrors,
  type DeliverySelection,
} from './deliveryDraft';

// Las fechas elegidas viajan en la dirección (`?inicio=2026-12-05&fin=2026-12-06`) entre la ficha y
// la página «Confirmar y pagar» (US-07.01): recargar o volver atrás no las pierde.

function isIsoDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

// Las fechas de la dirección, o null si falta alguna o no es una fecha real.
export function rentalDatesFrom(params: URLSearchParams): RentalDates | null {
  const startDate = params.get('inicio');
  const endDate = params.get('fin');
  return isIsoDate(startDate) && isIsoDate(endDate) ? { startDate, endDate } : null;
}

export function rentalDatesSearch({ startDate, endDate }: RentalDates): string {
  return new URLSearchParams({ inicio: startDate, fin: endDate }).toString();
}

// La entrega elegida (US-05.01) viaja en el estado del historial entre la ficha y «Confirmar y
// pagar»: lleva la dirección de entrega de quien alquila, que no debe ir en la dirección web.
export function deliverySelectionFrom(state: unknown): DeliverySelection | null {
  if (typeof state !== 'object' || state === null || !('delivery' in state)) return null;
  const { delivery } = state as { delivery: unknown };
  if (typeof delivery !== 'object' || delivery === null || !('mode' in delivery)) return null;
  const { mode } = delivery as { mode: unknown };
  return mode === 'home' || mode === 'rider' || mode === 'pickup_point'
    ? (delivery as DeliverySelection)
    : null;
}

export function deliveryDraftFrom(state: unknown): DeliveryDraft | undefined {
  if (typeof state !== 'object' || state === null || !('deliveryDraft' in state)) return undefined;
  const { deliveryDraft } = state as { deliveryDraft: unknown };
  return typeof deliveryDraft === 'object' && deliveryDraft !== null
    ? (deliveryDraft as DeliveryDraft)
    : undefined;
}

// US-05.06 (#587): generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026.
// El error de la entrega con el que «Confirmar y pagar» vuelve a la ficha («Cambiar la entrega»):
// la ficha abre el paso «Entrega» con el error debajo de su campo.
export function deliveryErrorsFrom(state: unknown): DeliveryErrors | undefined {
  if (typeof state !== 'object' || state === null || !('deliveryErrors' in state)) return undefined;
  const { deliveryErrors } = state as { deliveryErrors: unknown };
  if (typeof deliveryErrors !== 'object' || deliveryErrors === null) return undefined;
  const errors: DeliveryErrors = {};
  for (const [field, message] of Object.entries(deliveryErrors)) {
    if (isDeliveryErrorField(field) && typeof message === 'string') errors[field] = message;
  }
  return Object.keys(errors).length > 0 ? errors : undefined;
}
