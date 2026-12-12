// Objeto que alguien quiso guardar sin sesión (US-02.06, criterio 3): se recuerda mientras pasa
// por «Iniciar sesión» y se guarda solo al volver. Solo dura lo que la pestaña.
// Generado con asistencia de IA (Claude) – pendiente de revisión
const PENDING_FAVORITE_KEY = 'rentit.pendingFavorite';

export function rememberPendingFavorite(itemId: string): void {
  try {
    sessionStorage.setItem(PENDING_FAVORITE_KEY, itemId);
  } catch {
    // Sin sessionStorage (modo privado estricto): solo se pierde el guardado automático.
  }
}

export function hasPendingFavorite(): boolean {
  try {
    return sessionStorage.getItem(PENDING_FAVORITE_KEY) !== null;
  } catch {
    return false;
  }
}

// Lo devuelve y lo borra, para que no se vuelva a guardar en la siguiente visita.
export function takePendingFavorite(): string | null {
  try {
    const itemId = sessionStorage.getItem(PENDING_FAVORITE_KEY);
    sessionStorage.removeItem(PENDING_FAVORITE_KEY);
    return itemId;
  } catch {
    return null;
  }
}
