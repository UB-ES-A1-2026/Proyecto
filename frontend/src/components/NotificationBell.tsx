// La campana de la cabecera (US-06.03, #71; tarea #481): cuántos avisos hay sin leer y, al pulsarla,
// la lista. Wireframe: docs/wireframes/US-06.03-notificaciones.
// Generado con asistencia de IA (Claude) – pendiente de revisión
// Mejora #717: lista compacta. Generado con asistencia de IA – revisado por Max, 13/12/2026
import { useCallback, useEffect, useId, useRef, useState, type FocusEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../context/useAuth';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { ApiError } from '../services/apiClient';
import type { StreamEvent } from '../services/eventStreamService';
import {
  getMyNotifications,
  markNotificationRead,
  type MyNotifications,
  type Notification,
} from '../services/notificationService';
import { formatStepTime } from '../utils/deliveryTracking';
import { formatRelativeTime, notificationKind } from '../utils/notifications';
import { Icon } from './Icon';
import '../styles/notifications.css';

const MAX_COUNT = 99;
// Mientras la carga falle, cada cuánto se vuelve a pedir.
const RETRY_MS = 30_000;
// Con la lista abierta, cada cuánto se recalcula la hora relativa.
const NOW_TICK_MS = 60_000;
const LOAD_ERROR_MESSAGE = 'No hemos podido cargar tus notificaciones.';

function isNewNotification(event: StreamEvent): boolean {
  return event.type === 'notificacion.nueva';
}

// El enlace lo da la API, pero solo se sigue dentro de la web.
function safeLink(link: string): string {
  return link.startsWith('/') && !link.startsWith('//') ? link : '/mis-solicitudes';
}

// Las que se están marcando cuentan como leídas, aunque la API todavía las devuelva sin leer.
function withMarked(loaded: MyNotifications, marking: Set<string>): MyNotifications {
  const pending = loaded.notifications.filter(({ id, read }) => !read && marking.has(id));
  if (pending.length === 0) return loaded;
  return {
    unreadCount: Math.max(0, loaded.unreadCount - pending.length),
    notifications: loaded.notifications.map((entry) =>
      marking.has(entry.id) ? { ...entry, read: true } : entry,
    ),
  };
}

// Una fila compacta (mejora #717): la marca y el título según el tipo, el texto de la API y la hora
// relativa. Se pulsa entera. Las sin leer llevan además fondo, barra y un punto: no solo el color.
function NotificationItem({
  notification,
  now,
  onSelect,
}: {
  notification: Notification;
  now: number;
  onSelect: (notification: Notification) => void;
}) {
  const { title, icon } = notificationKind(notification.type);
  return (
    <li>
      <Link
        to={safeLink(notification.link)}
        className={`notification${notification.read ? '' : ' is-unread'}`}
        onClick={() => onSelect(notification)}
      >
        <span className="notification-mark">
          <Icon name={icon} size="1.125rem" />
        </span>
        <span className="notification-body">
          <span className="notification-title">
            {title}
            {!notification.read && <span className="notification-dot" aria-hidden="true" />}
          </span>{' '}
          {/* Se recorta a dos líneas: el texto entero sale al pasar el ratón. */}
          <span className="notification-message" title={notification.message}>
            {notification.message}
          </span>
        </span>{' '}
        <time
          className="notification-time"
          dateTime={notification.createdAt}
          title={formatStepTime(notification.createdAt)}
        >
          {formatRelativeTime(notification.createdAt, now)}
        </time>
      </Link>
    </li>
  );
}

// Una sección de la lista: «Nuevas» (sin leer) o «Leídas» (decisión de Kai, 02/12). Sin ninguna, no sale.
function NotificationSection({
  title,
  notifications,
  now,
  onSelect,
}: {
  title: string;
  notifications: Notification[];
  now: number;
  onSelect: (notification: Notification) => void;
}) {
  const titleId = useId();
  if (notifications.length === 0) return null;
  return (
    <>
      <h3 id={titleId}>{title}</h3>
      <ul className="notification-list" aria-labelledby={titleId}>
        {notifications.map((notification) => (
          <NotificationItem
            key={notification.id}
            notification={notification}
            now={now}
            onSelect={onSelect}
          />
        ))}
      </ul>
    </>
  );
}

export function NotificationBell({ token }: { token: string }) {
  const { clearSession } = useAuth();
  const [data, setData] = useState<MyNotifications | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  // La hora con la que se calcula «hace 5 min»: la de la última carga o la de abrir la lista.
  const [now, setNow] = useState(() => Date.now());
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();
  // Solo vale la última respuesta: si se piden dos seguidas, la antigua se ignora.
  const lastRequest = useRef(0);
  // Las que se están marcando como leídas ahora mismo.
  const marking = useRef(new Set<string>());

  const load = useCallback(() => {
    const request = ++lastRequest.current;
    getMyNotifications(token)
      .then((loaded) => {
        if (request !== lastRequest.current) return;
        setData(withMarked(loaded, marking.current));
        setNow(Date.now());
        setFailed(false);
      })
      .catch((error: unknown) => {
        if (request !== lastRequest.current) return;
        if (error instanceof ApiError && error.status === 401) clearSession();
        else setFailed(true);
      });
  }, [token, clearSession]);

  useEffect(() => {
    load();
    // Al salir, lo que esté pendiente ya no interesa.
    return () => {
      lastRequest.current += 1;
    };
  }, [load]);

  const liveStatus = useLiveRefresh({
    token,
    refresh: load,
    isRelevant: isNewNotification,
    onUnauthorized: clearSession,
  });

  // Si la carga falló y el canal vuelve a funcionar, el servidor ya responde: se pide otra vez.
  useEffect(() => {
    if (liveStatus === 'live' && failed) load();
  }, [liveStatus, failed, load]);

  // Y, si no, se reintenta cada cierto tiempo, para que la campana no se quede sin número.
  useEffect(() => {
    if (!failed) return;
    const timer = setInterval(load, RETRY_MS);
    return () => clearInterval(timer);
  }, [failed, load]);

  // Con la lista abierta, la hora relativa («hace 5 min») se pone al día cada minuto.
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setNow(Date.now()), NOW_TICK_MS);
    return () => clearInterval(timer);
  }, [open]);

  // Se cierra con Esc (y el foco vuelve a la campana) y al pulsar fuera.
  useEffect(() => {
    if (!open) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    function handlePointer(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('keydown', handleKey);
    document.addEventListener('pointerdown', handlePointer);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('pointerdown', handlePointer);
    };
  }, [open]);

  // Al salir con el tabulador también se cierra: si no, taparía la pantalla.
  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }

  function toggle() {
    if (!open) {
      setNow(Date.now());
      load();
    }
    setOpen(!open);
  }

  function retry() {
    setFailed(false);
    load();
  }

  // El enlace lleva a su pantalla; aquí se cierra la lista y, si no lo estaba, se marca como leída.
  function handleSelect(notification: Notification) {
    setOpen(false);
    // El enlace pulsado desaparece con la lista: el foco no se pierde, vuelve a la campana.
    buttonRef.current?.focus();
    if (notification.read) return;
    marking.current.add(notification.id);
    setData(
      (current) =>
        current && {
          unreadCount: Math.max(0, current.unreadCount - 1),
          notifications: current.notifications.map((entry) =>
            entry.id === notification.id ? { ...entry, read: true } : entry,
          ),
        },
    );
    // Bien o mal, se vuelve a pedir: manda lo que diga la API.
    const finish = () => {
      marking.current.delete(notification.id);
      load();
    };
    markNotificationRead(token, notification.id).then(finish, (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) clearSession();
      else finish();
    });
  }

  const unread = data?.unreadCount ?? 0;

  return (
    <div className="notifications" ref={rootRef} onBlur={handleBlur}>
      <button
        ref={buttonRef}
        type="button"
        className="nav-link nav-bell"
        aria-label={unread > 0 ? `Notificaciones, ${unread} sin leer` : 'Notificaciones'}
        title="Notificaciones"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
      >
        <Icon name="notifications" size="1.5rem" />
        {unread > 0 && (
          <span className="nav-bell-count" aria-hidden="true">
            {unread > MAX_COUNT ? `${MAX_COUNT}+` : unread}
          </span>
        )}
      </button>
      {open && (
        <section id={panelId} className="notifications-panel" aria-labelledby={titleId}>
          <h2 id={titleId}>Notificaciones</h2>
          {failed && (
            <div className="notifications-error">
              <p role="alert" className="form-error manage-notice">
                <Icon name="error" />
                {LOAD_ERROR_MESSAGE}
              </p>
              <button type="button" className="button-secondary" onClick={retry}>
                Reintentar
              </button>
            </div>
          )}
          {!data ? (
            !failed && <p role="status">Cargando…</p>
          ) : data.notifications.length === 0 ? (
            <p>No tienes notificaciones.</p>
          ) : (
            <>
              <NotificationSection
                title="Nuevas"
                notifications={data.notifications.filter(({ read }) => !read)}
                now={now}
                onSelect={handleSelect}
              />
              <NotificationSection
                title="Leídas"
                notifications={data.notifications.filter(({ read }) => read)}
                now={now}
                onSelect={handleSelect}
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}
