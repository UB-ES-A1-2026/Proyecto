// Mejora #755: generado con asistencia de IA – revisado por Max, 14/12/2026
// Al cambiar de página, el foco pasa al contenido (`<main id="main" tabIndex={-1}>`) para que el lector
// de pantalla anuncie la página nueva. `pageKey` cambia al cambiar de página, no al cambiar de
// conversación o de pestaña dentro de «Mensajes» o «Trabajos» (ahí el foco se queda donde está).
import { useEffect, useRef } from 'react';
import { MAIN_ID } from '../components/SkipLink';

export function useFocusContentOnNavigation(pageKey: string): void {
  const previous = useRef(pageKey);

  useEffect(() => {
    // La primera página no roba el foco: solo las navegaciones.
    if (previous.current === pageKey) return;
    previous.current = pageKey;

    const main = document.getElementById(MAIN_ID);
    // Si la página nueva ya ha enfocado algo suyo (un campo, un encabezado), se respeta.
    if (!main || main.contains(document.activeElement)) return;
    main.focus({ preventScroll: true });
  }, [pageKey]);
}
