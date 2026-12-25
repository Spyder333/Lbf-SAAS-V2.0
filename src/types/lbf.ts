export type ServerMode = 'offline' | 'local' | 'lan' | 'cloud';

export type CurrencyCode = 'USD' | 'ZiG';

export type UserRole = 'admin' | 'manager' | 'accounts' | 'technician';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  tenantId: string;
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  resetCodeActive?: boolean;
  resetCodeExpiresAt?: string | null;
}

export interface ServerUserRecord extends AuthUser {
  passwordHash: string; // scrypt: salt:derivedKeyHex (never sent to client)
  resetCodeHash?: string | null; // salted scrypt hash of one-time reset code
  resetCodeExpiresAt?: string | null;
}

export type JobCardStatus =
  | 'Intake'
  | 'Quoted'
  | 'Approved'
  | 'In Progress'
  | 'Completed'
  | 'Invoiced';

export interface JobCard {
  id: string;
  tenantId: string;
  jobNumber: string;
  clientId: string;
  machineId?: string;
  status: JobCardStatus;
  priority: 'Standard' | 'Urgent' | 'Shutdown';
  assignedUnit: string; // e.g. Bay 1, Bay 2 Hardox, Mobile Rig 1
  assignedTechnician: string;
  scheduledDate: string;
  currency: CurrencyCode; // Quote currency strictly USD or ZiG
  zigRate: number;
  scopeSummary: string;
  boreNotes: string;
  quoteItems: InvoiceLineItem[];
  approvalReference?: string;
  approvedBy?: string;
  approvedAt?: string;
  linkedInvoiceId?: string;
  updatedAt: string;
}

export type PaymentMethod =
  | 'Cash'
  | 'CBZ Nostro'
  | 'RTGS'
  | 'EcoCash'
  | 'InnBucks'
  | 'Bank Transfer';

export interface InvoicePayment {
  id: string;
  receiptNumber: string;
  date: string;
  amount: number; // Strictly in the parent invoice's currency (USD or ZiG)
  method: PaymentMethod;
  reference: string;
  recordedBy: string;
  notes?: string;
}

export interface SystemConfig {
  defaultVatPercent: number;
  defaultZigRate: number;
  sessionTimeoutMin: number;
  lanUrl: string;
  cloudUrl: string;
  autoSyncEnabled: boolean;
  companyTagline: string;
  supportPhone: string;
  supportEmail: string;
  updatedAt: string;
  updatedBy: string;
}

export interface UsageMetrics {
  totalLogins: number;
  moduleViews: Record<string, number>;
  dailyActivity: Array<{ date: string; actions: number; logins: number }>;
  lastRecordedAt: string;
}

export interface ServerEndpointStatus {
  mode: ServerMode;
  label: string;
  endpoint: string;
  status: 'Connected' | 'Offline' | 'Standby' | 'Unreachable';
  pendingCount: number;
  lastSyncAt: string | null;
  detail: string;
}

export type ServiceCategoryId =
  | 'line-boring'
  | 'mobilization'
  | 'bucket-wear'
  | 'hardox-edge'
  | 'co2-welding'
  | 'gearbox-overhaul'
  | 'new-fabrication';

export interface ServiceDefinition {
  id: ServiceCategoryId;
  name: string;
  shortName: string;
  unit: string;
  defaultRateUsd: number;
  description: string;
}

export interface Tenant {
  id: string;
  name: string;
  region: string;
  address: string;
  phone: string;
  email: string;
  tinNumber: string;
  vatNumber: string;
  zigRate: number;
  updatedAt: string;
}

export interface Client {
  id: string;
  tenantId: string;
  name: string;
  contactPerson: string;
  phone: string;
  whatsapp: string;
  email: string;
  siteLocation: string;
  vatNumber: string;
  tinNumber: string;
  creditTermsDays: number;
  outstandingBalanceUsd: number;
  notes: string;
  updatedAt: string;
}

export type MachineCategory = 'Excavator' | 'Loader' | 'Crusher' | 'Haul Truck' | 'Dozer' | 'Other';

