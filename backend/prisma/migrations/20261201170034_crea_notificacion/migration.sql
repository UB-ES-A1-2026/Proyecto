-- Notificaciones de la campana (US-06.03, #71, tarea S3-T7 #466). Generado por Prisma.
-- Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026

-- CreateEnum
CREATE TYPE "tipo_notificacion" AS ENUM ('solicitud_recibida', 'solicitud_aceptada', 'solicitud_rechazada', 'solicitud_cancelada', 'estado_entrega', 'valoracion_recibida');

-- CreateTable
CREATE TABLE "notificacion" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "tipo" "tipo_notificacion" NOT NULL,
    "mensaje" VARCHAR(300) NOT NULL,
    "reserva_id" UUID,
    "leida" BOOLEAN NOT NULL DEFAULT false,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notificacion_usuario_id_creada_en_idx" ON "notificacion"("usuario_id", "creada_en");

-- CreateIndex
CREATE INDEX "notificacion_reserva_id_idx" ON "notificacion"("reserva_id");

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_reserva_id_fkey" FOREIGN KEY ("reserva_id") REFERENCES "reserva"("id") ON DELETE CASCADE ON UPDATE CASCADE;

