// Generado con asistencia de IA (Claude)
// «Trabajos» de un rider aceptado (US-10.01, #293): los disponibles, agrupados por día, cada uno con
// su botón «Aceptar», y «Mis trabajos», con la dirección completa. Sustituye a la pantalla
// provisional de US-10.03. «Hechas» (US-10.02, #602): las entregas ya terminadas, con lo ganado
// arriba (US-10.04, #603). Tarea #776 (US-10.05, #734): también las devoluciones con rider, con la
// etiqueta «Devolución» y claves `${leg}-${id}`. Generado con asistencia de IA – revisado por Max,
// 14/12/2026.
// Mejora #754: «Disponibles» y «Mis trabajos» se ponen al día solos. Generado con asistencia de IA – revisado por Max, 14/12/2026
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useMatch } from 'react-router';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { Icon, type IconName } from '../components/Icon';
import { useAuth } from '../context/useAuth';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { useVisiblePolling } from '../hooks/useVisiblePolling';
import { useWideLayout } from '../hooks/useWideLayout';
import { ApiError } from '../services/apiClient';
import type { StreamEvent } from '../services/eventStreamService';
import {
  acceptJob,
  acceptReturnJob,
  ASAP_SLOT,
  getAvailableJobs,
  getDoneJobs,
  getEarnings,
  getMyJobs,
  jobKey,
  type AvailableJob,
  type DoneJob,
  type Earnings,
  type EarningsTotal,
  type JobLeg,
  type JobStatus,
  type MyJob,
} from '../services/riderJobService';
import { RETURN_STEP_LABELS, STEP_LABELS } from '../utils/deliveryTracking';

const AVAILABLE_PATH = '/trabajos';
const MINE_PATH = '/trabajos/mios';
const DONE_PATH = '/trabajos/hechas';

// El backend no avisa a los riders de un trabajo nuevo (el canal solo llega a las partes de la
// entrega), así que «Disponibles» se consulta cada tanto, solo con la pestaña visible.
const JOBS_POLLING_MS = 15_000;

// Lo que sí llega por el canal y cambia «Mis trabajos»: el estado de una entrega y los avisos.
function affectsJobs(event: StreamEvent): boolean {
  return event.type === 'entrega.estado' || event.type === 'notificacion.nueva';
}

const LOAD_FAILED = 'No se han podido cargar los trabajos.';
const DONE_LOAD_FAILED = 'No hemos podido cargar tus entregas. Inténtalo de nuevo más tarde.';
const EARNINGS_LOAD_FAILED = 'No hemos podido cargar tus ganancias.';
// 409 de la API cuando el arrendatario canceló la devolución mientras tanto.
const RETURN_CANCELLED = 'El arrendatario ya no necesita esta devolución.';
const ACCEPT_FAILED = 'No se ha podido aceptar el trabajo. Inténtalo de nuevo.';

const priceFormatter = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const dayFormatter = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const monthFormatter = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });
// Las entregas hechas se agrupan y se enseñan en hora de Madrid, como las ganancias (US-10.04).
const MADRID = 'Europe/Madrid';
const madridDayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: MADRID });
const madridTimeFormatter = new Intl.DateTimeFormat('es-ES', {
  timeZone: MADRID,
  hour: '2-digit',
  minute: '2-digit',
});

// Aviso del último «Aceptar»: aceptado, ya era de otro rider (criterio 4) o error.
type NoticeContent =
  { kind: 'accepted' | 'taken' | 'cancelled'; title: string } | { kind: 'error'; message: string };
type Notice = NoticeContent & { id: number };

// Estados de la entrega con los textos del seguimiento (US-05.02, #67).
const STATUS_LABELS: Record<JobStatus, string> = STEP_LABELS;

