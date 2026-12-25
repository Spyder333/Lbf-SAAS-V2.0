import { UserRole } from '../types/lbf';

export type NavTabId = 'overview' | 'invoices' | 'fleet' | 'workbook' | 'calculators' | 'admin' | 'sync';

export interface RolePermissions {
  label: string;
  summary: string;
  allowedTabs: NavTabId[];
  canViewFinancials: boolean;
  canEditInvoices: boolean;
  canManageClients: boolean;
  canManageMachines: boolean;
  canEditWorkbook: boolean;
  canManageUsers: boolean;
  canEditSystemConfig: boolean;
  canManageBackups: boolean;
  canDeleteRecords: boolean;
  canSyncServers: boolean;
}

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  admin: {
    label: 'Administrator',
    summary: 'Full access to financial ledgers, fleet specs, user roles, system configuration, sync, and backups.',
    allowedTabs: ['overview', 'invoices', 'fleet', 'workbook', 'calculators', 'admin', 'sync'],
    canViewFinancials: true,
    canEditInvoices: true,
    canManageClients: true,
    canManageMachines: true,
    canEditWorkbook: true,
    canManageUsers: true,
    canEditSystemConfig: true,
    canManageBackups: true,
    canDeleteRecords: true,
    canSyncServers: true,
  },
  manager: {
    label: 'Workshop Manager',
    summary: 'Operations, invoicing, fleet, workbook, calculators, and server sync.',
    allowedTabs: ['overview', 'invoices', 'fleet', 'workbook', 'calculators', 'sync'],
    canViewFinancials: true,
    canEditInvoices: true,
    canManageClients: true,
    canManageMachines: true,
    canEditWorkbook: true,
    canManageUsers: false,
    canEditSystemConfig: false,
    canManageBackups: false,
    canDeleteRecords: false,
    canSyncServers: true,
  },
  accounts: {
    label: 'Accounts & Billing',
    summary: 'Tax invoicing, client billing balances, workbook exports, and quote pricing. No admin or server controls.',
    allowedTabs: ['overview', 'invoices', 'fleet', 'workbook', 'calculators'],
    canViewFinancials: true,
    canEditInvoices: true,
    canManageClients: true,
    canManageMachines: false,
    canEditWorkbook: true,
    canManageUsers: false,
    canEditSystemConfig: false,
    canManageBackups: false,
    canDeleteRecords: false,
    canSyncServers: false,
  },
  technician: {
    label: 'Field Technician',
    summary: 'Machinery pin bore specs, engineering calculators, and bore log sheets. Financial figures and billing are hidden.',
    allowedTabs: ['overview', 'fleet', 'workbook', 'calculators'],
    canViewFinancials: false,
    canEditInvoices: false,
    canManageClients: false,
    canManageMachines: true,
    canEditWorkbook: false,
    canManageUsers: false,
    canEditSystemConfig: false,
    canManageBackups: false,
    canDeleteRecords: false,
    canSyncServers: false,
  },
};

export function canAccessTab(role: UserRole, tab: NavTabId): boolean {
  return ROLE_PERMISSIONS[role]?.allowedTabs.includes(tab) ?? false;
}

export function getRoleLabel(role: UserRole): string {
  return ROLE_PERMISSIONS[role]?.label || role;
}
