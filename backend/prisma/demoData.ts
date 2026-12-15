// Catálogo de objetos de ejemplo (#97). Lo usan el seed de desarrollo (seed.ts) y el de la demo
// en producción (seed-demo.ts), para que en local y en la demo se vea lo mismo.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 31/10/2026

// Las categorías las crea la migración crea_categoria_objeto_y_foto_objeto (#9).
export type DemoCategory =
  | 'Herramientas y bricolaje'
  | 'Electrónica'
  | 'Deporte'
  | 'Camping y viajes'
  | 'Hogar y jardín'
  | 'Fiestas y eventos'
  | 'Infantil'
  | 'Otros';

export interface DemoItem {
  // Índice del propietario en la lista de usuarios que recibe upsertDemoItems().
  owner: number;
  category: DemoCategory;
  title: string;
  description: string;
  dailyPrice: number;
  deposit: number;
  neighborhood: string;
  // Dirección inventada, obligatoria con entrega en casa o por rider (US-05.01, #281).
  address: string | null;
  homeDelivery: boolean;
  riderDelivery: boolean;
  pickupPointDelivery: boolean;
  // Franjas en que el propietario acepta entregas por rider (US-02.05). Sin ellas, las seis.
  riderSlots?: readonly string[];
  status: 'published' | 'paused' | 'withdrawn';
}

