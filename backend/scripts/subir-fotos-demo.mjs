// Tarea #760 (TR-12): script de las fotos de demo. Generado con asistencia de IA – revisado por Alex, 15/12/2026
// Sube las fotos de los objetos y de perfil de la demo a preproducción (o producción), por la API de la app
// (el mismo flujo que el navegador: pedir URL de subida → PUT al bucket → confirmar).
// Uso:  RENTIT_DEMO_PASSWORD=… node backend/scripts/subir-fotos-demo.mjs [--subir | --revisar]
// Sin --subir solo dice lo que haría. Se salta los objetos y perfiles que ya tienen foto.
// Las imágenes NO están en el repo: RENTIT_FOTOS_OBJETOS y RENTIT_FOTOS_PERFILES apuntan a las carpetas
// con «<cuenta> · <objeto>.jpg» y «<cuenta>.jpg». La contraseña la pone quien lo ejecuta (DEMO_PASSWORD).
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

// Entorno: staging por defecto; RENTIT_ENTORNO=produccion para la API de producción.
const API =
  process.env.RENTIT_ENTORNO === 'produccion'
    ? 'https://rentit-api-gfkc.onrender.com/api'
    : 'https://rentit-api-staging.onrender.com/api';
const REVISAR = process.argv.includes('--revisar');
const DIR = path.dirname(new URL(import.meta.url).pathname);
const OBJ =
  process.env.RENTIT_FOTOS_OBJETOS ?? path.join(DIR, 'final', 'objetos');
const PERF =
  process.env.RENTIT_FOTOS_PERFILES ?? path.join(DIR, 'final', 'perfiles');
const PASSWORD = process.env.RENTIT_DEMO_PASSWORD;
const SUBIR = process.argv.includes('--subir');

// Objeto (título exacto de demoData.ts) → fotos en orden. El «Reloj de lujo» está retirado: sin foto.
const OBJETOS = {
  laura: {
    'Taladro percutor Bosch': ['laura · Taladro percutor Bosch'],
    'Escalera de aluminio de 3 peldaños': ['laura · Escalera de aluminio'],
    'Tienda de campaña para 4 personas': [
      'laura · Tienda de campaña (1)',
      'laura · Tienda de campaña (2)',
    ],
    'Carro de la compra plegable': ['laura · Carro de la compra'],
  },
  jordi: {
    'Proyector Full HD': [
      'jordi · Proyector Full HD (1)',
      'jordi · Proyector Full HD (2)',
    ],
    'Altavoz Bluetooth JBL': ['jordi · Altavoz Bluetooth JBL'],
    'Bicicleta de montaña talla M': [
      'jordi · Bicicleta de montaña (1)',
      'jordi · Bicicleta de montaña (2)',
    ],
    'Máquina de palomitas': ['jordi · Máquina de palomitas'],
  },
  marta: {
    'Cortacésped eléctrico': ['marta · Cortacésped eléctrico'],
    'Hidrolimpiadora Kärcher': ['marta · Hidrolimpiadora Kärcher'],
    'Silla de coche para bebé': ['marta · Silla de coche para bebé'],
    'Tabla de paddle surf hinchable': [
      'marta · Tabla de paddle surf (1)',
      'marta · Tabla de paddle surf (2)',
    ],
    'Máquina de coser Singer': ['marta · Máquina de coser Singer'],
    'Barbacoa de carbón portátil': ['marta · Barbacoa portátil'],
  },
};
// Sprint 3 (13/12): los objetos que se añadieron después del sprint 2. Fichero = título exacto.
const OBJETOS_S3 = {
  laura: ['Nevera portátil de 24 litros', 'Cafetera italiana para 6 tazas'],
  jordi: ['Hamaca de playa plegable'],
  marta: [
    'Carpa plegable 3x3 para fiestas',
    'Proyector Epson Full HD',
    'Trona de viaje plegable',
  ],
};
// Tarea #885 (TR-13): los 7 objetos que seguían sin foto y los 8 nuevos de DEMO_LIVE_ITEMS.
// Fichero = título exacto, como los del Sprint 3. Generado con asistencia de IA – revisado por Alex, 15/12/2026
const OBJETOS_TR13 = {
  laura: [
    'Saco de dormir de plumas',
    'Máquina de raclette para 6',
    'Mochila de trekking de 40 litros',
    'Lijadora orbital eléctrica',
    'Kayak hinchable para dos',
  ],
  jordi: [
    'Guitarra acústica con funda',
    'Cámara deportiva sumergible',
    'Hornillo de camping de gas',
  ],
  marta: [
    'Patinete eléctrico plegable',
    'Cámara réflex Canon EOS',
    'Juego de mesa y sillas plegables',
    'Consola Nintendo Switch con dos mandos',
    'Cuna de viaje plegable',
    'Robot de cocina multifunción',
    'Equipo de karaoke con dos micrófonos',
  ],
};
for (const lista of [OBJETOS_S3, OBJETOS_TR13]) {
  for (const [cuenta, titulos] of Object.entries(lista)) {
    for (const t of titulos) OBJETOS[cuenta][t] = [t];
  }
}
const CUENTAS = [
  'laura',
  'jordi',
  'marta',
  'admin',
  'nuria',
  'pau',
  'bruna',
  'ona',
  'vecino1',
  'vecino2',
  'vecino3',
  'vecino4',
  'vecino5',
  'vecino6',
];

