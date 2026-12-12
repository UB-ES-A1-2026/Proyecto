import { Router } from 'express';
import {
  addFavorite,
  deleteFavorite,
  listFavoriteIds,
} from '../controllers/favoriteController.js';
import { requireAuth } from '../middlewares/requireAuth.js';

export const favoriteRoutes = Router();

favoriteRoutes.put('/objetos/:id/favorito', requireAuth, addFavorite);
favoriteRoutes.delete('/objetos/:id/favorito', requireAuth, deleteFavorite);
favoriteRoutes.get('/usuarios/me/favoritos/ids', requireAuth, listFavoriteIds);
