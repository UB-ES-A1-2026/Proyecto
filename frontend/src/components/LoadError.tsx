import { Link } from 'react-router';
import { Icon } from './Icon';

// Bug #748: la vista que se enseña cuando una página no carga, igual en todas: el encabezado (si la
// página aún no tiene el suyo), el motivo, «Reintentar» y, si hace falta, un enlace de vuelta
// adecuado al rol. Mismo aspecto que «Mis favoritos» y «Trabajos».
// Generado con asistencia de IA – revisado por Max, 14/12/2026.
export type LoadErrorBack = { to: string; label: string };

type LoadErrorProps = {
  message: string;
  // Sin onRetry no hay «Reintentar»: por ejemplo, algo que no existe no se arregla volviendo a pedirlo.
  onRetry?: () => void;
  // El h1 de la vista, solo si la página no lo pinta ya (la ficha, un perfil, el seguimiento…).
  title?: string;
  back?: LoadErrorBack;
};

export function LoadError({ message, onRetry, title, back }: LoadErrorProps) {
  return (
    <div className="load-error">
      {title && <h1 className="page-title">{title}</h1>}
      <p role="alert" className="form-error manage-notice">
        <Icon name="error" />
        {message}
      </p>
      {(onRetry || back) && (
        <div className="load-error-actions">
          {onRetry && (
            <button type="button" className="button-secondary" onClick={onRetry}>
              Reintentar
            </button>
          )}
          {back && (
            <Link to={back.to} className="load-error-back">
              <Icon name="chevron_left" size="1.25rem" />
              {back.label}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
