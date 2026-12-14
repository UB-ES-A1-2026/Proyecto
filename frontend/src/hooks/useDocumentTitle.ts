// Mejora #755: generado con asistencia de IA – revisado por Max, 14/12/2026
// Título de la pestaña y del historial: «<página> · Rentit». Sin título (mientras carga), «Rentit».
import { useEffect } from 'react';

export function useDocumentTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} · Rentit` : 'Rentit';
  }, [title]);
}
