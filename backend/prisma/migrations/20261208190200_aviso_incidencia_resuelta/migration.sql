-- US-11.04 Resolver una incidencia desde el panel (#450, tarea #457): aviso de la campana a las dos
-- personas al resolverla.
-- Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026

-- AlterEnum
ALTER TYPE "tipo_notificacion" ADD VALUE 'incidencia_resuelta';
