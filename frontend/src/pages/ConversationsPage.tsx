// Generado con asistencia de IA (Claude) – revisado por Max, 12/12/2026
// Mejora #716: lista y conversación en la misma pantalla. Generado con asistencia de IA – revisado
// por Max, 13/12/2026
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { Icon } from '../components/Icon';
import { UserAvatar } from '../components/UserAvatar';
import { useAuth } from '../context/useAuth';
import { useWideLayout } from '../hooks/useWideLayout';
import { ApiError } from '../services/apiClient';
import { listConversations, type ConversationSummary } from '../services/conversationService';
import { formatDayLabel, formatMessageTime } from '../utils/chat';
import { ConversationView } from './ConversationPage';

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
// Mejora #716: en pantallas anchas, lista y conversación juntas, como «Mis solicitudes» (mismo
// hook y mismo corte de 1360 px). En el móvil y en pantallas estrechas, la lista y, al abrir una, la
// conversación a pantalla completa, como hasta ahora.
export function ConversationsPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Mensajes');
  const { id } = useParams();
  const wide = useWideLayout();
  if (id !== undefined && !wide) return <ConversationView key={id} id={id} />;
  return <ConversationsList openId={id ?? null} wide={wide} />;
}

function ConversationsList({ openId, wide }: { openId: string | null; wide: boolean }) {
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const myId = session?.user.id ?? '';
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const navigate = useNavigate();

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

  const conversations = state.status === 'success' ? state.conversations : [];
  const firstId = conversations[0]?.id ?? null;

  // En pantallas anchas, al entrar se abre la primera (wireframe, pantalla 2). Se pasa a su dirección
  // para que lo abierto no cambie solo si la lista se reordena al llegar un mensaje.
  useEffect(() => {
    if (wide && openId === null && firstId !== null) {
      void navigate(`/mensajes/${encodeURIComponent(firstId)}`, { replace: true });
    }
  }, [wide, openId, firstId, navigate]);

  const list = (
    <ul className="conversation-list stagger" aria-label="Tus conversaciones">
      {conversations.map(({ id, item, otherUser, lastMessage }) => {
        const selected = id === openId;
        return (
          <li key={id}>
            <Link
              to={`/mensajes/${encodeURIComponent(id)}`}
              className={`conversation-row card card-hover${selected ? ' is-selected' : ''}`}
              aria-current={selected ? 'true' : undefined}
            >
              <UserAvatar username={otherUser.username} photo={otherUser.photo} size={2.5} />
              <span className="conversation-text">
                <span className="conversation-top">
                  <span className="conversation-name">{otherUser.username}</span>
                  <time className="conversation-time" dateTime={lastMessage.sentAt}>
                    {formatDayLabel(lastMessage.sentAt)}, {formatMessageTime(lastMessage.sentAt)}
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
        );
      })}
    </ul>
  );

  const listContent =
    state.status === 'loading' ? (
      <ConversationsSkeleton />
    ) : state.status === 'error' ? (
      <div className="empty-state card manage-empty">
        <Icon name="warning" />
        <p role="alert">{state.message}</p>
        <button type="button" className="button-secondary" onClick={retry}>
          Reintentar
        </button>
      </div>
    ) : conversations.length === 0 ? (
      <div className="empty-state card manage-empty">
        <Icon name="chat" />
        <p>{EMPTY_MESSAGE}</p>
      </div>
    ) : (
      list
    );

  return (
    <section className="conversations">
      <div className="page-header">
        <div>
          <h1 className="page-title">Mensajes</h1>
          <p className="page-subtitle">Tus conversaciones con otros vecinos.</p>
        </div>
      </div>
      {wide && openId !== null ? (
        // La conversación de la dirección se carga a la vez que la lista: no espera por ella ni
        // desaparece si la lista falla.
        <div className="conversations-master-detail">
          <div className="conversations-master-list">{listContent}</div>
          <section className="conversations-detail-pane" aria-label="Conversación elegida">
            <ConversationView key={openId} id={openId} embedded onActivity={load} />
          </section>
        </div>
      ) : (
        listContent
      )}
    </section>
  );
}
