// Generado con asistencia de IA (Claude)
// Tarea #768: sección «Verificaciones» (US-11.06). Generado con asistencia de IA – revisado por Max, 14/12/2026
// Mejora #755: «Saltar al contenido», <main id="main"> y foco al cambiar de sección. Generado con
// asistencia de IA – revisado por Max, 14/12/2026.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/useAuth';
import { getAdminIncidents, type IncidentSummary } from '../services/adminIncidentService';
import { getRiderApplications, type RiderApplication } from '../services/adminRiderService';
import { getVerifications, type VerificationSummary } from '../services/adminVerificationService';
import { ApiError } from '../services/apiClient';
import type { AdminData } from './adminData';
import { Icon, type IconName } from './Icon';
import { LogoutButton } from './LogoutButton';
import { MAIN_ID, SkipLink } from './SkipLink';
import { useFocusContentOnNavigation } from '../hooks/useFocusContentOnNavigation';

const SECTIONS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/admin', label: 'Resumen', icon: 'dashboard', end: true },
  { to: '/admin/usuarios', label: 'Usuarios', icon: 'person' },
  { to: '/admin/objetos', label: 'Objetos', icon: 'inventory_2' },
  { to: '/admin/incidencias', label: 'Incidencias', icon: 'warning' },
  { to: '/admin/riders', label: 'Riders activos', icon: 'group' },
  { to: '/admin/solicitudes', label: 'Solicitudes', icon: 'receipt_long' },
  { to: '/admin/verificaciones', label: 'Verificaciones', icon: 'id_card' },
];

