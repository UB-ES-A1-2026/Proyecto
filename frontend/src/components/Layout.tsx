import {
  Bike,
  Heart,
  House,
  LayoutDashboard,
  LogIn,
  MessageCircle,
  Package,
  ReceiptText,
  User,
  UserPlus,
} from 'lucide-react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { useAuth } from '../context/useAuth';
import { RIDER_JOBS_PATH, isApprovedRider, isRiderSession } from '../utils/rider';
import { useFocusContentOnNavigation } from '../hooks/useFocusContentOnNavigation';
import { Icon } from './Icon';
import { NotificationBell } from './NotificationBell';
import { MAIN_ID, SkipLink } from './SkipLink';

// Bug #751 (etiquetas cortas y barra del admin en el móvil): generado con asistencia de IA – revisado por Max, 14/12/2026
// Mejora #755: «Saltar al contenido», <main id="main"> y foco al cambiar de página. Generado con
// asistencia de IA – revisado por Max, 14/12/2026.
// Layout base (#21): cabecera con la navegación entre login, registro, perfil y ayuda.
// Iconos de la barra con lucide-react (#711): generado con asistencia de IA (Claude) – pendiente de
// revisar por Kai, 13/12/2026.
// Cabecera de rider (US-10.03, T35 #315): generado con asistencia de IA (Claude) – revisado por
// Marc Sanz, 13/11/2026. «Hazte rider» está en Crear cuenta, no en la cabecera (#355).
// Bug #745: «Mensajes» (/mensajes, /mensajes/:id) y «Trabajos» (/trabajos, /trabajos/mios,
// /trabajos/hechas) son una sola página con lista y detalle o con pestañas. Cambiar de conversación
// o de pestaña no debe volver a montarla (se volvía a pedir todo y se perdían el scroll y los avisos):
// la animación de entrada solo se repite al cambiar de sección. Las demás páginas se siguen montando
// de nuevo en cada dirección, porque algunas guardan estado del id anterior (seguimiento, valorar).
// Generado con asistencia de IA – revisado por Max, 14/12/2026.
const SINGLE_PAGE_SECTIONS = ['/mensajes', '/trabajos'];

