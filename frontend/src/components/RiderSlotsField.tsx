// «Franjas en que puedes entregar» (US-02.05, #613): generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026
// Sale debajo de «Entrega por rider» al publicar (PublishItemPage) y al editar (EditItemDialog).
import type { Ref } from 'react';
import {
  DELIVERY_SLOTS,
  RIDER_SLOTS_HINT,
  RIDER_SLOTS_LABEL,
  sortRiderSlots,
} from '../utils/delivery';

type RiderSlotsFieldProps = {
  idPrefix: string;
  slots: readonly string[];
  error?: string;
  // La primera casilla: recibe el foco si falla, como los demás campos del formulario.
  firstRef?: Ref<HTMLInputElement>;
  onChange: (slots: string[]) => void;
};

export function RiderSlotsField({
  idPrefix,
  slots,
  error,
  firstRef,
  onChange,
}: RiderSlotsFieldProps) {
  const hintId = `${idPrefix}-riderSlots-hint`;
  const errorId = `${idPrefix}-riderSlots-error`;

  function toggle(slot: string, checked: boolean) {
    onChange(sortRiderSlots(checked ? [...slots, slot] : slots.filter((value) => value !== slot)));
  }

  return (
    <fieldset
      className="publish-fieldset rider-slots"
      aria-describedby={error ? `${hintId} ${errorId}` : hintId}
    >
      <legend className="rider-slots-title">{RIDER_SLOTS_LABEL}</legend>
      <p id={hintId} className="field-hint">
        {RIDER_SLOTS_HINT}
      </p>
      <div className="rider-slots-grid">
        {DELIVERY_SLOTS.map((slot, index) => (
          <label key={slot} className="publish-option rider-slot">
            <span className="publish-option-text">{slot}</span>
            <input
              ref={index === 0 ? firstRef : undefined}
              type="checkbox"
              name="riderSlots"
              value={slot}
              checked={slots.includes(slot)}
              aria-invalid={error ? true : undefined}
              onChange={(event) => toggle(slot, event.target.checked)}
            />
          </label>
        ))}
      </div>
      {error && (
        <p id={errorId} className="field-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}
