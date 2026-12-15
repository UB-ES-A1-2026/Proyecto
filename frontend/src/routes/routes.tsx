import type { RouteObject } from 'react-router';
import { Layout } from '../components/Layout';
import { MyProfileRedirect } from '../components/MyProfileRedirect';
import { PrivateRoute } from '../components/PrivateRoute';
import { ApprovedRiderRoute, GuestOnlyRoute, RenterOnlyRoute } from '../components/RiderRoutes';
import { AuthProvider } from '../context/AuthContext';
import { FavoritesProvider } from '../context/FavoritesContext';
import { BecomeRiderPage } from '../pages/BecomeRiderPage';
import { ConfirmRentalPage } from '../pages/ConfirmRentalPage';
import { ConversationsPage } from '../pages/ConversationsPage';
import { DeliveryTrackingPage } from '../pages/DeliveryTrackingPage';
import { HelpPage } from '../pages/HelpPage';
import { HomePage } from '../pages/HomePage';
import { ItemDetailPage } from '../pages/ItemDetailPage';
import { LockerKioskPage } from '../pages/LockerKioskPage';
import { LoginPage } from '../pages/LoginPage';
import { MyFavoritesPage } from '../pages/MyFavoritesPage';
import { MyItemsPage } from '../pages/MyItemsPage';
import { MyPaymentsPage } from '../pages/MyPaymentsPage';
import { MyReservationsPage } from '../pages/MyReservationsPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { PublicProfilePage } from '../pages/PublicProfilePage';
import { PublishItemPage } from '../pages/PublishItemPage';
import { RateReservationPage } from '../pages/RateReservationPage';
import { RegisterPage } from '../pages/RegisterPage';
import { RiderJobsPage } from '../pages/RiderJobsPage';
import { SearchPage } from '../pages/SearchPage';
import { AdminActiveRidersPage } from '../pages/AdminActiveRidersPage';
import { AdminDashboardPage } from '../pages/AdminDashboardPage';
import { AdminIncidentsPage } from '../pages/AdminIncidentsPage';
import { AdminVerificationsPage } from '../pages/AdminVerificationsPage';
import { AdminItemsPage } from '../pages/AdminItemsPage';
import { AdminUsersPage } from '../pages/AdminUsersPage';
import { AdminRiderApplicationsPage } from '../pages/AdminRiderApplicationsPage';
import { AdminLayout } from '../components/AdminLayout';
import { AdminRoute } from '../components/AdminRoute';

export const routes: RouteObject[] = [
  // Pantalla del armario, simulada (US-05.07, #591; tarea #660): es la de una máquina del punto de
  // recogida, pública y fuera del Layout con sesión. Generado con asistencia de IA – revisado por Max,
  // 14/12/2026
  { path: '/armario', element: <LockerKioskPage /> },
  { path: '/armario/:pickupPointId', element: <LockerKioskPage /> },
  {
    path: '/',
    element: (
      <AuthProvider>
        <FavoritesProvider>
          <Layout />
        </FavoritesProvider>
      </AuthProvider>
    ),
    children: [
      { index: true, element: <HomePage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'registro', element: <RegisterPage /> },
      // Perfil público (US-01.4): lo puede ver cualquiera.
      { path: 'usuarios/:id', element: <PublicProfilePage /> },
      { path: 'ayuda', element: <HelpPage /> },
      // «Hazte rider» (US-10.03): solo sin sesión, porque la cuenta de rider es aparte.
      {
        element: <GuestOnlyRoute />,
        children: [{ path: 'hazte-rider', element: <BecomeRiderPage /> }],
      },
      // Un rider solo ve el estado de su solicitud y «Trabajos» (US-10.03): estas rutas de
      // arrendatario lo devuelven al inicio.
      {
        element: <RenterOnlyRoute />,
        children: [
          { path: 'buscar', element: <SearchPage /> },
          { path: 'objetos/:id', element: <ItemDetailPage /> },
          {
            element: <PrivateRoute />,
            children: [
              { path: 'mis-objetos', element: <MyItemsPage /> },
              { path: 'mis-solicitudes', element: <MyReservationsPage /> },
              // «Mis favoritos» (US-02.07): se llega desde «Mi perfil». Un rider no tiene favoritos.
              { path: 'favoritos', element: <MyFavoritesPage /> },
              { path: 'mis-solicitudes/:id/valorar', element: <RateReservationPage /> },
              // «Mis pagos» (US-07.02): lo que ha pagado quien alquila, solo de lectura.
              { path: 'mis-pagos', element: <MyPaymentsPage /> },
              // «Mensajes» (US-06.02): las conversaciones de la persona con sesión.
              { path: 'mensajes', element: <ConversationsPage /> },
              // Conversación sobre un objeto (US-06.01): solo la ven las dos personas. En pantallas
              // anchas, a la derecha de la lista (mejora #716); en el móvil, a pantalla completa.
              { path: 'mensajes/:id', element: <ConversationsPage /> },
              { path: 'objetos/nuevo', element: <PublishItemPage /> },
              // «Confirmar y pagar» (US-07.01): el resumen y el pago, con las fechas en la dirección.
              { path: 'objetos/:id/solicitar', element: <ConfirmRentalPage /> },
            ],
          },
        ],
      },
      {
        element: <PrivateRoute />,
        children: [
          // Solo hay un perfil, el público: «Mi perfil» es el tuyo, con edición. Un rider ve en él
          // su bloque de rider (US-10.03).
          { path: 'perfil', element: <MyProfileRedirect /> },
          {
            element: <ApprovedRiderRoute />,
            // «Disponibles» (/trabajos) y «Mis trabajos» (/trabajos/mios) son la misma página (US-10.01).
            // «Hechas» (/trabajos/hechas, US-10.02) también.
            children: [
              { path: 'trabajos/mios?', element: <RiderJobsPage /> },
              { path: 'trabajos/hechas', element: <RiderJobsPage /> },
            ],
          },
          // Seguimiento de la entrega (US-05.02): el id es el de la reserva. Lo ven el arrendatario,
          // el propietario y el rider de la entrega.
          { path: 'entregas/:id', element: <DeliveryTrackingPage /> },
        ],
      },
      {
        element: <AdminRoute />,
        children: [
          {
            path: 'admin',
            element: <AdminLayout />,
            children: [
              { index: true, element: <AdminDashboardPage /> },
              { path: 'usuarios', element: <AdminUsersPage /> },
              { path: 'objetos', element: <AdminItemsPage /> },
              { path: 'incidencias', element: <AdminIncidentsPage /> },
              { path: 'verificaciones', element: <AdminVerificationsPage /> },
              { path: 'riders', element: <AdminActiveRidersPage /> },
              { path: 'solicitudes', element: <AdminRiderApplicationsPage /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
