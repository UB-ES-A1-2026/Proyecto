-- Bug #741 (US-01.1): el nombre de usuario es único sin distinguir mayúsculas («Ana» y «ana»
-- eran dos cuentas). Se guarda tal como lo escribe la persona; lo único es lower(nombre_usuario).
-- Generado con asistencia de IA (Claude) – revisado por Alex, 14/12/2026
--
-- Prisma no sabe representar un índice sobre una expresión, así que no sale en schema.prisma
-- (lo explica un comentario junto a `username`), pero tampoco lo borra: `prisma migrate diff`
-- contra la BD con este índice sale vacío. Se queda además el `@unique` del nombre tal cual.
-- Si la BD ya tuviera dos nombres que solo cambian en mayúsculas, esta migración fallaría: los
-- datos de demo (prisma/demoSeed.ts) están todos en minúsculas y no chocan.

-- CreateIndex
CREATE UNIQUE INDEX "usuario_nombre_usuario_lower_key" ON "usuario"(lower("nombre_usuario"));