export const DEMO_ITEMS: readonly DemoItem[] = [
  {
    owner: 0,
    category: 'Herramientas y bricolaje',
    title: 'Taladro percutor Bosch',
    description:
      'Taladro percutor de 750 W con maletín, brocas para madera, metal y pared. Ideal para colgar estanterías o cuadros.',
    dailyPrice: 6,
    deposit: 40,
    neighborhood: 'Gràcia',
    address: 'Carrer de Verdi, 45, 2º 1ª',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 0,
    category: 'Herramientas y bricolaje',
    title: 'Escalera de aluminio de 3 peldaños',
    description:
      'Escalera plegable y ligera, aguanta hasta 150 kg. Cabe en el ascensor.',
    dailyPrice: 3,
    deposit: 15,
    neighborhood: 'Gràcia',
    address: "Carrer de l'Or, 18, 3º 2ª",
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: true,
    status: 'published',
  },
  {
    owner: 0,
    category: 'Camping y viajes',
    title: 'Tienda de campaña para 4 personas',
    description:
      'Tienda iglú de montaje rápido, impermeable, con avancé. Incluye piquetas y bolsa de transporte.',
    dailyPrice: 8,
    deposit: 50,
    neighborhood: 'Gràcia',
    address: "Carrer del Torrent de l'Olla, 77, 1º",
    homeDelivery: false,
    riderDelivery: true,
    pickupPointDelivery: true,
    status: 'paused',
  },
  {
    owner: 1,
    category: 'Electrónica',
    title: 'Proyector Full HD',
    description:
      'Proyector de 1080p con cable HDMI y mando. Perfecto para ver una peli o un partido en la terraza.',
    dailyPrice: 12,
    deposit: 80,
    neighborhood: 'Poblenou',
    address: 'Carrer de Pallars, 190, 4º 3ª',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 1,
    category: 'Electrónica',
    title: 'Altavoz Bluetooth JBL',
    description:
      'Altavoz portátil resistente al agua, 12 horas de batería. Se presta con su cargador.',
    dailyPrice: 5,
    deposit: 30,
    neighborhood: 'Poblenou',
    address: 'Carrer de Marià Aguiló, 25, 1º 1ª',
    homeDelivery: false,
    riderDelivery: true,
    pickupPointDelivery: true,
    // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
    // Para la demo de US-05.06 (#621): bruno solo entrega por rider por la tarde, así que al
    // solicitarlo «Hora de entrega» solo enseña estas dos.
    riderSlots: ['17:00-19:00', '19:00-21:00'],
    status: 'published',
  },
  {
    owner: 1,
    category: 'Deporte',
    title: 'Bicicleta de montaña talla M',
    description:
      'Bici de montaña de 27,5" con 21 velocidades, casco y candado. Revisada este mes.',
    dailyPrice: 10,
    deposit: 100,
    neighborhood: 'Poblenou',
    address: null,
    homeDelivery: false,
    riderDelivery: false,
    pickupPointDelivery: true,
    status: 'published',
  },
  {
    owner: 1,
    category: 'Fiestas y eventos',
    title: 'Máquina de palomitas',
    description:
      'Máquina de palomitas retro para fiestas y cumpleaños. Hace una ración en 3 minutos.',
    dailyPrice: 7,
    deposit: 25,
    neighborhood: 'Poblenou',
    address: 'Rambla del Poblenou, 120, 2º',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 2,
    category: 'Hogar y jardín',
    title: 'Cortacésped eléctrico',
    description:
      'Cortacésped de 1.400 W con bolsa recogedora de 35 litros, para jardines pequeños.',
    dailyPrice: 9,
    deposit: 60,
    neighborhood: 'Sant Andreu',
    address: 'Carrer de Sant Adrià, 33, bajos',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 2,
    category: 'Hogar y jardín',
    title: 'Hidrolimpiadora Kärcher',
    description:
      'Hidrolimpiadora de 120 bar para terrazas, bicis y coches. Con lanza y cepillo.',
    dailyPrice: 8,
    deposit: 50,
    neighborhood: 'Sant Andreu',
    address: 'Carrer de Joan Torras, 61, 1º',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 2,
    category: 'Infantil',
    title: 'Silla de coche para bebé',
    description:
      'Silla de grupo 0+/1 con sistema Isofix, de 0 a 18 kg. Funda lavada y desinfectada.',
    dailyPrice: 4,
    deposit: 40,
    neighborhood: 'Sant Andreu',
    address: 'Passeig de Fabra i Puig, 210, 3º 1ª',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: true,
    status: 'published',
  },
  {
    owner: 2,
    category: 'Deporte',
    title: 'Tabla de paddle surf hinchable',
    description:
      'Tabla de 3,2 m con remo, inflador y mochila. Aguanta hasta 120 kg.',
    dailyPrice: 15,
    deposit: 120,
    neighborhood: 'Sant Andreu',
    address: null,
    homeDelivery: false,
    riderDelivery: false,
    pickupPointDelivery: true,
    status: 'published',
  },
  {
    owner: 0,
    category: 'Otros',
    title: 'Carro de la compra plegable',
    description:
      'Carro de 6 ruedas para subir escaleras, con bolsa isotérmica de 40 litros.',
    dailyPrice: 2,
    deposit: 0,
    neighborhood: 'Gràcia',
    address: null,
    homeDelivery: false,
    riderDelivery: false,
    pickupPointDelivery: true,
    status: 'published',
  },
  // Generado con asistencia de IA (Claude) – revisado por Alex Matos, 13/11/2026
  // Retirado por el admin (US-11.03): su motivo está en DEMO_MODERATIONS.
  {
    owner: 1,
    category: 'Electrónica',
    title: 'Reloj de lujo a mitad de precio',
    description:
      'Reloj de marca con certificado de autenticidad. Se entrega en mano, sin fianza.',
    dailyPrice: 12,
    deposit: 0,
    neighborhood: "La Dreta de l'Eixample",
    address: 'Carrer de Girona, 64, 1º 2ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'withdrawn',
  },
  // Trabajos del rider (US-10.01, #292): objetos que solo usan las reservas de DEMO_RIDER_JOBS,
  // para no repetir títulos en «Mis solicitudes» de los e2e de otras historias. Ni en Sant Andreu,
  // ni de Deporte, ni a 4 €/día o menos: los e2e de los filtros cuentan esos resultados.
  {
    owner: 2,
    category: 'Hogar y jardín',
    title: 'Máquina de coser Singer',
    description:
      'Máquina de coser con pedal, 23 puntadas y caja de hilos. Perfecta para arreglos y disfraces.',
    dailyPrice: 7,
    deposit: 40,
    neighborhood: 'Sants',
    address: 'Carrer de Sants, 140, 2º 1ª',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 2,
    category: 'Camping y viajes',
    title: 'Barbacoa de carbón portátil',
    description:
      'Barbacoa plegable con parrilla de acero inoxidable y bolsa. Para el balcón, la playa o el camping.',
    dailyPrice: 6,
    deposit: 30,
    neighborhood: 'Les Corts',
    address: 'Travessera de les Corts, 250, 4º 2ª',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
  // Solo para el alquiler «En curso» de DEMO_RESERVATIONS (US-09.01, e2e de #512): ningún otro e2e
  // lo usa. Igual que los de los trabajos del rider: ni en Sant Andreu, ni de Deporte, ni a 4 €/día
  // o menos, porque los e2e de los filtros cuentan esos resultados.
  {
    owner: 2,
    category: 'Fiestas y eventos',
    title: 'Carpa plegable 3x3 para fiestas',
    description:
      'Carpa de 3 x 3 m con paredes laterales y bolsa de transporte. Se monta en 10 minutos entre dos personas.',
    dailyPrice: 9,
    deposit: 50,
    neighborhood: 'Sants',
    address: 'Carrer de Sants, 210, 1º 2ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  // Otra entrega ofrecida (US-05.05, #480): objeto que solo usa la reserva de DEMO_OFFERED_DELIVERIES.
  // Ni en Sant Andreu, ni de Deporte, ni a 4 €/día o menos: los e2e de los filtros cuentan esos
  // resultados.
  {
    owner: 2,
    category: 'Electrónica',
    title: 'Proyector Epson Full HD',
    description:
      'Proyector Full HD con mando, cable HDMI y bolsa de transporte. Para ver pelis o presentar en casa.',
    dailyPrice: 8,
    deposit: 35,
    neighborhood: 'Sants',
    address: 'Carrer de Sants, 140, 2º 1ª',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 10/12/2026
  // Solo para el alquiler devuelto ayer de DEMO_RESERVATIONS (US-09.05, e2e de #516): ningún otro
  // e2e lo usa. Como la carpa: ni en Sant Andreu, ni de Deporte, ni a 4 €/día o menos.
  {
    owner: 2,
    category: 'Infantil',
    title: 'Trona de viaje plegable',
    description:
      'Trona de tela que se ata a cualquier silla y se pliega como una bolsa. Lavable y con arnés de cinco puntos.',
    dailyPrice: 5,
    deposit: 30,
    neighborhood: 'Les Corts',
    address: 'Travessera de les Corts, 150, 3º 1ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
  // Solo para el alquiler pagado en el armario de DEMO_RESERVATIONS (US-05.03, #646): ningún otro e2e
  // lo usa. Como la carpa: ni en Sant Andreu, ni de Deporte, ni a 4 €/día o menos.
  {
    owner: 0,
    category: 'Camping y viajes',
    title: 'Nevera portátil de 24 litros',
    description:
      'Nevera rígida con asa y dos acumuladores de frío. Mantiene la comida fresca un día entero de playa o de excursión.',
    dailyPrice: 6,
    deposit: 30,
    neighborhood: 'Sant Antoni',
    address: 'Carrer de Viladomat, 40, 1º 2ª',
    homeDelivery: false,
    riderDelivery: false,
    pickupPointDelivery: true,
    status: 'published',
  },
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
  // Solo para el alquiler en curso que se devuelve en el armario (US-05.08, #650): ningún otro e2e
  // lo usa. Como la carpa: ni en Sant Andreu, ni de Deporte, ni a 4 €/día o menos.
  {
    owner: 1,
    category: 'Camping y viajes',
    title: 'Hamaca de playa plegable',
    description:
      'Hamaca de aluminio con cinco posiciones y almohada. Pesa menos de 3 kg y se lleva como una mochila.',
    dailyPrice: 5,
    deposit: 20,
    neighborhood: 'La Barceloneta',
    address: 'Carrer de la Maquinista, 12, 2º 1ª',
    homeDelivery: false,
    riderDelivery: false,
    pickupPointDelivery: true,
    status: 'published',
  },
  // Solo para el segundo alquiler «En curso» de DEMO_RESERVATIONS (US-09.04, #642): ningún otro e2e
  // lo usa. Como la carpa: ni en Sant Andreu, ni de Deporte, ni a 4 €/día o menos.
  {
    owner: 0,
    category: 'Hogar y jardín',
    title: 'Cafetera italiana para 6 tazas',
    description:
      'Cafetera de aluminio para 6 tazas, con la junta y el filtro nuevos. Para gas y vitrocerámica.',
    dailyPrice: 5,
    deposit: 25,
    neighborhood: 'Horta',
    address: 'Carrer d’Horta, 30, 2º 1ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  // Solo para el alquiler devuelto en el armario de la Biblioteca Poblenou (US-05.09, #593 · tarea
  // #679): ningún otro e2e lo usa. Como la carpa: ni en Sant Andreu, ni de Deporte, ni a 4 €/día o
  // menos; y sin palabras que busquen los e2e (tienda, taladro, silla…).
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  {
    owner: 0,
    category: 'Camping y viajes',
    title: 'Saco de dormir de plumas',
    description:
      'Saco de plumas de ganso para noches de hasta 0 ºC, con funda de compresión. Pesa menos de 1 kg.',
    dailyPrice: 5,
    deposit: 25,
    neighborhood: 'Poblenou',
    address: 'Rambla del Poblenou, 80, 2º 1ª',
    homeDelivery: false,
    riderDelivery: false,
    pickupPointDelivery: true,
    status: 'published',
  },
  // Tarea #778: patinete para pedir más días. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // Solo para el alquiler «En curso» de bruno al que se piden más días (US-04.06, #65) y la reserva
  // pagada de vecino3 que ocupa los días +4 y +5 (DEMO_NEIGHBOUR_RESERVATIONS): ningún otro e2e lo
  // usa. Como la carpa: ni en Sant Andreu, ni de Deporte, ni a 4 €/día o menos.
  {
    owner: 2,
    category: 'Electrónica',
    title: 'Patinete eléctrico plegable',
    description:
      'Patinete eléctrico con 25 km de autonomía, luces y cargador. Se pliega en un segundo y cabe en el maletero.',
    dailyPrice: 10,
    deposit: 60,
    neighborhood: 'Sants',
    address: 'Carrer de Sants, 96, 3º 1ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  // Tarea #781: objetos de las ampliaciones por responder. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // Solo para los alquileres «En curso» de bruno con una ampliación pendiente (US-04.10, #590:
  // DEMO_EXTENSIONS): ningún otro e2e los usa. Como la carpa: ni en Sant Andreu, ni de Deporte, ni a
  // 4 €/día o menos.
  {
    owner: 2,
    category: 'Electrónica',
    title: 'Cámara réflex Canon EOS',
    description:
      'Cámara réflex de 24 MP con objetivo 18-55 mm, dos baterías, cargador y tarjeta de 64 GB.',
    dailyPrice: 12,
    deposit: 80,
    neighborhood: 'Sants',
    address: 'Carrer de Sants, 112, 1º 2ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 2,
    category: 'Fiestas y eventos',
    title: 'Juego de mesa y sillas plegables',
    description:
      'Mesa plegable de 180 cm y seis sillas a juego. Caben en el maletero de un coche pequeño.',
    dailyPrice: 8,
    deposit: 30,
    neighborhood: 'Les Corts',
    address: 'Carrer de Numància, 140, 4º 1ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 2,
    category: 'Electrónica',
    title: 'Consola Nintendo Switch con dos mandos',
    description:
      'Consola con base para la tele, dos mandos y tres juegos para jugar en familia.',
    dailyPrice: 9,
    deposit: 70,
    neighborhood: 'Sants',
    address: 'Carrer de Sant Antoni, 25, 2º 1ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  // Tarea #770: para pedir un rider de vuelta (US-05.10, #733). Solo por rider.
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  {
    owner: 0,
    category: 'Hogar y jardín',
    title: 'Máquina de raclette para 6',
    description:
      'Raclette eléctrica con plancha de piedra y seis sartenes. Ideal para una cena con amigos.',
    dailyPrice: 7,
    deposit: 30,
    neighborhood: 'Gràcia',
    address: 'Carrer de Verdi, 12, 1º 2ª',
    homeDelivery: false,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  // Solo para el alquiler pagado con el objeto ya en el armario (US-05.07, #668): ningún otro e2e lo
  // usa. Como la carpa: ni en Sant Andreu, ni de Deporte, ni a 4 €/día o menos.
  {
    owner: 0,
    category: 'Camping y viajes',
    title: 'Mochila de trekking de 40 litros',
    description:
      'Mochila con espalda ventilada, funda para la lluvia y bolsillo para la bolsa de agua. Ideal para salidas de un fin de semana.',
    dailyPrice: 5,
    deposit: 25,
    neighborhood: 'Sants',
    address: 'Carrer de Sant Antoni, 18, 3º 2ª',
    homeDelivery: false,
    riderDelivery: false,
    pickupPointDelivery: true,
    status: 'published',
  },
];

// Solicitudes de alquiler de ejemplo (US-04.02 a US-04.04). Con ellas, «Mis solicitudes» no sale
// vacía y se puede aceptar o rechazar sin tener que crear antes una solicitud. Los índices son los
// de la lista de usuarios (0 = ana o laura, 1 = bruno o jordi). Las fechas son días a partir de
// hoy, para que nunca queden en el pasado. Las dos pendientes de «Taladro» y «Carro» son para
// los e2e de aceptar (#177) y rechazar (#178): cada vez que se ejecuta el seed, vuelven a estar
// pendientes.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 03/11/2026
// Entrega elegida en cada solicitud (US-05.01, #281). La tarifa del rider no se escribe aquí: la
// calcula el seed con la misma función que la API. Los puntos de recogida (los crea la migración
// crea_punto_recogida_y_entrega) se buscan por nombre.
export type DemoDelivery =
  | { mode: 'home' }
  | {
      mode: 'rider';
      // null = «Lo antes posible».
      slot: string | null;
      address: string;
      neighborhood: string;
    }
  | { mode: 'pickup_point'; pickupPoint: string };

export interface DemoReservation {
  item: { owner: number; title: string };
  renter: number;
  delivery: DemoDelivery;
  startInDays: number;
  days: number;
  status:
    | 'pending'
    | 'accepted'
    | 'rejected'
    | 'paid'
    | 'in_progress'
    | 'finished'
    | 'cancelled';
  // El rider aceptado de la demo ya ha aceptado el trabajo (US-05.02, #288). Se asigna al final del
  // seed, después de crear los riders (assignDemoRider).
  riderAssigned?: true;
  // Solo en las canceladas (US-04.05, #308): quién la canceló (índice de usuario) y la penalización
  // que se aplicó. Se guarda como una cancelación hecha por la API: con el pago reembolsado.
  cancellation?: { by: number; penaltyPercent: 0 | 35 | 100 };
  // El propietario ya ha subido y confirmado las fotos del estado antes de entregar (US-09.02,
  // #454): sin ellas, ni «Ya tengo el objeto» ni la recogida del rider funcionan. Las pagadas sin
  // esta marca sirven para enseñar cómo se suben.
  deliveryPhotos?: true;
  // Devuelta el día antes de cargar el seed, con las fotos de la devolución confirmadas (US-09.03,
  // #455): sirve para enseñar la comparación con las de la entrega.
  returnPhotos?: true;
  // Ya devuelta y con una incidencia abierta del propietario (US-11.04, #457), para resolverla en el
  // panel. La fianza está cobrada. Repetir el seed la deja otra vez abierta.
  incident?: {
    type: 'damage' | 'late_return' | 'no_return';
    description: string;
  };
  // Solo en las finalizadas (US-09.05, #477): se devolvió ayer, no hay incidencia y la fianza sigue
  // retenida o cobrada, así que el propietario aún puede pulsar «Ha vuelto en buen estado».
  returned?: true;
  // Tarea #770: solo en las que están en curso con rider (US-05.10). El rider de la demo hizo la ida
  // el día de inicio (deliverDemoRiderRentals, después de crear los riders).
  riderDelivered?: true;
  // El objeto ya está dentro de la taquilla 1 del punto de recogida (US-05.07, #668): en las pagadas,
  // lo dejó el propietario (ida); en las en curso, quien alquila (vuelta). Así la demo empieza en
  // «Mostrar el código» sin pasar antes por quien lo deja. En las finalizadas (US-05.09, #679), quien
  // alquila lo devolvió hace una hora y eso la finalizó (bug #738): la fianza ya está cobrada.
  lockerDeposited?: true;
  // Tarea #884 (TR-13): claves fijas de las fotos del estado, en lugar de las del objeto. Solo las
  // usan los alquileres recién devueltos del seed de la demo (DEMO_RECENT_RETURNS); el script
  // subir-fotos-estado-demo.mjs sube a esas claves las fotos de verdad.
  statePhotoKeys?: { delivery: readonly string[]; return: readonly string[] };
}

export const DEMO_RESERVATIONS: readonly DemoReservation[] = [
  {
    item: { owner: 0, title: 'Taladro percutor Bosch' },
    renter: 1,
    delivery: {
      mode: 'rider',
      slot: '11:00-13:00',
      address: 'Carrer de Pallars, 120, 3º 1ª',
      neighborhood: 'Poblenou',
    },
    startInDays: 7,
    days: 3,
    status: 'pending',
  },
  {
    item: { owner: 0, title: 'Carro de la compra plegable' },
    renter: 1,
    delivery: { mode: 'pickup_point', pickupPoint: 'Biblioteca Jaume Fuster' },
    startInDays: 10,
    days: 2,
    status: 'pending',
  },
  {
    item: { owner: 0, title: 'Escalera de aluminio de 3 peldaños' },
    renter: 1,
    delivery: { mode: 'home' },
    startInDays: 14,
    days: 2,
    status: 'accepted',
  },
  {
    item: { owner: 1, title: 'Proyector Full HD' },
    renter: 0,
    delivery: {
      mode: 'rider',
      slot: null,
      address: "Carrer del Torrent de l'Olla, 150, 2º",
      neighborhood: 'Gràcia',
    },
    startInDays: 5,
    days: 1,
    status: 'pending',
  },
  {
    item: { owner: 1, title: 'Altavoz Bluetooth JBL' },
    renter: 0,
    delivery: {
      mode: 'pickup_point',
      pickupPoint: 'Biblioteca Poblenou - Manuel Arranz',
    },
    startInDays: 3,
    days: 2,
    status: 'rejected',
  },
  // Pagada (US-07.01, #284): ana ya la ha pagado y la fianza está retenida. En el seguimiento
  // (US-05.02, #288), ana marca «Ya tengo el objeto» y después «He devuelto el objeto».
  {
    item: { owner: 1, title: 'Bicicleta de montaña talla M' },
    renter: 0,
    // La bici solo se ofrece en punto de recogida (US-05.01).
    delivery: { mode: 'pickup_point', pickupPoint: 'Biblioteca Jaume Fuster' },
    // Empieza hoy: el objeto solo se entrega desde la fecha de inicio (bug #737). Generado con
    // asistencia de IA – revisado por Alex, 14/12/2026
    startInDays: 0,
    days: 2,
    status: 'paid',
    deliveryPhotos: true,
  },
  // Finalizada y sin valorar (US-08.01, #295): ana puede valorarla en la demo. Con las fotos del
  // estado de la entrega y de la devolución (US-09.03, #455). Devuelta ayer y con una incidencia
  // abierta (US-11.04, #457): el admin la resuelve en el panel.
  {
    item: { owner: 1, title: 'Máquina de palomitas' },
    renter: 0,
    delivery: { mode: 'home' },
    startInDays: -6,
    days: 2,
    status: 'finished',
    deliveryPhotos: true,
    returnPhotos: true,
    incident: {
      type: 'damage',
      description: 'La máquina ha vuelto con la tapa rota y no cierra.',
    },
  },
  // Pagada con entrega en el domicilio del dueño (US-05.02, #288): el arrendatario marca «Ya tengo
  // el objeto» y después «He devuelto el objeto».
  {
    item: { owner: 2, title: 'Cortacésped eléctrico' },
    renter: 1,
    delivery: { mode: 'home' },
    // Empieza hoy: el objeto solo se entrega desde la fecha de inicio (bug #737).
    startInDays: 0,
    days: 2,
    status: 'paid',
    deliveryPhotos: true,
  },
  // Pagada con rider y el rider de la demo ya asignado (US-05.02, #288): el rider avanza los pasos
  // y el arrendatario le enseña el código.
  {
    item: { owner: 2, title: 'Hidrolimpiadora Kärcher' },
    renter: 1,
    delivery: {
      mode: 'rider',
      slot: '09:00-11:00',
      address: 'Carrer de Pallars, 120, 3º 1ª',
      neighborhood: 'Poblenou',
    },
    // Empieza hoy: el rider solo recoge el objeto desde la fecha de inicio (bug #737).
    startInDays: 0,
    days: 2,
    status: 'paid',
    deliveryPhotos: true,
    riderAssigned: true,
  },
  // Fotos del estado (US-09.02, #454): la tabla de paddle no tiene las fotos de la entrega, así que
  // marta puede enseñar cómo se suben y se confirman antes de que se cancele en la demo de cancelar.
  // Cancelación (US-04.05, #308). Dos pagadas de jordi a marta (en local, de bruno a ana) que solo
  // usa cancelar, para no pisarse con los e2e del seguimiento (US-05.02), que hacen avanzar la bici
  // y la hidrolimpiadora, ni con el de retirar, que retira la «Máquina de palomitas». La tabla de
  // paddle, a 12 días, se cancela gratis; la silla, a 4 días, cuesta el 35 %.
  {
    item: { owner: 2, title: 'Tabla de paddle surf hinchable' },
    renter: 1,
    delivery: {
      mode: 'pickup_point',
      pickupPoint: 'Biblioteca Ignasi Iglésias - Can Fabra',
    },
    startInDays: 12,
    days: 2,
    status: 'paid',
  },
  {
    item: { owner: 2, title: 'Silla de coche para bebé' },
    renter: 1,
    delivery: { mode: 'home' },
    startInDays: 4,
    days: 2,
    status: 'paid',
  },
  // Ya cancelada por el arrendatario (bruno) a 6 días: el 35 % de 16 € son 5,60 € para ana, y a
  // bruno se le devuelven 10,40 €. Las dos personas la ven «Cancelada» en «Mis solicitudes».
  {
    item: { owner: 0, title: 'Tienda de campaña para 4 personas' },
    renter: 1,
    delivery: { mode: 'pickup_point', pickupPoint: 'Biblioteca Jaume Fuster' },
    startInDays: 6,
    days: 2,
    status: 'cancelled',
    cancellation: { by: 1, penaltyPercent: 35 },
  },
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 08/12/2026
  // En curso (US-09.01, #456): empezó ayer, bruno (jordi en la demo) ya tiene la carpa y ana (marta)
  // puede abrir una incidencia desde «Recibidas». Es para el e2e de abrir incidencia (#512): desde
  // US-09.02 no se puede crear por la API, porque «Ya tengo el objeto» pide las fotos de la entrega
  // confirmadas. Ningún otro e2e debe usarla. Repetir el seed borra la incidencia y la deja igual.
  {
    item: { owner: 2, title: 'Carpa plegable 3x3 para fiestas' },
    renter: 1,
    delivery: { mode: 'home' },
    startInDays: -1,
    days: 3,
    status: 'in_progress',
  },
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
  // En curso (US-09.04, #642): empezó ayer y bruno (jordi en la demo) ya tiene la cafetera de ana
  // (laura), así que puede abrir una incidencia como arrendatario desde «Enviadas» («Ha llegado
  // dañado» o «No ha llegado»). Es para el e2e de la historia: ningún otro e2e debe usarla. Repetir
  // el seed borra la incidencia y la deja igual, como la carpa.
  {
    item: { owner: 0, title: 'Cafetera italiana para 6 tazas' },
    renter: 1,
    delivery: { mode: 'home' },
    startInDays: -1,
    days: 3,
    status: 'in_progress',
  },
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 10/12/2026
  // Devuelta ayer (US-09.05, #477): bruno (jordi en la demo) ya ha devuelto la trona, no hay
  // incidencia y la fianza sigue cobrada, así que ana (marta) puede pulsar «Ha vuelto en buen estado»
  // en «Recibidas». Es para el e2e de #516: no se puede crear por la API, porque «Ya tengo el objeto»
  // pide las fotos de la entrega confirmadas. Ningún otro e2e debe usarla. Repetir el seed vuelve a
  // dejar la fianza cobrada.
  {
    item: { owner: 2, title: 'Trona de viaje plegable' },
    renter: 1,
    delivery: { mode: 'home' },
    startInDays: -3,
    days: 3,
    status: 'finished',
    deliveryPhotos: true,
    returned: true,
  },
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
  // Pagada en punto de recogida y con las fotos de la entrega confirmadas (US-05.03, #646): ana
  // (laura en la demo) puede pedir una taquilla del armario del Mercat de Sant Antoni, dejar la
  // nevera y bruno (jordi) la ve dentro. Es el único alquiler del seed en ese punto, así que sus
  // 4 taquillas están libres. Ningún otro e2e debe usarla. Repetir el seed borra las taquillas.
  {
    item: { owner: 0, title: 'Nevera portátil de 24 litros' },
    renter: 1,
    delivery: { mode: 'pickup_point', pickupPoint: 'Mercat de Sant Antoni' },
    startInDays: 5,
    days: 3,
    status: 'paid',
    deliveryPhotos: true,
  },
  // Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
  // En curso en punto de recogida (US-05.08, #650): empezó ayer y ana (laura en la demo) ya tiene la
  // hamaca de bruno (jordi), así que la devuelve en el armario del Mercat de la Barceloneta y bruno
  // la recoge. Es el único alquiler del seed en ese punto: sus 4 taquillas están libres. Ningún otro
  // e2e debe usarla. Repetir el seed borra las taquillas y la deja otra vez en curso.
  {
    item: { owner: 1, title: 'Hamaca de playa plegable' },
    renter: 0,
    delivery: { mode: 'pickup_point', pickupPoint: 'Mercat de la Barceloneta' },
    startInDays: -1,
    days: 3,
    status: 'in_progress',
  },
  // Tarea #778: alquiler al que se piden más días. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // En curso (US-04.06, #65): empezó ayer y acaba mañana; bruno (jordi en la demo) ya tiene el
  // patinete de ana (marta) y puede pulsar «Pedir más días» en «Enviadas». Sin pasarela: la
  // ampliación se guarda sin bloqueo. Es para el e2e de la historia (S3-T104): ningún otro e2e debe
  // usarla. Repetir el seed la deja otra vez en curso y borra sus ampliaciones.
  {
    item: { owner: 2, title: 'Patinete eléctrico plegable' },
    renter: 1,
    delivery: { mode: 'home' },
    startInDays: -1,
    days: 3,
    status: 'in_progress',
  }, // Tarea #781: alquileres con una ampliación por responder. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  // En curso (US-04.10, #590), de ana (marta en la demo) a bruno (jordi): cada uno con la ampliación
  // pendiente de DEMO_EXTENSIONS. La cámara y las mesas empezaron ayer y acaban mañana; la consola
  // acabó ayer y bruno aún no la ha devuelto. Para el e2e de la historia (S3-T107): ningún otro e2e
  // debe usarlos. Repetir el seed los deja otra vez en curso con la fecha de fin original.
  {
    item: { owner: 2, title: 'Cámara réflex Canon EOS' },
    renter: 1,
    delivery: { mode: 'home' },
    startInDays: -1,
    days: 3,
    status: 'in_progress',
  },
  {
    item: { owner: 2, title: 'Juego de mesa y sillas plegables' },
    renter: 1,
    delivery: { mode: 'home' },
    startInDays: -1,
    days: 3,
    status: 'in_progress',
  },
  {
    item: { owner: 2, title: 'Consola Nintendo Switch con dos mandos' },
    renter: 1,
    delivery: { mode: 'home' },
    startInDays: -4,
    days: 4,
    status: 'in_progress',
  },
  // Tarea #770: en curso con rider (US-05.10, #733): empezó ayer y el rider de la demo (dani en
  // local) le llevó a bruno (jordi) la raclette de ana (laura). bruno pide un rider para devolverla
  // (y US-10.05, #734, la devuelve con oscar). No se siembra la vuelta: saldría en «Disponibles» de
  // todos los specs de riders. Solo la usan los e2e de esas dos historias. Repetir el seed borra la
  // vuelta y la deja otra vez en curso. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  {
    item: { owner: 0, title: 'Máquina de raclette para 6' },
    renter: 1,
    delivery: {
      mode: 'rider',
      slot: null,
      address: 'Carrer de Pallars, 120, 3º 1ª',
      neighborhood: 'Poblenou',
    },
    startInDays: -1,
    days: 3,
    status: 'in_progress',
    deliveryPhotos: true,
    riderDelivered: true,
  },
  // Pagada en punto de recogida con la mochila ya dentro de la taquilla 1 del Centre Cívic Cotxeres
  // de Sants (US-05.07, #668): bruno (jordi en la demo) pulsa «Mostrar el código» en «Entrega de
  // Mochila…» y lo escribe en la pantalla del armario. Es el único alquiler del seed en ese punto.
  // Ningún otro e2e debe usarla. Repetir el seed vuelve a dejar la mochila dentro y sin código.
  {
    item: { owner: 0, title: 'Mochila de trekking de 40 litros' },
    renter: 1,
    delivery: {
      mode: 'pickup_point',
      pickupPoint: 'Centre Cívic Cotxeres de Sants',
    },
    startInDays: 2,
    days: 3,
    status: 'paid',
    deliveryPhotos: true,
    lockerDeposited: true,
  },
  // Finalizada al dejar el saco en la taquilla 1 de la Biblioteca Poblenou - Manuel Arranz hace una
  // hora (US-05.09, #593 · tarea #679; desde el bug #738 dejarlo la finaliza): ana (laura en la demo)
  // pulsa «Mostrar el código» en «Entrega de Saco…» y lo escribe en la pantalla del armario. En ese
  // punto solo hay una reserva rechazada, sin taquillas. Ningún otro e2e debe usarla. Repetir el seed
  // vuelve a dejar el saco dentro y sin código. No es la hamaca (#592) ni la mochila (#591).
  // Generado con asistencia de IA – revisado por Alex, 14/12/2026
  {
    item: { owner: 0, title: 'Saco de dormir de plumas' },
    renter: 1,
    delivery: {
      mode: 'pickup_point',
      pickupPoint: 'Biblioteca Poblenou - Manuel Arranz',
    },
    startInDays: -2,
    days: 3,
    status: 'finished',
    deliveryPhotos: true,
    lockerDeposited: true,
  },
];

// Demanda de fechas en el calendario (US-04.07, #311). Seis vecinos tienen solicitudes pendientes
// de la «Bicicleta de montaña talla M» (de bruno o jordi) que se solapan, para que en la demo se
// vean todos los niveles. No es la «Máquina de palomitas»: la retira un e2e, y las pendientes lo
// impedirían. Contando desde hoy: el día 8 tiene 1 (poca), el 9 tiene 2 (poca), el 10
// tiene 6 (mucha), el 11 tiene 4 (media) y el 12 tiene 2 (poca).
// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 12/11/2026
export const DEMO_DEMAND_ITEM = {
  owner: 1,
  title: 'Bicicleta de montaña talla M',
};

export const DEMO_DEMAND_REQUESTS: readonly {
  startInDays: number;
  days: number;
}[] = [
  { startInDays: 8, days: 5 },
  { startInDays: 9, days: 3 },
  { startInDays: 10, days: 1 },
  { startInDays: 10, days: 2 },
  { startInDays: 10, days: 3 },
  { startInDays: 10, days: 1 },
];

// Tarea #778: reserva de un vecino que ocupa días. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Reservas ya pagadas de vecinos de DEMO_DEMAND_REQUESTS (índice en esa lista: 2 = vecino3). La del
// patinete ocupa los días +4 y +5 y deja libres el +2 y el +3: al pedir más días del alquiler de
// bruno (US-04.06, #65) se ve el error «El objeto no está disponible en esas fechas.». Repetir el
// seed la deja igual.
export interface DemoNeighbourReservation {
  item: { owner: number; title: string };
  neighbour: number;
  delivery: DemoDelivery;
  startInDays: number;
  days: number;
  status: 'paid';
}

export const DEMO_NEIGHBOUR_RESERVATIONS: readonly DemoNeighbourReservation[] =
  [
    {
      item: { owner: 2, title: 'Patinete eléctrico plegable' },
      neighbour: 2,
      delivery: { mode: 'home' },
      startInDays: 4,
      days: 2,
      status: 'paid',
    },
  ];

// Tarea #781: ampliaciones por responder. Generado con asistencia de IA – revisado por Alex, 14/12/2026
// Ampliaciones pendientes de los alquileres en curso de DEMO_RESERVATIONS (US-04.10, #590), que
// bruno (jordi) ha pedido a ana (marta). `newEndInDays` es la nueva fecha de fin contando desde hoy;
// el importe sale de los días de más por el precio por día. `hoursAgo` es cuándo la pidió (plazo de
// 48 h desde entonces) y `notice`, si ana tiene el aviso sin leer para entrar desde la campana.
// - Cámara: para aceptar. Mesas: para rechazar. Consola: el alquiler ya acabó, así que caduca al
//   leer «Mis solicitudes» (por la fecha de fin, aunque el plazo de 48 h acaba mañana).
export interface DemoExtension {
  item: { owner: number; title: string };
  renter: number;
  newEndInDays: number;
  hoursAgo: number;
  notice?: true;
}

export const DEMO_EXTENSIONS: readonly DemoExtension[] = [
  {
    item: { owner: 2, title: 'Cámara réflex Canon EOS' },
    renter: 1,
    newEndInDays: 3,
    hoursAgo: 1,
    notice: true,
  },
  {
    item: { owner: 2, title: 'Juego de mesa y sillas plegables' },
    renter: 1,
    newEndInDays: 2,
    hoursAgo: 1,
  },
  {
    item: { owner: 2, title: 'Consola Nintendo Switch con dos mandos' },
    renter: 1,
    newEndInDays: 1,
    // La pidió ayer, el último día del alquiler: el plazo de 48 h acaba mañana.
    hoursAgo: 24,
  },
];

// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 13/11/2026
// Objetos de DEMO_ITEMS retirados por el admin (US-11.03), con el motivo que ve su propietario.
export interface DemoModeration {
  item: { owner: number; title: string };
  reason: 'scam' | 'prohibited' | 'misleading' | 'other';
  details: string;
}

export const DEMO_MODERATIONS: readonly DemoModeration[] = [
  {
    item: { owner: 1, title: 'Reloj de lujo a mitad de precio' },
    reason: 'scam',
    details: 'El anuncio parece una estafa: marca de lujo a un precio irreal.',
  },
];

// Trabajos del rider (US-10.01, #292): reservas pagadas con entrega por rider y sin rider, que ven
// todos los riders aceptados en «Trabajos». Las hacen dos vecinos de DEMO_DEMAND_REQUESTS (índice
// en esa lista: 4 = vecino5, 5 = vecino6) sobre objetos que no usa ningún otro e2e. Son para los
// e2e de US-10.01 (T19, #294): aceptar uno y después otro, o que dos riders acepten el mismo.
// Repetir el seed las vuelve a dejar sin rider y con la entrega pendiente.
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 21/11/2026
export interface DemoRiderJob {
  item: { owner: number; title: string };
  neighbour: number;
  delivery: Extract<DemoDelivery, { mode: 'rider' }>;
  startInDays: number;
  days: number;
}

export const DEMO_RIDER_JOBS: readonly DemoRiderJob[] = [
  {
    item: { owner: 2, title: 'Máquina de coser Singer' },
    neighbour: 4,
    delivery: {
      mode: 'rider',
      slot: null,
      address: 'Carrer de Verdi, 80, 1º 2ª',
      neighborhood: 'Gràcia',
    },
    startInDays: 1,
    days: 2,
  },
  {
    item: { owner: 2, title: 'Barbacoa de carbón portátil' },
    neighbour: 5,
    delivery: {
      mode: 'rider',
      slot: '17:00-19:00',
      address: 'Carrer de Pujades, 150, 3º',
      neighborhood: 'Poblenou',
    },
    startInDays: 2,
    days: 1,
  },
];

// Entregas ya hechas por el rider aceptado de la demo (US-10.02, #604): alquileres de un día ya
// finalizados, con rider, entregados a las 11:00 (hora de Madrid) del día de inicio y devueltos
// esa misma tarde. Repartidos en varias semanas y meses para que se vean «Hechas» y las ganancias
// (US-10.04). Los hacen vecino1, vecino2 y vecino3 (índices en DEMO_DEMAND_REQUESTS) sobre el
// «Proyector Epson», que no usa ningún e2e, y la Singer y la Barbacoa, que los e2e de trabajos solo
// buscan entre los disponibles. Cada par objeto–vecino va una sola vez, porque el seed guarda como
// mucho una reserva por objeto y arrendatario.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
export const DEMO_RIDER_DELIVERIES: readonly DemoRiderJob[] = [
  {
    item: { owner: 2, title: 'Proyector Epson Full HD' },
    neighbour: 0,
    delivery: {
      mode: 'rider',
      slot: '10:00-12:00',
      address: 'Carrer de Sants, 210, 4º 1ª',
      neighborhood: 'Sants',
    },
    startInDays: -2,
    days: 1,
  },
  {
    item: { owner: 2, title: 'Máquina de coser Singer' },
    neighbour: 1,
    delivery: {
      mode: 'rider',
      slot: null,
      address: 'Carrer de Verdi, 34, 2º',
      neighborhood: 'Gràcia',
    },
    startInDays: -5,
    days: 1,
  },
  {
    item: { owner: 2, title: 'Proyector Epson Full HD' },
    neighbour: 2,
    delivery: {
      mode: 'rider',
      slot: '10:00-12:00',
      address: 'Carrer de Pujades, 90, 1º',
      neighborhood: 'Poblenou',
    },
    startInDays: -12,
    days: 1,
  },
  {
    item: { owner: 2, title: 'Barbacoa de carbón portátil' },
    neighbour: 0,
    delivery: {
      mode: 'rider',
      slot: '10:00-12:00',
      address: 'Carrer de Sants, 210, 4º 1ª',
      neighborhood: 'Sants',
    },
    startInDays: -26,
    days: 1,
  },
  {
    item: { owner: 2, title: 'Proyector Epson Full HD' },
    neighbour: 1,
    delivery: {
      mode: 'rider',
      slot: null,
      address: 'Carrer de Verdi, 34, 2º',
      neighborhood: 'Gràcia',
    },
    startInDays: -40,
    days: 1,
  },
  {
    item: { owner: 2, title: 'Máquina de coser Singer' },
    neighbour: 2,
    delivery: {
      mode: 'rider',
      slot: '10:00-12:00',
      address: 'Carrer de Pujades, 90, 1º',
      neighborhood: 'Poblenou',
    },
    startInDays: -70,
    days: 1,
  },
];

// Otra entrega ofrecida (US-05.05, #480): una reserva pagada, por rider, que ningún rider ha
// aceptado y en la que el propietario ya ha ofrecido otra entrega. La hace vecino4 (índice 3 en
// DEMO_DEMAND_REQUESTS) sobre un objeto que no usa ningún otro e2e: al entrar como vecino4, «Mis
// solicitudes» enseña «Elegir entrega». Repetir el seed vuelve a dejar la oferta sin elegir (con
// el modo de rider, la tarifa cobrada, y sin la cancelación ni los avisos de elegir).
// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 04/12/2026
export interface DemoOfferedDelivery extends Omit<DemoRiderJob, 'delivery'> {
  delivery: Extract<DemoDelivery, { mode: 'rider' }>;
  offeredModes: ('home' | 'pickup_point')[];
}

export const DEMO_OFFERED_DELIVERIES: readonly DemoOfferedDelivery[] = [
  {
    item: { owner: 2, title: 'Proyector Epson Full HD' },
    neighbour: 3,
    delivery: {
      mode: 'rider',
      slot: null,
      address: 'Carrer de Verdi, 80, 1º 2ª',
      neighborhood: 'Gràcia',
    },
    startInDays: 1,
    days: 1,
    offeredModes: ['home', 'pickup_point'],
  },
];

// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 04/12/2026
// Conversación de la demo (US-06.01, #487): el usuario `requester` pregunta al propietario del
// objeto. `fromRequester` dice quién escribe cada mensaje y `minutesAgo`, hace cuánto.
export interface DemoConversation {
  item: { owner: number; title: string };
  requester: number;
  messages: readonly {
    fromRequester: boolean;
    text: string;
    minutesAgo: number;
  }[];
}

export const DEMO_CONVERSATION: DemoConversation = {
  item: { owner: 0, title: 'Taladro percutor Bosch' },
  requester: 1,
  messages: [
    {
      fromRequester: true,
      text: '¡Hola! ¿A qué hora te iría bien que lo recogiera?',
      minutesAgo: 90,
    },
    {
      fromRequester: false,
      text: 'Sobre las cinco de la tarde, si te va bien.',
      minutesAgo: 82,
    },
    {
      fromRequester: true,
      text: 'Perfecto. ¿Incluye las brocas?',
      minutesAgo: 80,
    },
  ],
};

// Favoritos de la demo (US-02.06, #597): el usuario `user` ha guardado estos objetos.
// `minutesAgo` fija el orden de «Mis favoritos» (del último guardado al primero). La tienda de
// campaña está pausada: así se ve cómo sale un favorito pausado (US-02.07).
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
export interface DemoFavorites {
  user: number;
  items: readonly { owner: number; title: string; minutesAgo: number }[];
}

export const DEMO_FAVORITES: DemoFavorites = {
  user: 1,
  items: [
    { owner: 0, title: 'Escalera de aluminio de 3 peldaños', minutesAgo: 30 },
    { owner: 2, title: 'Cortacésped eléctrico', minutesAgo: 120 },
    { owner: 0, title: 'Tienda de campaña para 4 personas', minutesAgo: 600 },
  ],
};

// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai, 14/12/2026
// Solo para `devolucion-rider.spec.ts` (US-10.05, #777): un alquiler en curso con rider y sin vuelta,
// con usuarios y objeto propios, para que el spec pueda finalizarlo sin tocar la raclette de ana y
// bruno (la usa `devolver-con-rider.spec.ts`) ni cambiar las listas y cifras de otros specs. El objeto
// va pausado, así que no sale en búsquedas, mapa ni filtros. Solo lo siembra seed.ts, no el de la
// demo. Índices: 0 = propietario y 1 = arrendatario. Repetir el seed lo deja otra vez en curso y sin vuelta.
export const DEV_RETURN_ITEM: DemoItem = {
  owner: 0,
  category: 'Hogar y jardín',
  title: 'Freidora de aire de 5 litros',
  description:
    'Freidora de aire con cesta antiadherente, solo para el e2e de la vuelta con rider.',
  dailyPrice: 4,
  deposit: 20,
  neighborhood: 'Sants',
  address: 'Carrer de Galileu, 40, 1º 1ª',
  homeDelivery: false,
  riderDelivery: true,
  pickupPointDelivery: false,
  status: 'paused',
};

export const DEV_RETURN_RESERVATION: DemoReservation = {
  item: { owner: 0, title: DEV_RETURN_ITEM.title },
  renter: 1,
  delivery: {
    mode: 'rider',
    slot: null,
    address: 'Carrer de Floridablanca, 77, 2º 3ª',
    neighborhood: 'Sant Antoni',
  },
  startInDays: -1,
  days: 3,
  status: 'in_progress',
  deliveryPhotos: true,
};

// ---------------------------------------------------------------------------------------------
// TR-13 · Datos de demo de una app viva (tarea #884). Solo los usa el seed de la demo
// (seed-demo.ts), nunca el de desarrollo (seed.ts) ni los e2e: así no cambian sus listas ni cifras.
// Generado con asistencia de IA – revisado por Alex, 15/12/2026
// ---------------------------------------------------------------------------------------------

// Más objetos en barrios que aún no salen en el mapa ni en la búsqueda. Índices de propietario:
// 0 = laura, 1 = jordi, 2 = marta.
export const DEMO_LIVE_ITEMS: readonly DemoItem[] = [
  {
    owner: 0,
    category: 'Herramientas y bricolaje',
    title: 'Lijadora orbital eléctrica',
    description:
      'Lijadora de 300 W con bolsa para el polvo y 20 discos de varios granos. Para muebles, puertas y parquet.',
    dailyPrice: 6,
    deposit: 35,
    neighborhood: 'Sagrada Família',
    address: 'Carrer de Sardenya, 310, 3º 2ª',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 0,
    category: 'Deporte',
    title: 'Kayak hinchable para dos',
    description:
      'Kayak biplaza con dos remos, hinchador y mochila. Se infla en 10 minutos y aguanta hasta 180 kg.',
    dailyPrice: 18,
    deposit: 120,
    neighborhood: 'Poble-sec',
    address: 'Carrer de Blai, 22, 1º 1ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 1,
    category: 'Otros',
    title: 'Guitarra acústica con funda',
    description:
      'Guitarra acústica de tamaño completo con funda acolchada, afinador y púas. Cuerdas cambiadas este mes.',
    dailyPrice: 7,
    deposit: 60,
    neighborhood: 'El Raval',
    address: 'Carrer de Joaquín Costa, 41, 2º 1ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 1,
    category: 'Electrónica',
    title: 'Cámara deportiva sumergible',
    description:
      'Cámara 4K con carcasa estanca hasta 30 m, arnés de pecho, soporte para casco y palo. Dos baterías.',
    dailyPrice: 9,
    deposit: 70,
    neighborhood: 'El Clot',
    address: 'Carrer del Clot, 120, 4º 2ª',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 1,
    category: 'Camping y viajes',
    title: 'Hornillo de camping de gas',
    description:
      'Hornillo de un fuego con encendido piezoeléctrico, cartucho de gas y cazo de aluminio. Cabe en la mochila.',
    dailyPrice: 4,
    deposit: 15,
    neighborhood: 'El Guinardó',
    address: 'Carrer de Pi i Molist, 15, 1º',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 2,
    category: 'Infantil',
    title: 'Cuna de viaje plegable',
    description:
      'Cuna de viaje con colchón y laterales de rejilla. Se pliega en una bolsa con asas; hasta 15 kg.',
    dailyPrice: 5,
    deposit: 40,
    neighborhood: 'Sarrià',
    address: 'Carrer Major de Sarrià, 64, 2º 2ª',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 2,
    category: 'Hogar y jardín',
    title: 'Robot de cocina multifunción',
    description:
      'Robot de cocina de 1.500 W con vaso de acero de 2 litros, cuchillas y recetario. Pica, amasa y cocina.',
    dailyPrice: 12,
    deposit: 90,
    neighborhood: 'Sant Gervasi - Galvany',
    address: 'Carrer de Calvet, 33, 5º 1ª',
    homeDelivery: true,
    riderDelivery: false,
    pickupPointDelivery: false,
    status: 'published',
  },
  {
    owner: 2,
    category: 'Fiestas y eventos',
    title: 'Equipo de karaoke con dos micrófonos',
    description:
      'Altavoz de karaoke con ruedas, luces y dos micrófonos inalámbricos. Se conecta al móvil por Bluetooth.',
    dailyPrice: 10,
    deposit: 50,
    neighborhood: 'La Sagrera',
    address: 'Carrer Gran de la Sagrera, 150, 1º 2ª',
    homeDelivery: true,
    riderDelivery: true,
    pickupPointDelivery: false,
    status: 'published',
  },
];

// Valoración de un alquiler terminado: la del arrendatario es del alquiler (al propietario) y la
// del propietario, al arrendatario (US-08.01 y US-08.02).
export interface DemoRatingText {
  score: 1 | 2 | 3 | 4 | 5;
  comment: string | null;
}

// Alquiler terminado hace semanas, con su pago cobrado y la fianza devuelta. Los índices de
// `item.owner` y `renter` son los de la lista de personas de la demo: 0 = laura, 1 = jordi,
// 2 = marta y 3 a 8 = vecino1 a vecino6. Cada par objeto–arrendatario va una sola vez y no se
// repite con ninguno de los catálogos de arriba, porque el seed guarda como mucho una reserva por
// objeto y arrendatario. `rider` es el usuario del rider aceptado que lo entregó (pau u ona).
export interface DemoHistoryRental {
  item: { owner: number; title: string };
  renter: number;
  delivery: DemoDelivery;
  startInDays: number;
  days: number;
  rider?: 'pau' | 'ona';
  renterRating?: DemoRatingText;
  ownerRating?: DemoRatingText;
}

export const DEMO_HISTORY: readonly DemoHistoryRental[] = [
  {
    item: { owner: 0, title: 'Taladro percutor Bosch' },
    renter: 3,
    delivery: { mode: 'home' },
    startInDays: -45,
    days: 2,
    renterRating: {
      score: 5,
      comment:
        'Todo perfecto. Laura me explicó cómo cambiar las brocas y me dejó tacos de sobra.',
    },
    ownerRating: { score: 5, comment: 'Puntual y lo devolvió limpio.' },
  },
  {
    item: { owner: 0, title: 'Taladro percutor Bosch' },
    renter: 4,
    delivery: {
      mode: 'rider',
      slot: '10:00-12:00',
      address: 'Carrer de Bailèn, 180, 2º 1ª',
      neighborhood: 'Gràcia',
    },
    startInDays: -24,
    days: 1,
    rider: 'pau',
    renterRating: {
      score: 4,
      comment:
        'Funciona muy bien. El maletín cierra un poco mal, pero nada grave.',
    },
    ownerRating: { score: 5, comment: null },
  },
  {
    item: { owner: 0, title: 'Taladro percutor Bosch' },
    renter: 2,
    delivery: { mode: 'home' },
    startInDays: -12,
    days: 2,
    renterRating: {
      score: 5,
      comment: 'Lo necesitaba para montar la cuna. Laura me lo dejó a punto.',
    },
    ownerRating: {
      score: 5,
      comment: 'Marta siempre cuida las cosas como si fueran suyas.',
    },
  },
  {
    item: { owner: 0, title: 'Escalera de aluminio de 3 peldaños' },
    renter: 6,
    delivery: { mode: 'home' },
    startInDays: -33,
    days: 1,
    renterRating: {
      score: 5,
      comment: 'Ligera y estable. Me salvó para pintar el techo.',
    },
    ownerRating: { score: 4, comment: 'Todo bien, llegó media hora tarde.' },
  },
  {
    item: { owner: 1, title: 'Proyector Full HD' },
    renter: 6,
    delivery: {
      mode: 'rider',
      slot: '19:00-21:00',
      address: 'Carrer de Sant Joan de Malta, 90, 3º',
      neighborhood: 'Sant Martí de Provençals',
    },
    startInDays: -38,
    days: 1,
    rider: 'ona',
    renterRating: {
      score: 5,
      comment:
        'Vimos la final en la terraza con los vecinos. Imagen muy nítida.',
    },
    ownerRating: { score: 5, comment: 'Un placer, repetiría.' },
  },
  {
    item: { owner: 1, title: 'Proyector Full HD' },
    renter: 2,
    delivery: { mode: 'home' },
    startInDays: -17,
    days: 2,
    renterRating: {
      score: 4,
      comment:
        'Muy bien para una sesión de cine en casa. El mando no traía pilas.',
    },
    ownerRating: { score: 5, comment: null },
  },
  {
    item: { owner: 1, title: 'Altavoz Bluetooth JBL' },
    renter: 8,
    delivery: {
      mode: 'pickup_point',
      pickupPoint: 'Biblioteca Poblenou - Manuel Arranz',
    },
    startInDays: -52,
    days: 2,
    renterRating: {
      score: 5,
      comment:
        'Recogerlo en la biblioteca fue comodísimo. La batería aguanta muchísimo.',
    },
    ownerRating: {
      score: 5,
      comment: 'Lo dejó cargado y en su funda. Gracias.',
    },
  },
  {
    item: { owner: 2, title: 'Cortacésped eléctrico' },
    renter: 0,
    delivery: { mode: 'home' },
    startInDays: -28,
    days: 1,
    renterRating: {
      score: 5,
      comment: 'Corta muy bien y la bolsa es grande. Marta muy amable.',
    },
    ownerRating: { score: 5, comment: 'Laura es de fiar, ¡cuando quieras!' },
  },
  {
    item: { owner: 2, title: 'Cortacésped eléctrico' },
    renter: 7,
    delivery: { mode: 'home' },
    startInDays: -60,
    days: 1,
    renterRating: {
      score: 3,
      comment: 'Cumple, pero el cable es corto y tuve que buscar un alargador.',
    },
    ownerRating: {
      score: 4,
      comment: 'Lo devolvió con algo de césped en la bolsa.',
    },
  },
  {
    item: { owner: 2, title: 'Hidrolimpiadora Kärcher' },
    renter: 8,
    delivery: {
      mode: 'rider',
      slot: '17:00-19:00',
      address: 'Carrer de Pujades, 150, 3º',
      neighborhood: 'Poblenou',
    },
    startInDays: -21,
    days: 1,
    rider: 'ona',
    renterRating: {
      score: 5,
      comment:
        'La terraza ha quedado como nueva. La rider llegó a la hora exacta.',
    },
    ownerRating: { score: 5, comment: null },
  },
  {
    item: { owner: 2, title: 'Silla de coche para bebé' },
    renter: 6,
    delivery: { mode: 'home' },
    startInDays: -47,
    days: 3,
    renterRating: {
      score: 5,
      comment:
        'Impecable y muy fácil de instalar con Isofix. Perfecta para la visita de mis nietos.',
    },
    ownerRating: { score: 5, comment: 'Muy cuidadoso, todo en orden.' },
  },
  {
    item: { owner: 0, title: 'Lijadora orbital eléctrica' },
    renter: 1,
    delivery: { mode: 'home' },
    startInDays: -19,
    days: 2,
    renterRating: {
      score: 5,
      comment:
        'Restauré una cómoda entera en una tarde. Los discos de repuesto, un detalle.',
    },
    ownerRating: { score: 5, comment: 'Jordi, vecino de confianza.' },
  },
  {
    item: { owner: 0, title: 'Lijadora orbital eléctrica' },
    renter: 5,
    delivery: {
      mode: 'rider',
      slot: '11:00-13:00',
      address: 'Carrer de Provença, 420, 1º 2ª',
      neighborhood: 'Sagrada Família',
    },
    startInDays: -41,
    days: 1,
    rider: 'pau',
    renterRating: { score: 4, comment: 'Va bien, aunque hace bastante ruido.' },
    ownerRating: { score: 3, comment: 'Volvió con la bolsa del polvo llena.' },
  },
  {
    item: { owner: 0, title: 'Kayak hinchable para dos' },
    renter: 3,
    delivery: { mode: 'home' },
    startInDays: -55,
    days: 2,
    renterRating: {
      score: 5,
      comment: 'Fuimos hasta la Barceloneta remando. ¡Experiencia genial!',
    },
    ownerRating: { score: 5, comment: 'Lo devolvió seco y bien plegado.' },
  },
  {
    item: { owner: 1, title: 'Guitarra acústica con funda' },
    renter: 4,
    delivery: { mode: 'home' },
    startInDays: -30,
    days: 3,
    renterRating: {
      score: 5,
      comment: 'Suena de maravilla. La usé para el cumpleaños de mi hermana.',
    },
    ownerRating: { score: 5, comment: null },
  },
  {
    item: { owner: 1, title: 'Cámara deportiva sumergible' },
    renter: 0,
    delivery: {
      mode: 'rider',
      slot: '09:00-11:00',
      address: "Carrer de l'Or, 18, 3º 2ª",
      neighborhood: 'Gràcia',
    },
    startInDays: -36,
    days: 3,
    rider: 'ona',
    renterRating: {
      score: 5,
      comment:
        'Grabé todo el fin de semana en la Costa Brava. Muy recomendable.',
    },
    ownerRating: { score: 5, comment: 'Todo correcto y muy agradable.' },
  },
  {
    item: { owner: 1, title: 'Cámara deportiva sumergible' },
    renter: 8,
    delivery: { mode: 'home' },
    startInDays: -14,
    days: 2,
    renterRating: {
      score: 4,
      comment: 'Buena cámara; el arnés de pecho va un poco justo.',
    },
    ownerRating: { score: 5, comment: null },
  },
  {
    item: { owner: 1, title: 'Hornillo de camping de gas' },
    renter: 2,
    delivery: { mode: 'home' },
    startInDays: -26,
    days: 2,
    renterRating: {
      score: 5,
      comment: 'Práctico y ligero. Venía con el cartucho lleno.',
    },
    ownerRating: { score: 5, comment: 'Marta, siempre puntual.' },
  },
  {
    item: { owner: 2, title: 'Cuna de viaje plegable' },
    renter: 0,
    delivery: { mode: 'home' },
    startInDays: -43,
    days: 4,
    renterRating: {
      score: 5,
      comment: 'Nos salvó la visita de mi sobrina. Se monta en un minuto.',
    },
    ownerRating: { score: 5, comment: null },
  },
  {
    item: { owner: 2, title: 'Cuna de viaje plegable' },
    renter: 6,
    delivery: {
      mode: 'rider',
      slot: null,
      address: 'Passeig de la Bonanova, 70, 2º 1ª',
      neighborhood: 'Sant Gervasi - La Bonanova',
    },
    startInDays: -16,
    days: 3,
    rider: 'pau',
    renterRating: { score: 5, comment: 'Limpia y en perfecto estado.' },
    ownerRating: { score: 5, comment: 'Muy amable, gracias.' },
  },
  {
    item: { owner: 2, title: 'Robot de cocina multifunción' },
    renter: 7,
    delivery: { mode: 'home' },
    startInDays: -22,
    days: 2,
    renterRating: {
      score: 4,
      comment:
        'Hice pan y croquetas. Faltaba el recetario, pero Marta me pasó las recetas.',
    },
    ownerRating: { score: 4, comment: 'Lo devolvió sin lavar del todo.' },
  },
  {
    item: { owner: 2, title: 'Equipo de karaoke con dos micrófonos' },
    renter: 1,
    delivery: {
      mode: 'rider',
      slot: '19:00-21:00',
      address: 'Carrer de Pallars, 190, 4º 3ª',
      neighborhood: 'Poblenou',
    },
    startInDays: -6,
    days: 1,
    rider: 'ona',
    renterRating: {
      score: 5,
      comment: 'La fiesta del año. Los micros no se cortan nunca.',
    },
    ownerRating: { score: 5, comment: 'Jordi lo dejó todo cargado.' },
  },
  {
    item: { owner: 2, title: 'Equipo de karaoke con dos micrófonos' },
    renter: 3,
    delivery: { mode: 'home' },
    startInDays: -11,
    days: 1,
    renterRating: {
      score: 2,
      comment: 'Uno de los micros tenía la batería muy baja.',
    },
    ownerRating: { score: 4, comment: null },
  },
];

// Clave fija de una foto del estado de un alquiler de la demo. Es única en toda la tabla
// foto_estado (bug #877) y no depende del id de la reserva, que cambia en cada BD: así el script
// subir-fotos-estado-demo.mjs sabe a qué clave del bucket subir cada foto.
export function demoStatePhotoKey(
  rental: string,
  phase: 'entrega' | 'devolucion',
): string {
  return `reservas/demo/${rental}/${phase}/1.jpg`;
}

// Alquileres devueltos hace unas horas, con las fotos de la entrega y de la devolución (US-09.03).
// El propietario los ve en «Recibidas» y puede comparar las fotos, marcar «Ha vuelto en buen estado»
// (US-09.05) o abrir una incidencia con fotos (US-09.01). En los tres con `damaged`, la foto de la
// devolución tiene un desperfecto. `rental` da nombre a sus claves en el bucket.
export interface DemoRecentReturn {
  rental: string;
  item: { owner: number; title: string };
  renter: number;
  damaged: boolean;
}

export const DEMO_RECENT_RETURNS: readonly DemoRecentReturn[] = [
  {
    rental: 'guitarra-laura',
    item: { owner: 1, title: 'Guitarra acústica con funda' },
    renter: 0,
    damaged: true,
  },
  {
    rental: 'kayak-marta',
    item: { owner: 0, title: 'Kayak hinchable para dos' },
    renter: 2,
    damaged: true,
  },
  {
    rental: 'cuna-jordi',
    item: { owner: 2, title: 'Cuna de viaje plegable' },
    renter: 1,
    damaged: true,
  },
  {
    rental: 'hornillo-vecino3',
    item: { owner: 1, title: 'Hornillo de camping de gas' },
    renter: 5,
    damaged: false,
  },
];
