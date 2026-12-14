// Generado con asistencia de IA – revisado por Danyal, 18/10/2026
import express from 'express';
import { apiRoutes } from './routes/index.js';
import { corsMiddleware } from './middlewares/corsMiddleware.js';
import { errorMiddleware } from './middlewares/errorMiddleware.js';
import { notFoundMiddleware } from './middlewares/notFoundMiddleware.js';

export const app = express();

// Bug #744: en Render hay un proxy delante; con 1, req.ip es la IP del cliente que añade ese proxy
// (y no la que ponga el cliente en X-Forwarded-For), que es la que usa el límite de intentos.
// Generado con asistencia de IA – revisado por Alex, 14/12/2026
app.set('trust proxy', 1);

app.use(corsMiddleware);
app.use(express.json());
app.use('/api', apiRoutes);
app.use(notFoundMiddleware);
app.use(errorMiddleware);