// Panel de administración: una zona aparte de la web, con su propio menú lateral.
export function AdminLayout() {
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const { pathname } = useLocation();
  useFocusContentOnNavigation(pathname);
  const [applications, setApplications] = useState<RiderApplication[] | null>(null);
  const [applicationsError, setApplicationsError] = useState<string | null>(null);

  const [incidents, setIncidents] = useState<IncidentSummary[] | null>(null);
  const [incidentsError, setIncidentsError] = useState<string | null>(null);

  const [verifications, setVerifications] = useState<VerificationSummary[] | null>(null);
  const [verificationsError, setVerificationsError] = useState<string | null>(null);

  const handleError = useCallback(
    (requestError: unknown) => {
      if (requestError instanceof ApiError && requestError.status === 401) {
        clearSession();
      } else if (requestError instanceof ApiError && requestError.status === 0) {
        setApplicationsError(requestError.message);
      } else {
        setApplicationsError(
          'No hemos podido cargar las solicitudes. Inténtalo de nuevo más tarde.',
        );
      }
    },
    [clearSession],
  );

  useEffect(() => {
    if (!token) return;
    let ignore = false;

    getRiderApplications(token)
      .then((data) => {
        if (ignore) return;
        setApplications(data);
        setApplicationsError(null);
      })
      .catch((requestError: unknown) => {
        if (!ignore) handleError(requestError);
      });

    return () => {
      ignore = true;
    };
  }, [token, handleError]);

  useEffect(() => {
    if (!token) return;
    let ignore = false;

    getAdminIncidents(token)
      .then((response) => {
        if (ignore) return;
        setIncidents(response.incidents);
        setIncidentsError(null);
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
        } else if (requestError instanceof ApiError && requestError.status === 0) {
          setIncidentsError(requestError.message);
        } else {
          setIncidentsError(
            'No hemos podido cargar las incidencias. Inténtalo de nuevo más tarde.',
          );
        }
      });

    return () => {
      ignore = true;
    };
  }, [token, clearSession]);

  const loadVerifications = useCallback(() => {
    if (!token) return () => {};
    let ignore = false;
    getVerifications(token)
      .then((response) => {
        if (ignore) return;
        setVerifications(response.verifications);
        setVerificationsError(null);
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
        } else if (requestError instanceof ApiError && requestError.status === 0) {
          setVerificationsError(requestError.message);
        } else {
          setVerificationsError(
            'No hemos podido cargar las verificaciones. Inténtalo de nuevo más tarde.',
          );
        }
      });
    return () => {
      ignore = true;
    };
  }, [token, clearSession]);

  useEffect(() => loadVerifications(), [loadVerifications]);

  const data = useMemo<AdminData>(
    () => ({
      applications,
      applicationsError,
      replaceApplication: (updated) =>
        setApplications(
          (current) =>
            current &&
            current.map((application) => (application.id === updated.id ? updated : application)),
        ),
      reloadApplications: () => {
        if (!token) return;
        // Si una recarga va bien, se quita el error de una carga anterior.
        getRiderApplications(token)
          .then((data) => {
            setApplications(data);
            setApplicationsError(null);
          })
          .catch(handleError);
      },
      incidents,
      incidentsError,
      // Al resolver una incidencia se actualiza su fila y las abiertas siguen saliendo primero.
      replaceIncident: (updated) =>
        setIncidents(
          (current) =>
            current &&
            current
              .map((incident) =>
                incident.id === updated.id
                  ? {
                      id: updated.id,
                      item: updated.item,
                      owner: updated.owner,
                      renter: updated.renter,
                      type: updated.type,
                      createdAt: updated.createdAt,
                      status: updated.status,
                    }
                  : incident,
              )
              .sort(
                (a, b) =>
                  Number(b.status === 'open') - Number(a.status === 'open') ||
                  b.createdAt.localeCompare(a.createdAt),
              ),
        ),
      verifications,
      verificationsError,
      removeVerification: (id) =>
        setVerifications((current) => current && current.filter((item) => item.id !== id)),
      reloadVerifications: () => {
        loadVerifications();
      },
    }),
    [
      applications,
      applicationsError,
      incidents,
      incidentsError,
      verifications,
      verificationsError,
      token,
      handleError,
      loadVerifications,
    ],
  );

  const pending = applications?.filter((application) => application.status === 'pending').length;
  const openIncidents = incidents?.filter((incident) => incident.status === 'open').length;
  const pendingVerifications = verifications?.length;
  const username = session?.user.username ?? '';

  return (
    <div className="admin-shell">
      <SkipLink />
      <aside className="admin-sidebar">
        <Link to="/admin" className="admin-brand">
          <img src="/favicon.svg" alt="" width={32} height={32} />
          <span className="admin-brand-text">
            Rentit
            <small>Administración</small>
          </span>
        </Link>

        <nav aria-label="Administración" className="admin-nav">
          {SECTIONS.map((section) => (
            <NavLink key={section.to} to={section.to} end={section.end} className="admin-nav-link">
              <Icon name={section.icon} />
              <span className="admin-nav-label">{section.label}</span>
              {section.to === '/admin/incidencias' &&
                openIncidents !== undefined &&
                openIncidents > 0 && (
                  <span className="admin-nav-count">
                    {openIncidents}
                    <span className="manage-visually-hidden"> abiertas</span>
                  </span>
                )}
              {section.to === '/admin/solicitudes' && pending !== undefined && pending > 0 && (
                <span className="admin-nav-count">
                  {pending}
                  <span className="manage-visually-hidden"> pendientes</span>
                </span>
              )}
              {section.to === '/admin/verificaciones' &&
                pendingVerifications !== undefined &&
                pendingVerifications > 0 && (
                  <span className="admin-nav-count">
                    {pendingVerifications}
                    <span className="manage-visually-hidden"> pendientes</span>
                  </span>
                )}
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <Link to="/" className="admin-exit">
            <Icon name="open_in_new" />
            Ver la web
          </Link>
          <div className="admin-user">
            <span className="admin-user-avatar" aria-hidden="true">
              {username.charAt(0).toUpperCase()}
            </span>
            <span className="admin-user-text">
              {username}
              <small>Administrador</small>
            </span>
          </div>
          <LogoutButton />
        </div>
      </aside>

      <main id={MAIN_ID} tabIndex={-1} className="admin-main">
        {/* Cambiar de sección reinicia la animación de entrada. */}
        <div key={pathname} className="page-enter">
          <Outlet context={data} />
        </div>
      </main>
    </div>
  );
}
