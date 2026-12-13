// Generado con asistencia de IA (Claude) – pendiente de revisar por Max
// Mejora #716: la misma vista sirve a la derecha de la lista de «Mensajes» en pantallas anchas.
// Generado con asistencia de IA – revisado por Max, 13/12/2026
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ChatComposer } from '../components/ChatComposer';
import { ChatContextCard } from '../components/ChatContextCard';
import { Icon } from '../components/Icon';
import { UserAvatar } from '../components/UserAvatar';
import { useAuth } from '../context/useAuth';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { ApiError } from '../services/apiClient';
import {
  getConversation,
  parseNewMessageEvent,
  sendMessage,
  type Conversation,
  type ConversationMessage,
} from '../services/conversationService';
import type { StreamEvent } from '../services/eventStreamService';
import { getItemDetail } from '../services/itemService';
import { getMyReservations, type Reservation } from '../services/reservationService';
import {
  appendUnique,
  formatDayLabel,
  formatLongDay,
  formatMessageTime,
  groupByDay,
  markRuns,
  mergeMessages,
  pickReservation,
  type ChatMessage,
} from '../utils/chat';

// Textos de los criterios de US-06.01 y del wireframe.
const NOT_FOUND_TITLE = 'No hemos encontrado esta conversación';
const SEND_ERROR = 'No hemos podido enviar el mensaje. Inténtalo de nuevo.';
const LOAD_ERROR = 'No hemos podido cargar la conversación. Inténtalo de nuevo más tarde.';

// A menos de esto del final, la persona «está abajo»: llegan mensajes y se baja con ellos.
const NEAR_BOTTOM_PX = 80;

type LoadState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'success'; conversation: Conversation };

// Lo que la API de la conversación no trae y la pantalla completa aparte (huecos del contrato):
// la foto del objeto, quién es el propietario, y la reserva entre las dos personas.
type Extras = {
  photo: string | null;
  ownerId: string | null;
  ownerPhoto: string | null;
  reservation: Reservation | null;
};

// Baja de golpe, sin animación: con la animación del CSS pasaría por posiciones intermedias que
// parecerían a la persona estar leyendo arriba (y sacarían el aviso «Mensajes nuevos» sin motivo).
function jumpToBottom(log: HTMLElement) {
  log.style.scrollBehavior = 'auto';
  log.scrollTop = log.scrollHeight;
  log.style.scrollBehavior = '';
}

function toChatMessage(message: ConversationMessage, fresh = false): ChatMessage {
  return {
    key: message.id,
    id: message.id,
    text: message.text,
    sentAt: message.sentAt,
    authorId: message.author.id,
    authorName: message.author.username,
    status: 'sent',
    fresh,
  };
}

function ConversationSkeleton() {
  return (
    <div className="chat-page chat-skeleton" role="status">
      <span className="manage-visually-hidden">Cargando la conversación…</span>
      <div className="chat-header" aria-hidden="true">
        <span className="skeleton chat-skeleton-avatar" />
        <span className="skeleton chat-skeleton-line" />
      </div>
      <div className="chat-log" aria-hidden="true">
        <span className="skeleton chat-skeleton-bubble" />
        <span className="skeleton chat-skeleton-bubble is-mine" />
        <span className="skeleton chat-skeleton-bubble" />
      </div>
    </div>
  );
}

function MessageItem({
  message,
  mine,
  onRetry,
}: {
  message: ChatMessage & { first: boolean; last: boolean };
  mine: boolean;
  onRetry: (key: string) => void;
}) {
  const time = formatMessageTime(message.sentAt);
  const classes = [
    'chat-message',
    mine ? 'is-mine' : 'is-theirs',
    message.first ? 'is-first' : '',
    message.last ? 'is-last' : '',
    message.fresh ? 'is-fresh' : '',
    message.status === 'failed' ? 'is-failed' : '',
    message.status === 'sending' ? 'is-sending' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <li className={classes}>
      <div className="chat-bubble">
        {/* Para el lector de pantalla: quién y a qué hora, antes del texto. */}
        <span className="manage-visually-hidden">
          {mine ? 'Tú' : message.authorName}
          {message.status === 'sent' ? `, a las ${time}` : ''}
          {message.status === 'failed' ? ', mensaje sin enviar' : ''}
          {message.status === 'sending' ? ', enviando' : ''}:{' '}
        </span>
        <span className="chat-text">{message.text}</span>
        <span className="chat-meta">
          {message.status === 'sent' && (
            <time dateTime={message.sentAt} aria-hidden="true">
              {time}
            </time>
          )}
          {message.status === 'sending' && <span aria-hidden="true">Enviando…</span>}
          {message.status === 'failed' && (
            <>
              <span aria-hidden="true">Sin enviar</span>
              <button type="button" className="chat-retry" onClick={() => onRetry(message.key)}>
                Reintentar
              </button>
            </>
          )}
        </span>
      </div>
    </li>
  );
}