function pageKey(pathname: string): string {
  const section = SINGLE_PAGE_SECTIONS.find(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  return section ?? pathname;
}

export function Layout() {
  const { session } = useAuth();
  const rider = isRiderSession(session);
  const approvedRider = isApprovedRider(session);
  const { pathname, search, state } = useLocation();
  useFocusContentOnNavigation(pageKey(pathname));
  // Al iniciar sesión se vuelve a la página en la que estaba (US-01.2, #224). Desde el registro no
  // hay a dónde volver y, si ya está en el login, se conserva la página pendiente.
  const loginState = ['/login', '/registro'].includes(pathname)
    ? state
    : { from: `${pathname}${search}` };

  // El panel de administración tiene su propia estructura, sin la cabecera ni el pie de la web.
  // Solo /admin y sus subrutas: /administrar, por ejemplo, no es el panel.
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return (
      <>
        <Outlet />
        <ScrollRestoration />
      </>
    );
  }

  return (
    <>
      <SkipLink />
      <header className="app-header">
        <div className="app-header-inner">
          <Link to="/" className="app-logo">
            {/* El nombre ya está al lado: para quien usa lector de pantalla, el logo es decorativo. */}
            <img src="/favicon.svg" alt="" width={28} height={28} />
            Rentit
          </Link>
          {/* En escritorio, enlaces de texto; el perfil es un icono a la derecha del todo, después de la
              ayuda (decisión de Kai, 20/11). En el móvil, barra inferior con iconos, como una app. */}
          <nav aria-label="Principal" className="app-nav">
            {approvedRider ? (
              <NavLink to={RIDER_JOBS_PATH} className="nav-link">
                <Bike className="nav-icon" aria-hidden="true" />
                Trabajos
              </NavLink>
            ) : (
              <NavLink to="/" end className={rider ? 'nav-link' : 'nav-link nav-home'}>
                <House className="nav-icon" aria-hidden="true" />
                Inicio
              </NavLink>
            )}
            {rider ? (
              // Un rider solo ve el estado de su solicitud o «Trabajos», y su perfil (US-10.03).
              <NavLink to="/perfil" className="nav-link nav-profile" title="Mi perfil">
                <User className="nav-icon" aria-hidden="true" />
                <span className="nav-label">Mi perfil</span>
              </NavLink>
            ) : session ? (
              <>
                <NavLink to="/mis-objetos" className="nav-link" aria-label="Mis objetos">
                  <Package className="nav-icon" aria-hidden="true" />
                  <span className="nav-text" data-short="Objetos">
                    Mis objetos
                  </span>
                </NavLink>
                <NavLink to="/mis-solicitudes" className="nav-link" aria-label="Mis solicitudes">
                  <ReceiptText className="nav-icon" aria-hidden="true" />
                  <span className="nav-text" data-short="Solicitudes">
                    Mis solicitudes
                  </span>
                </NavLink>
                {/* Las conversaciones (US-06.02, #526): un rider no usa el chat. */}
                <NavLink to="/mensajes" className="nav-link">
                  <MessageCircle className="nav-icon" aria-hidden="true" />
                  Mensajes
                </NavLink>
                {/* Mis favoritos (US-02.07, #711): la página ya existía; ahora tiene su pestaña. */}
                <NavLink
                  to="/favoritos"
                  aria-label="Mis favoritos"
                  className={
                    session.user.role === 'admin' ? 'nav-link nav-admin-hidden' : 'nav-link'
                  }
                >
                  <Heart className="nav-icon" aria-hidden="true" />
                  <span className="nav-text" data-short="Favoritos">
                    Mis favoritos
                  </span>
                </NavLink>
                {/* Solo el admin tiene panel de administración (US-11.03). */}
                {session.user.role === 'admin' && (
                  <NavLink to="/admin" className="nav-link">
                    <LayoutDashboard className="nav-icon" aria-hidden="true" />
                    Panel
                  </NavLink>
                )}
                <NavLink
                  to={`/usuarios/${encodeURIComponent(session.user.id)}`}
                  className="nav-link nav-profile"
                  title="Mi perfil"
                >
                  <User className="nav-icon" aria-hidden="true" />
                  <span className="nav-label">Mi perfil</span>
                </NavLink>
              </>
            ) : (
              <>
                <NavLink to="/login" state={loginState} className="nav-link nav-account">
                  <LogIn className="nav-icon" aria-hidden="true" />
                  Iniciar sesión
                </NavLink>
                <NavLink to="/registro" className="nav-link nav-account">
                  <UserPlus className="nav-icon" aria-hidden="true" />
                  Crear cuenta
                </NavLink>
              </>
            )}
          </nav>
          {/* La campana (US-06.03, #481), con sesión. Otra sesión empieza de cero. */}
          {session && <NotificationBell key={session.token} token={session.token} />}
          {/* La ayuda (#89) se ve con y sin sesión. */}
          <NavLink to="/ayuda" className="nav-link nav-help" aria-label="Ayuda" title="Ayuda">
            <Icon name="help" size="1.5rem" />
          </NavLink>
        </div>
      </header>
      <main id={MAIN_ID} tabIndex={-1} className="app-main">
        {/* Cambiar de página reinicia la animación de entrada (en «Mensajes» y «Trabajos», solo al
            entrar en la sección, bug #745). */}
        <div key={pageKey(pathname)} className="page-enter">
          <Outlet />
        </div>
      </main>
      <footer className="app-footer">
        Rentit · Proyecto de Enginyeria del Software, UB · 2026
      </footer>
      <ScrollRestoration />
    </>
  );
}
