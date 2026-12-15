// Servicio de la verificación de identidad (US-01.5, #49): el mismo recorrido en tres pasos que la
// foto de perfil, contra los endpoints de la verificación. El redimensionado con <canvas> no se puede
// probar en jsdom: se sustituye por una función que devuelve la foto.
// Tarea #765: tests. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_PHOTO_BYTES } from '../src/services/photoService';
import { requestIdentityVerification } from '../src/services/verificationService';

const file = new File(['foto'], 'dni.jpg', { type: 'image/jpeg' });
const resized = new Blob([new Uint8Array(2048)], { type: 'image/webp' });
const resize = () => Promise.resolve(resized);

afterEach(() => vi.restoreAllMocks());

describe('requestIdentityVerification (US-01.5, #49)', () => {
  it('pide la URL, sube la foto al bucket con su tipo y confirma la clave', async () => {
    const profile = { id: 'u1', verification: { status: 'pending' } };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json(
          {
            key: 'verificaciones/u1/0b4f6c1e-8a59-4c1d-9b0e-2f3a4b5c6d7e.webp',
            uploadUrl: 'https://bucket.test/subir-dni',
            expiresIn: 300,
          },
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(Response.json(profile, { status: 201 }));

    await expect(requestIdentityVerification(file, 'tok', resize)).resolves.toEqual(profile);

    const [request, put, confirm] = fetchMock.mock.calls;
    expect(request[0]).toBe('http://localhost:3000/api/usuarios/me/verificacion/subida');
    expect(request[1]?.method).toBe('POST');
    expect(request[1]?.body).toBe('{"contentType":"image/webp","size":2048}');
    expect(new Headers(request[1]?.headers).get('Authorization')).toBe('Bearer tok');
    expect(put[0]).toBe('https://bucket.test/subir-dni');
    expect(put[1]?.method).toBe('PUT');
    expect(new Headers(put[1]?.headers).get('Content-Type')).toBe('image/webp');
    expect(put[1]?.body).toBe(resized);
    expect(confirm[0]).toBe('http://localhost:3000/api/usuarios/me/verificacion');
    expect(confirm[1]?.body).toBe(
      '{"key":"verificaciones/u1/0b4f6c1e-8a59-4c1d-9b0e-2f3a4b5c6d7e.webp"}',
    );
  });

  it('si sigue ocupando más de 5 MB no llama a la API (campo «document»)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const huge = new Blob([new Uint8Array(MAX_PHOTO_BYTES + 1)], { type: 'image/jpeg' });

    await expect(
      requestIdentityVerification(file, 'tok', () => Promise.resolve(huge)),
    ).rejects.toMatchObject({
      status: 400,
      field: 'document',
      message: 'La foto no puede ocupar más de 5 MB.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('si falla el PUT al bucket, avisa y no confirma nada', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json(
          {
            key: 'verificaciones/u1/x.webp',
            uploadUrl: 'https://bucket.test/subir',
            expiresIn: 300,
          },
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 403 }));

    await expect(requestIdentityVerification(file, 'tok', resize)).rejects.toMatchObject({
      message: 'No se ha podido subir la foto. Inténtalo de nuevo.',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('devuelve el 409 de la API tal cual', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json(
        { error: 'Ya has pedido la verificación: la estamos revisando.' },
        { status: 409 },
      ),
    );

    await expect(requestIdentityVerification(file, 'tok', resize)).rejects.toMatchObject({
      status: 409,
      message: 'Ya has pedido la verificación: la estamos revisando.',
    });
  });
});
