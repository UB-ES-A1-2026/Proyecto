import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import {
  MAX_PHOTO_BYTES,
  resizePhoto,
  uploadItemPhoto,
  uploadProfilePhoto,
  uploadStatePhoto,
} from '../src/services/photoService';

// Subida de fotos (#106): orden de las tres peticiones y errores. El redimensionado con <canvas>
// no se puede probar en jsdom, así que aquí se sustituye por una función que devuelve la foto.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 31/10/2026

const file = new File(['foto'], 'foto.jpg', { type: 'image/jpeg' });
const resized = new Blob([new Uint8Array(1234)], { type: 'image/webp' });
const resize = () => Promise.resolve(resized);

describe('uploadItemPhoto', () => {
  it('pide la URL, sube la foto al bucket y la confirma en la API', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json(
          { key: 'objetos/obj-1/abc.webp', uploadUrl: 'https://bucket.test/subir', expiresIn: 300 },
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(
        Response.json(
          { id: 'f1', key: 'objetos/obj-1/abc.webp', order: 1, url: 'https://bucket.test/ver' },
          { status: 201 },
        ),
      );

    const photo = await uploadItemPhoto('obj-1', file, 'tok', resize);

    expect(photo).toEqual({
      id: 'f1',
      key: 'objetos/obj-1/abc.webp',
      order: 1,
      url: 'https://bucket.test/ver',
    });
    const [request, put, confirm] = fetchMock.mock.calls;
    expect(request[0]).toBe('http://localhost:3000/api/objetos/obj-1/fotos/subida');
    expect(request[1]?.body).toBe('{"contentType":"image/webp","size":1234}');
    expect(put[0]).toBe('https://bucket.test/subir');
    expect(put[1]).toMatchObject({
      method: 'PUT',
      headers: { 'Content-Type': 'image/webp' },
      body: resized,
    });
    expect(put[1]?.headers).not.toHaveProperty('Authorization');
    expect(confirm[0]).toBe('http://localhost:3000/api/objetos/obj-1/fotos');
    expect(confirm[1]?.body).toBe('{"key":"objetos/obj-1/abc.webp"}');
  });

  it('no llama a la API si la foto sigue ocupando más de 5 MB', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const huge = new Blob([new Uint8Array(MAX_PHOTO_BYTES + 1)], { type: 'image/jpeg' });

    await expect(
      uploadItemPhoto('obj-1', file, 'tok', () => Promise.resolve(huge)),
    ).rejects.toMatchObject({ status: 400, field: 'photos' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('avisa si falla la subida al bucket y no confirma nada', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json({ key: 'k', uploadUrl: 'https://bucket.test/subir', expiresIn: 300 }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 403 }));

    const error = await uploadItemPhoto('obj-1', file, 'tok', resize).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: 'No se ha podido subir la foto. Inténtalo de nuevo.',
      field: 'photos',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('devuelve el error de la API tal cual (por ejemplo, el máximo de 5 fotos)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({ error: 'Este objeto ya tiene 5 fotos, que es el máximo.' }, { status: 409 }),
    );

    await expect(uploadItemPhoto('obj-1', file, 'tok', resize)).rejects.toMatchObject({
      status: 409,
      message: 'Este objeto ya tiene 5 fotos, que es el máximo.',
    });
  });
});

describe('uploadProfilePhoto (US-01.4, #300)', () => {
  it('hace el mismo recorrido en tres pasos contra los endpoints del perfil', async () => {
    const profile = { id: 'u1', username: 'ana', photo: 'https://bucket.test/ana.webp' };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json(
          { key: 'perfiles/u1/abc.webp', uploadUrl: 'https://bucket.test/subir', expiresIn: 300 },
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(Response.json(profile));

    await expect(uploadProfilePhoto(file, 'tok', resize)).resolves.toEqual(profile);

    const [request, put, confirm] = fetchMock.mock.calls;
    expect(request[0]).toBe('http://localhost:3000/api/usuarios/me/foto/subida');
    expect(request[1]?.body).toBe('{"contentType":"image/webp","size":1234}');
    expect(put[0]).toBe('https://bucket.test/subir');
    expect(confirm[0]).toBe('http://localhost:3000/api/usuarios/me/foto');
    expect(confirm[1]?.body).toBe('{"key":"perfiles/u1/abc.webp"}');
    expect(new Headers(confirm[1]?.headers).get('Authorization')).toBe('Bearer tok');
  });

  it('los errores de la foto llevan el campo «photo»', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const huge = new Blob([new Uint8Array(MAX_PHOTO_BYTES + 1)], { type: 'image/jpeg' });

    await expect(
      uploadProfilePhoto(file, 'tok', () => Promise.resolve(huge)),
    ).rejects.toMatchObject({ status: 400, field: 'photo' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('resizePhoto', () => {
  it('rechaza los tipos que no son JPG, PNG o WebP antes de procesarlos', async () => {
    const svg = new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' });

    await expect(resizePhoto(svg)).rejects.toMatchObject({
      status: 400,
      message: 'Solo se pueden subir fotos JPG, PNG o WebP.',
    });
  });
});

describe('uploadStatePhoto (US-09.02, #464)', () => {
  it('hace el mismo recorrido en tres pasos contra las fotos de la entrega de la reserva', async () => {
    const saved = {
      id: 'p1',
      order: 1,
      url: 'https://bucket.test/ver',
      createdAt: '2026-12-08T09:15:00.000Z',
    };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json(
          {
            key: 'reservas/r1/entrega/abc.webp',
            uploadUrl: 'https://bucket.test/subir',
            expiresIn: 300,
          },
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(Response.json(saved, { status: 201 }));

    await expect(uploadStatePhoto('r1', file, 'tok', 'entrega', resize)).resolves.toEqual(saved);

    const [request, put, confirm] = fetchMock.mock.calls;
    expect(request[0]).toBe('http://localhost:3000/api/entregas/r1/fotos/entrega/subida');
    expect(request[1]?.body).toBe('{"contentType":"image/webp","size":1234}');
    expect(put[0]).toBe('https://bucket.test/subir');
    expect(confirm[0]).toBe('http://localhost:3000/api/entregas/r1/fotos/entrega');
    expect(confirm[1]?.body).toBe('{"key":"reservas/r1/entrega/abc.webp"}');
  });
});

describe('uploadStatePhoto en la devolución (US-09.03, #498)', () => {
  it('sube la foto a la fase «devolucion»', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json({ key: 'k', uploadUrl: 'https://bucket.test/subir', expiresIn: 300 }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(Response.json({ id: 'p1' }));

    await uploadStatePhoto('r1', file, 'tok', 'devolucion', resize);

    const [request, , confirm] = fetchMock.mock.calls;
    expect(request[0]).toBe('http://localhost:3000/api/entregas/r1/fotos/devolucion/subida');
    expect(confirm[0]).toBe('http://localhost:3000/api/entregas/r1/fotos/devolucion');
  });
});
