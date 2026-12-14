-- Límite de intentos del armario guardado en la BD (US-05.07, #591 · tarea #668): antes era un contador
-- en memoria que se perdía al reiniciar el servidor. Guarda los intentos por punto de recogida e IP.
-- Generado con asistencia de IA (Claude) – revisado por Alex Matos, 14/12/2026

-- CreateTable
CREATE TABLE "intento_armario" (
    "id" UUID NOT NULL,
    "punto_recogida_id" UUID NOT NULL,
    "ip" VARCHAR(64) NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "intento_armario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "intento_armario_punto_recogida_id_creado_en_idx" ON "intento_armario"("punto_recogida_id", "creado_en");

-- AddForeignKey
ALTER TABLE "intento_armario" ADD CONSTRAINT "intento_armario_punto_recogida_id_fkey" FOREIGN KEY ("punto_recogida_id") REFERENCES "punto_recogida"("id") ON DELETE CASCADE ON UPDATE CASCADE;
