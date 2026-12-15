// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { AdminBlockUserDialog } from '../components/AdminBlockUserDialog';
import { Icon } from '../components/Icon';
import { useAuth } from '../context/useAuth';
import { getAdminUsers, SEARCH_MAX_LENGTH, type AdminUser } from '../services/adminUserService';
import { ApiError } from '../services/apiClient';

const dateFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

// Espera tras la última tecla antes de pedir la búsqueda a la API.
const SEARCH_DELAY_MS = 300;

// Usuarios de Rentit, en tabla, para el admin, que puede bloquear a quien incumple las normas.
export function AdminUsersPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Usuarios');
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const searchId = useId();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<AdminUser | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  // Cambiar este número vuelve a pedir la lista con la búsqueda actual.
  const [reloadKey, setReloadKey] = useState(0);
  // Usuarios bloqueados en esta sesión: se aplican a toda respuesta de la lista, para que una
  // respuesta tardía (pedida antes del bloqueo) no los vuelva a dejar como activos.
  const blockedIds = useRef(new Set<string>());

  const markBlocked = useCallback((id: string) => {
    blockedIds.current.add(id);
    setUsers(
      (current) =>
        current &&
        current.map((row) =>
          row.id === id ? { ...row, status: 'blocked', canBlock: false } : row,
        ),
    );
  }, []);

  // El aviso se lleva el foco: así se ve aunque el usuario bloqueado estuviera más abajo.
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  // Filtra al escribir, sin pedir una búsqueda por cada tecla.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (!token) return;
    let ignore = false;
    getAdminUsers(token, search)
      .then((data) => {
        if (ignore) return;
        setUsers(
          data.map((row) =>
            blockedIds.current.has(row.id) ? { ...row, status: 'blocked', canBlock: false } : row,
          ),
        );
        setError(null);
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
          return;
        }
        setError(
          requestError instanceof ApiError && requestError.status === 0
            ? requestError.message
            : 'No hemos podido cargar los usuarios. Inténtalo de nuevo más tarde.',
        );
      });
    return () => {
      ignore = true;
    };
  }, [token, search, reloadKey, clearSession]);

  function handleBlocked(user: AdminUser) {
    setBlocking(null);
    setNotice('Usuario bloqueado.');
    // La fila pasa a «Bloqueado» sin volver a pedir la lista.
    markBlocked(user.id);
  }

  function reload() {
    setError(null);
    setUsers(null);
    setReloadKey((key) => key + 1);
  }

  return (
    <section className="admin-page">
      <header className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Usuarios</h1>
          <p className="admin-page-subtitle">
            {users ? `${users.length} ${users.length === 1 ? 'usuario' : 'usuarios'}` : 'Cargando…'}
          </p>
        </div>
      </header>

      {notice && (
        <p ref={noticeRef} tabIndex={-1} role="status" className="form-success manage-notice">
          <Icon name="check_circle" />
          {notice}
        </p>
      )}

      <div className="admin-table-card card">
        <div className="admin-toolbar" role="search">
          <div className="admin-search">
            <label htmlFor={searchId} className="manage-visually-hidden">
              Buscar usuarios
            </label>
            <Icon name="search" />
            <input
              id={searchId}
              type="search"
              placeholder="Buscar por nombre o correo"
              value={text}
              maxLength={SEARCH_MAX_LENGTH}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
        </div>

        {error ? (
          <div role="alert" className="form-error manage-notice admin-table-message">
            <Icon name="error" />
            {error}
            <button type="button" className="button-secondary" onClick={reload}>
              Reintentar
            </button>
          </div>
        ) : (
          <table className="admin-table">
            <caption className="manage-visually-hidden">Usuarios</caption>
            <thead>
              <tr>
                <th scope="col">Usuario</th>
                <th scope="col">Correo electrónico</th>
                <th scope="col">Fecha de alta</th>
                <th scope="col">Estado</th>
                <th scope="col">
                  <span className="manage-visually-hidden">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users === null ? (
                [0, 1, 2, 3].map((row) => (
                  <tr key={row} aria-hidden="true">
                    <td colSpan={5}>
                      <span className="skeleton admin-table-skeleton" />
                    </td>
                  </tr>
                ))
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="admin-table-empty">
                    {search
                      ? 'No hay usuarios que coincidan con la búsqueda.'
                      : 'Todavía no hay usuarios.'}
                  </td>
                </tr>
              ) : (
                users.map((user) => (
                  <tr key={user.id}>
                    <td data-label="Usuario">
                      <span className="admin-cell-person">
                        <span className="admin-row-avatar" aria-hidden="true">
                          {user.username.charAt(0).toUpperCase()}
                        </span>
                        <span className="admin-cell-title">
                          {user.username}
                          {user.id === session?.user.id && ' (tú)'}
                        </span>
                      </span>
                    </td>
                    <td data-label="Correo electrónico">{user.email}</td>
                    <td data-label="Fecha de alta">
                      {dateFormatter.format(new Date(user.createdAt))}
                    </td>
                    <td data-label="Estado">
                      {user.status === 'blocked' ? (
                        <span className="badge badge-error">Bloqueado</span>
                      ) : (
                        <span className="badge badge-success">Activo</span>
                      )}
                    </td>
                    <td className="admin-table-action">
                      {user.canBlock &&
                        user.id !== session?.user.id &&
                        user.status !== 'blocked' && (
                          <button
                            type="button"
                            className="admin-table-danger"
                            aria-label={`Bloquear a ${user.username}`}
                            onClick={() => {
                              setNotice(null);
                              setBlocking(user);
                            }}
                          >
                            <Icon name="lock" />
                            Bloquear
                          </button>
                        )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {blocking && (
        <AdminBlockUserDialog
          user={blocking}
          onClose={() => setBlocking(null)}
          onBlocked={() => handleBlocked(blocking)}
          // Otro admin ya lo bloqueó: la fila pasa a «Bloqueado».
          onConflict={() => markBlocked(blocking.id)}
          // El usuario ya no existe: se vuelve a pedir la lista.
          onNotFound={() => setReloadKey((key) => key + 1)}
        />
      )}
    </section>
  );
}
