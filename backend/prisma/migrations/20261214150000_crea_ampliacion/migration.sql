-- US-04.06 Pedir más días de un alquiler en curso (#65, tarea S3-T102 #778) y US-04.10 Aceptar o
-- rechazar una ampliación (#590): la única migración de las dos historias. Diseño en
-- docs/modelo-datos.md (tabla `ampliacion`).
-- Tarea #778: tabla ampliacion, su enum y los tres avisos. Generado con asistencia de IA – revisado por Alex, 14/12/2026

-- CreateEnum
CREATE TYPE "estado_ampliacion" AS ENUM ('pendiente', 'aceptada', 'rechazada', 'caducada');

-- AlterEnum (los avisos de las dos historias: pedirla, aceptarla y rechazarla)
ALTER TYPE "tipo_notificacion" ADD VALUE 'ampliacion_solicitada';
ALTER TYPE "tipo_notificacion" ADD VALUE 'ampliacion_aceptada';
ALTER TYPE "tipo_notificacion" ADD VALUE 'ampliacion_rechazada';

-- CreateTable
CREATE TABLE "ampliacion" (
    "id" UUID NOT NULL,
    "reserva_id" UUID NOT NULL,
    "fecha_fin_anterior" DATE NOT NULL,
    "fecha_fin_nueva" DATE NOT NULL,
    "importe" DECIMAL(10,2) NOT NULL,
    "estado" "estado_ampliacion" NOT NULL DEFAULT 'pendiente',
    "referencia_pago" TEXT,
    "caduca_en" TIMESTAMP(3) NOT NULL,
    "respondida_en" TIMESTAMP(3),
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ampliacion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ampliacion_fechas_check" CHECK ("fecha_fin_nueva" > "fecha_fin_anterior"),
    CONSTRAINT "ampliacion_importe_check" CHECK ("importe" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "ampliacion_referencia_pago_key" ON "ampliacion"("referencia_pago");

-- CreateIndex
CREATE INDEX "ampliacion_reserva_id_creada_en_idx" ON "ampliacion"("reserva_id", "creada_en");

-- AddForeignKey
ALTER TABLE "ampliacion" ADD CONSTRAINT "ampliacion_reserva_id_fkey" FOREIGN KEY ("reserva_id") REFERENCES "reserva"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