// Conversación sobre un objeto (US-06.01, #69 · #525): burbujas, tarjeta del objeto o la reserva,
// envío con «Enter» y mensajes nuevos al momento por el canal de tiempo real.
type ConversationViewProps = {
  id: string;
  // A la derecha de la lista (mejora #716): sin la flecha de volver y con el título como h2, porque
  // la página ya tiene el h1 «Mensajes».
  embedded?: boolean;
  // Se avisa al enviar o recibir un mensaje, para que la lista ponga arriba esta conversación con
  // su último mensaje.
  onActivity?: () => void;
};

export function ConversationView({ id, embedded = false, onActivity }: ConversationViewProps) {
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const myId = session?.user.id ?? '';
  const myName = session?.user.username ?? '';
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [extras, setExtras] = useState<Extras | null>(null);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [showNewPill, setShowNewPill] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Si la persona está abajo del todo: solo entonces se baja sola con cada mensaje.
  const stickToBottom = useRef(true);
  const lastRequest = useRef(0);
  const localCounter = useRef(0);

  const load = useCallback(() => {
    if (!token) return;
    const request = ++lastRequest.current;
    getConversation(token, id)
      .then((conversation) => {
        if (request !== lastRequest.current) return;
        setState({ status: 'success', conversation });
        // La BD manda, pero lo que aún se está enviando o ha fallado solo existe aquí.
        setMessages((current) =>
          mergeMessages(
            conversation.messages.map((m) => toChatMessage(m)),
            current,
          ),
        );
      })
      .catch((requestError: unknown) => {
        if (request !== lastRequest.current) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
        } else if (
          requestError instanceof ApiError &&
          (requestError.status === 404 || requestError.status === 403)
        ) {
          // Ajena o inexistente: la API da 404 y la pantalla no distingue (criterio 6).
          setState({ status: 'not-found' });
        } else {
          // Una recarga en segundo plano que falla no estropea lo que ya se está viendo.
          setState((current) =>
            current.status === 'success'
              ? current
              : {
                  status: 'error',
                  message:
                    requestError instanceof ApiError && requestError.status === 0
                      ? requestError.message
                      : LOAD_ERROR,
                },
          );
        }
      });
  }, [token, id, clearSession]);

  useEffect(() => {
    load();
  }, [load]);

  const itemId = state.status === 'success' ? state.conversation.item.id : null;
  const otherId = state.status === 'success' ? state.conversation.otherUser.id : null;

  // La foto del objeto, quién es el propietario y la reserva: se piden aparte y sin bloquear.
  useEffect(() => {
    if (!token || !itemId || !otherId) return;
    let ignore = false;
    void Promise.allSettled([getItemDetail(itemId, token), getMyReservations(token)]).then(
      ([detail, mine]) => {
        if (ignore) return;
        const item = detail.status === 'fulfilled' ? detail.value : null;
        const all = mine.status === 'fulfilled' ? [...mine.value.sent, ...mine.value.received] : [];
        setExtras({
          photo: item?.photos[0]?.url ?? null,
          ownerId: item?.owner.id ?? null,
          ownerPhoto: item?.owner.photo ?? null,
          reservation: pickReservation(all, itemId, myId, otherId),
        });
      },
    );
    return () => {
      ignore = true;
    };
  }, [token, itemId, otherId, myId]);

  // Mensaje nuevo por el canal: se añade tal cual llega, sin recargar (el id evita duplicados con
  // la recarga). Si la persona está leyendo mensajes antiguos, no se la baja: sale el aviso.
  const appendIncoming = useCallback(
    (message: ConversationMessage) => {
      setMessages((current) => appendUnique(current, toChatMessage(message, true)));
      if (!stickToBottom.current) setShowNewPill(true);
      onActivity?.();
    },
    [onActivity],
  );

  // Tiempo real: se reutiliza el hook de US-05.02 (reconexión, `resync` y consulta cada 5 s si el
  // canal falla). Los `mensaje.nuevo` de esta conversación se añaden aquí mismo y se devuelve false
  // para que el hook no recargue por REST; el `resync` y la consulta periódica sí llaman a `load`.
  const handleEvent = useCallback(
    (event: StreamEvent) => {
      if (event.type !== 'mensaje.nuevo') return false;
      const parsed = parseNewMessageEvent(event.data);
      // Un aviso que no se entiende: se recarga por REST por si acaso.
      if (!parsed) return true;
      if (parsed.conversationId === id) appendIncoming(parsed.message);
      return false;
    },
    [id, appendIncoming],
  );

  const liveStatus = useLiveRefresh({
    token,
    refresh: load,
    isRelevant: handleEvent,
    onUnauthorized: clearSession,
    // Lo que llegó entre la primera carga y la apertura del canal (o durante un corte) no llega por
    // él: al abrirse se vuelve a pedir. `load` descarta la respuesta de la petición anterior.
    onConnect: load,
    enabled: state.status !== 'not-found',
  });

  // Baja hasta el último mensaje al cargar, al enviar y cuando la persona ya estaba abajo. También al
  // llegar la tarjeta del objeto o la reserva, que cambia la altura del listado.
  useLayoutEffect(() => {
    const log = logRef.current;
    if (!log || !stickToBottom.current) return;
    jumpToBottom(log);
  }, [messages, state.status, extras]);

  useEffect(() => {
    if (state.status === 'not-found') headingRef.current?.focus();
  }, [state.status]);

  function handleScroll() {
    const log = logRef.current;
    if (!log) return;
    const near = log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_BOTTOM_PX;
    stickToBottom.current = near;
    if (near) setShowNewPill(false);
  }

  function scrollToBottom() {
    const log = logRef.current;
    stickToBottom.current = true;
    setShowNewPill(false);
    if (log) jumpToBottom(log);
  }

  function send(text: string, retryKey?: string) {
    if (!token) return;
    const key = retryKey ?? `local-${++localCounter.current}`;
    stickToBottom.current = true;
    setShowNewPill(false);
    setSendError(null);
    const pending: ChatMessage = {
      key,
      text,
      sentAt: new Date().toISOString(),
      authorId: myId,
      authorName: myName,
      status: 'sending',
      fresh: true,
    };
    setMessages((current) => [
      // Al escribir de nuevo lo mismo que había fallado, el intento fallido se sustituye.
      ...current.filter(
        (m) =>
          m.key !== key && !(retryKey === undefined && m.status === 'failed' && m.text === text),
      ),
      pending,
    ]);

    sendMessage(token, id, text)
      .then((saved) => {
        setMessages((current) =>
          current.some((m) => m.id === saved.id)
            ? // La recarga ya lo había traído: se quita el provisional.
              current.filter((m) => m.key !== key)
            : // Misma clave que el provisional: la burbuja no se vuelve a montar.
              current.map((m) => (m.key === key ? { ...toChatMessage(saved, true), key } : m)),
        );
        onActivity?.();
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
          return;
        }
        setMessages((current) =>
          current.map((m) => (m.key === key ? { ...m, status: 'failed' } : m)),
        );
        // El texto se conserva para volver a enviarlo (wireframe, pantalla 5).
        setDraft((current) => (current === '' ? text : current));
        setSendError(SEND_ERROR);
      });
  }

  function handleSubmit(text: string) {
    setDraft('');
    send(text);
  }

  function handleRetry(key: string) {
    const failed = messages.find((m) => m.key === key);
    if (!failed) return;
    // El texto devuelto al campo ya está en la burbuja: no se queda duplicado.
    setDraft((current) => (current === failed.text ? '' : current));
    send(failed.text, key);
  }

  const TitleTag = embedded ? 'h2' : 'h1';

  if (state.status === 'loading') return <ConversationSkeleton />;

  if (state.status === 'not-found') {
    return (
      <section className="chat-not-found empty-state">
        <Icon name="search_off" />
        <TitleTag ref={headingRef} tabIndex={-1}>
          {NOT_FOUND_TITLE}
        </TitleTag>
        <p>No se muestra ningún mensaje.</p>
        {!embedded && (
          <Link to="/mensajes" className="button-secondary">
            Volver a Mensajes
          </Link>
        )}
      </section>
    );
  }

  if (state.status === 'error') {
    return (
      <section className="chat-not-found empty-state">
        <Icon name="warning" />
        <p role="alert">{state.message}</p>
        <button
          type="button"
          className="button-secondary"
          onClick={() => {
            setState({ status: 'loading' });
            load();
          }}
        >
          Reintentar
        </button>
      </section>
    );
  }

  const { conversation } = state;
  const other = conversation.otherUser;
  // «Propietaria» o «Interesado» (wireframe): quien tiene el objeto, o quien se interesa por él.
  const ownerId = extras?.ownerId ?? extras?.reservation?.owner.id ?? null;
  const roleLabel = ownerId === null ? null : ownerId === other.id ? 'Propietaria' : 'Interesado';
  const otherPhoto = ownerId === other.id ? (extras?.ownerPhoto ?? null) : null;
  const blocks = groupByDay(messages);

  return (
    <div className="chat-page">
      <header className="chat-header">
        {/* Vuelta a la lista de conversaciones (US-06.02, #526). Al lado de la lista no hace falta. */}
        {!embedded && (
          <Link to="/mensajes" className="chat-back" aria-label="Volver a Mensajes">
            <Icon name="chevron_left" size="1.5rem" />
          </Link>
        )}
        <UserAvatar username={other.username} photo={otherPhoto} size={2.5} />
        <div className="chat-header-text">
          <TitleTag className="chat-title">
            <Link to={`/usuarios/${encodeURIComponent(other.id)}`}>{other.username}</Link>
          </TitleTag>
          <p className="chat-role">
            {roleLabel ?? conversation.item.title}
            {liveStatus === 'polling' && (
              <span className="chat-live-note">
                {' '}
                · Sin conexión en tiempo real: se actualiza cada 5 s
              </span>
            )}
          </p>
        </div>
      </header>

      <ChatContextCard
        item={conversation.item}
        photo={extras?.photo ?? null}
        reservation={extras?.reservation ?? null}
      />

      <div className="chat-body">
        <div
          ref={logRef}
          className="chat-log"
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          aria-label={`Mensajes con ${other.username}`}
          tabIndex={0}
          onScroll={handleScroll}
        >
          {messages.length === 0 ? (
            <div className="chat-empty">
              <Icon name="chat" size="2.25rem" />
              <p className="chat-empty-title">Aún no hay mensajes.</p>
              <p>Escribe el primero para saludar a {other.username}.</p>
            </div>
          ) : (
            <ol className="chat-list">
              {blocks.map((block) => (
                <Fragment key={block.dayKey}>
                  <li className="chat-day">
                    <span aria-hidden="true">{formatDayLabel(block.messages[0].sentAt)}</span>
                    <span className="manage-visually-hidden">
                      {formatLongDay(block.messages[0].sentAt)}
                    </span>
                  </li>
                  {markRuns(block.messages).map((message) => (
                    <MessageItem
                      key={message.key}
                      message={message}
                      mine={message.authorId === myId}
                      onRetry={handleRetry}
                    />
                  ))}
                </Fragment>
              ))}
            </ol>
          )}
        </div>
        {showNewPill && (
          <button type="button" className="chat-new-pill" onClick={scrollToBottom}>
            <Icon name="arrow_downward" size="1.125rem" />
            Mensajes nuevos
          </button>
        )}
      </div>

      <ChatComposer
        value={draft}
        onChange={(value) => {
          setDraft(value);
          if (sendError) setSendError(null);
        }}
        onSubmit={handleSubmit}
        error={sendError}
        // Al lado de la lista, el foco se queda en la fila pulsada: no salta al campo sin elegirlo.
        autoFocus={!embedded}
      />
    </div>
  );
}

export function ConversationPage() {
  const { id = '' } = useParams();
  // Otra conversación, otro estado: se monta de nuevo.
  return <ConversationView key={id} id={id} />;
}
