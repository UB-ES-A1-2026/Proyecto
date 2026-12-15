// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 03/12/2026
import type { RequestHandler } from 'express';
import * as adminIncidentService from '../services/adminIncidentService.js';

// requireAuth garantiza request.auth en las tres (US-11.04, #457).

// GET /api/admin/incidencias
export const listIncidents: RequestHandler = async (request, response) => {
  const incidents = await adminIncidentService.listIncidents(
    request.auth!.userId,
  );
  response.json({ incidents });
};

// GET /api/admin/incidencias/:id
export const getIncident: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  response.json(
    await adminIncidentService.getIncident(
      request.auth!.userId,
      request.params.id,
    ),
  );
};

// POST /api/admin/incidencias/:id/resolver
export const resolveIncident: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  response.json(
    await adminIncidentService.resolveIncident(
      request.auth!.userId,
      request.params.id,
      request.body,
    ),
  );
};
