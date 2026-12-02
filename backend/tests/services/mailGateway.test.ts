// Elección de la pasarela de correo y sus dos implementaciones (US-06.04, #472).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { send, ResendMock } = vi.hoisted(() => {
  const send = vi.fn();
  const ResendMock = vi.fn(function (this: { emails: { send: typeof send } }) {
    this.emails = { send };
  });
  return { send, ResendMock };
});

vi.mock('resend', () => ({ Resend: ResendMock }));

import {
  createMailGateway,
  isReservedAddress,
} from '../../src/services/mailGateway.js';
import { logMailGateway } from '../../src/services/logMailGateway.js';
import type { OutgoingEmail } from '../../src/services/mailGatewayTypes.js';

const FROM = 'Rentit <onboarding@resend.dev>';
const email: OutgoingEmail = {
  kind: 'accepted',
  recipientUsername: 'bruno',
  to: 'bruno@correo.es',
  subject: 'Han aceptado tu solicitud de Taladro',
  html: '<p>hola</p>',
  text: 'hola',
};

beforeEach(() => {
  send.mockReset();
  ResendMock.mockClear();
  vi.restoreAllMocks();
});

describe('elección de la pasarela de correo', () => {
  it('sin clave usa la de log y no toca Resend', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const gateway = createMailGateway(undefined, FROM);

    expect(gateway).toBe(logMailGateway);
    await gateway.send(email);

    expect(ResendMock).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledTimes(1);
  });

  it('con clave usa Resend con esa clave', async () => {
    send.mockResolvedValue({ data: { id: 'x' }, error: null });
    const gateway = createMailGateway('re_clave_falsa', FROM);

    expect(gateway).not.toBe(logMailGateway);
    await gateway.send(email);

    expect(ResendMock).toHaveBeenCalledWith('re_clave_falsa');
    expect(send).toHaveBeenCalledWith({
      from: FROM,
      to: 'bruno@correo.es',
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
  });
});

describe('dominios reservados', () => {
  it.each([
    'ana@demo.rentit.test',
    'ana@rentit.test',
    'ANA@Demo.Rentit.TEST',
    'ana@algo.example',
    'ana@nada.invalid',
    'ana@localhost',
    'ana@example.com',
    'ana@correo.example.org',
    'ana@demo.rentit.test.',
  ])('%s es reservada', (address) => {
    expect(isReservedAddress(address)).toBe(true);
  });

  it.each([
    'ana@gmail.com',
    'ana@correo.es',
    'ana@testing.com',
    'ana@myexample.com',
    'ana@ub.edu',
  ])('%s no es reservada', (address) => {
    expect(isReservedAddress(address)).toBe(false);
  });

  it('con clave, a un dominio reservado no envía y lo deja en el log sin la dirección', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const gateway = createMailGateway('re_clave_falsa', FROM);

    await gateway.send({ ...email, to: 'bruno@demo.rentit.test' });

    expect(send).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledTimes(1);
    const line = String(info.mock.calls[0]?.[0]);
    expect(line).toContain('dominio reservado');
    expect(line).toContain('bruno');
    expect(line).not.toContain('demo.rentit.test');
  });
});

describe('pasarela de log', () => {
  it('escribe una sola línea con el tipo y el usuario, sin dirección ni clave', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});

    await logMailGateway.send(email);

    expect(info).toHaveBeenCalledTimes(1);
    const line = String(info.mock.calls[0]?.[0]);
    expect(line).toContain('accepted');
    expect(line).toContain('bruno');
    expect(line).not.toContain('bruno@correo.es');
    expect(line).not.toContain('\n');
  });
});

describe('pasarela de Resend', () => {
  it('un error devuelto por Resend es un fallo', async () => {
    send.mockResolvedValue({
      data: null,
      error: { message: 'dominio sin verificar', name: 'validation_error' },
    });

    await expect(
      createMailGateway('re_clave_falsa', FROM).send(email),
    ).rejects.toThrow(/dominio sin verificar/);
  });

  it('un fallo de red también se propaga', async () => {
    send.mockRejectedValue(new Error('sin red'));

    await expect(
      createMailGateway('re_clave_falsa', FROM).send(email),
    ).rejects.toThrow('sin red');
  });
});
