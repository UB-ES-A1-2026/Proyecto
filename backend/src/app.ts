// Generado con asistencia de IA – revisado por Danyal, 18/10/2026
import express from 'express';
import { apiRoutes } from './routes/index.js';
import { corsMiddleware } from './middlewares/corsMiddleware.js';
import { errorMiddleware } from './middlewares/errorMiddleware.js';
import { notFoundMiddleware } from './middlewares/notFoundMiddleware.js';

export const app = express();
// Render pone un solo proxy delante: con 1, `req.ip` es la IP real del cliente (la que añade Render
// al final de X-Forwarded-For) y el límite de intentos del armario (US-05.07, #668) no bloquea a
// todos a la vez. Con 1, y no `true`, un cliente no puede falsear su IP enviando la cabecera.
// Aprobado por Marc el 13/12. Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
app.set('trust proxy', 1);

// Bug #744: Render pone exactamente UN proxy delante de la API, que añade la IP real del cliente al
// final de X-Forwarded-For. Con 1, req.ip es esa última entrada; lo que el cliente escriba delante se
// ignora, así que no puede cambiar de «IP» en cada intento para saltarse el límite. Nunca `true` (se
// fiaría de todas las entradas, y la primera la pone el cliente). En local y en los tests no hay
// cabecera y req.ip es la de la conexión. Si se añade otro proxy (p. ej. Cloudflare), sube el número.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
app.set('trust proxy', 1);

app.use(corsMiddleware);
app.use(express.json());
app.use('/api', apiRoutes);
app.use(notFoundMiddleware);
app.use(errorMiddleware);
