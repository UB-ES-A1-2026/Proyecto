-- Tipos de incidencia que abre el arrendatario con el alquiler en curso (US-09.04, #449, tarea #642):
-- «Ha llegado dañado» y «No ha llegado». Los tres del propietario (US-09.01) no cambian.
ALTER TYPE "tipo_incidencia" ADD VALUE 'llegado_daniado';
ALTER TYPE "tipo_incidencia" ADD VALUE 'no_llegado';
