// Código para abrir la taquilla del armario (US-05.07, #591 · tarea #668). Contrato en el comentario
// de Kai en #591: 8 caracteres sin 0, O, 1 ni I (ADR 0006), generados con node:crypto, como los
// tokens de sesión, y enseñados como XXXX-XXXX. El back no sabe nada del QR: lo dibuja el front.
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { randomInt } from 'node:crypto';

export const LOCKER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const LOCKER_CODE_LENGTH = 8;
// Vale 30 minutos desde que se pulsa «Mostrar el código».
export const LOCKER_CODE_TTL_MS = 30 * 60 * 1000;

const CODE_PATTERN = new RegExp(
  `^[${LOCKER_CODE_ALPHABET}]{${LOCKER_CODE_LENGTH}}$`,
);

export function generateLockerCode(): string {
  let code = '';
  for (let index = 0; index < LOCKER_CODE_LENGTH; index += 1) {
    code += LOCKER_CODE_ALPHABET[randomInt(LOCKER_CODE_ALPHABET.length)];
  }
  return code;
}

// «K7PMQ2XD» → «K7PM-Q2XD».
export function formatLockerCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

// Lo que escribe la persona en el armario: da igual mayúsculas o minúsculas, guiones y espacios.
// null si no son 8 caracteres del alfabeto (entonces ni se mira la BD).
export function normalizeLockerCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}
