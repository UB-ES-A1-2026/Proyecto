// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { useEffect, useState } from 'react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAdminData } from '../components/adminData';
import { AdminIncidentDetail } from '../components/AdminIncidentDetail';
import { Icon } from '../components/Icon';
import { useAuth } from '../context/useAuth';
import {
  getAdminIncident,
  INCIDENT_TYPE_LABELS,
  type IncidentDetail,
} from '../services/adminIncidentService';
import { ApiError } from '../services/apiClient';

const dateFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

// Incidencias que abren los propietarios (US-09.01): el admin las revisa y decide qué pasa con la
// fianza (US-11.04). La lista vive en el panel; el detalle se pide al abrir una.
export function AdminIncidentsPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Incidencias');
  const { incidents, incidentsError, replaceIncident } = useAdminData();
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<IncidentDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !selectedId) return;
    let ignore = false;
    getAdminIncident(token, selectedId)
      .then((data) => {
        if (!ignore) setDetail(data);
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
        } else {
          setDetailError(
            requestError instanceof ApiError
              ? requestError.message
              : 'No hemos podido cargar la incidencia. Inténtalo de nuevo más tarde.',
          );
        }
      });
    return () => {
      ignore = true;
    };
  }, [token, selectedId, clearSession]);

  function open(id: string) {
    setDetail(null);
    setDetailError(null);
    setSelectedId(id);
  }

  if (selectedId) {
    return (
      <section className="admin-page">
        <button type="button" className="button-quiet" onClick={() => setSelectedId(null)}>
          <Icon name="chevron_left" />
          Volver a Incidencias
        </button>
        {detailError ? (
          <p role="alert" className="form-error manage-notice">
            <Icon name="error" />
            {detailError}
          </p>
        ) : detail ? (
          <AdminIncidentDetail
            key={detail.id}
            incident={detail}
            onResolved={(updated) => {
              setDetail(updated);
              replaceIncident(updated);
            }}
          />
        ) : (
          <p className="admin-page-subtitle">Cargando…</p>
        )}
      </section>
    );
  }

  const openCount = incidents?.filter((incident) => incident.status === 'open').length ?? 0;
  const resolvedCount = (incidents?.length ?? 0) - openCount;

  return (
    <section className="admin-page">
      <header className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Incidencias</h1>
          <p className="admin-page-subtitle">
            {incidents
              ? `${plural(openCount, 'abierta', 'abiertas')} y ${plural(resolvedCount, 'resuelta', 'resueltas')}`
              : 'Cargando…'}
          </p>
        </div>
      </header>

      <div className="admin-table-card card">
        {incidentsError ? (
          <p role="alert" className="form-error manage-notice admin-table-message">
            <Icon name="error" />
            {incidentsError}
          </p>
        ) : (
          <table className="admin-table">
            <caption className="manage-visually-hidden">Incidencias</caption>
            <thead>
              <tr>
                <th scope="col">Objeto</th>
                <th scope="col">Propietario</th>
                <th scope="col">Arrendatario</th>
                <th scope="col">Tipo</th>
                <th scope="col">Fecha</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {incidents === null ? (
                [0, 1, 2].map((row) => (
                  <tr key={row} aria-hidden="true">
                    <td colSpan={6}>
                      <span className="skeleton admin-table-skeleton" />
                    </td>
                  </tr>
                ))
              ) : incidents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="admin-table-empty">
                    No hay incidencias.
                  </td>
                </tr>
              ) : (
                incidents.map((incident) => (
                  <tr key={incident.id}>
                    <td data-label="Objeto">
                      <button
                        type="button"
                        className="admin-incident-open"
                        onClick={() => open(incident.id)}
                      >
                        {incident.item.title}
                      </button>
                    </td>
                    <td data-label="Propietario">{incident.owner.username}</td>
                    <td data-label="Arrendatario">{incident.renter.username}</td>
                    <td data-label="Tipo">{INCIDENT_TYPE_LABELS[incident.type]}</td>
                    <td data-label="Fecha">{dateFormatter.format(new Date(incident.createdAt))}</td>
                    <td data-label="Estado">
                      {incident.status === 'open' ? <strong>Abierta</strong> : 'Resuelta'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
