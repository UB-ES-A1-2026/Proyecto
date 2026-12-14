-- Tarea #770: devolución con rider (US-05.10, #733; la parte del rider es US-10.05, #734).
-- Generado con asistencia de IA – revisado por Alex, 14/12/2026
--
-- Generado por Prisma; los CHECK del final están añadidos a mano porque Prisma no los declara en el
-- esquema. Tabla aparte, 0..1 por reserva, en lugar de una segunda fila de `entrega` (ADR 0009).
-- Reutiliza el enum `estado_entrega`: «pendiente» es «Buscando rider».

-- CreateTable
CREATE TABLE "devolucion_rider" (
    "id" UUID NOT NULL,
    "reserva_id" UUID NOT NULL,
    "direccion_recogida" VARCHAR(200) NOT NULL,
    "barrio_recogida" VARCHAR(100) NOT NULL,
    "tarifa" DECIMAL(10,2) NOT NULL,
    "estado" "estado_entrega" NOT NULL DEFAULT 'pendiente',
    "rider_id" UUID,
    "codigo" CHAR(6) NOT NULL,
    "intentos_codigo" SMALLINT NOT NULL DEFAULT 0,
    "solicitada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "asignada_en" TIMESTAMP(3),
    "recogida_en" TIMESTAMP(3),
    "en_camino_en" TIMESTAMP(3),
    "entregada_en" TIMESTAMP(3),
    "referencia_cobro" VARCHAR(255),

    CONSTRAINT "devolucion_rider_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "devolucion_rider_reserva_id_key" ON "devolucion_rider"("reserva_id");

-- CreateIndex
CREATE UNIQUE INDEX "devolucion_rider_referencia_cobro_key" ON "devolucion_rider"("referencia_cobro");

-- CreateIndex
CREATE INDEX "devolucion_rider_rider_id_idx" ON "devolucion_rider"("rider_id");

-- AddForeignKey
ALTER TABLE "devolucion_rider" ADD CONSTRAINT "devolucion_rider_reserva_id_fkey" FOREIGN KEY ("reserva_id") REFERENCES "reserva"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devolucion_rider" ADD CONSTRAINT "devolucion_rider_rider_id_fkey" FOREIGN KEY ("rider_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- CHECK añadidos a mano (los de la ida, en 20261111164851 y 20261118101211).
ALTER TABLE "devolucion_rider" ADD CONSTRAINT "devolucion_rider_tarifa_positiva" CHECK ("tarifa" > 0);
ALTER TABLE "devolucion_rider" ADD CONSTRAINT "devolucion_rider_codigo_seis_cifras" CHECK ("codigo" ~ '^[0-9]{6}$');
ALTER TABLE "devolucion_rider" ADD CONSTRAINT "devolucion_rider_intentos_validos" CHECK ("intentos_codigo" BETWEEN 0 AND 5);
-- Sin rider justo mientras busca rider; al aceptarla se guardan el rider y la hora a la vez.
ALTER TABLE "devolucion_rider" ADD CONSTRAINT "devolucion_rider_rider_si_no_pendiente" CHECK (("rider_id" IS NULL) = ("estado" = 'pendiente'));
ALTER TABLE "devolucion_rider" ADD CONSTRAINT "devolucion_rider_asignada_con_hora" CHECK (("rider_id" IS NULL) = ("asignada_en" IS NULL));
ALTER TABLE "devolucion_rider" ADD CONSTRAINT "devolucion_rider_entregada_con_hora" CHECK (("estado" = 'entregada') = ("entregada_en" IS NOT NULL));
