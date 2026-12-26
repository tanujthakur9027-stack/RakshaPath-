/**
 * Role-based page registry derived directly from backend RBAC sets:
 * - backend/raksh_path/api/ops_workflows.py
 * - backend/raksh_path/api/coordination.py
 * - backend/raksh_path/api/intelligence.py
 */

export const REPORT_ROLES = new Set([
  'citizen', 'field_crew', 'dispatcher', 'district_officer', 'commander', 'gov_admin',
  'ambulance_crew', 'ambulance_dispatcher', 'safety_officer', 'company_admin', 'fleet_manager', 'admin',
]);

export const COMMAND_ROLES = new Set([
  'dispatcher', 'district_officer', 'commander', 'gov_admin', 'admin',
]);

export const FACILITY_EDIT_ROLES = new Set([
  'hospital_admin', 'hospital_operator', 'ambulance_dispatcher',
  'depot_manager', 'transport_officer', 'district_officer', 'commander', 'gov_admin', 'admin',
]);

export const RESOURCE_ROLES = new Set([
  'hospital_admin', 'hospital_operator', 'ambulance_dispatcher',
  'depot_manager', 'transport_officer', 'district_officer',
  'commander', 'gov_admin', 'fleet_manager', 'company_admin', 'admin',
]);

export const TRACKING_ROLES = new Set([
  'field_crew', 'ambulance_crew', 'ambulance_dispatcher',
  'dispatcher', 'commander', 'gov_admin', 'admin',
]);

export const ANALYTICS_ROLES = new Set([
  'dispatcher', 'district_officer', 'commander', 'gov_admin', 'admin',
  'company_admin', 'fleet_manager', 'safety_officer',
  'hospital_admin', 'hospital_operator', 'ambulance_dispatcher',
  'depot_manager', 'transport_officer',
]);

export const NAV_GROUPS = [
  { id: 'overview', label: 'Overview' },
  { id: 'emergency', label: 'Emergency & Field' },
  { id: 'operations', label: 'Operations' },
  { id: 'intelligence', label: 'Intelligence' },
];

export const PORTAL_PAGES = [
  {
    id: 'home',
    group: 'overview',
    label: 'Home',
    description: 'Quick-access command tiles tailored to your role.',
    allowedRoles: null,
    danger: false,
  },
  {
    id: 'sos',
    group: 'emergency',
    label: 'SOS & Dispatch',
    description: 'Send an emergency SOS, track dispatch status, and share location.',
    allowedRoles: null,
    danger: true,
  },
  {
    id: 'report',
    group: 'emergency',
    label: 'Report & Incidents',
    description: 'Submit incident reports and track status updates in your scope.',
    allowedRoles: null,
    danger: false,
  },
  {
    id: 'roads',
    group: 'emergency',
    label: 'Road Routes',
    description: 'Query road geometry between two explicit coordinates.',
    allowedRoles: null,
    danger: false,
  },
  {
    id: 'coord',
    group: 'operations',
    label: 'Coordination & Resources',
    description: 'Manage emergency resources, incident messages, and tracking.',
    allowedRoles: null,
    danger: false,
  },
  {
    id: 'capacity',
    group: 'operations',
    label: 'Facility Capacity',
    description: 'Update beds, ambulances, and operational capacity for facilities.',
    allowedRoles: FACILITY_EDIT_ROLES,
    danger: false,
  },
  {
    id: 'live',
    group: 'operations',
    label: 'Live Feeds',
    description: 'Open-Meteo weather, NDMA SACHET alerts, OSM facilities, and transport.',
    allowedRoles: null,
    danger: false,
  },
  {
    id: 'intel',
    group: 'intelligence',
    label: 'Intelligence & Map',
    description: 'Analytics, risk classification, decision support, Intel Map, and exports.',
    allowedRoles: ANALYTICS_ROLES,
    danger: false,
  },
];

export const PAGE_BY_ID = Object.fromEntries(PORTAL_PAGES.map(p => [p.id, p]));

export function canAccessPage(pageId, role) {
  const page = PAGE_BY_ID[pageId];
  if (!page) return false;
  if (!page.allowedRoles) return true;
  return page.allowedRoles.has(String(role || '').toLowerCase());
}

export function getVisiblePages(role) {
  return PORTAL_PAGES.filter(p => canAccessPage(p.id, role));
}

export function parseHashPage() {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
  if (!raw) return 'home';
  if (raw.startsWith('share/')) return 'share';
  return raw;
}
