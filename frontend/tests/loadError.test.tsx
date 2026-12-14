// Bug #748: las vistas que no cargan enseñan un encabezado, «Reintentar» y, si hace falta, un enlace
// de vuelta adecuado al rol. Generado con asistencia de IA – revisado por Max, 14/12/2026.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InitialEntry } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './renderRoute';
import { sseResponse } from './trackingFixtures';

const USER = {
  token: 'token-de-ana',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

const RIDER = {
  ...USER,
  user: { ...USER.user, id: 'r1', username: 'dani', isRider: true, riderStatus: 'approved' },
};

// Mañana, para que «Confirmar y pagar» acepte las fechas.
function tomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// La petición de la vista falla con un 500 la primera vez; las siguientes se quedan cargando.
// El resto de peticiones (campana, favoritos, tiempo real…) no importan aquí.
function failOnce(path: RegExp) {
  let calls = 0;
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/eventos/stream')) return sseResponse().response;
    if (path.test(`${url.pathname}${url.search}`)) {
      calls += 1;
      if (calls === 1) return Response.json({ error: 'Error interno' }, { status: 500 });
      return new Promise<Response>(() => undefined);
    }
    return Response.json({ error: 'No encontrado.' }, { status: 404 });
  });
  return { fetchMock, calls: () => calls };
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

type Case = {
  name: string;
  entry: InitialEntry;
  path: RegExp;
  session?: typeof USER;
  heading: string;
  message: string;
  back?: { name: string; href: string };
};

const day = tomorrow();

const CASES: Case[] = [
  {
    name: 'la ficha de un objeto',
    entry: '/objetos/i1',
    path: /\/api\/objetos\/i1$/,
    heading: 'Ficha del objeto',
    message: 'No hemos podido cargar el objeto. Inténtalo de nuevo más tarde.',
    back: { name: 'Volver al inicio', href: '/' },
  },
  {
    name: 'un perfil público',
    entry: '/usuarios/u9',
    path: /\/api\/usuarios\/u9$/,
    heading: 'Perfil',
    // Como hasta ahora, el motivo que da la API.
    message: 'Error interno',
    back: { name: 'Volver al inicio', href: '/' },
  },
  {
    name: 'la búsqueda',
    entry: '/buscar?q=taladro',
    path: /\/api\/objetos\?/,
    heading: 'Resultados para «taladro»',
    message: 'No hemos podido cargar los resultados. Inténtalo de nuevo más tarde.',
  },
  {
    name: '«Mis objetos»',
    entry: '/mis-objetos',
    path: /\/api\/usuarios\/me\/objetos$/,
    session: USER,
    heading: 'Mis objetos',
    message: 'Error interno',
  },
  {
    name: '«Mis solicitudes»',
    entry: '/mis-solicitudes',
    path: /\/api\/usuarios\/me\/reservas$/,
    session: USER,
    heading: 'Mis solicitudes',
    message: 'No hemos podido cargar tus solicitudes. Inténtalo de nuevo más tarde.',
  },
  {
    name: '«Confirmar y pagar»',
    entry: {
      pathname: '/objetos/i1/solicitar',
      search: `?inicio=${day}&fin=${day}`,
      state: { delivery: { mode: 'home' } },
    },
    path: /\/api\/objetos\/i1$/,
    session: USER,
    heading: 'Confirmar y pagar',
    message: 'No hemos podido cargar el objeto. Inténtalo de nuevo más tarde.',
    back: { name: 'Volver al objeto', href: `/objetos/i1?inicio=${day}&fin=${day}` },
  },
  {
    name: 'el seguimiento, como arrendatario',
    entry: '/entregas/res1',
    path: /\/api\/.*res1/,
    session: USER,
    heading: 'Entrega',
    message: 'No hemos podido cargar la entrega. Inténtalo de nuevo más tarde.',
    back: { name: 'Volver a Mis solicitudes', href: '/mis-solicitudes' },
  },
  {
    name: 'el seguimiento, como rider',
    entry: '/entregas/res1',
    path: /\/api\/.*res1/,
    session: RIDER,
    heading: 'Entrega',
    message: 'No hemos podido cargar la entrega. Inténtalo de nuevo más tarde.',
    back: { name: 'Volver a Mis trabajos', href: '/trabajos/mios' },
  },
];

describe('vistas de error con encabezado y «Reintentar» (bug #748)', () => {
  it.each(CASES)('$name', async ({ entry, path, session, heading, message, back }) => {
    if (session) localStorage.setItem('rentit.session', JSON.stringify(session));
    const { calls } = failOnce(path);
    const user = userEvent.setup();

    renderRoute(entry);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    if (back) {
      expect(screen.getByRole('link', { name: back.name })).toHaveAttribute('href', back.href);
    }

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    // Vuelve a pedirlo y, mientras carga, el error desaparece.
    await waitFor(() => expect(calls()).toBe(2));
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });

  it('el seguimiento que no existe no ofrece «Reintentar», pero sí volver', async () => {
    localStorage.setItem('rentit.session', JSON.stringify(RIDER));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      String(input).endsWith('/eventos/stream')
        ? sseResponse().response
        : Response.json({ error: 'No encontrado.' }, { status: 404 }),
    );

    renderRoute('/entregas/res1');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Entrega' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Mis trabajos' })).toHaveAttribute(
      'href',
      '/trabajos/mios',
    );
  });
});
