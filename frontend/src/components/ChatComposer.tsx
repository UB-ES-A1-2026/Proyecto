// Generado con asistencia de IA (Claude) – pendiente de revisar por Max
// Mejora #716: el campo crece sin barra de scroll hasta unas 6 líneas. Generado con asistencia de
// IA – revisado por Max, 13/12/2026
import { useId, useLayoutEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { MESSAGE_MAX_LENGTH } from '../services/conversationService';
import { Icon } from './Icon';

// A partir de aquí se enseña cuántos caracteres quedan.
export const COUNTER_FROM = 900;
export const TOO_LONG_MESSAGE = `El mensaje puede tener como máximo ${MESSAGE_MAX_LENGTH} caracteres.`;

type ChatComposerProps = {
  value: string;
  onChange: (value: string) => void;
  // Recibe el texto ya recortado. Solo se llama con texto válido (1 a 1000 caracteres).
  onSubmit: (text: string) => void;
  // Error del último envío: el texto se conserva en el campo.
  error: string | null;
  autoFocus?: boolean;
};

// Campo de mensaje de US-06.01 (#525): «Enter» envía, «Mayús + Enter» salta de línea, y el campo
// crece hasta unas 6 líneas (mejora #716): hasta ahí sin barra de scroll y, a partir de ahí, con ella.
// Vacío (o solo espacios), «Enviar» no hace nada.
export function ChatComposer({ value, onChange, onSubmit, error, autoFocus }: ChatComposerProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const hintId = useId();
  const errorId = useId();
  const trimmed = value.trim();
  const tooLong = trimmed.length > MESSAGE_MAX_LENGTH;
  const canSend = trimmed.length > 0 && !tooLong;
  const showCounter = value.length >= COUNTER_FROM;

  // Crece con el texto; el tope (6 líneas) lo pone el CSS. La altura incluye el borde: sin él, el
  // texto no cabía por un par de píxeles y salía la barra de scroll desde la primera línea.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    const border = input.offsetHeight - input.clientHeight;
    const wanted = input.scrollHeight + border;
    const max = Number.parseFloat(getComputedStyle(input).maxHeight);
    input.style.height = `${wanted}px`;
    // La barra solo aparece cuando el texto ya no cabe en las 6 líneas.
    input.style.overflowY = Number.isFinite(max) && wanted > max ? 'auto' : 'hidden';
  }, [value]);

  // Quien escribe en un ordenador empieza a escribir sin tocar el campo. En el móvil no se abre el
  // teclado solo.
  useLayoutEffect(() => {
    if (autoFocus && window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus();
  }, [autoFocus]);

  function submit() {
    if (!canSend) return;
    onSubmit(trimmed);
    // El botón se lleva el foco al pulsarlo: se devuelve al campo para seguir escribiendo.
    inputRef.current?.focus();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // isComposing: no se envía al confirmar una letra con acento o un carácter del IME.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  const describedBy = [error ? errorId : null, showCounter ? hintId : null].filter(Boolean);

  return (
    <form className="chat-composer" onSubmit={handleSubmit} noValidate>
      {error && (
        <p id={errorId} role="alert" className="chat-composer-error">
          <Icon name="error" size="1rem" />
          {error}
        </p>
      )}
      <div className="chat-composer-row">
        <label htmlFor={`${hintId}-input`} className="manage-visually-hidden">
          Mensaje
        </label>
        <textarea
          id={`${hintId}-input`}
          ref={inputRef}
          className="chat-input"
          rows={1}
          value={value}
          placeholder="Escribe un mensaje…"
          enterKeyHint="send"
          aria-invalid={error || tooLong ? true : undefined}
          aria-describedby={describedBy.length > 0 ? describedBy.join(' ') : undefined}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button type="submit" className="chat-send" disabled={!canSend}>
          <Icon name="send" size="1.125rem" />
          <span>Enviar</span>
        </button>
      </div>
      {showCounter && (
        <p id={hintId} aria-live="polite" className={`chat-counter${tooLong ? ' is-over' : ''}`}>
          {tooLong
            ? `${TOO_LONG_MESSAGE} Llevas ${trimmed.length}.`
            : `${trimmed.length} / ${MESSAGE_MAX_LENGTH}`}
        </p>
      )}
    </form>
  );
}
