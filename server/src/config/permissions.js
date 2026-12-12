/** Single source of truth for granular permissions. Seeded into the `permissions` table. */
export const PERMISSIONS = [
  ['view_campaigns', 'View campaigns', 'Campaigns'],
  ['create_campaigns', 'Create campaigns', 'Campaigns'],
  ['edit_campaigns', 'Edit campaigns', 'Campaigns'],
  ['delete_campaigns', 'Delete campaigns', 'Campaigns'],
  ['assign_campaigns', 'Assign people to campaigns', 'Campaigns'],
  ['view_audiences', 'View audiences', 'Audiences'],
  ['manage_audiences', 'Manage audiences', 'Audiences'],
  ['view_clients', 'View clients', 'Clients'],
  ['manage_clients', 'Manage clients', 'Clients'],
  ['view_budgets', 'View budgets & expenses', 'Budget'],
  ['manage_budgets', 'Manage budgets & expenses', 'Budget'],
  ['view_reports', 'View reports', 'Reports'],
  ['export_reports', 'Export & import data', 'Reports'],
  ['manage_employees', 'Manage employees & teams', 'People'],
  ['manage_tasks', 'Manage all tasks', 'Tasks'],
  ['update_own_tasks', 'Update own tasks', 'Tasks'],
  ['manage_content', 'Manage content', 'Content'],
  ['manage_integrations', 'Manage integrations', 'System'],
  ['view_activity_logs', 'View activity logs', 'System'],
  ['manage_settings', 'Manage system settings', 'System'],
  ['use_ai_assistant', 'Use AI assistant', 'AI'],
].map(([key, name, group]) => ({ key, name, group }));

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);

/** Permissions only an ADMIN may grant to others (prevents privilege escalation by managers). */
export const ADMIN_ONLY_PERMISSIONS = ['manage_settings', 'manage_employees'];

export const ROLE_DEFAULTS = {
  ADMIN: PERMISSION_KEYS,
  MANAGER: PERMISSION_KEYS.filter((k) => k !== 'manage_settings'),
  // Employees are read-only by default; write access is granted explicitly per user.
  EMPLOYEE: ['view_campaigns', 'view_audiences', 'view_reports', 'use_ai_assistant'],
  CLIENT: ['view_campaigns', 'view_reports', 'view_budgets'],
};

export const ROLE_META = {
  ADMIN: { name: 'Administrator', description: 'Full control of the platform' },
  MANAGER: { name: 'Manager', description: 'Manages campaigns, people and budgets' },
  EMPLOYEE: { name: 'Employee', description: 'Works on assigned campaigns; read-only by default' },
  CLIENT: { name: 'Client', description: 'Restricted portal access to their own campaigns' },
};
