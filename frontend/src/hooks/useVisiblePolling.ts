// Mejora #754: refresco periódico solo con la pestaña visible. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { useEffect, useRef } from 'react';

// Llama a `refresh` cada `intervalMs` mientras la pestaña se ve, y una vez al volver a verla (lo
// ocurrido mientras estaba oculta). Para lo que el canal de tiempo real no avisa, como un trabajo
// nuevo para los riders: no hay evento que les llegue. Con la pestaña oculta no pide nada.
export function useVisiblePolling(refresh: () => void, intervalMs: number, enabled = true) {
  // La función cambia en cada render; el temporizador no se tiene que rearmar por eso.
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });

  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (document.visibilityState === 'visible') latest.current();
    };
    const timer = setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [intervalMs, enabled]);
}
