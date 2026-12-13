-- CreateTable
CREATE TABLE "bloqueo_usuario" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "motivo" VARCHAR(500) NOT NULL,
    "bloqueado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bloqueo_usuario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bloqueo_usuario_usuario_id_key" ON "bloqueo_usuario"("usuario_id");

-- AddForeignKey
ALTER TABLE "bloqueo_usuario" ADD CONSTRAINT "bloqueo_usuario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bloqueo_usuario" ADD CONSTRAINT "bloqueo_usuario_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Añadidos a mano (Prisma no declara los CHECK en el esquema).
-- El motivo es obligatorio: no vale vacío ni solo espacios (US-11.01).
ALTER TABLE "bloqueo_usuario" ADD CONSTRAINT "bloqueo_usuario_motivo_no_vacio" CHECK (
  length(btrim("motivo")) > 0
);

-- Un admin no se puede bloquear a sí mismo.
ALTER TABLE "bloqueo_usuario" ADD CONSTRAINT "bloqueo_usuario_admin_no_es_bloqueado" CHECK (
  "admin_id" <> "usuario_id"
);