-- Armario del punto de recogida (US-05.03, #68 · tarea #646). Contrato en el comentario de Kai en #68.
-- Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
--
-- `taquilla`: 4 por punto de recogida, creadas aquí con UUID fijos, como los puntos.
-- `uso_taquilla`: cada vez que una entrega usa una taquilla (ida: esta historia y #591; vuelta:
-- #592 y #593). `activa` es true mientras el uso no ha acabado y NULL después: con los índices
-- únicos (taquilla_id, activa) y (entrega_id, tramo, activa), una taquilla solo tiene un uso activo
-- y una entrega uno por tramo, porque dos NULL no chocan. Es lo mismo que un índice único parcial,
-- que Prisma no sabe representar (un `migrate dev` lo borraría).

-- CreateEnum
CREATE TYPE "tramo_taquilla" AS ENUM ('ida', 'vuelta');

-- CreateTable
CREATE TABLE "taquilla" (
    "id" UUID NOT NULL,
    "punto_recogida_id" UUID NOT NULL,
    "numero" SMALLINT NOT NULL,

    CONSTRAINT "taquilla_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "uso_taquilla" (
    "id" UUID NOT NULL,
    "taquilla_id" UUID NOT NULL,
    "entrega_id" UUID NOT NULL,
    "tramo" "tramo_taquilla" NOT NULL,
    "asignada_en" TIMESTAMP(3) NOT NULL,
    "caduca_en" TIMESTAMP(3) NOT NULL,
    "depositada_en" TIMESTAMP(3),
    "retirada_en" TIMESTAMP(3),
    "liberada_en" TIMESTAMP(3),
    "activa" BOOLEAN DEFAULT true,

    CONSTRAINT "uso_taquilla_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "taquilla_punto_recogida_id_numero_key" ON "taquilla"("punto_recogida_id", "numero");

-- CreateIndex
CREATE INDEX "uso_taquilla_entrega_id_idx" ON "uso_taquilla"("entrega_id");

-- CreateIndex
CREATE UNIQUE INDEX "uso_taquilla_taquilla_id_activa_key" ON "uso_taquilla"("taquilla_id", "activa");

-- CreateIndex
CREATE UNIQUE INDEX "uso_taquilla_entrega_id_tramo_activa_key" ON "uso_taquilla"("entrega_id", "tramo", "activa");

-- AddForeignKey
ALTER TABLE "taquilla" ADD CONSTRAINT "taquilla_punto_recogida_id_fkey" FOREIGN KEY ("punto_recogida_id") REFERENCES "punto_recogida"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uso_taquilla" ADD CONSTRAINT "uso_taquilla_taquilla_id_fkey" FOREIGN KEY ("taquilla_id") REFERENCES "taquilla"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uso_taquilla" ADD CONSTRAINT "uso_taquilla_entrega_id_fkey" FOREIGN KEY ("entrega_id") REFERENCES "entrega"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Lo que el esquema de Prisma no puede decir.
ALTER TABLE "taquilla" ADD CONSTRAINT "taquilla_numero_valido" CHECK ("numero" BETWEEN 1 AND 4);
ALTER TABLE "uso_taquilla" ADD CONSTRAINT "uso_taquilla_caduca_despues" CHECK ("caduca_en" > "asignada_en");
-- Solo se saca lo que se ha dejado, y lo que se ha dejado ya no se suelta.
ALTER TABLE "uso_taquilla" ADD CONSTRAINT "uso_taquilla_retirada_tras_deposito" CHECK ("retirada_en" IS NULL OR "depositada_en" IS NOT NULL);
ALTER TABLE "uso_taquilla" ADD CONSTRAINT "uso_taquilla_liberada_sin_deposito" CHECK ("liberada_en" IS NULL OR "depositada_en" IS NULL);
-- `activa` es true o NULL, y es NULL justo cuando el uso ha acabado.
ALTER TABLE "uso_taquilla" ADD CONSTRAINT "uso_taquilla_activa_coherente" CHECK (
  ("activa" IS NULL OR "activa") AND
  (("activa" IS NULL) = ("retirada_en" IS NOT NULL OR "liberada_en" IS NOT NULL))
);

-- Las 4 taquillas de cada punto de recogida (los 6 de la migración crea_punto_recogida_y_entrega).
INSERT INTO "taquilla" ("id", "punto_recogida_id", "numero") VALUES
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a101', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a1', 1),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a102', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a1', 2),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a103', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a1', 3),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a104', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a1', 4),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a201', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a2', 1),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a202', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a2', 2),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a203', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a2', 3),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a204', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a2', 4),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a301', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a3', 1),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a302', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a3', 2),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a303', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a3', 3),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a304', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a3', 4),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a401', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a4', 1),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a402', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a4', 2),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a403', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a4', 3),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a404', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a4', 4),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a501', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a5', 1),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a502', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a5', 2),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a503', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a5', 3),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a504', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a5', 4),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a601', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a6', 1),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a602', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a6', 2),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a603', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a6', 3),
  ('c3e0c3f0-5b03-4d6a-9e10-00000000a604', 'a1c0a1e0-5b01-4d6a-9e10-0000000000a6', 4);