async function api(ruta, { method = 'GET', token, body } = {}) {
  const res = await fetch(API + ruta, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok)
    throw new Error(`${method} ${ruta} → ${res.status} ${data?.error ?? ''}`);
  return data;
}

async function subir(fichero, rutaSubida, rutaConfirmar, token) {
  const bytes = await readFile(fichero);
  const { size } = await stat(fichero);
  const { key, uploadUrl } = await api(rutaSubida, {
    method: 'POST',
    token,
    body: { contentType: 'image/jpeg', size },
  });
  const put = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/jpeg' },
    body: bytes,
  });
  if (!put.ok) throw new Error(`PUT al bucket → ${put.status}`);
  return api(rutaConfirmar, { method: 'POST', token, body: { key } });
}

if (!PASSWORD) {
  console.error(
    'Falta RENTIT_DEMO_PASSWORD (la contraseña de las cuentas de demo del entorno).',
  );
  process.exit(1);
}
console.log(`== ${API} ==`);
console.log(
  SUBIR
    ? '== Subiendo fotos =='
    : '== Solo comprobación (añade --subir para subir) ==',
);
let hechas = 0,
  errores = 0;

for (const cuenta of CUENTAS) {
  try {
    const { token } = await api('/auth/login', {
      method: 'POST',
      body: { email: `${cuenta}@demo.rentit.test`, password: PASSWORD },
    });
    const yo = await api('/usuarios/me', { token });
    const perfil = await api(`/usuarios/${yo.id}`, { token });

    // --revisar: cómo ha quedado cada cuenta tras «Datos de demo» (rol, rider y reservas).
    if (REVISAR) {
      const rider = yo.isRider ? ` · rider ${yo.riderStatus}` : '';
      console.log(`${cuenta}: entra · rol ${yo.role}${rider}`);
      if (OBJETOS[cuenta]) {
        const { sent, received } = await api('/usuarios/me/reservas', {
          token,
        });
        const linea = (r) =>
          `${r.item?.title ?? '?'} → ${r.status} (${String(r.startDate ?? '').slice(0, 10)})`;
        for (const r of sent) console.log(`   enviada:  ${linea(r)}`);
        for (const r of received) console.log(`   recibida: ${linea(r)}`);
      }
      continue;
    }

    const fotoPerfil = path.join(PERF, `${cuenta}.jpg`);
    if (perfil.photo) console.log(`${cuenta}: ya tiene foto de perfil`);
    else if (!(await stat(fotoPerfil).catch(() => null)))
      console.log(`${cuenta}: SIN foto de perfil y sin fichero para subir`);
    else if (!SUBIR) console.log(`${cuenta}: subiría la foto de perfil`);
    else {
      await subir(
        path.join(PERF, `${cuenta}.jpg`),
        '/usuarios/me/foto/subida',
        '/usuarios/me/foto',
        token,
      );
      hechas++;
      console.log(`${cuenta}: foto de perfil subida`);
    }

    const fotos = OBJETOS[cuenta];
    if (!fotos) continue;
    const mios = await api('/usuarios/me/objetos', { token });
    for (const [titulo, ficheros] of Object.entries(fotos)) {
      const obj = mios.find((o) => o.title === titulo);
      if (!obj) {
        errores++;
        console.log(`  ✗ ${titulo}: no está en «Mis objetos» de ${cuenta}`);
        continue;
      }
      if (obj.photo) {
        console.log(`  ${titulo}: ya tiene fotos`);
        continue;
      }
      if (!SUBIR) {
        console.log(`  ${titulo}: subiría ${ficheros.length} foto(s)`);
        continue;
      }
      for (const f of ficheros) {
        await subir(
          path.join(OBJ, `${f}.jpg`),
          `/objetos/${obj.id}/fotos/subida`,
          `/objetos/${obj.id}/fotos`,
          token,
        );
        hechas++;
      }
      console.log(`  ${titulo}: ${ficheros.length} foto(s) subida(s)`);
    }
  } catch (e) {
    errores++;
    console.log(`✗ ${cuenta}: ${e.message}`);
  }
}
console.log(`\nFotos subidas: ${hechas} · Errores: ${errores}`);
process.exit(errores ? 1 : 0);
