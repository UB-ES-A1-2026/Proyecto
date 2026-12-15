// Generado con asistencia de IA (Claude)
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { FavoriteError } from '../components/FavoriteButton';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { EditProfileDialog } from '../components/EditProfileDialog';
import { Icon } from '../components/Icon';
import { LoadError } from '../components/LoadError';
import { ItemCard } from '../components/ItemCard';
import { LogoutButton } from '../components/LogoutButton';
import { UserAvatar } from '../components/UserAvatar';
import { VerifyIdentityDialog } from '../components/VerifyIdentityDialog';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { getPublicProfile, type PublicProfile } from '../services/userService';
import { RIDER_JOBS_PATH, isApprovedRider, isRiderSession } from '../utils/rider';

const dateFormatter = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' });
const ratingFormatter = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

const NOT_FOUND = 'No hemos encontrado este usuario.';
// La bio se guardó pero la foto no: se dice el motivo real que da la API.
const photoFailed = (reason: string) =>
  `Se ha guardado la bio, pero no la foto: ${reason} Inténtalo de nuevo.`;

type Notice = { kind: 'success' | 'error'; text: string };

// Tarea #765: pedir la verificación de identidad (US-01.5, #49). Generado con asistencia de IA –
// revisado por Max, 14/12/2026
const VERIFICATION_SENT = 'Hemos enviado tu petición de verificación.';
const verificationRejected = (reason: string | null) =>
  `No hemos podido verificar tu identidad: ${reason ?? ''}`.trim();

function ProfileSkeleton() {
  return (
    <div className="card public-profile-header">
      <p role="status" className="manage-visually-hidden">
        Cargando el perfil…
      </p>
      <span className="skeleton public-profile-skeleton-avatar" />
      <div className="public-profile-skeleton-text">
        <span className="skeleton public-profile-skeleton-name" />
        <span className="skeleton public-profile-skeleton-line" />
        <span className="skeleton public-profile-skeleton-line" />
      </div>
    </div>
  );
}

