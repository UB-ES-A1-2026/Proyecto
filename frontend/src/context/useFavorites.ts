import { useContext } from 'react';
import { FavoritesContext, type FavoritesContextValue } from './favoritesContextValue';

export function useFavorites(): FavoritesContextValue {
  const context = useContext(FavoritesContext);
  if (context === null) {
    throw new Error('useFavorites se tiene que usar dentro de <FavoritesProvider>');
  }
  return context;
}
