import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestAdmin, createTestUser } from '../helpers/users.js';

// Tabla verificacion_identidad (US-01.5, #49; Tarea #764): las reglas que solo están en la BD
// (CHECK), probadas con SQL directo para que no dependan de lo que valida la API. La revisión
// (US-11.06) va en la misma migración, así que también se prueban sus columnas.
// Tarea #764: tests de la migración. Generado con asistencia de IA – revisado por Alex, 14/12/2026

const KEY = 'verificaciones/demo/documento-ejemplo.jpg';

beforeEach(async () => {
  await resetDb();
});

async function users() {
  const user = await createTestUser();
  const admin = await createTestAdmin();
  return { userId: user.id, adminId: admin.id };
}

// Inserta una fila con SQL directo; los null se pasan como tales.
function insert(row: {
  userId: string;
  status: 'pendiente' | 'aprobada' | 'rechazada';
  key?: string | null;
  reviewerId?: string | null;
  reviewedAt?: Date | null;
  reason?: string | null;
}) {
  return prisma.$executeRaw`
    INSERT INTO verificacion_identidad
      (id, usuario_id, clave_documento, estado, revisada_por_id, revisada_en, motivo_rechazo)
    VALUES (gen_random_uuid(), ${row.userId}::uuid, ${row.key ?? null},
      ${row.status}::estado_verificacion, ${row.reviewerId ?? null}::uuid,
      ${row.reviewedAt ?? null}::timestamp(3), ${row.reason ?? null})`;
}

describe('verificacion_identidad', () => {
  it('guarda una pendiente con su clave, sin revisión y con la fecha de ahora', async () => {
    const { userId } = await users();

    await insert({ userId, status: 'pendiente', key: KEY });

    const [row] = await prisma.$queryRaw<
      { estado: string; clave_documento: string; creada_en: Date }[]
    >`SELECT estado::text, clave_documento, creada_en FROM verificacion_identidad`;
    expect(row?.estado).toBe('pendiente');
    expect(row?.clave_documento).toBe(KEY);
    expect(Date.now() - row!.creada_en.getTime()).toBeLessThan(60_000);
  });

  it('guarda una aprobada y una rechazada revisadas, sin clave', async () => {
    const { userId, adminId } = await users();
    const reviewed = { reviewerId: adminId, reviewedAt: new Date() };

    await insert({ userId, status: 'aprobada', ...reviewed });
    await insert({
      userId,
      status: 'rechazada',
      reason: 'La foto está borrosa.',
      ...reviewed,
    });

    const [{ count }] = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT count(*) FROM verificacion_identidad`;
    expect(count).toBe(2n);
  });

  it('rechaza una pendiente sin clave', async () => {
    const { userId } = await users();

    await expect(insert({ userId, status: 'pendiente' })).rejects.toThrow(
      'verificacion_identidad_clave_solo_pendiente',
    );
  });

  it('rechaza una resuelta que conserva la clave del documento', async () => {
    const { userId, adminId } = await users();

    await expect(
      insert({
        userId,
        status: 'aprobada',
        key: KEY,
        reviewerId: adminId,
        reviewedAt: new Date(),
      }),
    ).rejects.toThrow('verificacion_identidad_clave_solo_pendiente');
  });

  it('rechaza una pendiente con fecha o admin de revisión, y una resuelta sin fecha', async () => {
    const { userId, adminId } = await users();

    await expect(
      insert({ userId, status: 'pendiente', key: KEY, reviewedAt: new Date() }),
    ).rejects.toThrow('verificacion_identidad_revisada_si_resuelta');
    await expect(
      insert({ userId, status: 'pendiente', key: KEY, reviewerId: adminId }),
    ).rejects.toThrow('verificacion_identidad_sin_revisor_si_pendiente');
    await expect(
      insert({ userId, status: 'aprobada', reviewerId: adminId }),
    ).rejects.toThrow('verificacion_identidad_revisada_si_resuelta');
  });

  it('rechaza una rechazada sin motivo, una aprobada con motivo y un motivo en blanco', async () => {
    const { userId, adminId } = await users();
    const reviewed = { reviewerId: adminId, reviewedAt: new Date() };

    await expect(
      insert({ userId, status: 'rechazada', ...reviewed }),
    ).rejects.toThrow('verificacion_identidad_motivo_solo_rechazada');
    await expect(
      insert({ userId, status: 'aprobada', reason: 'Sí.', ...reviewed }),
    ).rejects.toThrow('verificacion_identidad_motivo_solo_rechazada');
    await expect(
      insert({ userId, status: 'rechazada', reason: '   ', ...reviewed }),
    ).rejects.toThrow('verificacion_identidad_motivo_no_vacio');
  });

  it('no deja borrar al usuario que la ha pedido ni al admin que la ha revisado', async () => {
    const { userId, adminId } = await users();
    await insert({
      userId,
      status: 'aprobada',
      reviewerId: adminId,
      reviewedAt: new Date(),
    });

    await expect(
      prisma.$executeRaw`DELETE FROM usuario WHERE id = ${userId}::uuid`,
    ).rejects.toThrow('verificacion_identidad_usuario_id_fkey');
    await expect(
      prisma.$executeRaw`DELETE FROM usuario WHERE id = ${adminId}::uuid`,
    ).rejects.toThrow('verificacion_identidad_revisada_por_id_fkey');
  });

  it('tiene los tres tipos de aviso nuevos en tipo_notificacion', async () => {
    const rows = await prisma.$queryRaw<{ value: string }[]>`
      SELECT unnest(enum_range(NULL::tipo_notificacion))::text AS value`;

    expect(rows.map(({ value }) => value)).toEqual(
      expect.arrayContaining([
        'verificacion_pedida',
        'verificacion_aprobada',
        'verificacion_rechazada',
      ]),
    );
  });
});
