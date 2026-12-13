import { Router } from 'express';
import {
  addFavorite,
  deleteFavorite,
  listFavoriteIds,
  listFavorites,
} from '../controllers/favoriteController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

export const favoriteRoutes = Router();

favoriteRoutes.put('/objetos/:id/favorito', requireAuth, addFavorite);
favoriteRoutes.delete('/objetos/:id/favorito', requireAuth, deleteFavorite);
favoriteRoutes.get('/usuarios/me/favoritos/ids', requireAuth, listFavoriteIds);
favoriteRoutes.get('/usuarios/me/favoritos', requireAuth, listFavorites);
