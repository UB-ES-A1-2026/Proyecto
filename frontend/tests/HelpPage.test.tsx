// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 31/10/2026
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderRoute } from './renderRoute';

const SECTIONS = [
  { id: 'crear-cuenta', title: 'Crear una cuenta' },
  { id: 'hazte-rider', title: 'Hacerte rider' },
  { id: 'trabajos', title: 'Aceptar trabajos de entrega' },
  { id: 'entregas-hechas', title: 'Ver las entregas que ya has hecho' },
  { id: 'ganancias', title: 'Ver cuánto has ganado' },
  { id: 'iniciar-sesion', title: 'Iniciar sesión' },
  { id: 'ver-perfil', title: 'Ver y editar tu perfil' },
  { id: 'verificar-identidad', title: 'Verificar tu identidad' },
  { id: 'cerrar-sesion', title: 'Cerrar sesión' },
  { id: 'buscar', title: 'Buscar un objeto' },
  { id: 'filtrar', title: 'Filtrar los resultados' },
  { id: 'distancia', title: 'Buscar cerca de un barrio' },
  { id: 'mapa', title: 'Ver los resultados en un mapa' },
  { id: 'ver-objeto', title: 'Ver la ficha de un objeto' },
  { id: 'favoritos', title: 'Guardar un objeto en favoritos' },
  { id: 'mis-favoritos', title: 'Ver tus favoritos' },
  { id: 'solicitar', title: 'Solicitar un alquiler' },
  { id: 'hora-entrega', title: 'Elegir la hora de entrega por rider' },
  { id: 'mis-solicitudes', title: 'Consultar tus solicitudes' },
  { id: 'mensajes', title: 'Leer y responder tus mensajes' },
  { id: 'responder-solicitud', title: 'Aceptar o rechazar una solicitud' },
  { id: 'dejar-armario', title: 'Dejar el objeto en el armario' },
  { id: 'recoger-armario-qr', title: 'Recoger el objeto del armario con el código' },
  { id: 'devolver-armario', title: 'Devolver el objeto en el armario' },
  { id: 'devolver-rider', title: 'Devolver el objeto con un rider' },
  { id: 'notificaciones', title: 'Ver tus notificaciones' },
  { id: 'valorar', title: 'Valorar un alquiler' },
  { id: 'valorar-arrendatario', title: 'Valorar a quien te ha alquilado un objeto' },
  { id: 'incidencia-arrendatario', title: 'Abrir una incidencia de un objeto que has alquilado' },
  { id: 'pedir-mas-dias', title: 'Pedir más días de un alquiler' },
  { id: 'cancelar', title: 'Cancelar una reserva' },
  { id: 'mis-pagos', title: 'Ver tus pagos' },
  { id: 'publicar', title: 'Publicar un objeto' },
  { id: 'editar', title: 'Editar un objeto' },
  { id: 'franjas-rider', title: 'Elegir a qué horas entregas por rider' },
  { id: 'pausar', title: 'Pausar o reanudar un objeto' },
  { id: 'retirar', title: 'Retirar un objeto' },
  { id: 'teclado', title: 'Moverte por la web con el teclado' },
];

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

afterEach(() => localStorage.clear());

