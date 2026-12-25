import { UserRole } from '../types/lbf';

export type NavTabId = 'overview' | 'jobs' | 'quotations' | 'invoices' | 'fleet' | 'workbook' | 'calculators' | 'admin' | 'sync';

export interface RolePermissions {
  label: string;
  summary: string;
  allowedTabs: NavTabId[];
  canViewFinancials: boolean;
  canEditInvoices: boolean;
  canRecordPayments: boolean;
  canManageJobs: boolean;
  canApproveQuotes: boolean;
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
    summary: 'Full access to job cards, quotes, invoices, receipts, fleet specs, user roles, reset codes, system config, and backups.',
    allowedTabs: ['overview', 'jobs', 'quotations', 'invoices', 'fleet', 'workbook', 'calculators', 'admin', 'sync'],
    canViewFinancials: true,
    canEditInvoices: true,
    canRecordPayments: true,
    canManageJobs: true,
    canApproveQuotes: true,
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
    summary: 'Job cards, dispatch, quote approvals, invoicing, receipts, fleet, workbook, calculators, and sync.',
    allowedTabs: ['overview', 'jobs', 'quotations', 'invoices', 'fleet', 'workbook', 'calculators', 'sync'],
    canViewFinancials: true,
    canEditInvoices: true,
    canRecordPayments: true,
    canManageJobs: true,
    canApproveQuotes: true,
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
    summary: 'Quote-to-invoice conversion, tax invoicing, partial payments, printable receipts, client balances, and workbooks.',
    allowedTabs: ['overview', 'jobs', 'quotations', 'invoices', 'fleet', 'workbook', 'calculators'],
    canViewFinancials: true,
    canEditInvoices: true,
    canRecordPayments: true,
    canManageJobs: false,
    canApproveQuotes: true,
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
    summary: 'Assigned job cards, dispatch status updates, pin bore logs, and engineering calculators. Billing figures are hidden.',
    allowedTabs: ['overview', 'jobs', 'fleet', 'workbook', 'calculators'],
    canViewFinancials: false,
    canEditInvoices: false,
    canRecordPayments: false,
    canManageJobs: true,
    canApproveQuotes: false,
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
