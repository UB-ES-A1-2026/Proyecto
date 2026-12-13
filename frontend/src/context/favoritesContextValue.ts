import { createContext } from 'react';

// Favoritos de la sesión (US-02.06, #598): qué objetos tiene guardados y cuáles son suyos, para
// pintar el corazón igual en la portada, «Buscar», los perfiles y la ficha.
// Generado con asistencia de IA (Claude) – pendiente de revisión
export type FavoritesContextValue = {
  // Ya se sabe qué objetos son favoritos y cuáles son propios.
  ready: boolean;
  isFavorite: (itemId: string) => boolean;
  isOwn: (itemId: string) => boolean;
  // Pide los favoritos la primera vez que hace falta un corazón.
  requestLoad: () => void;
  // Guarda o quita al momento; si falla, lo deja como estaba y avisa.
  toggle: (itemId: string) => void;
  // Quita un favorito desde «Mis favoritos» (US-02.07) y dice si lo ha conseguido; si falla, avisa
  // igual que toggle.
  remove: (itemId: string) => Promise<boolean>;
  // Aviso del último fallo, solo en la página donde ha pasado.
  error: string | null;
};

export const SAVE_ERROR_MESSAGE = 'No se ha podido guardar. Inténtalo de nuevo.';

export const FavoritesContext = createContext<FavoritesContextValue | null>(null);
