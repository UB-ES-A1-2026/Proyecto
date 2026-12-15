import { useOutletContext } from 'react-router';
import type { IncidentSummary } from '../services/adminIncidentService';
import type { RiderApplication } from '../services/adminRiderService';
import type { VerificationSummary } from '../services/adminVerificationService';

// Datos que el panel de administración comparte entre sus pantallas: las solicitudes de rider se
// piden una vez y el resumen, los riders activos y las solicitudes se actualizan juntos.
export type AdminData = {
  applications: RiderApplication[] | null;
  applicationsError: string | null;
  replaceApplication: (updated: RiderApplication) => void;
  reloadApplications: () => void;
  // Incidencias (US-11.04): la lista se pide una vez y el menú muestra cuántas siguen abiertas.
  incidents: IncidentSummary[] | null;
  incidentsError: string | null;
  replaceIncident: (updated: IncidentSummary) => void;
  // Verificaciones de identidad (US-11.06): solo las pendientes; el menú cuenta cuántas hay.
  // Tarea #768. Generado con asistencia de IA – revisado por Max, 14/12/2026
  verifications: VerificationSummary[] | null;
  verificationsError: string | null;
  removeVerification: (id: string) => void;
  reloadVerifications: () => void;
};

export function useAdminData(): AdminData {
  return useOutletContext<AdminData>();
}
