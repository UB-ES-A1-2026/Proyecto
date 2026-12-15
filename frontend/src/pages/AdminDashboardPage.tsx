// Generado con asistencia de IA (Claude)
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAdminData } from '../components/adminData';
import { Icon, type IconName } from '../components/Icon';
import { useAuth } from '../context/useAuth';
import { getAdminSummary, type AdminSummary } from '../services/adminSummaryService';
import { ApiError } from '../services/apiClient';
import { WeeklyRentalsPanel } from '../components/WeeklyRentalsPanel';
import { searchItems, type SearchResponse } from '../services/searchService';
import { VEHICLE_LABELS } from '../utils/riderLabels';

const dateFormatter = new Intl.DateTimeFormat('es-ES', { dateStyle: 'full' });
const shortDateFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
});
const priceFormatter = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const RECENT_COUNT = 5;

// Sin `to`, la cifra no lleva a ninguna sección y se pinta como una tarjeta sin enlace (US-11.02).
// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 13/12/2026
function Metric({
  to,
  icon,
  label,
  value,
  hint,
  highlight = false,
}: {
  to?: string;
  icon: IconName;
  label: string;
  value: number | string | null;
  hint: string;
  highlight?: boolean;
}) {
  const content = (
    <>
      <span className="admin-metric-icon">
        <Icon name={icon} size="1.25rem" />
      </span>
      <span className="admin-metric-label">{label}</span>
      {value === null ? (
        <span className="skeleton admin-metric-skeleton" />
      ) : (
        <span className="admin-metric-value">{value}</span>
      )}
      <span className="admin-metric-hint">{hint}</span>
    </>
  );

  return to ? (
    <Link
      to={to}
      className="admin-metric card"
      data-highlight={highlight}
      aria-busy={value === null}
    >
      {content}
    </Link>
  ) : (
    <div className="admin-metric card" data-highlight={highlight} aria-busy={value === null}>
      {content}
    </div>
  );
}

