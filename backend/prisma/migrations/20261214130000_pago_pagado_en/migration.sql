-- Fecha del cobro del pago (bug #743, US-07.02 «Mis pagos»). Hasta ahora «Mis pagos» enseñaba
-- pago.creado_en, que es cuándo se solicitó (se bloquea el importe); el cobro es al aceptar, hasta
-- 48 h después. Desde ahora, aceptar la guarda al capturar el pago. NULL = todavía no se ha cobrado
-- (bloqueado) o se liberó sin cobrar.
-- Generado con asistencia de IA – revisado por Alex, 14/12/2026
ALTER TABLE "pago" ADD COLUMN "pagado_en" TIMESTAMP(3);

-- Relleno de los ya cobrados (pagado o reembolsado; un reembolso solo se hace de lo cobrado). No se
-- guardó cuándo se capturaron, así que se usa lo más cercano que hay en la BD:
-- 1. El aviso «solicitud aceptada» al arrendatario (notificacion, US-06.03): se crea justo después
--    de aceptar y cobrar, en la misma petición, así que su fecha es la del cobro con segundos de
--    diferencia.
-- 2. Si no hay aviso (alquileres aceptados antes de la campana o aviso ya borrado con su usuario),
--    pago.creado_en: la fecha que se enseñaba hasta ahora. Es la única que se conoce y como mucho
--    se adelanta 48 h al cobro real.
-- Nunca antes de creado_en: no se cobra antes de bloquear (el seed de demo crea avisos con fechas
-- inventadas que pueden ser anteriores).
UPDATE "pago" AS p
SET "pagado_en" = GREATEST(
  p."creado_en",
  COALESCE(
    (
      SELECT MIN(n."creada_en")
      FROM "notificacion" AS n
      WHERE n."reserva_id" = p."reserva_id"
        AND n."tipo" = 'solicitud_aceptada'
    ),
    p."creado_en"
  )
)
WHERE p."estado" IN ('pagado', 'reembolsado');
