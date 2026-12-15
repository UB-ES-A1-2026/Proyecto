// Pedir la verificación de identidad (US-01.5, #49): la foto del DNI, NIE o pasaporte hace el mismo
// recorrido en tres pasos que la foto de perfil (ADR 0002): pedir la URL → subirla al bucket privado →
// confirmar la clave. Antes se reduce a 1600 px y pierde el EXIF (resizePhoto). Devuelve el perfil
// propio, ya con la petición pendiente. Contrato en la sección «Contrato de la API» de #49.
// Tarea #765: servicio. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { resizePhoto, uploadPhoto } from './photoService';
import type { PublicProfile } from './userService';

export function requestIdentityVerification(
  file: File,
  token: string,
  resize: (file: File) => Promise<Blob> = resizePhoto,
): Promise<PublicProfile> {
  return uploadPhoto<PublicProfile>(
    file,
    token,
    {
      upload: '/usuarios/me/verificacion/subida',
      confirm: '/usuarios/me/verificacion',
      field: 'document',
    },
    resize,
  );
}
