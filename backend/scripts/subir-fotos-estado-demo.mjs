// Tarea #885 (TR-13): fotos de entrega y devolución de la demo. Generado con asistencia de IA – revisado por Alex, 15/12/2026
// La API no deja subir fotos del estado a un alquiler ya terminado, así que el seed de la demo crea
// las filas de foto_estado con claves fijas (demoStatePhotoKey de prisma/demoData.ts) y este script
// sube los bytes a esas claves directamente al bucket, con la API de S3 (como photoStorage.ts).
// Uso (desde backend/):
//   S3_ENDPOINT=… S3_REGION=… S3_BUCKET=… S3_ACCESS_KEY_ID=… S3_SECRET_ACCESS_KEY=… \
//   [S3_FORCE_PATH_STYLE=true] RENTIT_FOTOS_ESTADO=<carpeta> node scripts/subir-fotos-estado-demo.mjs [--subir] [--reemplazar]
// Las credenciales son las del bucket del entorno (staging o producción); las pone quien lo
// ejecuta y nunca se guardan. Sin --subir solo dice lo que haría. Se salta las claves que ya
// tienen fichero, salvo con --reemplazar.
// En la carpeta, una foto por clave: «<alquiler> · entrega.jpg» y «<alquiler> · devolucion.jpg».
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';

// Los `rental` de DEMO_RECENT_RETURNS (prisma/demoData.ts). Si se añade uno allí, se añade aquí.
const ALQUILERES = [
  'guitarra-laura',
  'kayak-marta',
  'cuna-jordi',
  'hornillo-vecino3',
];
const FASES = ['entrega', 'devolucion'];

// La misma clave que demoStatePhotoKey de prisma/demoData.ts.
const clave = (alquiler, fase) => `reservas/demo/${alquiler}/${fase}/1.jpg`;

const SUBIR = process.argv.includes('--subir');
const REEMPLAZAR = process.argv.includes('--reemplazar');
const CARPETA = process.env.RENTIT_FOTOS_ESTADO;
const VARIABLES = [
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
];

const faltan = [
  ...VARIABLES.filter((nombre) => !process.env[nombre]?.trim()),
  ...(CARPETA ? [] : ['RENTIT_FOTOS_ESTADO']),
];
if (faltan.length) {
  console.error(`Faltan variables de entorno: ${faltan.join(', ')}`);
  process.exit(1);
}

const bucket = process.env.S3_BUCKET.trim();
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT?.trim() || undefined,
  region: process.env.S3_REGION.trim(),
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE?.trim() === 'true',
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID.trim(),
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY.trim(),
  },
});

async function existe(key) {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (error) {
    if (
      error instanceof S3ServiceException &&
      error.$metadata.httpStatusCode === 404
    ) {
      return false;
    }
    throw error;
  }
}

// Nunca se escriben las credenciales: solo el bucket y lo que se hace.
console.log(`== Bucket ${bucket} ==`);
console.log(
  SUBIR
    ? '== Subiendo fotos del estado =='
    : '== Solo comprobación (añade --subir para subir) ==',
);
let subidas = 0;
let errores = 0;

for (const alquiler of ALQUILERES) {
  for (const fase of FASES) {
    const key = clave(alquiler, fase);
    const fichero = path.join(CARPETA, `${alquiler} · ${fase}.jpg`);
    try {
      // Primero el bucket: si ya tiene la foto, no hace falta el fichero local.
      if (!REEMPLAZAR && (await existe(key))) {
        console.log(`  ${key}: ya tiene foto`);
        continue;
      }
      const info = await stat(fichero).catch(() => null);
      if (!info) {
        errores++;
        console.log(`  ✗ ${key}: falta el fichero «${path.basename(fichero)}»`);
        continue;
      }
      if (!SUBIR) {
        console.log(`  ${key}: subiría «${path.basename(fichero)}»`);
        continue;
      }
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: await readFile(fichero),
          ContentType: 'image/jpeg',
          ContentLength: info.size,
        }),
      );
      subidas++;
      console.log(`  ${key}: subida`);
    } catch (error) {
      errores++;
      console.log(`  ✗ ${key}: ${error.message}`);
    }
  }
}
console.log(`\nFotos subidas: ${subidas} · Errores: ${errores}`);
process.exit(errores ? 1 : 0);
