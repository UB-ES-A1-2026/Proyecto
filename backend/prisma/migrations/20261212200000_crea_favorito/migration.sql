-- CreateTable
CREATE TABLE "favorito" (
    "usuario_id" UUID NOT NULL,
    "objeto_id" UUID NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorito_pkey" PRIMARY KEY ("usuario_id","objeto_id")
);

-- CreateIndex
CREATE INDEX "favorito_usuario_id_creado_en_idx" ON "favorito"("usuario_id", "creado_en");

-- AddForeignKey
ALTER TABLE "favorito" ADD CONSTRAINT "favorito_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorito" ADD CONSTRAINT "favorito_objeto_id_fkey" FOREIGN KEY ("objeto_id") REFERENCES "objeto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