function PublicProfileView({ id }: { id: string }) {
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const userId = session?.user.id;
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle(profile ? profile.username : 'Perfil');
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bug #748: «Reintentar» y encabezado si no carga.
  // Generado con asistencia de IA – revisado por Max, 14/12/2026.
  // Cada «Reintentar» vuelve a pedir el perfil.
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Sube en uno para volver a pedir el perfil (tras un 409 al pedir la verificación).
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let ignore = false;

    getPublicProfile(id, token)
      .then((data) => {
        if (ignore) return;
        // La ruta usa optionalAuth: con un token caducado no responde 401, sino el perfil como a
        // un visitante. Si es tu propio id y no lo reconoce como tuyo, la sesión ya no vale: se
        // borra y esta petición se repite sin sesión.
        if (token && userId === data.id && !data.isOwnProfile) {
          clearSession();
          return;
        }
        setProfile(data);
      })
      .catch((requestError: unknown) => {
        if (ignore) return;
        if (requestError instanceof ApiError && requestError.status === 404) {
          setNotFound(true);
        } else if (requestError instanceof ApiError) {
          setError(requestError.message);
        } else {
          setError('Ha ocurrido un error inesperado.');
        }
      });

    return () => {
      ignore = true;
    };
  }, [id, token, userId, clearSession, attempt, reloads]);

  const handleSaved = useCallback((updated: PublicProfile, photoError: string | null) => {
    setProfile(updated);
    setEditing(false);
    setNotice(
      photoError
        ? { kind: 'error', text: photoFailed(photoError) }
        : { kind: 'success', text: 'Perfil actualizado.' },
    );
  }, []);

  // El perfil de la respuesta ya trae la petición pendiente: no hace falta otra petición.
  const handleVerificationSent = useCallback((updated: PublicProfile) => {
    setProfile(updated);
    setVerifying(false);
    setNotice({ kind: 'success', text: VERIFICATION_SENT });
  }, []);

  // 409: ya la había pedido (otra pestaña) o ya está verificada. Se dice y se recarga el perfil.
  const handleVerificationConflict = useCallback((message: string) => {
    setVerifying(false);
    setNotice({ kind: 'error', text: message });
    setReloads((count) => count + 1);
  }, []);

  if (notFound) {
    return (
      <div className="empty-state card public-profile-empty">
        <Icon name="search_off" />
        <p role="alert">{NOT_FOUND}</p>
        <Link to="/" className="button-secondary">
          Volver al inicio
        </Link>
      </div>
    );
  }

  if (error) {
    // Un rider aprobado vuelve a «Trabajos»; los demás, al inicio.
    return (
      <LoadError
        title="Perfil"
        message={error}
        onRetry={() => {
          setError(null);
          setAttempt((current) => current + 1);
        }}
        back={
          isApprovedRider(session)
            ? { to: RIDER_JOBS_PATH, label: 'Volver a Trabajos' }
            : { to: '/', label: 'Volver al inicio' }
        }
      />
    );
  }

  if (!profile) return <ProfileSkeleton />;

  const { rating } = profile;
  // Tu perfil si eres rider (US-10.03): no alquilas ni publicas, así que en lugar de los objetos ves
  // lo tuyo de rider. Generado con asistencia de IA (Claude).
  const riderOwnProfile = profile.isOwnProfile && isRiderSession(session);
  // Solo una cuenta de usuario pide la verificación: ni un rider ni un admin (la API les da 403).
  const canVerify =
    profile.isOwnProfile && !isRiderSession(session) && session?.user.role !== 'admin';
  const verification = canVerify ? profile.verification : null;
  const showVerifyButton = canVerify && (!verification || verification.status === 'rejected');

  return (
    <>
      {notice && (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`${notice.kind === 'error' ? 'form-error' : 'form-success'} manage-notice`}
        >
          <Icon name={notice.kind === 'error' ? 'error' : 'check_circle'} />
          {notice.text}
        </p>
      )}

      <div className="card public-profile-header">
        <UserAvatar username={profile.username} photo={profile.photo} />
        <div className="public-profile-info">
          {profile.isOwnProfile && (
            <p className="public-profile-own">Tu perfil · así lo ven los demás</p>
          )}
          <h1 className="public-profile-name">{profile.username}</h1>
          {/* Tarea #768: insignia «Verificado» (US-11.06). Generado con asistencia de IA – revisado por Max, 14/12/2026 */}
          {profile.verified && (
            <p>
              <span className="badge badge-success">
                <Icon name="verified" />
                Verificado
              </span>
            </p>
          )}
          <p className="public-profile-since">
            Miembro desde {dateFormatter.format(new Date(profile.memberSince))}
          </p>
          {/* El correo no es público: solo lo ve su dueño, y sale de la sesión. */}
          {profile.isOwnProfile && session && (
            <p className="public-profile-email">
              <Icon name="mail" size="1.125rem" />
              <span>{session.user.email}</span>
              <span className="public-profile-email-note">solo lo ves tú</span>
            </p>
          )}
          <p className="public-profile-rating">
            <Icon name="star" size="1.125rem" />
            {rating.average === null ? (
              <span>Todavía sin valoraciones</span>
            ) : (
              <span>
                Valoración media: <strong>{ratingFormatter.format(rating.average)}</strong> de 5
                <span className="public-profile-rating-count">
                  {' '}
                  · {rating.count} {rating.count === 1 ? 'valoración' : 'valoraciones'}
                </span>
              </span>
            )}
          </p>
          {profile.bio ? (
            <p className="public-profile-bio">{profile.bio}</p>
          ) : (
            profile.isOwnProfile && (
              <p className="public-profile-bio public-profile-bio-empty">
                Añade una bio para que los demás te conozcan.
              </p>
            )
          )}
          {verification?.status === 'rejected' && (
            <p className="form-error public-profile-verification-rejected">
              <Icon name="warning" />
              {verificationRejected(verification.rejectionReason)}
            </p>
          )}
          {profile.isOwnProfile && (
            <div className="public-profile-actions">
              <button
                type="button"
                className="button-secondary public-profile-edit"
                onClick={() => {
                  setNotice(null);
                  setEditing(true);
                }}
              >
                <Icon name="edit" />
                Editar perfil
              </button>
              {/* «Mis favoritos» (US-02.07): en el perfil y no en la cabecera, porque la barra del
                  móvil ya tiene seis enlaces (el admin no ve «Mis favoritos» en esa barra por
                  falta de sitio, #751). Un rider no tiene favoritos.
                  Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026 */}
              {!isRiderSession(session) && (
                <Link to="/favoritos" className="button-secondary public-profile-favorites">
                  <Icon name="favorite" />
                  Mis favoritos
                </Link>
              )}
              {/* «Mis pagos» (US-07.02, #657): solo quien alquila; un rider no alquila. Generado
                  con asistencia de IA (Claude) – pendiente de revisar por Kai. */}
              {!riderOwnProfile && (
                <Link to="/mis-pagos" className="button-secondary public-profile-edit">
                  <Icon name="receipt_long" />
                  Mis pagos
                </Link>
              )}
              {showVerifyButton && (
                <button
                  type="button"
                  className="button-secondary public-profile-edit"
                  onClick={() => {
                    setNotice(null);
                    setVerifying(true);
                  }}
                >
                  <Icon name="id_card" />
                  Verificar mi identidad
                </button>
              )}
              {verification?.status === 'pending' && (
                <span className="badge badge-warning">
                  <Icon name="hourglass_top" size="1rem" />
                  Verificación pendiente
                </span>
              )}
              {verification?.status === 'approved' && (
                <span className="badge badge-success">
                  <Icon name="verified" size="1rem" />
                  Verificado
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {riderOwnProfile ? (
        <div className="card public-profile-rider">
          {isApprovedRider(session) ? (
            <>
              <p>Elige las entregas que quieres hacer.</p>
              <Link to={RIDER_JOBS_PATH} className="button-primary">
                Ver trabajos
              </Link>
            </>
          ) : (
            <>
              <p>Tu solicitud para ser rider aún no está aceptada.</p>
              <Link to="/" className="button-secondary">
                Ver el estado de tu solicitud
              </Link>
            </>
          )}
        </div>
      ) : (
        <section className="public-profile-items" aria-labelledby="public-profile-items-title">
          <div className="public-profile-section-header">
            <h2 id="public-profile-items-title" className="public-profile-section-title">
              Objetos publicados
            </h2>
            {profile.isOwnProfile && (
              <Link to="/objetos/nuevo" className="button-primary public-profile-publish">
                Publicar un objeto
              </Link>
            )}
          </div>
          <FavoriteError />
          {profile.items.length === 0 ? (
            <div className="empty-state card">
              <Icon name="inventory_2" />
              <p>
                {profile.isOwnProfile
                  ? 'Todavía no has publicado ningún objeto.'
                  : 'Todavía no tiene objetos publicados.'}
              </p>
            </div>
          ) : (
            <ul className="item-grid stagger">
              {profile.items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  headingLevel="h3"
                  favorite={!profile.isOwnProfile}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {verifying && (
        <VerifyIdentityDialog
          onClose={() => setVerifying(false)}
          onSent={handleVerificationSent}
          onConflict={handleVerificationConflict}
        />
      )}

      {editing && (
        <EditProfileDialog
          profile={profile}
          onClose={() => setEditing(false)}
          onSaved={handleSaved}
        />
      )}
    </>
  );
}

// El único perfil de Rentit (US-01.4, #301): el público. Se llega desde la ficha de un objeto y, la
// propia persona, desde «Mi perfil». Si es el tuyo, puedes editarlo, publicar un objeto y cerrar sesión.
export function PublicProfilePage() {
  const { id = '' } = useParams();
  const { session } = useAuth();

  return (
    <section className="public-profile">
      {/* Con key, cada usuario empieza de cero: sin restos del perfil anterior. */}
      <PublicProfileView key={id} id={id} />
      {/* Cerrar sesión no depende de que cargue el perfil: se sabe que es el tuyo por la sesión. */}
      {session?.user.id === id && (
        <div className="public-profile-logout">
          <LogoutButton />
        </div>
      )}
    </section>
  );
}
