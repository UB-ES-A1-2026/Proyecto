// Pantalla del armario, simulada (US-05.07, #591; tarea #660), según el wireframe aprobado el 14/12 y
// el contrato de #591. Es la pantalla de una máquina del punto de recogida: pública, sin sesión y
// fuera del Layout de la web. /armario lista los armarios; /armario/:pickupPointId pide el código y
// abre la taquilla. Con ?codigo= (el QR o «Ir a la pantalla del armario») el campo sale escrito, pero
// solo se abre al pulsar «Abrir taquilla». Generado con asistencia de IA – revisado por Max, 14/12/2026
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Icon } from '../components/Icon';
import { ApiError } from '../services/apiClient';
import {
  listLockerPoints,
  openLocker,
  type LockerPoint,
  type OpenedLocker,
} from '../services/lockerKioskService';
import { formatLockerCode } from '../utils/deliveryTracking';
import '../styles/locker-kiosk.css';

const EMPTY_MESSAGE = 'Escribe el código.';
const NOT_FOUND_MESSAGE = 'Este armario no existe.';
const OFFLINE_MESSAGE = 'No hemos podido conectar con el servidor.';
const UNEXPECTED_MESSAGE = 'Ha ocurrido un error inesperado.';

type PointsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; points: LockerPoint[] };

function errorMessage(requestError: unknown): string {
  if (requestError instanceof ApiError && requestError.status === 0) return OFFLINE_MESSAGE;
  // 400 «Este código no es válido.» y 429 «Demasiados intentos…»: el texto de la API.
  if (requestError instanceof ApiError && requestError.status < 500) return requestError.message;
  return UNEXPECTED_MESSAGE;
}

export function LockerKioskLayout({ children }: { children: ReactNode }) {
  return (
    <div className="kiosk">
      <header className="app-header">
        <div className="app-header-inner">
          <Link to="/armario" className="app-logo">
            <img src="/favicon.svg" alt="" width={28} height={28} />
            Rentit · Armario
          </Link>
        </div>
      </header>
      <main className="app-main kiosk-main">{children}</main>
    </div>
  );
}

function PointList({ points, currentId }: { points: LockerPoint[]; currentId?: string }) {
  return (
    <ul className="kiosk-points">
      {points.map((point) => (
        <li key={point.id}>
          <Link
            to={`/armario/${encodeURIComponent(point.id)}`}
            aria-current={point.id === currentId ? 'page' : undefined}
          >
            {point.name}
          </Link>{' '}
          · {point.address}
        </li>
      ))}
    </ul>
  );
}

export function LockerKioskPage() {
  const { pickupPointId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [points, setPoints] = useState<PointsState>({ status: 'loading' });
  const initialCode = searchParams.get('codigo');
  const [code, setCode] = useState(() => (initialCode ? formatLockerCode(initialCode) : ''));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<OpenedLocker | null>(null);
  // Un 404 al abrir: el armario ha dejado de existir mientras la pantalla estaba abierta.
  const [gone, setGone] = useState(false);
  // El estado de React tarda un render: esto para el segundo clic de un doble clic.
  const running = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    listLockerPoints()
      .then((list) => {
        if (active) setPoints({ status: 'success', points: list });
      })
      .catch((requestError: unknown) => {
        if (active) setPoints({ status: 'error', message: errorMessage(requestError) });
      });
    return () => {
      active = false;
    };
  }, []);

  if (points.status === 'loading') {
    return (
      <LockerKioskLayout>
        <p role="status" className="field-hint">
          Cargando los armarios…
        </p>
      </LockerKioskLayout>
    );
  }

  if (points.status === 'error') {
    return (
      <LockerKioskLayout>
        <p role="alert" className="form-error manage-notice">
          <Icon name="error" />
          {points.message}
        </p>
      </LockerKioskLayout>
    );
  }

  const ListHeading = pickupPointId ? 'h2' : 'h1';
  const list = (
    <section className="card kiosk-card kiosk-list" aria-labelledby="kiosk-list-title">
      {/* En la pantalla de un armario, la lista va al lado (pantallas anchas) y el título es el
          del armario. */}
      <ListHeading id="kiosk-list-title" className="kiosk-list-title">
        Elige el armario
      </ListHeading>
      <PointList points={points.points} currentId={pickupPointId} />
    </section>
  );

  if (!pickupPointId) {
    return <LockerKioskLayout>{list}</LockerKioskLayout>;
  }

  const point = points.points.find((candidate) => candidate.id === pickupPointId);
  if (!point || gone) {
    return (
      <LockerKioskLayout>
        <div className="kiosk-grid">
          <div className="card kiosk-card">
            <p role="alert" className="form-error manage-notice">
              <Icon name="error" />
              {NOT_FOUND_MESSAGE}
            </p>
            <Link to="/armario">Elige el armario</Link>
          </div>
        </div>
      </LockerKioskLayout>
    );
  }
  const { id: pointId } = point;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    if (!code.trim()) {
      setError(EMPTY_MESSAGE);
      inputRef.current?.focus();
      return;
    }
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      setOpened(await openLocker(pointId, code));
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 404) {
        setGone(true);
      } else {
        // El campo conserva lo escrito.
        setError(errorMessage(requestError));
        inputRef.current?.focus();
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  // «Terminar»: el campo vacío para la siguiente persona y sin el código en la URL.
  function finish() {
    setOpened(null);
    setCode('');
    setError(null);
    void navigate(`/armario/${encodeURIComponent(pointId)}`, { replace: true });
  }

  if (opened) {
    return (
      <LockerKioskLayout>
        <section className="card kiosk-card kiosk-opened" aria-labelledby="kiosk-opened-title">
          <h1
            id="kiosk-opened-title"
            className="page-title"
            tabIndex={-1}
            ref={(heading) => heading?.focus()}
          >
            <Icon name="check_circle" size="2rem" /> Taquilla {opened.lockerNumber} abierta
          </h1>
          <p className="kiosk-opened-text">Recoge el objeto y cierra la puerta.</p>
          <p className="field-hint">Armario de {opened.pickupPoint.name}</p>
          <button type="button" className="button-primary" onClick={finish}>
            Terminar
          </button>
        </section>
      </LockerKioskLayout>
    );
  }

  return (
    <LockerKioskLayout>
      <div className="kiosk-grid">
        <div className="kiosk-aside">{list}</div>
        <section className="card kiosk-card" aria-labelledby="kiosk-title">
          <h1 id="kiosk-title" className="page-title kiosk-title">
            Armario de {point.name}
          </h1>
          <p className="field-hint">{point.address}</p>
          <form className="kiosk-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
            <div className="form-field">
              <label htmlFor="kiosk-code">Código</label>
              <input
                ref={inputRef}
                id="kiosk-code"
                name="code"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={20}
                value={code}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'kiosk-code-error' : 'kiosk-code-hint'}
                onChange={(event) => {
                  setCode(event.target.value);
                  setError(null);
                }}
              />
              {error ? (
                <p id="kiosk-code-error" className="field-error" role="alert">
                  {error}
                </p>
              ) : (
                <p id="kiosk-code-hint" className="field-hint">
                  Escribe o pega el código de 8 caracteres que ves en la app.
                </p>
              )}
            </div>
            <button type="submit" className="button-primary" disabled={busy}>
              {busy ? 'Abriendo…' : 'Abrir taquilla'}
            </button>
          </form>
        </section>
      </div>
    </LockerKioskLayout>
  );
}
