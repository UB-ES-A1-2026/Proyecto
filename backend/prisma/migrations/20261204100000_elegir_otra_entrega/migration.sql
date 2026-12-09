-- US-05.05 Elegir la otra entrega que ofrece el propietario (#446, tarea #480).
-- Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026

-- AlterEnum
ALTER TYPE "motivo_cancelacion" ADD VALUE 'entrega_sin_elegir';

-- AlterEnum
ALTER TYPE "tipo_notificacion" ADD VALUE 'entrega_elegida';
ALTER TYPE "tipo_notificacion" ADD VALUE 'entrega_sin_elegir';
