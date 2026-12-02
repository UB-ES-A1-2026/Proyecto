// La campana de la cabecera (US-06.03, #71; tarea #481): cuántos avisos hay sin leer y, al pulsarla,
// la lista. Wireframe: docs/wireframes/US-06.03-notificaciones.
// Generado con asistencia de IA (Claude) – pendiente de revisión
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
import { Icon } from './Icon';
import '../styles/notifications.css';

const MAX_COUNT = 99;
const LOAD_ERROR_MESSAGE = 'No hemos podido cargar tus notificaciones.';

function isNewNotification(event: StreamEvent): boolean {
  return event.type === 'notificacion.nueva';
}

// Una sección de la lista: «Nuevas» (sin leer) o «Leídas» (decisión de Kai, 02/12). Sin ninguna, no sale.
function NotificationSection({
  title,
  notifications,
  onSelect,
}: {
  title: string;
  notifications: Notification[];
  onSelect: (notification: Notification) => void;
}) {
  const titleId = useId();
  if (notifications.length === 0) return null;
  return (
    <>
      <h3 id={titleId}>{title}</h3>
      <ul className="notification-list" aria-labelledby={titleId}>
        {notifications.map((notification) => (
          <li key={notification.id}>
            <Link
              to={notification.link}
              className={`notification${notification.read ? '' : ' is-unread'}`}
              onClick={() => onSelect(notification)}
            >
              <span className="notification-message">{notification.message}</span>{' '}
              <span className="notification-time">{formatStepTime(notification.createdAt)}</span>
            </Link>
          </li>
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
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();
  // Solo vale la última respuesta: si se piden dos seguidas, la antigua se ignora.
  const lastRequest = useRef(0);

  const load = useCallback(() => {
    const request = ++lastRequest.current;
    getMyNotifications(token)
      .then((loaded) => {
        if (request !== lastRequest.current) return;
        setData(loaded);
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
    if (!open) load();
    setOpen(!open);
  }

  function retry() {
    setFailed(false);
    load();
  }

  // El enlace lleva a su pantalla; aquí se cierra la lista y, si no lo estaba, se marca como leída.
  function handleSelect(notification: Notification) {
    setOpen(false);
    if (notification.read) return;
    // Una lista pedida antes de marcarla la traería sin leer.
    lastRequest.current += 1;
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
    markNotificationRead(token, notification.id).then(load, (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) clearSession();
      else load();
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
          {failed ? (
            <>
              <p role="alert" className="form-error manage-notice">
                <Icon name="error" />
                {LOAD_ERROR_MESSAGE}
              </p>
              <button type="button" className="button-secondary" onClick={retry}>
                Reintentar
              </button>
            </>
          ) : !data ? (
            <p role="status">Cargando…</p>
          ) : data.notifications.length === 0 ? (
            <p>No tienes notificaciones.</p>
          ) : (
            <>
              <NotificationSection
                title="Nuevas"
                notifications={data.notifications.filter(({ read }) => !read)}
                onSelect={handleSelect}
              />
              <NotificationSection
                title="Leídas"
                notifications={data.notifications.filter(({ read }) => read)}
                onSelect={handleSelect}
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}
