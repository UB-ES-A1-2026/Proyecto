// Tarea #762: guardar un Blob como archivo con nombre. Generado con asistencia de IA – revisado por Max, 14/12/2026
// Enlace temporal con `download` sobre una URL de objeto; la URL se libera en cuanto se hace clic.
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