export interface BoreMeasurement {
  id: string;
  label: string;
  nominalMm: number;
  measuredMm: number;
  toleranceMm: number;
  notes: string;
}

export interface Machine {
  id: string;
  tenantId: string;
  clientId: string;
  assetCode: string;
  category: MachineCategory;
  make: string;
  model: string;
  serialNumber: string;
  year: number;
  hours: number;
  status: 'Active' | 'In Workshop' | 'Field Dispatch' | 'Standby';
  pinBores: BoreMeasurement[];
  lastServiceDate: string;
  notes: string;
  updatedAt: string;
}

export interface InvoiceLineItem {
  id: string;
  serviceId: ServiceCategoryId;
  description: string;
  quantity: number;
  unit: string;
  unitPriceUsd: number;
  engineeringNote?: string;
}

export type InvoiceStatus = 'Draft' | 'Issued' | 'Partial' | 'Paid' | 'Overdue' | 'Void';

export interface Invoice {
  id: string;
  tenantId: string;
  invoiceNumber: string;
  clientId: string;
  machineId?: string;
  jobCardId?: string;
  issueDate: string;
  dueDate: string;
  currency: CurrencyCode;
  zigRate: number;
  vatPercent: number;
  discountPercent: number;
  status: InvoiceStatus;
  lineItems: InvoiceLineItem[];
  payments?: InvoicePayment[];
  notes: string;
  poNumber: string;
  paymentReference?: string;
  updatedAt: string;
}

export type QuotationStatus =
  | 'Draft'
  | 'Sent'
  | 'Approved'
  | 'Declined'
  | 'Expired'
  | 'Converted';

export interface Quotation {
  id: string;
  tenantId: string;
  quoteNumber: string;
  clientId: string;
  machineId?: string;
  jobCardId?: string;
  issueDate: string;
  validUntil: string;
  currency: CurrencyCode;
  zigRate: number;
  vatPercent: number;
  discountPercent: number;
  status: QuotationStatus;
  reference: string;
  lineItems: InvoiceLineItem[];
  notes: string;
  approvedBy?: string;
  approvedAt?: string;
  convertedInvoiceId?: string;
  updatedAt: string;
}

export interface WorkbookSheet {
  id: string;
  name: string;
  rows: string[][];
}

export interface Workbook {
  id: string;
  tenantId: string;
  title: string;
  sheets: WorkbookSheet[];
  updatedAt: string;
}

export type AuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'sync'
  | 'export'
  | 'restore'
  | 'config'
  | 'release'
  | 'auth';

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  timestamp: string;
  actor: string;
  actorRole?: UserRole;
  action: AuditAction;
  entity: 'client' | 'machine' | 'invoice' | 'quotation' | 'job' | 'workbook' | 'tenant' | 'system' | 'sync' | 'user' | 'auth';
  entityId: string;
  summary: string;
  sourceMode: ServerMode;
  details?: string;
}

export interface AppReleaseNote {
  version: string;
  date: string;
  title: string;
  changes: string[];
  channel: 'Stable' | 'LTS';
}

export interface SyncOperation {
  id: string;
  tenantId: string;
  entity: 'client' | 'machine' | 'invoice' | 'quotation' | 'job' | 'workbook' | 'tenant';
  action: 'upsert' | 'delete';
  entityId: string;
  payload?: unknown;
  createdAt: string;
  status: 'pending' | 'synced' | 'failed';
  error?: string;
}

export interface AppStatePayload {
  version: string;
  lastSyncedAt: string | null;
  tenants: Tenant[];
  clients: Client[];
  machines: Machine[];
  jobCards?: JobCard[];
  quotations?: Quotation[];
  invoices: Invoice[];
  workbooks: Workbook[];
  auditLogs: AuditLogEntry[];
  releases: AppReleaseNote[];
  systemConfig?: SystemConfig;
  usageMetrics?: UsageMetrics;
}

export interface ServerConfig {
  mode: ServerMode;
  lanUrl: string;
  cloudUrl: string;
  autoSync: boolean;
}

