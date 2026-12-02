// Los tres correos de US-06.04 (#472): textos del wireframe, enlaces por rol y escapado.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import { describe, expect, it } from 'vitest';
import {
  buildReservationEmail,
  escapeHtml,
  formatDateRange,
  requestLink,
  type ReservationEmailData,
} from '../../src/services/reservationEmails.js';

const APP_URL = 'https://rentit.example';
const data: ReservationEmailData = {
  id: '3f1c2a9e-0000-4000-8000-000000000001',
  startDate: new Date('2026-12-08'),
  endDate: new Date('2026-12-10'),
  itemTitle: 'Taladro percutor Bosch',
  renter: { username: 'bruno', email: 'bruno@rentit.test' },
  owner: { username: 'ana', email: 'ana@rentit.test' },
};

describe('correo «solicitud aceptada» (al arrendatario)', () => {
  const email = buildReservationEmail('accepted', data, APP_URL);

  it('va al arrendatario con el asunto de la campana', () => {
    expect(email.to).toBe('bruno@rentit.test');
    expect(email.subject).toBe(
      'Han aceptado tu solicitud de Taladro percutor Bosch',
    );
  });

  it('lleva saludo, objeto, fechas, botón y pie', () => {
    expect(email.text).toBe(
      [
        'Hola, bruno.',
        '',
        'Han aceptado tu solicitud de Taladro percutor Bosch.',
        '',
        'Objeto: Taladro percutor Bosch',
        'Fechas: del 8 al 10 de diciembre de 2026',
        '',
        `Ver solicitud: ${APP_URL}/mis-solicitudes?pestana=enviadas&solicitud=${data.id}`,
        '',
        'Te escribimos porque tienes una solicitud en Rentit.',
      ].join('\n'),
    );
    expect(email.html).toContain('Hola, bruno.');
    expect(email.html).toContain('Objeto: Taladro percutor Bosch');
    expect(email.html).toContain('Fechas: del 8 al 10 de diciembre de 2026');
    expect(email.html).toContain('>Ver solicitud</a>');
    expect(email.html).toContain(
      'Te escribimos porque tienes una solicitud en Rentit.',
    );
  });

  it('el enlace va a «Enviadas»', () => {
    expect(email.html).toContain(
      `href="${APP_URL}/mis-solicitudes?pestana=enviadas&amp;solicitud=${data.id}"`,
    );
  });
});

describe('correo «objeto entregado» (al propietario)', () => {
  const email = buildReservationEmail('received', data, APP_URL);

  it('va al propietario con su asunto y saludo', () => {
    expect(email.to).toBe('ana@rentit.test');
    expect(email.subject).toBe('bruno ya tiene tu Taladro percutor Bosch');
    expect(email.text).toContain('Hola, ana.');
    expect(email.text).toContain('bruno ya tiene tu Taladro percutor Bosch.');
  });

  it('el enlace va a «Recibidas»', () => {
    expect(email.text).toContain(
      `${APP_URL}/mis-solicitudes?pestana=recibidas&solicitud=${data.id}`,
    );
    expect(email.html).toContain('pestana=recibidas&amp;solicitud=');
  });
});

describe('correo «objeto devuelto» (al propietario)', () => {
  const email = buildReservationEmail('returned', data, APP_URL);

  it('va al propietario con su asunto', () => {
    expect(email.to).toBe('ana@rentit.test');
    expect(email.subject).toBe('bruno ha devuelto tu Taladro percutor Bosch');
    expect(email.text).toContain('Hola, ana.');
  });

  it('el enlace va a «Recibidas»', () => {
    expect(email.text).toContain('pestana=recibidas');
    expect(email.text).not.toContain('pestana=enviadas');
  });
});

describe('seguridad del contenido', () => {
  const hostile: ReservationEmailData = {
    ...data,
    itemTitle: '<script>alert(1)</script> & "Cía"',
    renter: { username: '<b>bruno</b>&', email: 'bruno@rentit.test' },
    owner: { username: "an'a<i>", email: 'ana@rentit.test' },
  };

  it.each(['accepted', 'received', 'returned'] as const)(
    'escapa títulos y nombres en el HTML de «%s»',
    (kind) => {
      const { html } = buildReservationEmail(kind, hostile, APP_URL);

      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<b>');
      expect(html).not.toContain('<i>');
      expect(html).toContain(
        '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Cía&quot;',
      );
    },
  );

  it('el texto plano no se escapa y el asunto tampoco', () => {
    const email = buildReservationEmail('accepted', hostile, APP_URL);

    expect(email.subject).toBe(
      'Han aceptado tu solicitud de <script>alert(1)</script> & "Cía"',
    );
  });

  it('los saltos de línea de un título o un nombre no parten el asunto', () => {
    const multiline: ReservationEmailData = {
      ...data,
      itemTitle: 'Taladro\r\n  Bosch\n',
      renter: { username: 'bru\nno', email: 'bruno@rentit.test' },
    };

    expect(buildReservationEmail('accepted', multiline, APP_URL).subject).toBe(
      'Han aceptado tu solicitud de Taladro Bosch',
    );
    expect(buildReservationEmail('received', multiline, APP_URL).subject).toBe(
      'bru no ya tiene tu Taladro Bosch',
    );
  });

  it('no incluye direcciones ni datos de entrega o pago', () => {
    const email = buildReservationEmail('accepted', data, APP_URL);
    const content = `${email.html}\n${email.text}`.toLowerCase();

    for (const word of [
      'dirección',
      'calle',
      'tarjeta',
      'importe',
      'fianza',
      '€',
      'código',
      'rider',
    ]) {
      expect(content).not.toContain(word);
    }
  });
});

describe('escapeHtml', () => {
  it('escapa los cinco caracteres peligrosos', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});

describe('formatDateRange', () => {
  it('mismo mes', () => {
    expect(
      formatDateRange(new Date('2026-12-08'), new Date('2026-12-10')),
    ).toBe('del 8 al 10 de diciembre de 2026');
  });

  it('un solo día', () => {
    expect(
      formatDateRange(new Date('2026-12-08'), new Date('2026-12-08')),
    ).toBe('el 8 de diciembre de 2026');
  });

  it('meses distintos del mismo año', () => {
    expect(
      formatDateRange(new Date('2026-11-28'), new Date('2026-12-02')),
    ).toBe('del 28 de noviembre al 2 de diciembre de 2026');
  });

  it('años distintos', () => {
    expect(
      formatDateRange(new Date('2026-12-30'), new Date('2027-01-02')),
    ).toBe('del 30 de diciembre de 2026 al 2 de enero de 2027');
  });

  it('no se corre un día aunque la zona horaria esté al oeste de UTC', () => {
    const previous = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      expect(
        formatDateRange(new Date('2026-12-01'), new Date('2026-12-03')),
      ).toBe('del 1 al 3 de diciembre de 2026');
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });
});

describe('requestLink', () => {
  it('codifica el id', () => {
    expect(requestLink(APP_URL, 'a b', 'enviadas')).toBe(
      `${APP_URL}/mis-solicitudes?pestana=enviadas&solicitud=a%20b`,
    );
  });
});
