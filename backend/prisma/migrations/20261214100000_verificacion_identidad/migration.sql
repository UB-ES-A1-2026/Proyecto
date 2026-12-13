-- Verificación de identidad (US-01.5 #49 y US-11.06 #586; Tarea #764): una fila por petición, con la
-- revisión del admin ya incluida para que US-11.06 no necesite otra migración, y los tres avisos de la
-- campana. Mismo SQL que genera Prisma para el modelo IdentityVerification; los CHECK del final se
-- añadieron a mano (Prisma no los declara en el esquema). «Como mucho una pendiente por usuario» no es
-- un índice parcial (Prisma 6 no los declara): lo garantiza la API bloqueando la fila del usuario.
-- Tarea #764: migración. Generado con asistencia de IA – revisado por Alex, 14/12/2026

-- CreateEnum
CREATE TYPE "estado_verificacion" AS ENUM ('pendiente', 'aprobada', 'rechazada');

-- AlterEnum (no se usan en esta migración, así que el ADD VALUE no da problemas)
ALTER TYPE "tipo_notificacion" ADD VALUE 'verificacion_pedida';
ALTER TYPE "tipo_notificacion" ADD VALUE 'verificacion_aprobada';
ALTER TYPE "tipo_notificacion" ADD VALUE 'verificacion_rechazada';

-- CreateTable
CREATE TABLE "verificacion_identidad" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "clave_documento" VARCHAR(200),
    "estado" "estado_verificacion" NOT NULL DEFAULT 'pendiente',
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revisada_por_id" UUID,
    "revisada_en" TIMESTAMP(3),
    "motivo_rechazo" VARCHAR(500),

    CONSTRAINT "verificacion_identidad_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "verificacion_identidad_estado_creada_en_idx" ON "verificacion_identidad"("estado", "creada_en");

-- CreateIndex
CREATE INDEX "verificacion_identidad_usuario_id_creada_en_idx" ON "verificacion_identidad"("usuario_id", "creada_en");

-- AddForeignKey
ALTER TABLE "verificacion_identidad" ADD CONSTRAINT "verificacion_identidad_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verificacion_identidad" ADD CONSTRAINT "verificacion_identidad_revisada_por_id_fkey" FOREIGN KEY ("revisada_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Solo la pendiente guarda la clave de la foto: al resolverla, la foto se borra del bucket.
ALTER TABLE "verificacion_identidad" ADD CONSTRAINT "verificacion_identidad_clave_solo_pendiente" CHECK (("estado" = 'pendiente') = ("clave_documento" IS NOT NULL));

-- Una resuelta tiene fecha de revisión y una pendiente no tiene ni fecha ni admin.
ALTER TABLE "verificacion_identidad" ADD CONSTRAINT "verificacion_identidad_revisada_si_resuelta" CHECK (("estado" = 'pendiente') = ("revisada_en" IS NULL));
ALTER TABLE "verificacion_identidad" ADD CONSTRAINT "verificacion_identidad_sin_revisor_si_pendiente" CHECK ("estado" <> 'pendiente' OR "revisada_por_id" IS NULL);

-- Solo la rechazada tiene motivo (lo verá el usuario), y no puede estar en blanco.
ALTER TABLE "verificacion_identidad" ADD CONSTRAINT "verificacion_identidad_motivo_solo_rechazada" CHECK (("estado" = 'rechazada') = ("motivo_rechazo" IS NOT NULL));
ALTER TABLE "verificacion_identidad" ADD CONSTRAINT "verificacion_identidad_motivo_no_vacio" CHECK ("motivo_rechazo" IS NULL OR btrim("motivo_rechazo") <> '');
