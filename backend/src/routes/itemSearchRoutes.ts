import { Router } from 'express';
import {
  getSearchMap,
  searchItems,
} from '../controllers/itemSearchController.js';

export const itemSearchRoutes = Router();

itemSearchRoutes.get('/objetos', searchItems);
// Mapa de «Buscar» (US-03.04, #667). Estas rutas se registran antes que GET /objetos/:id, así que
// «mapa» nunca se toma por un id.
itemSearchRoutes.get('/objetos/mapa', getSearchMap);
