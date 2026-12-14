// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 18/10/2026
// Bug #750 (con sesión, ir al inicio): generado con asistencia de IA – revisado por Max, 14/12/2026
import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { PasswordInput } from '../components/PasswordInput';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/apiClient';
import { login } from '../services/authService';

type Field = 'email' | 'password';
type FieldErrors = Partial<Record<Field, string>>;

// Mismos textos que devuelve el backend (authService, #136), para que el usuario
// vea el mismo mensaje tanto si el error lo detecta el navegador como la API.
const ERROR_MESSAGES: Record<Field, string> = {
  email: 'El campo "correo electrónico" no es correcto, revísalo.',
  password: 'El campo "contraseña" no es correcto, revísalo.',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isField(value: string | undefined): value is Field {
  return value === 'email' || value === 'password';
}

// Página a la que volver tras el login: la guarda PrivateRoute (#29) en location.state.from.
function getRedirectPath(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'from' in state) {
    const { from } = state;
    // Solo rutas internas: «//dominio» o «/\dominio» llevarían a otra web.
    if (
      typeof from === 'string' &&
      from.startsWith('/') &&
      !from.startsWith('//') &&
      !from.startsWith('/\\') &&
      !from.startsWith('/login')
    ) {
      return from;
    }
  }
  return '/';
}

function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!EMAIL_PATTERN.test(email.trim())) errors.email = ERROR_MESSAGES.email;
  if (password.length === 0) errors.password = ERROR_MESSAGES.password;
  return errors;
}

// «Cerrar sesión» navega aquí antes de borrar la sesión (ver LogoutButton): en ese instante aún hay
// sesión y no hay que llevar al inicio.
function isLoggingOut(state: unknown): boolean {
  return (
    typeof state === 'object' && state !== null && 'loggedOut' in state && state.loggedOut === true
  );
}

// Correo que llega ya puesto desde la confirmación de «Hazte rider» (US-10.03, #315).
function getInitialEmail(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'email' in state) {
    const { email } = state;
    if (typeof email === 'string') return email;
  }
  return '';
}

export function LoginPage() {
  // Mejora #755: título de la pestaña. Generado con asistencia de IA – revisado por Max, 14/12/2026.
  useDocumentTitle('Iniciar sesión');
  const location = useLocation();
  const [email, setEmail] = useState(() => getInitialEmail(location.state));
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { session, saveSession } = useAuth();
  const navigate = useNavigate();
  // Quien ya tenía sesión al abrir la página va al inicio; quien acaba de iniciarla aquí va a la
  // página de origen (la que guarda `navigate`), así que el `Navigate` de abajo no debe pisarla.
  const [justSignedIn, setJustSignedIn] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  function clearError(field: Field) {
    setErrors(({ [field]: _removed, ...rest }) => rest);
    setFormError(null);
  }

  function showFieldErrors(fieldErrors: FieldErrors) {
    setErrors(fieldErrors);
    if (fieldErrors.email) emailRef.current?.focus();
    else if (fieldErrors.password) passwordRef.current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFormError(null);
    const validationErrors = validate(email, password);
    showFieldErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setSubmitting(true);
    try {
      const newSession = await login(email, password);
      setJustSignedIn(true);
      saveSession(newSession);
      const target = getRedirectPath(location.state);
      navigate(newSession.user.role === 'admin' && target === '/' ? '/admin' : target, {
        replace: true,
      });
    } catch (error) {
      if (error instanceof ApiError && isField(error.field)) {
        showFieldErrors({ [error.field]: error.message });
      } else if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError('Ha ocurrido un error inesperado.');
      }
      setSubmitting(false);
    }
  }

  if (session && !justSignedIn && !isLoggingOut(location.state)) return <Navigate to="/" replace />;

  return (
    <section className="auth-card card">
      <header className="auth-card-header">
        <img className="auth-logo" src="/favicon.svg" alt="" width={56} height={56} />
        <h1>Iniciar sesión</h1>
        <p className="auth-tagline">Alquila lo que necesitas, cerca de casa.</p>
      </header>
      {formError && (
        <p role="alert" className="form-error">
          {formError}
        </p>
      )}
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-field">
          <label htmlFor="login-email">Correo electrónico</label>
          <div className="auth-input">
            <input
              id="login-email"
              ref={emailRef}
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                clearError('email');
              }}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
            />
          </div>
          {errors.email && (
            <p id="login-email-error" className="field-error">
              {errors.email}
            </p>
          )}
        </div>

        <div className="form-field">
          <label htmlFor="login-password">Contraseña</label>
          <div className="auth-input">
            <PasswordInput
              id="login-password"
              ref={passwordRef}
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearError('password');
              }}
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? 'login-password-error' : undefined}
            />
          </div>
          {errors.password && (
            <p id="login-password-error" className="field-error">
              {errors.password}
            </p>
          )}
        </div>

        <button type="submit" className="button-primary" disabled={submitting}>
          {submitting ? 'Iniciando sesión…' : 'Iniciar sesión'}
        </button>
      </form>
      <p className="auth-switch">
        ¿Aún no tienes cuenta? <Link to="/registro">Regístrate</Link>
      </p>
    </section>
  );
}
