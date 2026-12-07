-- CreateTable
CREATE TABLE "conversacion" (
    "id" UUID NOT NULL,
    "objeto_id" UUID NOT NULL,
    "interesado_id" UUID NOT NULL,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mensaje" (
    "id" UUID NOT NULL,
    "conversacion_id" UUID NOT NULL,
    "autor_id" UUID NOT NULL,
    "contenido" VARCHAR(1000) NOT NULL,
    "enviado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mensaje_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "conversacion_interesado_id_idx" ON "conversacion"("interesado_id");

-- CreateIndex
CREATE UNIQUE INDEX "conversacion_objeto_id_interesado_id_key" ON "conversacion"("objeto_id", "interesado_id");

-- CreateIndex
CREATE INDEX "mensaje_conversacion_id_enviado_en_idx" ON "mensaje"("conversacion_id", "enviado_en");

-- AddForeignKey
ALTER TABLE "conversacion" ADD CONSTRAINT "conversacion_objeto_id_fkey" FOREIGN KEY ("objeto_id") REFERENCES "objeto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversacion" ADD CONSTRAINT "conversacion_interesado_id_fkey" FOREIGN KEY ("interesado_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensaje" ADD CONSTRAINT "mensaje_conversacion_id_fkey" FOREIGN KEY ("conversacion_id") REFERENCES "conversacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensaje" ADD CONSTRAINT "mensaje_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Añadido a mano (Prisma no declara los CHECK en el esquema).
-- Un mensaje no puede estar vacío ni ser solo espacios (US-06.01).
ALTER TABLE "mensaje" ADD CONSTRAINT "mensaje_contenido_no_vacio" CHECK (
  length(btrim("contenido")) > 0
);