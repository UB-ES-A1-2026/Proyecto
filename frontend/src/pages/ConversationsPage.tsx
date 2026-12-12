// Generado con asistencia de IA (Claude) – revisado por Max, 12/12/2026
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../components/Icon';
import { UserAvatar } from '../components/UserAvatar';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { listConversations, type ConversationSummary } from '../services/conversationService';
import { formatDayLabel, formatMessageTime } from '../utils/chat';

// Textos de los criterios de US-06.02 y del wireframe.
const EMPTY_MESSAGE = 'Todavía no tienes conversaciones.';
const LOAD_ERROR = 'No hemos podido cargar tus mensajes. Inténtalo de nuevo más tarde.';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; conversations: ConversationSummary[] };

// El rol «status» va en un contenedor: puesto en el `ul`, le quitaba la semántica de lista (bug #619).
function ConversationsSkeleton() {
  return (
    <div role="status">
      <p className="manage-visually-hidden">Cargando tus mensajes…</p>
      <ul className="conversation-list" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <li key={index} className="conversation-row conversation-row-skeleton">
            <span className="skeleton conversation-skeleton-avatar" />
            <span className="conversation-text">
              <span className="skeleton manage-skeleton-title" />
              <span className="skeleton manage-skeleton-line" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// «Mensajes» (US-06.02, #70 · #526): las conversaciones de la persona con sesión, con la otra
// persona y el objeto. El orden (del mensaje más reciente al más antiguo) lo da la API. Al pulsar
// una se abre la conversación de US-06.01.
export function ConversationsPage() {
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const myId = session?.user.id ?? '';
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  const load = useCallback(() => {
    if (!token) return;
    listConversations(token)
      .then((conversations) => setState({ status: 'success', conversations }))
      .catch((requestError: unknown) => {
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
        } else {
          setState({
            status: 'error',
            message:
              requestError instanceof ApiError && requestError.status === 0
                ? requestError.message
                : LOAD_ERROR,
          });
        }
      });
  }, [token, clearSession]);

  useEffect(() => {
    load();
  }, [load]);

  function retry() {
    setState({ status: 'loading' });
    load();
  }

  return (
    <section className="conversations">
      <div className="page-header">
        <div>
          <h1 className="page-title">Mensajes</h1>
          <p className="page-subtitle">Tus conversaciones con otros vecinos.</p>
        </div>
      </div>
      {state.status === 'loading' && <ConversationsSkeleton />}
      {state.status === 'error' && (
        <div className="empty-state card manage-empty">
          <Icon name="warning" />
          <p role="alert">{state.message}</p>
          <button type="button" className="button-secondary" onClick={retry}>
            Reintentar
          </button>
        </div>
      )}
      {state.status === 'success' &&
        (state.conversations.length === 0 ? (
          <div className="empty-state card manage-empty">
            <Icon name="chat" />
            <p>{EMPTY_MESSAGE}</p>
          </div>
        ) : (
          <ul className="conversation-list stagger">
            {state.conversations.map(({ id, item, otherUser, lastMessage }) => (
              <li key={id}>
                <Link
                  to={`/mensajes/${encodeURIComponent(id)}`}
                  className="conversation-row card card-hover"
                >
                  <UserAvatar username={otherUser.username} photo={otherUser.photo} size={2.5} />
                  <span className="conversation-text">
                    <span className="conversation-top">
                      <span className="conversation-name">{otherUser.username}</span>
                      <time className="conversation-time" dateTime={lastMessage.sentAt}>
                        {formatDayLabel(lastMessage.sentAt)},{' '}
                        {formatMessageTime(lastMessage.sentAt)}
                      </time>
                    </span>
                    <span className="conversation-item">{item.title}</span>
                    <span className="conversation-snippet">
                      {lastMessage.author.id === myId ? 'Tú: ' : ''}
                      {lastMessage.text}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}
