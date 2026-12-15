// Tarea #761: GET /api/pagos/:id/recibo (US-07.03, #594). Generado con asistencia de IA – revisado por Alex, 14/12/2026
import type { RequestHandler } from 'express';
import { AppError } from '../errors/appError.js';
import {
  getPaymentReceipt,
  RECEIPT_NOT_FOUND_MESSAGE,
} from '../services/paymentReceiptService.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// requireAuth garantiza que request.auth existe.
export const downloadPaymentReceipt: RequestHandler = async (
  request,
  response,
) => {
  const id = String(request.params.id);

  // Un id que no es un UUID no puede existir: 404 igual que un pago que no existe.
  if (!UUID_PATTERN.test(id)) {
    throw new AppError(404, RECEIPT_NOT_FOUND_MESSAGE);
  }

  const { filename, pdf } = await getPaymentReceipt(id, request.auth!.userId);

  response
    .status(200)
    .set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    })
    .send(pdf);
};