function parseLocalDate(date: string): Date {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

function localToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

// «Hoy», «Mañana», «Ayer» o «Sábado, 21 de noviembre».
function formatDay(date: string): string {
  const day = parseLocalDate(date);
  const diff = Math.round((day.getTime() - localToday().getTime()) / 86_400_000);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  if (diff === -1) return 'Ayer';
  const text = dayFormatter.format(day);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// «asap» → «Lo antes posible»; «09:00-11:00» → «De 09:00 a 11:00».
function formatSlot(slot: string): string {
  if (slot === ASAP_SLOT) return 'Lo antes posible';
  const [from, to] = slot.split('-');
  return `De ${from} a ${to}`;
}

// «AAAA-MM-DD» del día en que se entregó, en hora de Madrid.
function deliveredDay(job: DoneJob): string {
  return madridDayFormatter.format(new Date(job.deliveredAt));
}

function startDay(job: AvailableJob): string {
  return job.startDate.slice(0, 10);
}

// «2026-12» → «Diciembre de 2026».
function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const text = monthFormatter.format(new Date(year, monthNumber - 1, 1));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatDeliveries(count: number): string {
  return `${count} ${count === 1 ? 'entrega' : 'entregas'}`;
}

function formatFee(fee: string | number): string {
  return priceFormatter.format(Number(fee));
}

// El mismo orden que la API: por fecha y, dentro del día, «Lo antes posible» primero.
function byStart(a: AvailableJob, b: AvailableJob): number {
  if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
  if (a.slot === b.slot) return 0;
  if (a.slot === ASAP_SLOT) return -1;
  if (b.slot === ASAP_SLOT) return 1;
  return a.slot.localeCompare(b.slot);
}

// Los trabajos ya llegan ordenados: se agrupan por día conservando ese orden. El día es el de la
// entrega prevista o, en «Hechas», el de la entrega hecha.
function groupByDay<T>(jobs: T[], dayOf: (job: T) => string): { day: string; jobs: T[] }[] {
  const groups: { day: string; jobs: T[] }[] = [];
  for (const job of jobs) {
    const day = dayOf(job);
    const last = groups.at(-1);
    if (last?.day === day) last.jobs.push(job);
    else groups.push({ day, jobs: [job] });
  }
  return groups;
}

function loadErrorMessage(error: unknown): string {
  if (error instanceof ApiError && (error.status === 0 || error.status === 403)) {
    return error.message;
  }
  return LOAD_FAILED;
}

export function RiderJobsPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Trabajos');
  const { session, clearSession } = useAuth();
  const token = session?.token;
  const showingMine = useMatch(MINE_PATH) !== null;
  const showingDone = useMatch(DONE_PATH) !== null;
  const wide = useWideLayout();

  const [available, setAvailable] = useState<AvailableJob[] | null>(null);
  const [mine, setMine] = useState<MyJob[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [done, setDone] = useState<DoneJob[] | null>(null);
  const [doneError, setDoneError] = useState(false);
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [earningsError, setEarningsError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [accepting, setAccepting] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeCount = useRef(0);
  // Como en «Mis solicitudes»: solo vale la última recarga, y aceptar descarta las que van en vuelo.
  const refreshSeq = useRef(0);
  const connectedBefore = useRef(false);

  useEffect(() => {
    if (!token) return;
    let ignore = false;
    Promise.all([getAvailableJobs(token), getMyJobs(token)])
      .then(([availableData, mineData]) => {
        if (ignore) return;
        setAvailable(availableData.jobs);
        setMine(mineData.jobs);
      })
      .catch((error: unknown) => {
        if (ignore) return;
        if (error instanceof ApiError && error.status === 401) {
          clearSession();
          return;
        }
        setLoadError(loadErrorMessage(error));
      });
    // «Hechas» va aparte: si falla, «Disponibles» y «Mis trabajos» se siguen viendo.
    getDoneJobs(token)
      .then((doneData) => {
        if (!ignore) setDone(doneData.jobs);
      })
      .catch((error: unknown) => {
        if (ignore) return;
        if (error instanceof ApiError && error.status === 401) {
          clearSession();
          return;
        }
        setDoneError(true);
      });
    // Lo ganado también va aparte: si falla, la lista de «Hechas» se sigue viendo.
    getEarnings(token)
      .then((earningsData) => {
        if (!ignore) setEarnings(earningsData);
      })
      .catch((error: unknown) => {
        if (ignore) return;
        if (error instanceof ApiError && error.status === 401) {
          clearSession();
          return;
        }
        setEarningsError(true);
      });
    return () => {
      ignore = true;
    };
  }, [token, clearSession, attempt]);

  function retry() {
    setLoadError(null);
    setAvailable(null);
    setMine(null);
    setDoneError(false);
    setDone(null);
    setEarningsError(false);
    setEarnings(null);
    setAttempt((current) => current + 1);
  }

  function showNotice(next: NoticeContent) {
    noticeCount.current += 1;
    setNotice({ ...next, id: noticeCount.current });
  }

  function setAcceptingJob(id: string, value: boolean) {
    setAccepting((current) => {
      const next = new Set(current);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  // Cada trabajo se acepta por separado (decisión de Kai, 20/11). Al aceptarlo pasa a «Mis
  // trabajos» y la página se queda en «Disponibles» para seguir aceptando.
  async function accept(job: AvailableJob) {
    if (!token) return;
    const key = jobKey(job);
    const notThis = (entry: AvailableJob) => jobKey(entry) !== key;
    refreshSeq.current += 1;
    setAcceptingJob(key, true);
    try {
      const { job: accepted } = await (job.leg === 'return'
        ? acceptReturnJob(token, job.id)
        : acceptJob(token, job.id));
      refreshSeq.current += 1;
      setAvailable((current) => current && current.filter(notThis));
      setMine(
        (current) =>
          current &&
          // El de la API trae `leg`; si no, el de la tarjeta aceptada.
          [...current.filter((entry) => jobKey(entry) !== key), { ...accepted, leg: job.leg }].sort(
            byStart,
          ),
      );
      showNotice({ kind: 'accepted', title: job.item.title });
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession();
        return;
      }
      // 409: otro rider lo aceptó antes (o ya no está disponible). Sale de la lista y se recarga.
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
        setAvailable((current) => current && current.filter(notThis));
        showNotice({
          kind: error.message === RETURN_CANCELLED ? 'cancelled' : 'taken',
          title: job.item.title,
        });
        setAttempt((current) => current + 1);
        return;
      }
      const showApiMessage = error instanceof ApiError && [0, 403].includes(error.status);
      showNotice({ kind: 'error', message: showApiMessage ? error.message : ACCEPT_FAILED });
    } finally {
      setAcceptingJob(key, false);
    }
  }

  // Pone al día «Disponibles» y «Mis trabajos» sin volver al esqueleto, así se conservan la
  // selección y el scroll. Si falla, se queda lo que había y no sale un error nuevo.
  function refreshJobs() {
    if (!token) return;
    refreshSeq.current += 1;
    const seq = refreshSeq.current;
    Promise.all([getAvailableJobs(token), getMyJobs(token)])
      .then(([availableData, mineData]) => {
        if (seq !== refreshSeq.current) return;
        setAvailable(availableData.jobs);
        setMine(mineData.jobs);
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) clearSession();
      });
  }

  const loaded = available !== null && mine !== null;
  const watching = loaded && !showingDone && !loadError;
  const liveStatus = useLiveRefresh({
    token,
    refresh: refreshJobs,
    isRelevant: affectsJobs,
    onUnauthorized: clearSession,
    // Solo al reconectar: la primera apertura ya tiene los datos de la carga inicial.
    onConnect: () => {
      if (connectedBefore.current) refreshJobs();
      connectedBefore.current = true;
    },
    enabled: watching,
  });
  // Si el canal falla, useLiveRefresh ya consulta cada 5 s: no se suma otro temporizador.
  useVisiblePolling(refreshJobs, JOBS_POLLING_MS, watching && liveStatus !== 'polling');

  return (
    <section className={wide ? 'rider-jobs rider-jobs-wide' : 'rider-jobs'}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Trabajos</h1>
          <p className="page-subtitle">
            Acepta las entregas que quieras hacer. Verás las direcciones completas al aceptarlas.
          </p>
        </div>
      </div>

      <nav aria-label="Trabajos" className="jobs-tabs">
        <NavLink to={AVAILABLE_PATH} end className="jobs-tab">
          {loaded ? `Disponibles (${available.length})` : 'Disponibles'}
        </NavLink>
        <NavLink to={MINE_PATH} className="jobs-tab">
          {loaded ? `Mis trabajos (${mine.length})` : 'Mis trabajos'}
        </NavLink>
        <NavLink to={DONE_PATH} className="jobs-tab">
          {done ? `Hechas (${done.length})` : 'Hechas'}
        </NavLink>
      </nav>

      {showingDone ? (
        <>
          <EarningsSummary earnings={earnings} failed={earningsError} />
          <DoneJobsTab jobs={done} failed={doneError} onRetry={retry} />
        </>
      ) : loadError ? (
        <div className="jobs-load-error">
          <p role="alert" className="form-error manage-notice">
            <Icon name="error" />
            {loadError}
          </p>
          <button type="button" className="button-secondary" onClick={retry}>
            Reintentar
          </button>
        </div>
      ) : !loaded ? (
        <>
          <p role="status" className="manage-visually-hidden">
            Cargando los trabajos…
          </p>
          <div className="jobs-day-list" aria-hidden="true">
            {[0, 1, 2].map((placeholder) => (
              <div key={placeholder} className="skeleton reservation-skeleton" />
            ))}
          </div>
        </>
      ) : showingMine ? (
        <MyJobsList jobs={mine} />
      ) : (
        <>
          {/* La clave cambia en cada «Aceptar»: el aviso se vuelve a montar y a anunciar. */}
          {notice && <AcceptNotice key={notice.id} notice={notice} />}
          <AvailableJobsList jobs={available} accepting={accepting} onAccept={accept} />
        </>
      )}
    </section>
  );
}

// Resultado del último «Aceptar». La tarjeta aceptada desaparece, así que el foco viene aquí para
// que se lea el resultado.
function AcceptNotice({ notice }: { notice: Notice }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <div ref={ref} tabIndex={-1} className="jobs-result">
      {notice.kind === 'accepted' && (
        <p role="status" className="jobs-assigned">
          <Icon name="check_circle" />
          <span>
            Has aceptado «{notice.title}». Lo tienes en <Link to={MINE_PATH}>Mis trabajos</Link>,
            con las direcciones.
          </span>
        </p>
      )}
      {notice.kind === 'taken' && (
        <p role="alert" className="jobs-taken">
          <Icon name="warning" />
          <span>
            <strong>{notice.title}</strong>: Ya asignado a otro rider.
          </span>
        </p>
      )}
      {notice.kind === 'cancelled' && (
        <p role="alert" className="jobs-taken">
          <Icon name="warning" />
          <span>
            <strong>{notice.title}</strong>: {RETURN_CANCELLED}
          </span>
        </p>
      )}
      {notice.kind === 'error' && (
        <p role="alert" className="form-error manage-notice">
          <Icon name="error" />
          {notice.message}
        </p>
      )}
    </div>
  );
}

function EmptyJobs({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="empty-state card manage-empty">
      <Icon name={icon} />
      <p>{children}</p>
    </div>
  );
}

// El trayecto de una entrega: de dónde se recoge a dónde se entrega. Hasta aceptar, solo barrios.
function JobRoute({ pickup, delivery }: { pickup: ReactNode; delivery: ReactNode }) {
  return (
    <span className="job-route">
      <span className="job-stop">
        <span className="job-stop-label">Recogida</span>{' '}
        <span className="job-stop-place">{pickup}</span>
      </span>{' '}
      <span className="job-stop">
        <span className="job-stop-label">Entrega</span>{' '}
        <span className="job-stop-place">{delivery}</span>
      </span>
    </span>
  );
}

// Dirección completa y, entre paréntesis, el barrio. Si falta alguno, lo que haya.
function Place({ address, neighborhood }: { address: string | null; neighborhood: string | null }) {
  if (!address) return <>{neighborhood ?? '—'}</>;
  return (
    <>
      {address}
      {neighborhood && (
        <>
          {' '}
          <span className="job-stop-area">({neighborhood})</span>
        </>
      )}
    </>
  );
}

// «Entrega» (ida) o «Devolución» (vuelta): el mismo objeto puede salir dos veces.
function LegBadge({ leg }: { leg: JobLeg }) {
  return leg === 'return' ? (
    <span className="badge badge-return">Devolución</span>
  ) : (
    <span className="badge badge-neutral">Entrega</span>
  );
}

function JobFee({ fee }: { fee: string | null }) {
  if (fee === null) return null;
  return (
    <span className="job-fee">
      <span className="job-fee-label">Tarifa</span>{' '}
      <span className="job-fee-amount">{formatFee(fee)}</span>
    </span>
  );
}

function DayHeading({ day }: { day: string }) {
  return <h2 className="jobs-day">{formatDay(day)}</h2>;
}

// Lista y detalle en pantallas anchas (decisión de Kai, 20/11): los trabajos en filas a la izquierda,
// agrupados por día, y el elegido entero a la derecha. Generado con asistencia de IA (Claude).
function JobsMasterDetail<T extends AvailableJob>({
  jobs,
  dayOf,
  renderDetail,
}: {
  jobs: T[];
  dayOf: (job: T) => string;
  renderDetail: (job: T) => ReactNode;
}) {
  // Se fija al montar la primera: si llega un trabajo nuevo antes, el detalle no salta a él (mejora #754).
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    jobs[0] ? jobKey(jobs[0]) : null,
  );
  const selected = jobs.find((job) => jobKey(job) === selectedId) ?? jobs[0];

  return (
    <div className="jobs-master-detail">
      <div className="jobs-day-list">
        {groupByDay(jobs, dayOf).map((group) => (
          <Fragment key={group.day}>
            <DayHeading day={group.day} />
            <ul
              className="jobs-list jobs-list-compact"
              aria-label={`Trabajos de ${formatDay(group.day)}`}
            >
              {group.jobs.map((job) => {
                const isSelected = jobKey(job) === jobKey(selected);
                return (
                  <li
                    key={jobKey(job)}
                    className={`job-card job-row${isSelected ? ' is-selected' : ''}`}
                  >
                    <div className="job-main">
                      <div className="job-header">
                        <LegBadge leg={job.leg} />
                        <h3 className="job-title">
                          {/* Toda la fila elige el trabajo: el botón se estira sobre la tarjeta. */}
                          <button
                            type="button"
                            className="job-select"
                            aria-pressed={isSelected}
                            onClick={() => setSelectedId(jobKey(job))}
                          >
                            {job.item.title}
                          </button>
                        </h3>
                      </div>
                      <span className="job-slot">
                        <Icon name="schedule" />
                        {formatSlot(job.slot)}
                      </span>
                    </div>
                    <JobFee fee={job.fee} />
                  </li>
                );
              })}
            </ul>
          </Fragment>
        ))}
      </div>
      <section key={jobKey(selected)} className="job-card job-detail" aria-label="Trabajo elegido">
        {renderDetail(selected)}
      </section>
    </div>
  );
}

// Lo de dentro de la tarjeta de un trabajo disponible: en la lista de siempre y en el detalle.
function AvailableJobContent({
  job,
  busy,
  onAccept,
  showDay = false,
}: {
  job: AvailableJob;
  busy: boolean;
  onAccept: (job: AvailableJob) => Promise<void>;
  showDay?: boolean;
}) {
  return (
    <>
      <div className="job-main">
        {showDay && <p className="job-detail-day">{formatDay(job.startDate)}</p>}
        <div className="job-header">
          <LegBadge leg={job.leg} />
          <h3 className="job-title">{job.item.title}</h3>
        </div>
        <JobRoute pickup={job.pickupNeighborhood} delivery={job.deliveryNeighborhood ?? '—'} />
        <span className="job-slot">
          <Icon name="schedule" />
          {formatSlot(job.slot)}
        </span>
      </div>
      <div className="job-side">
        <JobFee fee={job.fee} />
        {/* El nombre lleva el objeto: hay un «Aceptar» por tarjeta. */}
        <button
          type="button"
          className="button-primary job-accept"
          aria-label={busy ? `Aceptando ${job.item.title}…` : `Aceptar ${job.item.title}`}
          disabled={busy}
          onClick={() => void onAccept(job)}
        >
          {busy ? 'Aceptando…' : 'Aceptar'}
        </button>
      </div>
    </>
  );
}

// Lo de dentro de la tarjeta de un trabajo aceptado, ya con las direcciones.
function MyJobContent({ job, showDay = false }: { job: MyJob; showDay?: boolean }) {
  return (
    <>
      <div className="job-main">
        {showDay && <p className="job-detail-day">{formatDay(job.startDate)}</p>}
        <div className="job-header">
          <LegBadge leg={job.leg} />
          <h3 className="job-title">{job.item.title}</h3>
          <span className="badge badge-success">{STATUS_LABELS[job.status] ?? job.status}</span>
        </div>
        <JobRoute
          pickup={
            <>
              <Place address={job.pickupAddress} neighborhood={job.pickupNeighborhood} />
            </>
          }
          delivery={
            <>
              <Place address={job.deliveryAddress} neighborhood={job.deliveryNeighborhood} />
            </>
          }
        />
        <span className="job-slot">
          <Icon name="schedule" />
          {formatSlot(job.slot)}
        </span>
      </div>
      <div className="job-side">
        <JobFee fee={job.fee} />
        <Link to={`/entregas/${job.id}`} className="button-secondary job-tracking">
          Ver seguimiento
        </Link>
      </div>
    </>
  );
}

function AvailableJobsList({
  jobs,
  accepting,
  onAccept,
}: {
  jobs: AvailableJob[];
  accepting: ReadonlySet<string>;
  onAccept: (job: AvailableJob) => Promise<void>;
}) {
  const wide = useWideLayout();
  if (jobs.length === 0) {
    return <EmptyJobs icon="pedal_bike">No hay trabajos disponibles ahora mismo.</EmptyJobs>;
  }

  if (wide) {
    return (
      <JobsMasterDetail
        jobs={jobs}
        dayOf={startDay}
        renderDetail={(job) => (
          <AvailableJobContent
            job={job}
            busy={accepting.has(jobKey(job))}
            onAccept={onAccept}
            showDay
          />
        )}
      />
    );
  }

  return (
    <div className="jobs-day-list">
      {groupByDay(jobs, startDay).map((group) => (
        <Fragment key={group.day}>
          <DayHeading day={group.day} />
          <ul className="jobs-list" aria-label={`Trabajos de ${formatDay(group.day)}`}>
            {group.jobs.map((job) => (
              <li key={jobKey(job)} className="job-card">
                <AvailableJobContent
                  job={job}
                  busy={accepting.has(jobKey(job))}
                  onAccept={onAccept}
                />
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
    </div>
  );
}

function MyJobsList({ jobs }: { jobs: MyJob[] }) {
  const wide = useWideLayout();
  if (jobs.length === 0) {
    return <EmptyJobs icon="pedal_bike">Todavía no has aceptado ningún trabajo.</EmptyJobs>;
  }

  if (wide) {
    return (
      <JobsMasterDetail
        jobs={jobs}
        dayOf={startDay}
        renderDetail={(job) => <MyJobContent job={job} showDay />}
      />
    );
  }

  return (
    <div className="jobs-day-list">
      {groupByDay(jobs, startDay).map((group) => (
        <Fragment key={group.day}>
          <DayHeading day={group.day} />
          <ul className="jobs-list">
            {group.jobs.map((job) => (
              <li key={jobKey(job)} className="job-card">
                <MyJobContent job={job} />
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
    </div>
  );
}

// Lo de dentro de la tarjeta de una entrega hecha (US-10.02): solo barrios, la franja que se eligió
// y la hora a la que se entregó.
function DoneJobContent({ job, showDay = false }: { job: DoneJob; showDay?: boolean }) {
  return (
    <>
      <div className="job-main">
        {showDay && <p className="job-detail-day">{formatDay(deliveredDay(job))}</p>}
        <div className="job-header">
          <LegBadge leg={job.leg} />
          <h3 className="job-title">{job.item.title}</h3>
          <span className="badge badge-success">
            {job.leg === 'return' ? RETURN_STEP_LABELS.delivered : STATUS_LABELS.delivered}
          </span>
        </div>
        <JobRoute pickup={job.pickupNeighborhood} delivery={job.deliveryNeighborhood ?? '—'} />
        <span className="job-slot">
          <Icon name="schedule" />
          {formatSlot(job.slot)} · {job.leg === 'return' ? 'Devuelta' : 'Entregada'} a las{' '}
          {madridTimeFormatter.format(new Date(job.deliveredAt))}
        </span>
      </div>
      <div className="job-side">
        <JobFee fee={job.fee} />
        <Link to={`/entregas/${job.id}`} className="button-secondary job-tracking">
          Ver seguimiento
        </Link>
      </div>
    </>
  );
}

// La pestaña «Hechas»: se carga aparte de las otras dos.
function DoneJobsTab({
  jobs,
  failed,
  onRetry,
}: {
  jobs: DoneJob[] | null;
  failed: boolean;
  onRetry: () => void;
}) {
  const wide = useWideLayout();

  if (failed) {
    return (
      <div className="jobs-load-error">
        <p role="alert" className="form-error manage-notice">
          <Icon name="error" />
          {DONE_LOAD_FAILED}
        </p>
        <button type="button" className="button-secondary" onClick={onRetry}>
          Reintentar
        </button>
      </div>
    );
  }

  if (!jobs) {
    return (
      <>
        <p role="status" className="manage-visually-hidden">
          Cargando tus entregas…
        </p>
        <div className="jobs-day-list" aria-hidden="true">
          {[0, 1, 2].map((placeholder) => (
            <div key={placeholder} className="skeleton reservation-skeleton" />
          ))}
        </div>
      </>
    );
  }

  if (jobs.length === 0) {
    return <EmptyJobs icon="pedal_bike">Todavía no has hecho ninguna entrega.</EmptyJobs>;
  }

  if (wide) {
    return (
      <JobsMasterDetail
        jobs={jobs}
        dayOf={deliveredDay}
        renderDetail={(job) => <DoneJobContent job={job} showDay />}
      />
    );
  }

  return (
    <div className="jobs-day-list">
      {groupByDay(jobs, deliveredDay).map((group) => (
        <Fragment key={group.day}>
          <DayHeading day={group.day} />
          <ul className="jobs-list" aria-label={`Entregas de ${formatDay(group.day)}`}>
            {group.jobs.map((job) => (
              <li key={jobKey(job)} className="job-card">
                <DoneJobContent job={job} />
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
    </div>
  );
}

// Lo ganado, arriba de «Hechas» (US-10.04): esta semana, este mes y en total, y cada mes con
// entregas. Generado con asistencia de IA (Claude).
function EarningsSummary({ earnings, failed }: { earnings: Earnings | null; failed: boolean }) {
  if (failed) {
    return (
      <p role="alert" className="form-error manage-notice earnings-error">
        <Icon name="error" />
        {EARNINGS_LOAD_FAILED}
      </p>
    );
  }

  if (!earnings) {
    return (
      <div className="earnings-figures" aria-hidden="true">
        {[0, 1, 2].map((placeholder) => (
          <div key={placeholder} className="skeleton earnings-skeleton" />
        ))}
      </div>
    );
  }

  return (
    <section className="earnings" aria-label="Tus ganancias">
      <ul className="earnings-figures">
        <EarningsFigure label="Esta semana" total={earnings.week} />
        <EarningsFigure label="Este mes" total={earnings.month} />
        <EarningsFigure label="Total" total={earnings.total} />
      </ul>
      {earnings.byMonth.length > 0 && (
        <>
          <h2 className="earnings-heading">Por meses</h2>
          <div className="card earnings-table-card">
            <table className="earnings-table">
              <thead>
                <tr>
                  <th scope="col">Mes</th>
                  <th scope="col" className="earnings-number">
                    Entregas
                  </th>
                  <th scope="col" className="earnings-number">
                    Ganado
                  </th>
                </tr>
              </thead>
              <tbody>
                {earnings.byMonth.map((row) => (
                  <tr key={row.month}>
                    <th scope="row">{formatMonth(row.month)}</th>
                    <td className="earnings-number">{row.deliveries}</td>
                    <td className="earnings-number">{formatFee(row.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function EarningsFigure({ label, total }: { label: string; total: EarningsTotal }) {
  return (
    <li className="card earnings-figure">
      <span className="earnings-label">{label}</span>
      <span className="earnings-amount">{formatFee(total.amount)}</span>
      <span className="earnings-count">{formatDeliveries(total.deliveries)}</span>
    </li>
  );
}