export const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  defaultVatPercent: 15,
  defaultZigRate: 26.8,
  sessionTimeoutMin: 480,
  lanUrl: 'http://192.168.1.50:3000',
  cloudUrl: 'https://cloud.lbfsolutions.co.zw',
  autoSyncEnabled: false,
  companyTagline: 'Repair your buckets with us · Lineboring and Fabrication solutions',
  supportPhone: '077 900 4626',
  supportEmail: 'lineboringandfabrication@lbfsolutions.co.zw',
  updatedAt: '2026-12-20T08:30:00.000Z',
  updatedBy: 'System',
};

export const DEFAULT_USAGE_METRICS: UsageMetrics = {
  totalLogins: 0,
  moduleViews: {
    overview: 14,
    jobs: 12,
    quotations: 10,
    invoices: 21,
    fleet: 16,
    workbook: 9,
    calculators: 18,
    admin: 6,
    sync: 7,
  },
  dailyActivity: [
    { date: '2026-12-19', actions: 12, logins: 3 },
    { date: '2026-12-20', actions: 18, logins: 4 },
    { date: '2026-12-21', actions: 9, logins: 2 },
    { date: '2026-12-22', actions: 24, logins: 5 },
    { date: '2026-12-23', actions: 15, logins: 3 },
    { date: '2026-12-24', actions: 11, logins: 2 },
    { date: '2026-12-25', actions: 8, logins: 2 },
  ],
  lastRecordedAt: '2026-12-25T08:00:00.000Z',
};

export const LBF_SERVICES: ServiceDefinition[] = [
  {
    id: 'line-boring',
    name: 'Mobile Line Boring & Bush Fitting',
    shortName: 'Line Boring',
    unit: 'bore',
    defaultRateUsd: 240,
    description: 'Precision on-site boring, weld build-up, and hardened bush machining.',
  },
  {
    id: 'mobilization',
    name: 'Mobile Rig Mobilization & Dispatch',
    shortName: 'Mobilization',
    unit: 'trip',
    defaultRateUsd: 195,
    description: 'Field service truck dispatch, travel mileage, and on-site setup.',
  },
  {
    id: 'bucket-wear',
    name: 'Bucket Wear Package & Hardfacing',
    shortName: 'Bucket Hardfacing',
    unit: 'm²',
    defaultRateUsd: 185,
    description: 'Chromium-carbide hardfacing strips, heel shrouds, and floor rebuilds.',
  },
  {
    id: 'hardox-edge',
    name: 'Hardox Cutting Edge Replacement',
    shortName: 'Hardox Edge',
    unit: 'plate',
    defaultRateUsd: 680,
    description: 'Hardox 450/500 beveled cutting edges, adapters, and pre-heat welding.',
  },
  {
    id: 'co2-welding',
    name: 'Structural CO2 Welding & Crack Repair',
    shortName: 'CO2 Welding',
    unit: 'hr',
    defaultRateUsd: 78,
    description: 'Flux-cored and CO2 shielded structural boom, stick, and chassis welds.',
  },
  {
    id: 'gearbox-overhaul',
    name: 'Gearbox & Swing Drive Overhaul',
    shortName: 'Gearbox Overhaul',
    unit: 'job',
    defaultRateUsd: 1150,
    description: 'Bearing clearance reset, backlash adjustment, seal kit, and spin test.',
  },
  {
    id: 'new-fabrication',
    name: 'New Bucket Fabrication & Design',
    shortName: 'New Fabrication',
    unit: 'unit',
    defaultRateUsd: 3800,
    description: 'Custom heavy rock, trenching, or high-capacity loader buckets.',
  },
];

export const LBF_CONTACT = {
  company: 'LBF Solutions',
  tagline: 'Repair your buckets with us · Lineboring and Fabrication solutions',
  address: 'Carlton Road, Harare, Zimbabwe, 17032',
  phone: '077 900 4626',
  whatsapp: '+263 77 900 4626',
  email: 'lineboringandfabrication@lbfsolutions.co.zw',
};

export const APP_VERSION = '2.5.0';
