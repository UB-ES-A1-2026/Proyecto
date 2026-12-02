// Generado con asistencia de IA (Claude) – revisado por Maxim Nicolau, 02/12/2026
import { useEffect, useId, useRef, useState } from 'react';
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
        setUsers(data);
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
  }, [token, search, clearSession]);

  function handleBlocked(user: AdminUser) {
    setBlocking(null);
    setNotice('Usuario bloqueado.');
    // La fila pasa a «Bloqueado» sin volver a pedir la lista.
    setUsers(
      (current) =>
        current &&
        current.map((row) =>
          row.id === user.id ? { ...row, status: 'blocked', canBlock: false } : row,
        ),
    );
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
          <p role="alert" className="form-error manage-notice admin-table-message">
            <Icon name="error" />
            {error}
          </p>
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
                      {user.canBlock && (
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
        />
      )}
    </section>
  );
}
