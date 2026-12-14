// Bug #749: aviso bajo un desplegable cuya lista no ha cargado, con «Reintentar». Generado con asistencia de IA – revisado por Max, 14/12/2026
type ListLoadErrorProps = {
  message: string;
  onRetry: () => void;
  id?: string;
};

export function ListLoadError({ message, onRetry, id }: ListLoadErrorProps) {
  return (
    <p id={id} role="alert" className="field-error">
      {message}{' '}
      <button type="button" className="link-button" onClick={onRetry}>
        Reintentar
      </button>
    </p>
  );
}