// Resumen del panel de administración: cifras y lo último que necesita atención.
export function AdminDashboardPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Resumen');
  // Bug #746: si las solicitudes de rider no cargan, sus cifras y su panel lo dicen en lugar de
  // quedarse cargando. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  const { applications, applicationsError } = useAdminData();
  const ridersFailed = applications === null && applicationsError !== null;
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const [items, setItems] = useState<SearchResponse | null>(null);
  const [itemsError, setItemsError] = useState(false);
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [summaryError, setSummaryError] = useState(false);

  useEffect(() => {
    let ignore = false;
    // Sin texto, la búsqueda devuelve los objetos publicados, del más reciente al más antiguo.
    searchItems({})
      .then((data) => {
        if (!ignore) setItems(data);
      })
      .catch(() => {
        if (!ignore) setItemsError(true);
      });
    return () => {
      ignore = true;
    };
  }, []);

  // Alquileres y volumen (US-11.02, #635). AdminRoute ya deja fuera a quien no es admin. Con la sesión
  // caducada o la cuenta bloqueada (401) se cierra la sesión, como en el resto del panel; cualquier
  // otro fallo (también un 403) deja las cifras en «—».
  // Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 13/12/2026
  useEffect(() => {
    if (!token) return;
    let ignore = false;
    getAdminSummary(token)
      .then((data) => {
        if (!ignore) setSummary(data);
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 401) clearSession();
        else setSummaryError(true);
      });
    return () => {
      ignore = true;
    };
  }, [token, clearSession]);

  const pending = applications
    ? applications
        .filter((application) => application.status === 'pending')
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    : null;
  const activeRiders = applications
    ? applications.filter((application) => application.status === 'approved').length
    : null;

  return (
    <section className="admin-page">
      <header className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Resumen</h1>
          <p className="admin-page-subtitle">{dateFormatter.format(new Date())}</p>
        </div>
      </header>

      <div className="admin-metrics">
        <Metric
          to="/admin/objetos"
          icon="inventory_2"
          label="Objetos publicados"
          value={itemsError ? '—' : (items?.total ?? null)}
          hint={itemsError ? 'No se han podido contar' : 'Visibles en las búsquedas'}
        />
        <Metric
          to="/admin/riders"
          icon="group"
          label="Riders activos"
          value={ridersFailed ? '—' : activeRiders}
          hint={ridersFailed ? 'No se han podido contar' : 'Pueden aceptar entregas'}
        />
        <Metric
          to="/admin/solicitudes"
          icon="receipt_long"
          label="Solicitudes pendientes"
          value={ridersFailed ? '—' : pending ? pending.length : null}
          hint={
            ridersFailed
              ? 'No se han podido contar'
              : pending && pending.length > 0
                ? 'Esperan tu revisión'
                : 'Todo revisado'
          }
          highlight={Boolean(pending && pending.length > 0)}
        />
        <Metric
          icon="handshake"
          label="Alquileres"
          value={summaryError ? '—' : (summary?.rentals ?? null)}
          hint={summaryError ? 'No se han podido contar' : 'Desde el inicio'}
        />
        <Metric
          icon="schedule"
          label="Alquileres en curso"
          value={summaryError ? '—' : (summary?.rentalsInProgress ?? null)}
          hint={summaryError ? 'No se han podido contar' : 'Ahora mismo'}
        />
        <Metric
          icon="payments"
          label="Volumen alquilado"
          value={
            summaryError
              ? '—'
              : summary
                ? priceFormatter.format(Number(summary.rentalVolume))
                : null
          }
          hint={summaryError ? 'No se ha podido calcular' : 'Sin entregas ni fianzas'}
        />
      </div>

      {/* Gráfico de las últimas 8 semanas (US-11.07, #658), debajo de las cifras. */}
      <WeeklyRentalsPanel />

      <div className="admin-panels">
        <section className="admin-panel card" aria-labelledby="admin-pendientes">
          <header className="admin-panel-header">
            <h2 id="admin-pendientes">Solicitudes por revisar</h2>
            <Link to="/admin/solicitudes" className="admin-panel-link">
              Ver todas
              <Icon name="arrow_forward" size="1rem" />
            </Link>
          </header>
          {ridersFailed ? (
            <p className="admin-panel-empty">{applicationsError}</p>
          ) : pending === null ? (
            <div className="skeleton admin-panel-skeleton" />
          ) : pending.length === 0 ? (
            <p className="admin-panel-empty">No hay solicitudes pendientes.</p>
          ) : (
            <ul className="admin-rows">
              {pending.slice(0, RECENT_COUNT).map((application) => (
                <li key={application.id} className="admin-row">
                  <span className="admin-row-avatar" aria-hidden="true">
                    {application.user.username.charAt(0).toUpperCase()}
                  </span>
                  <span className="admin-row-main">
                    <span className="admin-row-title">{application.user.username}</span>
                    <span className="admin-row-meta">
                      {application.zone} · {VEHICLE_LABELS[application.vehicle]}
                    </span>
                  </span>
                  <span className="admin-row-side">
                    {shortDateFormatter.format(new Date(application.createdAt))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="admin-panel card" aria-labelledby="admin-ultimos">
          <header className="admin-panel-header">
            <h2 id="admin-ultimos">Últimos objetos publicados</h2>
            <Link to="/admin/objetos" className="admin-panel-link">
              Ver todos
              <Icon name="arrow_forward" size="1rem" />
            </Link>
          </header>
          {itemsError ? (
            <p className="admin-panel-empty">No hemos podido cargar los objetos.</p>
          ) : items === null ? (
            <div className="skeleton admin-panel-skeleton" />
          ) : items.items.length === 0 ? (
            <p className="admin-panel-empty">Todavía no hay objetos publicados.</p>
          ) : (
            <ul className="admin-rows">
              {items.items.slice(0, RECENT_COUNT).map((item) => (
                <li key={item.id} className="admin-row">
                  <span className="admin-row-thumb" aria-hidden="true">
                    {item.photo ? <img src={item.photo} alt="" /> : <Icon name="image" />}
                  </span>
                  <span className="admin-row-main">
                    <Link to={`/objetos/${item.id}`} className="admin-row-title">
                      {item.title}
                    </Link>
                    <span className="admin-row-meta">
                      {item.category.name} · {item.neighborhood}
                    </span>
                  </span>
                  <span className="admin-row-side">
                    {priceFormatter.format(Number(item.dailyPrice))}/día
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}
