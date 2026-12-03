-- Resolución de una incidencia por el admin (US-11.04, #450, tarea #457). Mismo SQL que genera Prisma
-- para el modelo Incident; los CHECK del final se añadieron a mano (Prisma no los declara en el esquema).
-- Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 03/12/2026

-- CreateEnum
CREATE TYPE "decision_incidencia" AS ENUM ('devolver_arrendatario', 'dar_propietario');

-- AlterTable
ALTER TABLE "incidencia" ADD COLUMN     "comentario_resolucion" VARCHAR(1000),
ADD COLUMN     "decision" "decision_incidencia",
ADD COLUMN     "resuelta_en" TIMESTAMP(3),
ADD COLUMN     "resuelta_por" UUID;

-- CreateIndex
CREATE INDEX "incidencia_resuelta_por_idx" ON "incidencia"("resuelta_por");

-- AddForeignKey
ALTER TABLE "incidencia" ADD CONSTRAINT "incidencia_resuelta_por_fkey" FOREIGN KEY ("resuelta_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Una resuelta tiene siempre las cuatro columnas y una abierta, ninguna.
ALTER TABLE "incidencia" ADD CONSTRAINT "incidencia_resolucion_completa" CHECK (
  num_nonnulls("decision", "comentario_resolucion", "resuelta_por", "resuelta_en") =
  CASE WHEN "estado" = 'resuelta' THEN 4 ELSE 0 END
);

-- El comentario no puede estar en blanco.
ALTER TABLE "incidencia" ADD CONSTRAINT "incidencia_comentario_no_vacio" CHECK (length(trim("comentario_resolucion")) > 0);