describe('página de ayuda (#89)', () => {
  // Mejora #758: generado con asistencia de IA – revisado por Max, 14/12/2026
  it('usa «propietario» y «arrendatario», no «dueño» ni «inquilino»', () => {
    renderRoute('/ayuda');

    const text = screen
      .getByRole('heading', { level: 1, name: 'Ayuda' })
      .closest('section')!.textContent!;
    expect(text).not.toMatch(/dueñ[oa]/i);
    expect(text).not.toMatch(/inquilin/i);
    expect(text).toContain('hasta que su propietario los reanude');
  });

  it('el apartado de valorar a quien te ha alquilado se llama «valorar-arrendatario»', () => {
    renderRoute('/ayuda');

    expect(document.getElementById('valorar-inquilino')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Valorar a quien te ha alquilado un objeto' }),
    ).toHaveAttribute('href', '#valorar-arrendatario');
  });

  it('no dice que «Mi perfil» pida iniciar sesión: sin sesión ese enlace no sale', () => {
    renderRoute('/ayuda');

    const login = screen.getByRole('region', { name: 'Iniciar sesión' });
    expect(login).not.toHaveTextContent('«Mi perfil»');
    const profile = screen.getByRole('region', { name: 'Ver y editar tu perfil' });
    expect(profile).not.toHaveTextContent('te pedirá que lo hagas');
    expect(profile).toHaveTextContent(
      '«Mi perfil» solo aparece en el menú cuando has iniciado sesión.',
    );
    // Y es verdad: sin sesión la cabecera no tiene «Mi perfil».
    expect(
      within(screen.getByRole('navigation', { name: 'Principal' })).queryByRole('link', {
        name: 'Mi perfil',
      }),
    ).toBeNull();
  });

  it('se ve sin sesión iniciada', () => {
    renderRoute('/ayuda');

    expect(screen.getByRole('heading', { level: 1, name: 'Ayuda' })).toBeInTheDocument();
  });

  it('tiene una sección por cada flujo entregado, con sus pasos', () => {
    renderRoute('/ayuda');

    for (const section of SECTIONS) {
      const region = screen.getByRole('region', { name: section.title });
      expect(region).toHaveAttribute('id', section.id);
      expect(within(region).getAllByRole('listitem').length).toBeGreaterThan(1);
    }
  });

  it('«Cancelar una reserva» explica la compensación por las molestias con una tabla', () => {
    renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Cancelar una reserva' }));
    const rows = section
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent);
    expect(
      section.getByRole('columnheader', { name: 'Compensación por las molestias' }),
    ).toBeInTheDocument();
    expect(rows).toEqual([
      'Menos de 3100 % del alquiler',
      'De 3 a 735 % del alquiler',
      '8 o másNada',
    ]);
  });

  // Bug #739. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('«Cancelar una reserva» avisa de que con el rider ya con el objeto no se puede', () => {
    renderRoute('/ayuda');

    expect(screen.getByRole('region', { name: 'Cancelar una reserva' })).toHaveTextContent(
      'ni tampoco cuando el rider ya ha recogido el objeto.',
    );
  });

  // Bug #425: la ayuda tiene que cuadrar con lo que deja hacer la app.
  it('«Editar un objeto» dice que se pueden cambiar el barrio, la entrega y la dirección', () => {
    renderRoute('/ayuda');

    const section = screen.getByRole('region', { name: 'Editar un objeto' });
    expect(section).toHaveTextContent(
      'el barrio, las formas de entrega o la dirección, o añade fotos.',
    );
    expect(section).toHaveTextContent('La categoría no se puede cambiar.');
    expect(section).not.toHaveTextContent('no se pueden cambiar');
  });

  // Bug #742: Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('«Publicar un objeto» y «Editar un objeto» explican los límites del precio y la fianza', () => {
    renderRoute('/ayuda');

    for (const name of ['Publicar un objeto', 'Editar un objeto']) {
      const section = screen.getByRole('region', { name });
      expect(section).toHaveTextContent(
        'El precio por día va de 0,50 € a 999.999,99 €. La fianza es 0 (sin fianza) o también de 0,50 € a 999.999,99 €',
      );
    }
  });

  // US-03.08 (#629): la ayuda cuenta las opciones de distancia y el error de la historia.
  it('«Buscar cerca de un barrio» explica las distancias y el error sin barrio', () => {
    renderRoute('/ayuda');

    const section = screen.getByRole('region', { name: 'Buscar cerca de un barrio' });
    expect(section).toHaveTextContent(
      'deja «Solo este barrio» o elige «Hasta 1 km», «Hasta 3 km» o «Hasta 5 km».',
    );
    expect(section).toHaveTextContent('Verás primero los objetos más cercanos');
    expect(section).toHaveTextContent('«Elige un barrio para filtrar por distancia.»');
  });

  it('«Filtrar los resultados» dice que se aplican solos, sin botón «Aplicar filtros»', () => {
    renderRoute('/ayuda');

    for (const name of ['Filtrar los resultados', 'Buscar cerca de un barrio']) {
      const section = screen.getByRole('region', { name });
      expect(section).toHaveTextContent('se actualizan solos');
      expect(section).not.toHaveTextContent('Aplicar filtros');
    }
  });

  it('«Consultar tus solicitudes» nombra todos los estados de «Mis solicitudes»', () => {
    renderRoute('/ayuda');

    const section = screen.getByRole('region', { name: 'Consultar tus solicitudes' });
    for (const status of [
      'Pendiente',
      'Aceptada',
      'Pagada',
      'En curso',
      'Finalizada',
      'Rechazada',
      'Cancelada',
      'Caducada',
    ]) {
      expect(section).toHaveTextContent(`«${status}»`);
    }
  });

  // Mejora #754. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  it('explica que «Mis solicitudes» y los trabajos disponibles se actualizan solos', () => {
    renderRoute('/ayuda');

    expect(screen.getByRole('region', { name: 'Consultar tus solicitudes' })).toHaveTextContent(
      'La lista se actualiza sola',
    );
    expect(screen.getByRole('region', { name: 'Aceptar trabajos de entrega' })).toHaveTextContent(
      'Los trabajos nuevos aparecen solos',
    );
  });

  // US-05.06 (#587): generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026.
  it('«Elegir la hora de entrega por rider» explica las franjas del propietario y el aviso', () => {
    renderRoute('/ayuda');

    const section = screen.getByRole('region', { name: 'Elegir la hora de entrega por rider' });
    expect(section).toHaveTextContent(
      'Solo salen las franjas de dos horas a las que el propietario',
    );
    expect(section).toHaveTextContent('«Lo antes posible» solo sale si el alquiler empieza hoy');
    expect(section).toHaveTextContent('elige otra forma de entrega o cambia las fechas');
    expect(section).toHaveTextContent('«Cambiar la entrega»');
  });

  it('el índice enlaza a cada sección', () => {
    renderRoute('/ayuda');

    const index = within(screen.getByRole('navigation', { name: 'En esta página' }));
    for (const section of SECTIONS) {
      expect(index.getByRole('link', { name: section.title })).toHaveAttribute(
        'href',
        `#${section.id}`,
      );
    }
  });

  // US-09.02 (#464): las fotos del estado son obligatorias antes de entregar.
  it('«Seguir la entrega» explica las fotos de la entrega del propietario', () => {
    renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Seguir la entrega' }));
    expect(
      section.getByText(
        /sube de 1 a 5 fotos de cómo está en «Fotos de la entrega» y pulsa «Confirmar fotos»/,
      ),
    ).toBeInTheDocument();
  });

  // Tarea #765: «Verificar tu identidad» (US-01.5, #49). Generado con asistencia de IA – revisado por
  // Max, 14/12/2026
  it('«Verificar tu identidad» explica el botón, la foto, la pendiente y el rechazo', () => {
    renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Verificar tu identidad' }));
    expect(section.getByRole('link', { name: 'Mi perfil' })).toHaveAttribute('href', '/perfil');
    expect(section.getByText(/«Verificar mi identidad»/)).toBeInTheDocument();
    expect(
      section.getByText(/DNI, NIE o pasaporte \(JPG, PNG o WebP, hasta 5 MB\)/),
    ).toBeInTheDocument();
    expect(section.getByText(/«Verificación pendiente»/)).toBeInTheDocument();
    expect(section.getByText(/Si la rechazan, verás el motivo/)).toBeInTheDocument();
    // Tarea #768: la revisión (US-11.06). Generado con asistencia de IA – revisado por Max, 14/12/2026
    expect(section.getByText(/te avisaremos en la campana/)).toBeInTheDocument();
    expect(section.getByText(/mostrarán «Verificado»/)).toBeInTheDocument();
  });

  // Bug #737: el objeto se entrega desde la fecha de inicio y con la fianza retenida.
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  it('«Seguir la entrega» dice que no se entrega antes del inicio y que se retiene la fianza', () => {
    renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Seguir la entrega' }));
    expect(
      section.getByText(
        /El objeto se entrega a partir del día en que empieza el alquiler, no antes\. En ese momento se retiene la fianza/,
      ),
    ).toBeInTheDocument();
  });

  // «Ver tus pagos» (US-07.02, #657). Generado con asistencia de IA (Claude) – pendiente de revisar
  // por Kai.
  it('«Ver tus pagos» enlaza a «Mis pagos»', () => {
    renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Ver tus pagos' }));
    expect(section.getByRole('link', { name: 'Mis pagos' })).toHaveAttribute('href', '/mis-pagos');
  });

  // Tarea #762 (US-07.03, #594). Generado con asistencia de IA – revisado por Max, 14/12/2026
  it('«Ver tus pagos» explica «Descargar recibo» y que no lleva IVA', () => {
    renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Ver tus pagos' }));
    expect(section.getByText(/Pulsa «Descargar recibo» en un pago/)).toBeInTheDocument();
    expect(section.getByText(/no lleva IVA ni datos fiscales/)).toBeInTheDocument();
  });

  // US-05.03 (#641): el armario del punto de recogida. Generado con asistencia de IA (Claude) –
  // pendiente de revisar por Kai.
  it('«Dejar el objeto en el armario» explica los botones, las 2 horas y la cancelación', () => {
    renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Dejar el objeto en el armario' }));
    expect(
      section.getByText(/Pulsa «Dejar en el armario»: te guardamos una taquilla/),
    ).toBeVisible();
    expect(section.getByText(/pulsa «Ya lo he dejado»/)).toBeVisible();
    expect(section.getByText(/Si pasan las 2 horas sin confirmar/)).toBeVisible();
    expect(section.getByText(/pulsa «Ya lo he recogido»/)).toBeVisible();
  });

  // US-05.07 (#591, tarea #660): recoger del armario con el código. Generado con asistencia de IA –
  // revisado por Max, 14/12/2026
  it('«Recoger el objeto del armario con el código» explica el código, el armario y sus límites', () => {
    renderRoute('/ayuda');

    const section = within(
      screen.getByRole('region', { name: 'Recoger el objeto del armario con el código' }),
    );
    expect(section.getByText(/Pulsa «Mostrar el código»: verás un código QR/)).toBeVisible();
    expect(section.getByText(/pulsa «Abrir taquilla»/)).toBeVisible();
    expect(section.getByText(/el alquiler, a «En curso»/)).toBeVisible();
    expect(section.getByText(/El código vale 30 minutos/)).toBeVisible();
    expect(section.getByText(/al pedir otro, el anterior deja de valer/)).toBeVisible();
    expect(section.getByText(/Si sales de la página, tendrás que pedir otro/)).toBeVisible();
    expect(section.getByText(/se bloquea durante 10 minutos/)).toBeVisible();
    expect(section.getByText(/recuperar el objeto que se ha devuelto en el armario/)).toBeVisible();

    const leave = within(screen.getByRole('region', { name: 'Dejar el objeto en el armario' }));
    expect(leave.getByText(/para que lo recoja con su código/)).toBeVisible();
  });

  // US-05.08 (#647): devolver en el armario. Generado con asistencia de IA (Claude) – pendiente de
  // revisar por Kai.
  it('«Devolver el objeto en el armario» explica los dos lados y que sustituye a «He devuelto»', () => {
    renderRoute('/ayuda');

    const section = within(
      screen.getByRole('region', { name: 'Devolver el objeto en el armario' }),
    );
    expect(
      section.getByText(/Pulsa «Devolver en el armario»: te guardamos una taquilla/),
    ).toBeVisible();
    expect(section.getByText(/«Devuelto en el armario · esperando a …»/)).toBeVisible();
    expect(
      section.getByText(
        // Bug #738: el alquiler acaba al dejarlo. Generado con asistencia de IA – revisado por Alex, 14/12/2026
        /pulsa «Ya lo he dejado»: el alquiler pasa a «Finalizada» y avisaremos al propietario\./,
      ),
    ).toBeVisible();
    expect(
      section.getByText(
        // Tarea #661 (US-05.09): el propietario lo saca con el código. Generado con asistencia de IA – revisado por Max, 14/12/2026
        /Pulsa «Mostrar el código» y escríbelo en la pantalla del armario .* y las 48 horas para revisar cómo ha vuelto cuentan desde entonces\./,
      ),
    ).toBeVisible();
    expect(section.queryByText(/pulsa «Ya lo he recogido»/)).not.toBeInTheDocument();
    expect(
      section.getByText(/Si cambias de idea, pulsa «Ya no lo dejaré en el armario»\./),
    ).toBeVisible();
    expect(
      section.getByText(/En un punto de recogida no hay «He devuelto el objeto»/),
    ).toBeVisible();

    const tracking = within(screen.getByRole('region', { name: 'Seguir la entrega' }));
    expect(tracking.getByText(/En un punto de recogida se devuelve en el armario/)).toBeVisible();
  });

  // US-09.04 (#449): generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026.
  it('«Abrir una incidencia de un objeto que has alquilado» explica dónde, los tipos y que solo hay una', () => {
    renderRoute('/ayuda');

    const section = screen.getByRole('region', {
      name: 'Abrir una incidencia de un objeto que has alquilado',
    });
    expect(section).toHaveTextContent('abre en «Enviadas» el alquiler');
    expect(section).toHaveTextContent('«En curso»');
    expect(section).toHaveTextContent('«Ha llegado dañado» o «No ha llegado»');
    expect(section).toHaveTextContent('«¿Abrir una incidencia?»');
    expect(section).toHaveTextContent('«Incidencia abierta»');
    expect(section).toHaveTextContent('Cada alquiler tiene una sola incidencia');
  });

  // Tarea #779: generado con asistencia de IA – revisado por Max, 14/12/2026.
  it('«Pedir más días de un alquiler» explica dónde, el calendario, el importe y el bloqueo', () => {
    renderRoute('/ayuda');

    const section = screen.getByRole('region', { name: 'Pedir más días de un alquiler' });
    expect(section).toHaveTextContent('abre en «Enviadas» el alquiler');
    expect(section).toHaveTextContent('«Pedir más días»');
    expect(section).toHaveTextContent('«Fin actual»');
    expect(section).toHaveTextContent('posterior a la actual');
    expect(section).toHaveTextContent('«2 días más × 10,00 € = 20,00 €»');
    expect(section).toHaveTextContent('«Confirmar y pagar»');
    expect(section).toHaveTextContent('«Ampliación pendiente hasta el…»');
    expect(section).toHaveTextContent('la tarjeta con la que pagaste el alquiler');
    expect(section).toHaveTextContent('48 horas');
    expect(within(section).getAllByRole('listitem')).toHaveLength(4);
  });

  // Tarea #782: generado con asistencia de IA – revisado por Max, 14/12/2026.
  it('«Responder a una ampliación del alquiler» explica dónde, las dos acciones y la caducidad', () => {
    renderRoute('/ayuda');

    const section = screen.getByRole('region', { name: 'Responder a una ampliación del alquiler' });
    expect(section).toHaveTextContent('abre en «Recibidas» el alquiler «En curso»');
    expect(section).toHaveTextContent('«Aceptar ampliación»');
    expect(section).toHaveTextContent('«Rechazar ampliación»');
    expect(section).toHaveTextContent('«Sí, aceptar»');
    expect(section).toHaveTextContent('la fecha de fin cambia para los dos');
    expect(section).toHaveTextContent('48 horas');
    expect(section).toHaveTextContent('«Mis pagos»');
    expect(within(section).getAllByRole('listitem')).toHaveLength(4);
  });

  it('los pasos enlazan a las pantallas que nombran', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Crear una cuenta' }));
    await user.click(section.getByRole('link', { name: 'Crear cuenta' }));

    expect(router.state.location.pathname).toBe('/registro');
  });

  it('la cabecera enlaza a la ayuda sin sesión', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/');

    await user.click(screen.getByRole('link', { name: 'Ayuda' }));

    expect(router.state.location.pathname).toBe('/ayuda');
  });

  it('la cabecera enlaza a la ayuda con sesión', () => {
    localStorage.setItem('rentit.session', JSON.stringify(SESSION));

    renderRoute('/');

    expect(screen.getByRole('link', { name: 'Ayuda' })).toHaveAttribute('href', '/ayuda');
  });

  // US-05.10 (#733): devolver con un rider. Tarea #771. Generado con asistencia de IA – revisado por
  // Max, 14/12/2026.
  it('«Devolver el objeto con un rider» explica pedirlo, cancelarlo y qué pasa cuando lo aceptan', () => {
    renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Devolver el objeto con un rider' }));
    expect(
      section.getByText(/Pulsa «Pedir un rider» y confirma con «Sí, pedir un rider»/),
    ).toBeVisible();
    expect(
      section.getByText(/«Buscando rider», «Asignada», «Recogida», «En camino» y «Devuelta»/),
    ).toBeVisible();
    expect(section.getByText(/puedes pulsar «Ya no necesito rider» para cancelarlo/)).toBeVisible();
    expect(
      section.getByText(/ya no puedes cancelarlo ni marcar «He devuelto el objeto»/),
    ).toBeVisible();
    expect(section.getByText(/Si lo cancelas, no se cobra nada/)).toBeVisible();
  });

  // US-10.05 (#734): el código de devolución del propietario y la parte del rider. Tarea #776.
  // Generado con asistencia de IA – revisado por Max, 14/12/2026.
  it('«Devolver el objeto con un rider» explica el código del propietario y «Generar un código nuevo»', () => {
    renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Devolver el objeto con un rider' }));
    expect(section.getByText(/verás «Tu código de devolución»/)).toBeVisible();
    expect(section.getByText(/pulsa «Generar un código nuevo»/)).toBeVisible();
    expect(section.getByText(/el alquiler pasa a «Finalizada» y se cobra la tarifa/)).toBeVisible();
  });

  it('«Aceptar trabajos de entrega» explica la etiqueta «Devolución» y el código de devolución', () => {
    renderRoute('/ayuda');

    const section = within(screen.getByRole('region', { name: 'Aceptar trabajos de entrega' }));
    expect(section.getByText(/con la etiqueta «Devolución»/)).toBeVisible();
    expect(section.getByText(/«Código de devolución» que te da el propietario/)).toBeVisible();
  });
});
