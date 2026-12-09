-- US-05.04 Ofrecer otra entrega si ningún rider la acepta (#306, tarea #479).
-- Generado con asistencia de IA (Claude) – revisado por Alex Matos, 02/12/2026

-- AlterEnum
ALTER TYPE "tipo_notificacion" ADD VALUE 'entrega_sin_rider';
ALTER TYPE "tipo_notificacion" ADD VALUE 'otra_entrega_ofrecida';

-- AlterTable
ALTER TABLE "entrega" ADD COLUMN     "aviso_sin_rider_en" TIMESTAMP(3),
ADD COLUMN     "modos_ofrecidos" "modo_entrega"[] DEFAULT ARRAY[]::"modo_entrega"[],
ADD COLUMN     "oferta_en" TIMESTAMP(3);
