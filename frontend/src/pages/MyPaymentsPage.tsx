// «Mis pagos» (US-07.02, #657): wireframe docs/wireframes/US-07.02-mis-pagos y contrato de #73.
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
// Tarea #782: entradas «Ampliación» (US-04.10, #590). Generado con asistencia de IA – revisado por Max, 14/12/2026
// Tarea #762 (US-07.03, #594): botón «Descargar recibo» en cada pago. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { Icon } from '../components/Icon';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import {
  downloadPaymentReceipt,
  getMyPayments,
  type PaymentRecord,
} from '../services/paymentHistoryService';
import { DEPOSIT_STATUS_LABELS } from '../services/reservationService';
import { downloadBlob } from '../utils/downloadFile';
import { formatDateRange } from '../utils/deliveryTracking';
import { formatPrice } from '../utils/rental';
import { statusLabels, statusStyles, UNKNOWN_STATUS_STYLE } from '../utils/reservationStatus';
import '../styles/payments.css';

// Textos de la historia y del wireframe.
const EMPTY_MESSAGE = 'Todavía no has hecho ningún pago.';
const LOAD_ERROR = 'No hemos podido cargar tus pagos. Inténtalo de nuevo más tarde.';
const RECEIPT_ERROR = 'No se ha podido generar el recibo. Inténtalo de nuevo.';

// Día del pago en España, «YYYY-MM-DD», para escribirlo igual que las fechas del alquiler.
const spainDayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; payments: PaymentRecord[] };

const money = (amount: string) => formatPrice(Number(amount));

// La solicitud de ese pago, abierta en «Enviadas», igual que desde un aviso de la campana.
function requestLink(reservationId: string): string {
  return `/mis-solicitudes?pestana=enviadas&solicitud=${encodeURIComponent(reservationId)}`;
}

function PaymentsSkeleton() {
  return (
    <div role="status">
      <p className="manage-visually-hidden">Cargando tus pagos…</p>
      <ul className="payment-list" aria-hidden="true">
        {[0, 1].map((index) => (
          <li key={index} className="payment-card card">
            <span className="skeleton manage-skeleton-title" />
            <span className="skeleton manage-skeleton-line" />
            <span className="skeleton manage-skeleton-line" />
          </li>
        ))}
      </ul>
    </div>
  );
}

// Referencia del recibo: 8 primeros caracteres del id del pago, en mayúsculas (como el backend).
function receiptFilename(paymentId: string): string {
  return `recibo-rentit-${paymentId.slice(0, 8).toUpperCase()}.pdf`;
}

