import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/repositories/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createTestUser } from '../helpers/users.js';

// Bug #741: la BD no deja dos nombres de usuario que solo cambian en mayúsculas (índice único
// sobre lower(nombre_usuario)). Generado con asistencia de IA – revisado por Alex, 14/12/2026

beforeEach(async () => {
  await resetDb();
});

describe('usuario.nombre_usuario', () => {
  it('rejects a username that only differs in case', async () => {
    await createTestUser({ username: 'ana', email: 'ana@rentit.test' });

    const error = await createTestUser({
      username: 'ANA',
      email: 'otra@rentit.test',
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect((error as Prisma.PrismaClientKnownRequestError).code).toBe('P2002');
    expect(await prisma.user.count()).toBe(1);
  });

  it('keeps the case the person chose', async () => {
    const user = await createTestUser({
      username: 'Ana.Garcia',
      email: 'ana@rentit.test',
    });

    expect(user.username).toBe('Ana.Garcia');
  });
});
