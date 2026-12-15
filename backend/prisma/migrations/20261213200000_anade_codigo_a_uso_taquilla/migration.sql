-- Recoger el objeto del armario con el código QR (US-05.07, #591 · tarea #668). Contrato en el
-- comentario de Kai en #591: en vez de la tabla `codigo_entrega` del ADR 0006, dos columnas en
-- `uso_taquilla`, porque cada uso tiene una sola retirada y `retirada_en` ya dice que el código se ha
-- usado. Solo se guarda el hash bcrypt del código; el código en claro nunca llega a la BD.
-- Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026

-- AlterTable
ALTER TABLE "uso_taquilla" ADD COLUMN "codigo_hash" TEXT,
ADD COLUMN "codigo_caduca_en" TIMESTAMP(3);

-- Las dos van juntas, y solo con el objeto dentro.
ALTER TABLE "uso_taquilla" ADD CONSTRAINT "uso_taquilla_codigo_check"
  CHECK (("codigo_hash" IS NULL) = ("codigo_caduca_en" IS NULL)
    AND ("codigo_hash" IS NULL OR "depositada_en" IS NOT NULL));