function PaymentCard({
  payment,
  token,
  onSessionExpired,
}: {
  payment: PaymentRecord;
  token: string | undefined;
  onSessionExpired: () => void;
}) {
  const status = statusLabels[payment.reservationStatus] ?? String(payment.reservationStatus);
  const style = statusStyles[payment.reservationStatus] ?? UNKNOWN_STATUS_STYLE;
  const { deposit, cancellation } = payment;
  const paidDay = spainDayFormatter.format(new Date(payment.paidAt));
  // Una ampliación cobrada: solo «Días de más» y «Total»; ni entrega, ni fianza ni cancelación.
  const isExtension = payment.kind === 'extension';
  const [downloading, setDownloading] = useState(false);
  const [receiptError, setReceiptError] = useState(false);
  // Las ampliaciones (`kind: 'extension'`) no llevan recibo: su id no es el de un pago.
  const hasReceipt = !isExtension;

  async function downloadReceipt() {
    if (!token || downloading) return;
    setReceiptError(false);
    setDownloading(true);
    try {
      const pdf = await downloadPaymentReceipt(token, payment.id);
      downloadBlob(pdf, receiptFilename(payment.id));
    } catch (requestError: unknown) {
      // Sesión caducada: se cierra y PrivateRoute lleva a «Iniciar sesión».
      if (requestError instanceof ApiError && requestError.status === 401) {
        onSessionExpired();
        return;
      }
      setReceiptError(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <li className="payment-card card card-hover">
      <div className="payment-card-head">
        <h2 className="payment-card-title">
          {/* El enlace cubre toda la tarjeta (ver payments.css), pero lo que se lee es el objeto. */}
          <Link to={requestLink(payment.reservationId)} className="payment-card-link">
            {payment.item.title}
          </Link>
        </h2>
        <span className="payment-card-badges">
          {isExtension && <span className="badge delivery-chip is-accent">Ampliación</span>}
          <span className={`badge ${style.badge}`}>
            <Icon name={style.icon} />
            {status}
          </span>
        </span>
      </div>
      <p className="payment-card-meta">
        <span>{formatDateRange(payment.startDate, payment.endDate)}</span>
        <span aria-hidden="true"> · </span>
        <span>
          Pagado el <time dateTime={payment.paidAt}>{formatDateRange(paidDay, paidDay)}</time>
        </span>
      </p>
      <dl className="payment-amounts">
        <div>
          <dt>{isExtension ? 'Días de más' : 'Alquiler'}</dt>
          <dd>{money(payment.rentalAmount)}</dd>
        </div>
        {!isExtension && (
          <div>
            <dt>Entrega</dt>
            <dd>{money(payment.deliveryAmount)}</dd>
          </div>
        )}
        <div className="payment-amounts-total">
          <dt>Total</dt>
          <dd>{money(payment.totalAmount)}</dd>
        </div>
      </dl>
      {!isExtension && (
        <p className="payment-card-line">
          {deposit ? (
            <>
              Fianza: {money(deposit.amount)} ·{' '}
              <strong>{DEPOSIT_STATUS_LABELS[deposit.status] ?? deposit.status}</strong>
            </>
          ) : (
            'Sin fianza'
          )}
        </p>
      )}
      {payment.deliveryRefundAmount && (
        <p className="payment-card-line">
          Te devolvimos {money(payment.deliveryRefundAmount)} de la entrega por rider.
        </p>
      )}
      {cancellation && (
        <dl className="payment-amounts payment-cancellation">
          <div>
            <dt>Penalización</dt>
            <dd>{money(cancellation.penaltyAmount)}</dd>
          </div>
          <div>
            <dt>Reembolso</dt>
            <dd>{money(cancellation.refundAmount)}</dd>
          </div>
        </dl>
      )}
      {hasReceipt && (
        <div className="payment-receipt">
          {/* Va por encima del enlace que cubre la tarjeta (z-index en payments.css). */}
          <button
            type="button"
            className="button-secondary payment-receipt-button"
            onClick={() => void downloadReceipt()}
            disabled={downloading}
            aria-busy={downloading}
          >
            <Icon name="download" size="1.25rem" />
            {downloading ? 'Descargando…' : 'Descargar recibo'}
          </button>
          {receiptError && (
            <p role="alert" className="payment-receipt-error">
              {RECEIPT_ERROR}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

// Los pagos que ha hecho la persona con sesión, del más reciente al más antiguo (el orden lo da la
// API). Solo lectura: no cobra, no devuelve ni cambia nada, y no hay datos de la tarjeta.
export function MyPaymentsPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Mis pagos');
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  const load = useCallback(() => {
    if (!token) return;
    getMyPayments(token)
      .then((payments) => setState({ status: 'success', payments }))
      .catch((requestError: unknown) => {
        // Sesión caducada: se cierra y PrivateRoute lleva a «Iniciar sesión».
        if (requestError instanceof ApiError && requestError.status === 401) {
          clearSession();
          return;
        }
        setState({
          status: 'error',
          message:
            requestError instanceof ApiError && requestError.status === 0
              ? requestError.message
              : LOAD_ERROR,
        });
      });
  }, [token, clearSession]);

  useEffect(() => {
    load();
  }, [load]);

  function retry() {
    setState({ status: 'loading' });
    load();
  }

  return (
    <section className="payments">
      <Link to="/perfil" className="payments-back" aria-label="Volver a Mi perfil">
        <Icon name="chevron_left" size="1.25rem" />
        Mi perfil
      </Link>
      <div className="page-header">
        <div>
          <h1 className="page-title">Mis pagos</h1>
          <p className="page-subtitle">
            Lo que has pagado por tus alquileres, del más reciente al más antiguo.
          </p>
        </div>
      </div>
      {state.status === 'loading' && <PaymentsSkeleton />}
      {state.status === 'error' && (
        <div className="empty-state card manage-empty">
          <Icon name="warning" />
          <p role="alert">{state.message}</p>
          <button type="button" className="button-secondary" onClick={retry}>
            Reintentar
          </button>
        </div>
      )}
      {state.status === 'success' &&
        (state.payments.length === 0 ? (
          <div className="empty-state card manage-empty">
            <Icon name="receipt_long" />
            <p>{EMPTY_MESSAGE}</p>
            <Link to="/buscar" className="button-secondary">
              Buscar objetos
            </Link>
          </div>
        ) : (
          <ul className="payment-list stagger">
            {state.payments.map((payment) => (
              <PaymentCard
                key={payment.id}
                payment={payment}
                token={token}
                onSessionExpired={clearSession}
              />
            ))}
          </ul>
        ))}
    </section>
  );
}
