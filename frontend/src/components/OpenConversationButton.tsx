// Generado con asistencia de IA (Claude) – pendiente de revisar por Max
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { openConversation, type ConversationTarget } from '../services/conversationService';
import { Icon } from './Icon';

const OPEN_ERROR = 'No hemos podido abrir la conversación. Inténtalo de nuevo.';

type OpenConversationButtonProps = {
  target: ConversationTarget;
  // Dónde vuelve quien aún no ha iniciado sesión después de hacerlo.
  returnTo: string;
  // Más contexto para el lector de pantalla: «Enviar mensaje a ana».
  label?: string;
};

// «Enviar mensaje» (US-06.01, #525): abre —o recupera— la conversación y va a ella. Se usa en la
// ficha del objeto y en el detalle de una solicitud. Sin sesión, lleva al login y vuelve.
export function OpenConversationButton({ target, returnTo, label }: OpenConversationButtonProps) {
  const { session, clearSession } = useAuth();
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    if (!session) {
      void navigate('/login', { state: { from: returnTo } });
      return;
    }
    setOpening(true);
    setError(null);
    try {
      const { id } = await openConversation(session.token, target);
      void navigate(`/mensajes/${encodeURIComponent(id)}`);
    } catch (requestError) {
      setOpening(false);
      if (requestError instanceof ApiError && requestError.status === 401) {
        clearSession();
      } else if (
        requestError instanceof ApiError &&
        [403, 404].includes(requestError.status) &&
        requestError.message
      ) {
        // Los textos de la API ya están en español: «No puedes enviarte mensajes a ti mismo.»…
        setError(requestError.message);
      } else {
        setError(OPEN_ERROR);
      }
    }
  }

  return (
    <div className="chat-open">
      <button
        type="button"
        className="button-secondary chat-open-button"
        onClick={() => void open()}
        disabled={opening}
        aria-label={label}
      >
        <Icon name="chat" />
        {opening ? 'Abriendo…' : 'Enviar mensaje'}
      </button>
      {error && (
        <p role="alert" className="form-error chat-open-error">
          {error}
        </p>
      )}
    </div>
  );
}
