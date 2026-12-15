// Mejora #755: generado con asistencia de IA – revisado por Max, 14/12/2026
// «Saltar al contenido»: primer elemento enfocable de la página, oculto hasta recibir el foco.
// Enfoca el contenido a mano (en vez de dejar que el enlace cambie la dirección con #main) para no
// ensuciar el historial ni mover el router.
import type { MouseEvent } from 'react';

export const MAIN_ID = 'main';

export function SkipLink() {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    document.getElementById(MAIN_ID)?.focus();
  }

  return (
    <a className="skip-link" href={`#${MAIN_ID}`} onClick={handleClick}>
      Saltar al contenido
    </a>
  );
}
