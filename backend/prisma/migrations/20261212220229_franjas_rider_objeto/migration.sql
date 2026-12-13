-- US-02.05 Elegir en qué franjas acepto entregas por rider (#54, tarea #620): franjas del objeto.
-- Los objetos que ya existían reciben las seis por defecto, así que las aceptan todas (criterio 4).
-- Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026

-- AlterTable
ALTER TABLE "objeto" ADD COLUMN     "franjas_rider" TEXT[] DEFAULT ARRAY['09:00-11:00', '11:00-13:00', '13:00-15:00', '15:00-17:00', '17:00-19:00', '19:00-21:00']::TEXT[];
