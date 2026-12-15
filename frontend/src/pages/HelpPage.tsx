// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 31/10/2026
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { Icon } from '../components/Icon';

type HelpSection = {
  id: string;
  title: string;
  steps: ReactNode[];
  note?: string;
};

// Mejora #758: «propietario» y «arrendatario» en toda la Ayuda, y «Mi perfil» sin pedir sesión.
// Generado con asistencia de IA – revisado por Max, 14/12/2026.
// Textos de «Consultar tus solicitudes» y «Editar un objeto» corregidos (bug #425): generado con
// asistencia de IA (Claude), pendiente de revisión.
// Página de ayuda (TR-08, #89). Una sección por flujo ya entregado en develop;
// se amplía en cada sprint antes de la demo (Definition of Done).
const SECTIONS: HelpSection[] = [
  {
    id: 'crear-cuenta',
    title: 'Crear una cuenta',
    steps: [
      <>
        Pulsa «<Link to="/registro">Crear cuenta</Link>» en el menú.
      </>,
      'Escribe un nombre de usuario (de 3 a 30 caracteres: letras sin acentos, números, «.», «_» o «-»), tu correo electrónico y una contraseña de al menos 8 caracteres.',
      'Pulsa «Crear cuenta». Entrarás directamente con tu sesión iniciada.',
    ],
    note: 'Si un dato no es válido, verás el error debajo del campo. Con «Mostrar» puedes ver la contraseña que has escrito.',
  },
  // «Hazte rider» (US-10.03, T35 #315): generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/11/2026
  {
    id: 'hazte-rider',
    title: 'Hacerte rider',
    steps: [
      <>
        Sin iniciar sesión, ve a «Crear cuenta» y pulsa «<Link to="/hazte-rider">Hazte rider</Link>
        », debajo del formulario. Una cuenta de rider es aparte de la de alquilar: usa otro correo.
      </>,
      'Rellena el cuestionario: nombre de usuario, correo, contraseña, teléfono, la zona en la que quieres repartir, tu vehículo y los días y franjas en que puedes. Lee las condiciones para riders y acéptalas.',
      'Pulsa «Enviar solicitud». Un admin la revisará; mientras tanto, al iniciar sesión verás «Tu solicitud para ser rider» con su estado.',
      'Cuando te acepten, al iniciar sesión irás a «Trabajos». Si la rechazan, verás el motivo si el admin lo ha escrito.',
    ],
    note: 'Una cuenta de rider no puede buscar, alquilar ni publicar objetos: solo ve el estado de su solicitud y sus trabajos.',
  },
  // «Trabajos» del rider (US-10.01, #293): generado con asistencia de IA (Claude). Mejora #754: los
  // trabajos nuevos aparecen solos. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  {
    id: 'trabajos',
    title: 'Aceptar trabajos de entrega',
    steps: [
      'Con tu cuenta de rider aceptada, pulsa «Trabajos» en el menú.',
      'En «Disponibles» verás las entregas agrupadas por día, cada una con el objeto, el barrio de recogida y el de entrega, la franja y la tarifa.',
      'Pulsa «Aceptar» en la que quieras hacer. Pasa a «Mis trabajos», con la dirección completa de la recogida y de la entrega y «Ver seguimiento», y puedes seguir aceptando otras.',
    ],
    note: 'Hasta que aceptas un trabajo solo ves los barrios. Si otro rider lo ha aceptado antes que tú, verás «Ya asignado a otro rider» y desaparece de la lista. Además de las entregas verás devoluciones, con la etiqueta «Devolución»: en ellas recoges el objeto en casa del arrendatario y se lo llevas al propietario. Las haces igual: las aceptas, y al marcar «Devuelta» escribes el «Código de devolución» que te da el propietario. Los trabajos nuevos aparecen solos, sin recargar, cada pocos segundos mientras tienes la pantalla a la vista.',
  },
  {
    id: 'entregas-hechas',
    title: 'Ver las entregas que ya has hecho',
    steps: [
      'En «Trabajos», pulsa la pestaña «Hechas». Al lado verás cuántas entregas has hecho.',
      'Salen de la más reciente a la más antigua, agrupadas por el día en que las entregaste. Cada una muestra el objeto, el barrio de recogida y el de entrega, la franja, la hora a la que la entregaste y la tarifa.',
      'Pulsa «Ver seguimiento» para abrir el seguimiento de esa entrega.',
    ],
    note: 'Cuando marcas una entrega como «Entregada», ves «Objeto entregado correctamente» con un botón para volver a tus trabajos. La entrega sale de «Mis trabajos» y pasa a «Hechas».',
  },
  {
    id: 'ganancias',
    title: 'Ver cuánto has ganado',
    steps: [
      'En «Trabajos», pulsa la pestaña «Hechas».',
      'Arriba verás «Esta semana», «Este mes» y «Total»: lo que has ganado en euros y cuántas entregas has hecho.',
      'Debajo, en «Por meses», cada mes con sus entregas y lo ganado, del más reciente al más antiguo.',
    ],
    note: 'Lo que ganas por cada entrega es su tarifa. Cuenta el día en que la marcaste como «Entregada» y la semana va de lunes a domingo. Rentit no hace pagos reales a los riders: es solo el registro.',
  },
  {
    id: 'iniciar-sesion',
    title: 'Iniciar sesión',
    steps: [
      <>
        Pulsa «<Link to="/login">Iniciar sesión</Link>» en el menú.
      </>,
      'Escribe tu correo electrónico y tu contraseña.',
      'Pulsa «Iniciar sesión». Volverás a la página en la que estabas o, si intentabas abrir una página que pide sesión (como «Mis solicitudes»), a esa página.',
    ],
    note: 'Si el correo o la contraseña no son correctos, verás el error debajo del campo.',
  },
  {
    id: 'ver-perfil',
    title: 'Ver y editar tu perfil',
    steps: [
      <>
        Con la sesión iniciada, pulsa «<Link to="/perfil">Mi perfil</Link>» en el menú. Es tu perfil
        público: lo mismo que ven los demás.
      </>,
      'Verás tu foto, tu nombre de usuario, desde cuándo eres miembro, tu valoración media, tu bio y los objetos que tienes publicados. Tu correo electrónico solo lo ves tú.',
      'Para cambiar la foto o la bio, pulsa «Editar perfil». Puedes subir una foto JPG, PNG o WebP de hasta 5 MB o quitarla, y escribir una bio de hasta 500 caracteres. Después, pulsa «Guardar».',
    ],
    note: 'Cualquiera puede ver tu perfil pulsando tu nombre en la ficha de uno de tus objetos. «Mi perfil» solo aparece en el menú cuando has iniciado sesión.',
  },
  // Tarea #765: pedir la verificación de identidad (US-01.5, #49). Generado con asistencia de IA –
  // revisado por Max, 14/12/2026
  {
    id: 'verificar-identidad',
    title: 'Verificar tu identidad',
    steps: [
      <>
        Ve a «<Link to="/perfil">Mi perfil</Link>» y pulsa «Verificar mi identidad».
      </>,
      'Pulsa «Subir una foto» y elige una foto de tu DNI, NIE o pasaporte (JPG, PNG o WebP, hasta 5 MB). Verás cómo queda antes de enviarla; si no se lee bien, pulsa «Cambiar la foto».',
      'Pulsa «Enviar»: tu perfil mostrará «Verificación pendiente» hasta que la revisemos.',
      // Tarea #768: la revisión del equipo (US-11.06). Generado con asistencia de IA – revisado por Max, 14/12/2026
      'Cuando el equipo la revise, te avisaremos en la campana. Si la aprueba, tu perfil y tus objetos mostrarán «Verificado».',
    ],
    note: 'Solo la ve el equipo de Rentit para comprobar tu nombre. Si la rechazan, verás el motivo en tu perfil y podrás volver a pedirla. Las cuentas de rider no necesitan verificarse.',
  },
  {
    id: 'cerrar-sesion',
    title: 'Cerrar sesión',
    steps: [
      'En «Mi perfil», pulsa «Cerrar sesión».',
      'Volverás a la pantalla de inicio de sesión.',
    ],
    note: 'Después de cerrar sesión, nadie puede volver a entrar en tu cuenta desde ese navegador sin tu contraseña.',
  },
  {
    id: 'buscar',
    title: 'Buscar un objeto',
    steps: [
      <>
        En la <Link to="/">página de inicio</Link>, escribe en «¿Qué quieres alquilar?» lo que
        necesitas, por ejemplo «taladro».
      </>,
      'Pulsa «Buscar». Verás los objetos disponibles cuyo nombre o descripción contienen ese texto, con su precio por día y su barrio. Si cambias el texto en la página de resultados, se actualizan solos unos instantes después de dejar de escribir.',
      'Pulsa el nombre de un objeto para abrir su ficha.',
    ],
    note: 'Si no hay ningún objeto con ese texto, verás un aviso. Los objetos que su propietario ha pausado o retirado no salen en la búsqueda.',
  },
  {
    id: 'filtrar',
    title: 'Filtrar los resultados',
    steps: [
      'En los resultados de la búsqueda, usa el panel de filtros. En el móvil, ábrelo con el botón «Filtros».',
      'Elige una categoría, un precio máximo por día, un barrio de la lista o varios a la vez.',
      'Los resultados se actualizan solos al cambiar cada filtro (el precio, cuando dejas de escribir). Solo verás los objetos que cumplen todo, y cada filtro activo aparece sobre los resultados.',
      'Para quitar un filtro, pulsa su ✕. Para quitarlos todos, pulsa «Limpiar filtros» y volverás a los resultados de tu búsqueda.',
    ],
    note: 'El precio máximo tiene que ser mayor que 0. Si no es válido, verás el error debajo del campo y el filtro no se aplica.',
  },
  // «Buscar cerca de un barrio» (US-03.08, #629): generado con asistencia de IA (Claude) – revisado
  // por Kai Oliveros, 13/12/2026.
  {
    id: 'distancia',
    title: 'Buscar cerca de un barrio',
    steps: [
      'En el panel de filtros de la búsqueda, elige tu barrio en «Barrio».',
      'En «Distancia», deja «Solo este barrio» o elige «Hasta 1 km», «Hasta 3 km» o «Hasta 5 km».',
      'Los resultados se actualizan solos. Verás primero los objetos más cercanos, y cada uno dice si está en ese barrio o a cuántos kilómetros.',
      'Para dejar de filtrar por distancia, pulsa la ✕ del filtro del barrio o «Limpiar filtros».',
    ],
    note: 'La distancia es aproximada: se mide de centro a centro de los barrios, igual que la tarifa del rider. Si eliges una distancia sin barrio, verás «Elige un barrio para filtrar por distancia.» y el filtro no se aplica.',
  },
  // «Ver los resultados en un mapa» (US-03.04, #659): generado con asistencia de IA (Claude) –
  // pendiente de revisar por Kai.
  {
    id: 'mapa',
    title: 'Ver los resultados en un mapa',
    steps: [
      'En los resultados de la búsqueda, pulsa «Mapa», encima de los objetos.',
      'Verás un mapa de Barcelona con un círculo en cada barrio que tiene resultados y, dentro, cuántos objetos hay. Debajo del mapa están los mismos barrios en una lista.',
      'Pulsa un círculo o un barrio de la lista: debajo salen los objetos de ese barrio. Si hay muchos, pulsa «Ver más».',
      'Los filtros funcionan igual que en la lista. Para volver a la lista con los mismos filtros, pulsa «Lista».',
    ],
    note: 'El círculo está en el centro del barrio, nunca en la dirección del propietario. Si el mapa no carga, verás «No se ha podido cargar el mapa.» y podrás seguir con la lista.',
  },
  {
    id: 'ver-objeto',
    title: 'Ver la ficha de un objeto',
    steps: [
      'En los resultados de la búsqueda, pulsa el nombre del objeto.',
      'En su ficha verás las fotos, el precio por día, la fianza, si está disponible, la descripción, la categoría, el barrio, las formas de entrega y quién lo publica.',
      'Para pedirlo, usa el panel de alquiler de la ficha. Si no has iniciado sesión, pulsa «Alquilar»: primero se te pedirá que lo hagas y después volverás a la ficha.',
    ],
    note: 'De quien publica el objeto solo se ve su nombre de usuario. Si el objeto es tuyo, verás «Este anuncio es tuyo.» y no podrás alquilarlo.',
  },
  {
    id: 'favoritos',
    title: 'Guardar un objeto en favoritos',
    steps: [
      'En la portada, en los resultados de la búsqueda o en la ficha de un objeto, pulsa el corazón «Guardar en favoritos». Se rellena y el objeto queda guardado.',
      'Para quitarlo, vuelve a pulsar el corazón («Quitar de favoritos»).',
      'Si no has iniciado sesión, primero se te pedirá que lo hagas; al volver, el objeto ya estará guardado.',
    ],
    note: 'Tus favoritos solo los ves tú. En tus propios objetos no sale el corazón.',
  },
  // «Ver tus favoritos» (US-02.07, #588). Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026
  {
    id: 'mis-favoritos',
    title: 'Ver tus favoritos',
    steps: [
      'Con la sesión iniciada, pulsa «Mis favoritos» en la barra superior (también está en tu perfil, junto a «Editar perfil»).',
      'Verás los objetos que has guardado, del último al primero. Pulsa uno para abrir su ficha y alquilarlo.',
      'Para quitar uno de la lista, pulsa su corazón («Quitar de favoritos»): desaparece al momento.',
    ],
    note: 'Los objetos pausados salen con «Pausado» y no se pueden abrir ni alquilar hasta que su propietario los reanude. Los retirados ya no salen.',
  },
  {
    id: 'solicitar',
    title: 'Solicitar un alquiler',
    steps: [
      'Con la sesión iniciada, abre la ficha del objeto.',
      'Elige la fecha de inicio y la fecha de fin en el panel de alquiler. Rentit comprueba si el objeto está libre esos días.',
      'El calendario colorea cada día según cuántas solicitudes pendientes de otras personas tiene (de poca a mucha demanda, con su leyenda) y marca como «Reservado» los días que ya están ocupados. Al elegir las fechas, te avisa si otras solicitudes coinciden con las tuyas: así sabes si es posible que no te acepten.',
      'Pulsa «Solicitar alquiler» y elige cómo te llega el objeto: «Recoger en casa del propietario», «Entrega por rider» o «Punto de recogida». Solo salen los que ofrece ese objeto.',
      'Con rider, elige la hora («Lo antes posible» o una franja de dos horas), la dirección y el barrio de entrega: la tarifa del rider se suma al total. Con punto de recogida, elige uno de los puntos cercanos. Después pulsa «Continuar».',
      'En «Confirmar y pagar», revisa «Tu solicitud» (fechas, entrega e importe), escribe los datos de la tarjeta y pulsa «Confirmar y enviar solicitud».',
      'Irás a «Mis solicitudes», donde verás tu solicitud como «Pendiente» hasta que responda el propietario.',
    ],
    note: 'El importe se bloquea en tu tarjeta, pero solo se cobra si el propietario acepta; si la rechaza o no responde en 48 horas, se libera. La fianza se bloquea el día antes de empezar y se libera al terminar; si el alquiler dura más de 1 día, se cobra el día antes y se devuelve al terminar. Es un pago de prueba: usa la tarjeta 4242 4242 4242 4242 (se acepta) o 4000 0000 0000 0002 (se rechaza). Con «Volver» puedes cambiar la entrega o las fechas antes de pagar. No puedes alquilar un objeto que has publicado tú.',
  },
  // Hora de entrega por rider (US-05.06, #587): generado con asistencia de IA (Claude) – revisado
  // por Kai Oliveros, 12/12/2026.
  {
    id: 'hora-entrega',
    title: 'Elegir la hora de entrega por rider',
    steps: [
      'En el paso «Entrega» de la solicitud, elige «Entrega por rider» y abre «Hora de entrega».',
      'Solo salen las franjas de dos horas a las que el propietario puede entregar. «Lo antes posible» solo sale si el alquiler empieza hoy y el propietario entrega a esta hora.',
      'Elige una y pulsa «Continuar».',
    ],
    note: 'Si ese día ya no queda ninguna hora del propietario, verás un aviso y no podrás continuar con rider: elige otra forma de entrega o cambia las fechas. Si al confirmar la hora ya no está disponible, pulsa «Cambiar la entrega» y elige otra.',
  },
  {
    // Mejora #754: la lista se actualiza sola. Generado con asistencia de IA – revisado por Max, 14/12/2026.
    id: 'mis-solicitudes',
    title: 'Consultar tus solicitudes',
    steps: [
      <>
        Con la sesión iniciada, pulsa «<Link to="/mis-solicitudes">Mis solicitudes</Link>» en el
        menú.
      </>,
      'En «Enviadas» están las que has pedido tú, y en «Recibidas», las que te han pedido por tus objetos.',
      'Pulsa una solicitud para ver el detalle: las fechas, cómo es la entrega y el desglose del importe (alquiler, entrega y total). Su estado puede ser «Pendiente», «Aceptada», «Pagada», «En curso», «Finalizada», «Rechazada», «Cancelada» o «Caducada».',
      'La lista se actualiza sola: una solicitud nueva o un cambio de estado aparecen sin recargar la página, y se mantiene la que tenías abierta.',
    ],
  },
  // Mensajes (US-06.01 y US-06.02) con la mejora #716: generado con asistencia de IA – revisado por
  // Max, 13/12/2026.
  {
    id: 'mensajes',
    title: 'Leer y responder tus mensajes',
    steps: [
      <>
        Con la sesión iniciada, pulsa «<Link to="/mensajes">Mensajes</Link>» en el menú. Verás tus
        conversaciones, de la más reciente a la más antigua.
      </>,
      'En un ordenador con la pantalla ancha, la conversación elegida se abre a la derecha de la lista: pulsa otra para cambiarla sin salir de la pantalla. En el móvil, pulsa una conversación para abrirla y la flecha para volver a la lista.',
      'Escribe en el campo de abajo y pulsa «Enviar» o Enter. Con Mayús + Enter saltas de línea: el campo crece hasta unas 6 líneas y, si escribes más, puedes desplazarte dentro de él.',
    ],
  },
  {
    id: 'responder-solicitud',
    title: 'Aceptar o rechazar una solicitud',
    steps: [
      'En «Mis solicitudes», abre en «Recibidas» una solicitud «Pendiente».',
      'Revisa quién lo pide, las fechas y cómo será la entrega.',
      'Pulsa «Aceptar» o «Rechazar». Si aceptas, se cobra lo que tenía bloqueado y la solicitud pasa a «Pagada»; si la rechazas, se le libera. Ya no se puede volver a responder.',
    ],
    note: 'Tienes 48 horas para responder: si no, la solicitud caduca y se libera el importe. Las fechas quedan ocupadas cuando aceptas. Si otra reserva ya ocupa esas fechas, no se podrá aceptar y verás un aviso.',
  },
  // Seguimiento de la entrega (US-05.02, #290): generado con asistencia de IA (Claude) – revisado por
  // Marc Sanz, 20/11/2026
  {
    id: 'seguir-entrega',
    title: 'Seguir la entrega',
    steps: [
      'En «Mis solicitudes», abre una reserva pagada y pulsa «Ver entrega». La ven el arrendatario, el propietario y el rider.',
      'Verás los pasos de la entrega con su fecha y hora. Con rider: «Asignada», «Recogida», «En camino» y «Entregada». Sin rider: «Pendiente de entrega» y «Entregada». Después siguen «En curso» y «Finalizada». La pantalla se actualiza sola cuando cambia algo.',
      'Con rider, si eres quien alquila, verás «Tu código de entrega». Enséñaselo al rider cuando te dé el objeto: lo necesita para marcar «Entregada».',
      // Fotos del estado (US-09.02, #464): generado con asistencia de IA (Claude) – pendiente de revisión
      'Si eres el propietario, antes de entregar el objeto sube de 1 a 5 fotos de cómo está en «Fotos de la entrega» y pulsa «Confirmar fotos». Después ya no se pueden cambiar, y quien alquila también las ve. Sin ellas no se puede recoger el objeto.',
      // Con el objeto en el armario, se recoge con el código (US-05.07, tarea #660): generado con
      // asistencia de IA – revisado por Max, 14/12/2026
      'Sin rider, cuando tengas el objeto pulsa «Ya tengo el objeto». Si el propietario lo ha dejado en el armario, se recoge con el código (mira «Recoger el objeto del armario con el código»).',
      // Bug #737: generado con asistencia de IA – revisado por Alex, 14/12/2026
      'El objeto se entrega a partir del día en que empieza el alquiler, no antes. En ese momento se retiene la fianza (o se cobra, si el alquiler dura más de un día) con la tarjeta con la que pagaste; si no se puede, el objeto no se entrega hasta que se pueda cobrar.',
      // En punto de recogida se devuelve en el armario (US-05.08, #647): generado con asistencia de IA
      // (Claude) – pendiente de revisar por Kai
      'Con rider o en casa del propietario, cuando lo devuelvas pulsa «He devuelto el objeto»: el alquiler pasa a «Finalizada». En un punto de recogida se devuelve en el armario (mira «Devolver el objeto en el armario»).',
      // Fotos de la devolución (US-09.03, #498): generado con asistencia de IA (Claude) – pendiente de revisión
      'Si eres el propietario, en las 48 horas siguientes puedes subir de 1 a 5 fotos de cómo ha vuelto en «Fotos de la devolución», al lado de las de la entrega, y pulsar «Confirmar fotos». Son opcionales, y con la fianza ya resuelta no se pueden subir. Quien alquila también las ve.',
    ],
    note: 'El rider marca cada paso en orden con «Marcar como…»; no se puede saltar ninguno ni volver atrás. Si el rider escribe mal el código 5 veces, se bloquea: quien alquila pulsa «Generar un código nuevo» y el anterior deja de valer.',
  },
  // Armario del punto de recogida (US-05.03, #641): generado con asistencia de IA (Claude) – pendiente
  // de revisar por Kai
  {
    id: 'dejar-armario',
    title: 'Dejar el objeto en el armario',
    steps: [
      'Si alquilas un objeto con entrega en un punto de recogida, abre en «Mis solicitudes» → «Recibidas» la reserva pagada y pulsa «Ver entrega».',
      'Sube y confirma las fotos del estado del objeto. Sin ellas, «Dejar en el armario» está desactivado.',
      'Pulsa «Dejar en el armario»: te guardamos una taquilla libre del punto durante 2 horas y verás su número. Si cambias de idea, pulsa «Ya no lo dejaré en el armario».',
      'Deja el objeto en esa taquilla y pulsa «Ya lo he dejado». La entrega mostrará «En el armario · taquilla …» y avisaremos a quien lo alquila para que lo recoja con su código.',
    ],
    note: 'Si no quedan taquillas libres en el punto, inténtalo más tarde. Si pasan las 2 horas sin confirmar, la taquilla se libera y tienes que pedir otra. Si la reserva se cancela con el objeto dentro, en «Ver entrega» verás «Recoger del armario»: cuando lo saques, pulsa «Ya lo he recogido».',
  },
  // Recoger del armario con el código QR (US-05.07, #591; tarea #660): generado con asistencia de IA –
  // revisado por Max, 14/12/2026
  {
    id: 'recoger-armario-qr',
    title: 'Recoger el objeto del armario con el código',
    steps: [
      'Cuando el propietario deje el objeto en el armario, te avisaremos. Pulsa el aviso, o abre en «Mis solicitudes» → «Enviadas» la reserva y pulsa «Ver entrega».',
      'En «Recoger del armario» verás la taquilla y dónde está el armario. Pulsa «Mostrar el código»: verás un código QR y, debajo, el mismo código de 8 caracteres.',
      'En el armario, escanea el QR o escribe el código en su pantalla y pulsa «Abrir taquilla». Da igual si lo escribes en mayúsculas o minúsculas, con guion o sin él.',
      'Saldrá «Taquilla … abierta»: recoge el objeto y cierra la puerta. La entrega pasa a «Entregada» y el alquiler, a «En curso», sin que tengas que pulsar nada más.',
    ],
    note: 'El código vale 30 minutos. Si caduca, pulsa «Pedir otro código»; al pedir otro, el anterior deja de valer. Si sales de la página, tendrás que pedir otro. Con 5 códigos equivocados en el mismo armario, se bloquea durante 10 minutos. Mientras el objeto está en el armario no hay «Ya tengo el objeto»: solo se saca con el código. El mismo código sirve al propietario para recuperar el objeto que se ha devuelto en el armario (ver «Devolver el objeto en el armario»).',
  },
  // Devolver en el armario (US-05.08, #647): generado con asistencia de IA (Claude) – pendiente de
  // revisar por Kai
  {
    id: 'devolver-armario',
    title: 'Devolver el objeto en el armario',
    steps: [
      'Si alquilaste un objeto con entrega en un punto de recogida, abre en «Mis solicitudes» → «Enviadas» el alquiler «En curso» y pulsa «Ver entrega».',
      'Pulsa «Devolver en el armario»: te guardamos una taquilla libre del mismo punto durante 2 horas y verás su número. Si cambias de idea, pulsa «Ya no lo dejaré en el armario».',
      // Bug #738: Generado con asistencia de IA – revisado por Alex, 14/12/2026
      'Deja el objeto en esa taquilla y pulsa «Ya lo he dejado»: el alquiler pasa a «Finalizada» y avisaremos al propietario. La entrega mostrará «Devuelto en el armario · esperando a …» hasta que lo saque.',
      // Tarea #661 (US-05.09): Generado con asistencia de IA – revisado por Max, 14/12/2026
      'Si eres el propietario, en «Ver entrega» verás «Recoger del armario». Pulsa «Mostrar el código» y escríbelo en la pantalla del armario (o enséñale el QR): al abrirse la taquilla, el objeto es tuyo. El alquiler ya está «Finalizada» desde que lo dejaron, y las 48 horas para revisar cómo ha vuelto cuentan desde entonces.',
    ],
    note: 'En un punto de recogida no hay «He devuelto el objeto»: se devuelve en el armario. Si no quedan taquillas libres, inténtalo más tarde; si pasan las 2 horas sin confirmar, la taquilla se libera y tienes que pedir otra.',
  },
  // Devolver con un rider (US-05.10, #733), lo que ve quien alquila; #734 añade el código del
  // propietario (tarea #776) y la parte del rider, en «Aceptar trabajos de entrega». Tarea #771. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  {
    id: 'devolver-rider',
    title: 'Devolver el objeto con un rider',
    steps: [
      'Si alquilaste un objeto con entrega por rider, abre en «Mis solicitudes» → «Enviadas» el alquiler «En curso» y pulsa «Ver entrega».',
      'En «Devolver con un rider» verás dónde lo recogerá (tu dirección) y la tarifa, la misma que la de la ida. Se cobra con la tarjeta del alquiler cuando el rider lo entregue.',
      'Pulsa «Pedir un rider» y confirma con «Sí, pedir un rider». Verás «Devolución con rider» con sus pasos: «Buscando rider», «Asignada», «Recogida», «En camino» y «Devuelta». Avisaremos al propietario.',
      'Mientras ningún rider lo acepte, puedes pulsar «Ya no necesito rider» para cancelarlo, o devolverlo tú y pulsar «He devuelto el objeto»: el alquiler pasa a «Finalizada» y cancelamos el rider.',
      'Cuando un rider lo acepta, verás quién es y ya no puedes cancelarlo ni marcar «He devuelto el objeto»: el rider lo marca al entregarlo. Si eres el propietario, en «Ver entrega» verás los mismos pasos.',
      'Si eres el propietario, en esos pasos verás «Tu código de devolución». Dáselo al rider cuando te traiga el objeto: lo necesita para marcar «Devuelta». Si el rider te dice que se ha bloqueado, pulsa «Generar un código nuevo» y el anterior deja de valer.',
      'Cuando el rider marca «Devuelta», el alquiler pasa a «Finalizada» y se cobra la tarifa con la tarjeta del alquiler. El propietario tiene 48 horas para revisar cómo ha vuelto el objeto.',
    ],
    note: 'Solo se puede pedir un rider a la vez para cada alquiler, siempre «Lo antes posible». Si lo cancelas, no se cobra nada y puedes volver a pedirlo.',
  },
  // Notificaciones de la campana (US-06.03, #481): generado con asistencia de IA (Claude) – pendiente
  // de revisión
  {
    id: 'notificaciones',
    title: 'Ver tus notificaciones',
    steps: [
      'Con la sesión iniciada, en la cabecera verás una campana. El número es cuántas notificaciones tienes sin leer; sin número, ninguna. Cambia sin recargar.',
      'Pulsa la campana: verás primero, en «Nuevas», las que no has leído y debajo, en «Leídas», las demás, de la más reciente a la más antigua.',
      'Pulsa una notificación: se marca como leída y te lleva a su pantalla, por ejemplo «Ver entrega» o la solicitud en «Mis solicitudes».',
    ],
    note: 'Te avisamos cuando te llega, te aceptan, te rechazan o se cancela una solicitud, cuando la entrega cambia de estado y cuando te valoran.',
  },
  // Valorar un alquiler (US-08.01, #296): generado con asistencia de IA (Claude)
  {
    id: 'valorar',
    title: 'Valorar un alquiler',
    steps: [
      'En «Mis solicitudes», abre en «Enviadas» un alquiler en estado «Finalizada» y pulsa «Valorar».',
      'Elige de 1 a 5 estrellas. Si quieres, escribe un comentario de hasta 1000 caracteres.',
      'Pulsa «Publicar». Volverás a «Mis solicitudes» y en ese alquiler verás tu valoración.',
    ],
    note: 'Solo se puede valorar un alquiler finalizado, una sola vez. La puntuación es obligatoria y el comentario lo verán otras personas en el perfil del propietario.',
  },
  // Valorar al arrendatario (US-08.02, #299): generado con asistencia de IA (Claude)
  {
    id: 'valorar-arrendatario',
    title: 'Valorar a quien te ha alquilado un objeto',
    steps: [
      'En «Mis solicitudes», abre en «Recibidas» un alquiler «Finalizado» y pulsa «Valorar a…».',
      'Elige de 1 a 5 estrellas. Si quieres, cuenta cómo te ha devuelto el objeto, en hasta 1000 caracteres.',
      'Pulsa «Publicar». Volverás a «Mis solicitudes» y en ese alquiler verás tu valoración.',
    ],
    note: 'Solo se puede valorar un alquiler finalizado, una sola vez. La puntuación es obligatoria. La valoración la verá esa persona en sus solicitudes, y otras personas en su perfil.',
  },
  // Abrir una incidencia como arrendatario (US-09.04, #449): generado con asistencia de IA (Claude) –
  // revisado por Kai Oliveros, 12/12/2026.
  {
    id: 'incidencia-arrendatario',
    title: 'Abrir una incidencia de un objeto que has alquilado',
    steps: [
      'En «Mis solicitudes», abre en «Enviadas» el alquiler, que tiene que estar «En curso», y pulsa «Abrir incidencia».',
      'Elige el tipo: «Ha llegado dañado» o «No ha llegado», y explica lo que ha pasado en «Descripción» (hasta 2000 caracteres).',
      'Pulsa «Abrir incidencia» y confírmalo en la ventana «¿Abrir una incidencia?». El alquiler mostrará «Incidencia abierta».',
    ],
    note: 'Avisamos al propietario y el admin revisa la incidencia y decide qué pasa con el pago. Cada alquiler tiene una sola incidencia: si ya la ha abierto el propietario, no verás el botón.',
  },
  // Tarea #779: «Pedir más días» (US-04.06, #65). Generado con asistencia de IA – revisado por Max, 14/12/2026
  {
    id: 'pedir-mas-dias',
    title: 'Pedir más días de un alquiler',
    steps: [
      'En «Mis solicitudes», abre en «Enviadas» el alquiler, que tiene que estar «En curso», y pulsa «Pedir más días».',
      'En el calendario verás tu alquiler marcado y tu fecha de fin actual con un borde discontinuo («Fin actual»). Los días de otras reservas salen como «Reservado» y no se pueden elegir. Elige la nueva fecha de fin: tiene que ser posterior a la actual.',
      'Revisa los días de más y el importe, por ejemplo «2 días más × 10,00 € = 20,00 €», y pulsa «Confirmar y pagar».',
      'El alquiler mostrará «Ampliación pendiente hasta el…» hasta que el propietario responda. Si acepta, la fecha de fin pasa a ser la nueva.',
    ],
    note: 'El importe se bloquea en la tarjeta con la que pagaste el alquiler, sin volver a escribirla, y solo se cobra si el propietario acepta; si la rechaza o no responde en 48 horas, se libera. La fianza no cambia. Solo puedes tener una ampliación pendiente a la vez y no puedes pedirla si ya ha pasado la fecha de fin. Si tu tarjeta pide confirmar el pago con tu banco (como la de prueba de 3D Secure), no se podrá bloquear: usa la 4242 4242 4242 4242.',
  },
  // Tarea #782: «Responder a una ampliación» (US-04.10, #590). Generado con asistencia de IA – revisado por Max, 14/12/2026
  {
    id: 'responder-ampliacion',
    title: 'Responder a una ampliación del alquiler',
    steps: [
      'Si quien te alquila un objeto pide más días, te llega un aviso en la campana. En «Mis solicitudes», abre en «Recibidas» el alquiler «En curso» con «Ampliación pendiente».',
      'Verás «… pide quedárselo hasta el … · … más» y el plazo para responder. Pulsa «Aceptar ampliación» o «Rechazar ampliación».',
      'Confirma en la ventana con «Sí, aceptar» o «Sí, rechazar».',
      'Si aceptas, se cobra el importe y la fecha de fin cambia para los dos. Si rechazas, se libera el importe y la fecha no cambia. En los dos casos avisamos al arrendatario.',
    ],
    note: 'Si no respondes en 48 horas o el alquiler termina antes, la ampliación caduca y se libera. Si no se puede cobrar, sigue pendiente y puedes reintentarlo o rechazarla. Si otra reserva ocupa esos días, solo podrás rechazarla. Una ampliación cobrada sale en «Mis pagos» del arrendatario como «Ampliación».',
  },
  {
    id: 'cancelar',
    title: 'Cancelar una reserva',
    steps: [
      'En «Mis solicitudes», abre la reserva: en «Enviadas» si la pediste tú, o en «Recibidas» si es de tu objeto.',
      'Pulsa «Cancelar reserva» (o «Cancelar solicitud» si todavía está pendiente). Si la reserva ya está pagada, verás la compensación que te tocaría pagar hoy.',
      'Pulsa «Cancelar reserva» para confirmarlo o «Volver» para dejarla como está.',
      <>
        Si la reserva ya está pagada, quien cancela compensa a la otra persona por las molestias con
        una parte del alquiler, según los días que faltan para el inicio:
        <table className="help-table">
          <thead>
            <tr>
              <th scope="col">Días que faltan para el inicio</th>
              <th scope="col">Compensación por las molestias</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Menos de 3</td>
              <td>100 % del alquiler</td>
            </tr>
            <tr>
              <td>De 3 a 7</td>
              <td>35 % del alquiler</td>
            </tr>
            <tr>
              <td>8 o más</td>
              <td>Nada</td>
            </tr>
          </tbody>
        </table>
      </>,
    ],
    note: 'Una solicitud pendiente se cancela gratis. La fianza y la entrega no cuentan para la compensación: se recuperan enteras. Si cancela el propietario, la compensación queda registrada a su cargo; de momento no se cobra. Una reserva que ya ha empezado no se puede cancelar, ni tampoco cuando el rider ya ha recogido el objeto.',
  },
  // Ver tus pagos (US-07.02, #657): generado con asistencia de IA (Claude) – pendiente de revisar
  // por Kai.
  {
    id: 'mis-pagos',
    title: 'Ver tus pagos',
    steps: [
      <>
        Con la sesión iniciada, pulsa «Mi perfil» y después «<Link to="/mis-pagos">Mis pagos</Link>
        ».
      </>,
      'Verás lo que has pagado por cada alquiler, del más reciente al más antiguo: el objeto, las fechas, el alquiler, la entrega, el total y la fianza con su estado. En las reservas canceladas, también la penalización y lo que se te devolvió.',
      'Pulsa un pago para abrir su solicitud en «Mis solicitudes».',
      'Pulsa «Descargar recibo» en un pago para guardar su recibo en PDF, con el desglose, la fianza y, si se canceló, la penalización y el reembolso.',
    ],
    note: 'Solo salen los alquileres que ya se te han cobrado: una solicitud pendiente solo tiene el importe bloqueado. Desde aquí no se paga ni se cambia nada. El recibo es de la demo: no lleva IVA ni datos fiscales.',
  },
  {
    id: 'publicar',
    title: 'Publicar un objeto',
    steps: [
      <>
        Con la sesión iniciada, en «Mis objetos», pulsa «
        <Link to="/objetos/nuevo">Publicar un objeto</Link>».
      </>,
      'Rellena el nombre, la descripción, la categoría, el precio por día, la fianza (déjala vacía si no pides) y el barrio.',
      'Si quieres, añade hasta 5 fotos JPG, PNG o WebP, de 5 MB como máximo.',
      'Elige si estará disponible ya o pausado, y las formas de entrega.',
      'Pulsa «Publicar». Irás a la ficha de tu objeto.',
    ],
    // Bug #742: límites de Stripe. Generado con asistencia de IA – revisado por Alex, 14/12/2026
    note: 'El precio por día va de 0,50 € a 999.999,99 €. La fianza es 0 (sin fianza) o también de 0,50 € a 999.999,99 €: es lo que se puede pagar con tarjeta. Si un dato no es válido, verás el error debajo del campo.',
  },
  {
    id: 'editar',
    title: 'Editar un objeto',
    steps: [
      <>
        Con la sesión iniciada, pulsa «<Link to="/mis-objetos">Mis objetos</Link>» en el menú.
      </>,
      'Pulsa «Editar» en el objeto que quieras cambiar.',
      'Cambia el nombre, la descripción, el precio, la fianza, el barrio, las formas de entrega o la dirección, o añade fotos.',
      'Pulsa «Guardar». Verás «Los cambios se han guardado.».',
    ],
    note: 'El precio por día va de 0,50 € a 999.999,99 €. La fianza es 0 (sin fianza) o también de 0,50 € a 999.999,99 €. Por ahora las fotos se pueden añadir, hasta 5 en total, pero no borrar. La categoría no se puede cambiar.',
  },
  {
    id: 'franjas-rider',
    title: 'Elegir a qué horas entregas por rider',
    steps: [
      'Al publicar un objeto, o en «Editar» desde «Mis objetos», marca «Entrega por rider» en «Entrega».',
      'Debajo verás «Franjas en que puedes entregar», con las seis franjas de dos horas de 09:00 a 21:00, todas marcadas.',
      'Desmarca las horas en que no estás en casa y pulsa «Publicar» o «Guardar».',
    ],
    note: 'Las franjas valen para todos los días y tiene que quedar al menos una. En la ficha del objeto se verán en «Formas de entrega». Cambiarlas no afecta a las solicitudes que ya te han hecho.',
  },
  {
    id: 'pausar',
    title: 'Pausar o reanudar un objeto',
    steps: [
      'En «Mis objetos», pulsa «Pausar» en el objeto. Dejará de aparecer en las búsquedas.',
      'Cuando quieras que vuelva a aparecer, pulsa «Reanudar» en ese objeto.',
    ],
  },
  {
    id: 'retirar',
    title: 'Retirar un objeto',
    steps: [
      'En «Mis objetos», pulsa «Retirar anuncio» en el objeto.',
      'Confirma con «Retirar anuncio». Dejará de aparecer para los demás y nadie podrá solicitar su alquiler.',
    ],
    note: 'Un objeto con solicitudes pendientes o reservas activas no se puede retirar: antes hay que rechazar las pendientes. Retirar es definitivo: un objeto retirado ya no se puede editar. Si solo quieres dejarlo un tiempo, usa «Pausar». Con «Cancelar» no cambia nada.',
  },
  // «Saltar al contenido» (mejora #755): generado con asistencia de IA – revisado por Max, 14/12/2026
  {
    id: 'teclado',
    title: 'Moverte por la web con el teclado',
    steps: [
      'Pulsa Tab nada más entrar en una página: el primer elemento es «Saltar al contenido», que aparece arriba a la izquierda.',
      'Pulsa Intro y irás directo al contenido de la página, sin pasar por el menú.',
    ],
    note: 'Cada página tiene su propio título en la pestaña, y al cambiar de página el foco pasa al contenido para que tu lector de pantalla la anuncie.',
  },
];

export function HelpPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Ayuda');
  return (
    <section className="help">
      <div className="page-header">
        <div>
          <h1 className="page-title">Ayuda</h1>
          <p className="page-subtitle">Cómo usar Rentit, paso a paso.</p>
        </div>
      </div>

      <div className="help-layout">
        <nav aria-label="En esta página" className="card help-index">
          <h2>En esta página</h2>
          <ul>
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.title}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="help-sections">
          {SECTIONS.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="card help-section"
              aria-labelledby={`${section.id}-titulo`}
            >
              <h2 id={`${section.id}-titulo`}>{section.title}</h2>
              <ol>
                {section.steps.map((step, index) => (
                  <li key={index}>{step}</li>
                ))}
              </ol>
              {section.note && (
                <p className="help-note">
                  <Icon name="info" />
                  <span>{section.note}</span>
                </p>
              )}
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}
