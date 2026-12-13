// Favoritos (US-02.06, #597). requireAuth garantiza que request.auth existe.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
import type { Request, RequestHandler } from 'express';
import { AppError } from '../errors/appError.js';
import * as favoriteService from '../services/favoriteService.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Un id que no es un UUID no puede existir: 404 igual que un objeto que no existe.
function readItemId(request: Request): string {
  const id = String(request.params.id);

  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, favoriteService.ITEM_NOT_FOUND_MESSAGE);
  }

  return id;
}

// PUT /api/objetos/:id/favorito
export const addFavorite: RequestHandler = async (request, response) => {
  await favoriteService.addFavorite(request.auth!.userId, readItemId(request));
  response.status(204).end();
};

// DELETE /api/objetos/:id/favorito
export const deleteFavorite: RequestHandler = async (request, response) => {
  await favoriteService.deleteFavorite(
    request.auth!.userId,
    readItemId(request),
  );
  response.status(204).end();
};

// GET /api/usuarios/me/favoritos/ids
export const listFavoriteIds: RequestHandler = async (request, response) => {
  const itemIds = await favoriteService.listFavoriteIds(request.auth!.userId);
  response.status(200).json({ itemIds });
};

// GET /api/usuarios/me/favoritos (US-02.07, #600)
export const listFavorites: RequestHandler = async (request, response) => {
  const items = await favoriteService.listFavorites(request.auth!.userId);
  response.status(200).json({ items });
};
