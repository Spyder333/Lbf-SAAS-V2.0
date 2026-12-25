import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  APP_VERSION,
  AppStatePayload,
  AuditAction,
  AuditLogEntry,
  AuthUser,
  Client,
  DEFAULT_SYSTEM_CONFIG,
  DEFAULT_USAGE_METRICS,
  Invoice,
  InvoiceLineItem,
  InvoicePayment,
  InvoiceStatus,
  JobCard,
  Machine,
  PaymentMethod,
  Quotation,
  ServerConfig,
  ServerMode,
  SyncOperation,
  SystemConfig,
  Tenant,
  Workbook,
} from '../types/lbf';
import { computeInvoicePaymentsSummary, createId, nextInvoiceNumber, nextQuoteNumber, nextReceiptNumber } from './format';
import { NavTabId, ROLE_PERMISSIONS, RolePermissions } from './rbac';
import { createSeedData } from './seedData';

const STORAGE_KEYS = {
  state: 'lbf_portal_state_v2',
  queue: 'lbf_portal_sync_queue_v2',
  server: 'lbf_portal_server_config_v2',
  tenant: 'lbf_portal_active_tenant_v2',
  theme: 'lbf_portal_theme_v2',
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage restricted
  }
}

export function validateEndpointUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.origin + (u.pathname === '/' ? '' : u.pathname);
  } catch {
    return null;
  }
}

export interface SyncResult {
  ok: boolean;
  message: string;
  applied?: number;
  skipped?: number;
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
}

interface LBFContextValue {
  // Auth & RBAC (token strictly in JS/React memory only)
  authReady: boolean;
  needsSetup: boolean;
  serverReachable: boolean;
  authToken: string | null;
  currentUser: AuthUser | null;
  permissions: RolePermissions;
  setupInitialAdmin: (name: string, email: string, password: string) => Promise<AuthActionResult>;
  login: (email: string, password: string) => Promise<AuthActionResult>;
  resetPasswordWithCode: (email: string, code: string, newPassword: string) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  refreshAuthStatus: () => Promise<void>;
  apiFetch: (path: string, init?: RequestInit, overrideMode?: ServerMode) => Promise<Response>;

  // Workspace state
  state: AppStatePayload;
  activeTenantId: string;
  activeTenant: Tenant;
  setActiveTenantId: (id: string) => void;
  serverConfig: ServerConfig;
  setServerConfig: (next: Partial<ServerConfig>) => void;
  syncQueue: SyncOperation[];
  isSyncing: boolean;
  isOnline: boolean;
  lastHealth: { ok: boolean; version?: string; serverTime?: string; dataBytes?: number } | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  toast: { id: number; text: string; tone: 'success' | 'info' | 'error' } | null;
  showToast: (text: string, tone?: 'success' | 'info' | 'error') => void;

  // Usage tracking
  trackModuleView: (module: NavTabId) => void;

  // Draft invoice item hand-off from calculators / workbook
  pendingInvoiceItems: InvoiceLineItem[];
  queueItemsForNewInvoice: (items: InvoiceLineItem[], navigateToInvoices?: () => void) => void;
  consumePendingInvoiceItems: () => InvoiceLineItem[];

  // CRUD actions
  upsertClient: (client: Client) => void;
  deleteClient: (id: string) => void;
  upsertMachine: (machine: Machine) => void;
  deleteMachine: (id: string) => void;
  upsertJobCard: (job: JobCard) => void;
  deleteJobCard: (id: string) => void;
  convertJobToInvoice: (job: JobCard) => Invoice;
  upsertQuotation: (quote: Quotation) => void;
  deleteQuotation: (id: string) => void;
  convertQuotationToInvoice: (quote: Quotation) => Invoice;
  upsertInvoice: (invoice: Invoice) => void;
  deleteInvoice: (id: string) => void;
  recordInvoicePayment: (
    invoiceId: string,
    input: { date: string; amount: number; method: PaymentMethod; reference: string; notes?: string }
  ) => InvoicePayment | null;
  deleteInvoicePayment: (invoiceId: string, paymentId: string) => void;
  upsertWorkbook: (workbook: Workbook) => void;
  upsertTenant: (tenant: Tenant) => void;

  // Sync & admin
  runSyncNow: (options?: { silent?: boolean; includeFailed?: boolean }) => Promise<SyncResult>;
  checkServerHealth: (overrideMode?: ServerMode) => Promise<boolean>;
  clearSyncedQueueItems: () => void;
  retryFailedQueueItems: () => void;
  exportLocalBackup: () => void;
  importBackupJson: (data: AppStatePayload) => void;
  resetDemoData: () => void;
  saveLocalSystemConfig: (config: SystemConfig) => void;
  recordCustomAudit: (action: AuditAction, entity: AuditLogEntry['entity'], entityId: string, summary: string) => void;
}

const LBFContext = createContext<LBFContextValue | null>(null);

export const LBFProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppStatePayload>(() => {
    const saved = safeReadJson<AppStatePayload | null>(STORAGE_KEYS.state, null);
    if (saved && Array.isArray(saved.tenants) && saved.tenants.length > 0) {
      const seedData = createSeedData();
      const seedTenants = seedData.tenants;
      const hadLegacy = saved.tenants.some((t) => t.id === 'tenant-bulawayo' || t.id === 'tenant-dyke' || t.name === 'Harare HQ Workshop');
      const mapId = (id: string) => (id === 'tenant-harare' ? 'tenant-harare' : 'tenant-mobile');
      return {
        ...saved,
        tenants: hadLegacy ? seedTenants : saved.tenants,
        clients: hadLegacy ? saved.clients.map((c) => ({ ...c, tenantId: mapId(c.tenantId) })) : saved.clients,
        machines: hadLegacy ? saved.machines.map((m) => ({ ...m, tenantId: mapId(m.tenantId) })) : saved.machines,
        jobCards: Array.isArray(saved.jobCards) ? saved.jobCards.map((j) => (hadLegacy ? { ...j, tenantId: mapId(j.tenantId) } : j)) : (seedData.jobCards || []),
        quotations: Array.isArray(saved.quotations) ? saved.quotations.map((q) => (hadLegacy ? { ...q, tenantId: mapId(q.tenantId) } : q)) : (seedData.quotations || []),
        invoices: hadLegacy ? saved.invoices.map((i) => ({ ...i, tenantId: mapId(i.tenantId) })) : saved.invoices,
        workbooks: hadLegacy ? saved.workbooks.map((w) => ({ ...w, tenantId: mapId(w.tenantId) })) : saved.workbooks,
        auditLogs: hadLegacy ? saved.auditLogs.map((l) => ({ ...l, tenantId: mapId(l.tenantId) })) : saved.auditLogs,
        systemConfig: { ...DEFAULT_SYSTEM_CONFIG, ...(saved.systemConfig || {}) },
        usageMetrics: {
          ...DEFAULT_USAGE_METRICS,
          ...(saved.usageMetrics || {}),
          moduleViews: { ...DEFAULT_USAGE_METRICS.moduleViews, ...(saved.usageMetrics?.moduleViews || {}) },
        },
      };
    }
    return {
      ...createSeedData(),
      systemConfig: { ...DEFAULT_SYSTEM_CONFIG },
      usageMetrics: { ...DEFAULT_USAGE_METRICS, moduleViews: { ...DEFAULT_USAGE_METRICS.moduleViews } },
    };
  });

  const [syncQueue, setSyncQueue] = useState<SyncOperation[]>(() =>
    safeReadJson<SyncOperation[]>(STORAGE_KEYS.queue, [])
  );

  const [serverConfig, setServerConfigState] = useState<ServerConfig>(() =>
    safeReadJson<ServerConfig>(STORAGE_KEYS.server, {
      mode: 'local',
      lanUrl: 'http://192.168.1.50:3000',
      cloudUrl: 'https://cloud.lbfsolutions.co.zw',
      autoSync: true,
    })
  );

  const [activeTenantId, setActiveTenantIdState] = useState<string>(() =>
    safeReadJson<string>(STORAGE_KEYS.tenant, '') || 'tenant-harare'
  );

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = safeReadJson<'light' | 'dark'>(STORAGE_KEYS.theme, 'light');
    return saved === 'dark' ? 'dark' : 'light';
  });

  // In-memory auth session state (never written to localStorage / sessionStorage)
  const [authReady, setAuthReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [serverReachable, setServerReachable] = useState(true);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastHealth, setLastHealth] = useState<LBFContextValue['lastHealth']>(null);
  const [toast, setToast] = useState<LBFContextValue['toast']>(null);
  const [pendingInvoiceItems, setPendingInvoiceItems] = useState<InvoiceLineItem[]>([]);

  const syncInFlightRef = useRef(false);
  const syncQueueRef = useRef<SyncOperation[]>(syncQueue);
  useEffect(() => {
    syncQueueRef.current = syncQueue;
  }, [syncQueue]);

  const permissions = useMemo<RolePermissions>(
    () => ROLE_PERMISSIONS[currentUser?.role || 'technician'],
    [currentUser?.role]
  );

  const showToast = useCallback((text: string, tone: 'success' | 'info' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr && curr.id === id ? null : curr));
    }, 3400);
  }, []);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.state, state);
  }, [state]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.queue, syncQueue);
  }, [syncQueue]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.server, serverConfig);
  }, [serverConfig]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.tenant, activeTenantId);
  }, [activeTenantId]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.theme, theme);
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const getBaseUrl = useCallback(
    (mode: ServerMode = serverConfig.mode): string | null => {
      if (mode === 'offline') return null;
      if (mode === 'local') return '';
      if (mode === 'lan') return validateEndpointUrl(serverConfig.lanUrl);
      if (mode === 'cloud') return validateEndpointUrl(serverConfig.cloudUrl);
      return null;
    },
    [serverConfig]
  );

  const apiFetch = useCallback(
    async (path: string, init: RequestInit = {}, overrideMode?: ServerMode): Promise<Response> => {
      const mode = overrideMode ?? serverConfig.mode;
      const base = mode === 'offline' ? '' : getBaseUrl(mode) ?? '';
      const headers = new Headers(init.headers || {});
      if (authToken) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(`${base}${path}`, { ...init, headers, cache: 'no-store' });
    },
    [authToken, getBaseUrl, serverConfig.mode]
  );

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      if (!res.ok) throw new Error('Auth status unavailable');
      const data = await res.json();
      setNeedsSetup(Boolean(data.needsSetup));
      setServerReachable(true);
    } catch {
      setServerReachable(false);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const hydrateAfterAuth = useCallback(async (token: string, user: AuthUser) => {
    setAuthToken(token);
    setCurrentUser(user);
    setActiveTenantIdState(user.tenantId || 'tenant-harare');
    setNeedsSetup(false);
    try {
      const res = await fetch('/api/bootstrap', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const remote = (await res.json()) as AppStatePayload;
        const nextSystemConfig = { ...DEFAULT_SYSTEM_CONFIG, ...(remote.systemConfig || {}) };
        setState({
          ...remote,
          version: APP_VERSION,
          jobCards: Array.isArray(remote.jobCards) ? remote.jobCards : [],
          quotations: Array.isArray(remote.quotations) ? remote.quotations : [],
          systemConfig: nextSystemConfig,
          usageMetrics: {
            ...DEFAULT_USAGE_METRICS,
            ...(remote.usageMetrics || {}),
            moduleViews: { ...DEFAULT_USAGE_METRICS.moduleViews, ...(remote.usageMetrics?.moduleViews || {}) },
          },
        });
        setServerConfigState((prev) => ({
          ...prev,
          autoSync: nextSystemConfig.autoSyncEnabled,
          lanUrl: nextSystemConfig.lanUrl || prev.lanUrl,
          cloudUrl: nextSystemConfig.cloudUrl || prev.cloudUrl,
        }));
      }
    } catch {
      // Keep local cached state when network drops
    }
  }, []);

  const setupInitialAdmin = useCallback(
    async (name: string, email: string, password: string): Promise<AuthActionResult> => {
      try {
        const res = await fetch('/api/auth/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, password }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || 'Setup failed.' };
        await hydrateAfterAuth(data.token, data.user);
        showToast(`Administrator account created. Welcome, ${data.user.name}.`, 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach server to complete initial setup.' };
      }
    },
    [hydrateAfterAuth, showToast]
  );

  const login = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || 'Invalid credentials.' };
        await hydrateAfterAuth(data.token, data.user);
        showToast(`Signed in as ${data.user.name} (${data.user.role})`, 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Server unreachable. Start the local LBF server to sign in.' };
      }
    },
    [hydrateAfterAuth, showToast]
  );

  const resetPasswordWithCode = useCallback(
    async (email: string, code: string, newPassword: string): Promise<AuthActionResult> => {
      try {
        const res = await fetch('/api/auth/reset-with-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, code, newPassword }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || 'Could not reset password.' };
        showToast('Password updated. Sign in with your new password.', 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Server unreachable. Ensure the local LBF server is running.' };
      }
    },
    [showToast]
  );

  const logout = useCallback(async () => {
    try {
      if (authToken) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      }
    } catch {
      // Ignore network errors on logout
    } finally {
      setAuthToken(null);
      setCurrentUser(null);
      setPendingInvoiceItems([]);
      await refreshAuthStatus();
    }
  }, [authToken, refreshAuthStatus]);

  const activeTenant = useMemo(
    () => state.tenants.find((t) => t.id === activeTenantId) || state.tenants[0],
    [state.tenants, activeTenantId]
  );

  const pushAudit = useCallback(
    (
      action: AuditAction,
      entity: AuditLogEntry['entity'],
      entityId: string,
      summary: string,
      tenantId?: string
    ): AuditLogEntry => ({
      id: createId('aud'),
      tenantId: tenantId || activeTenantId,
      timestamp: new Date().toISOString(),
      actor: currentUser?.name || 'Workshop User',
      actorRole: currentUser?.role,
      action,
      entity,
      entityId,
      summary,
      sourceMode: serverConfig.mode,
    }),
    [activeTenantId, currentUser?.name, currentUser?.role, serverConfig.mode]
  );

  const enqueue = useCallback(
    (
      entity: SyncOperation['entity'],
      action: SyncOperation['action'],
      entityId: string,
      tenantId: string,
      payload?: unknown
    ) => {
      const op: SyncOperation = {
        id: createId('op'),
        tenantId,
        entity,
        action,
        entityId,
        payload,
        createdAt: new Date().toISOString(),
        status: 'pending',
      };
      setSyncQueue((prev) => [op, ...prev].slice(0, 400));
    },
    []
  );

  const trackModuleView = useCallback(
    (mod: NavTabId) => {
      setState((prev) => {
        const curr = prev.usageMetrics || DEFAULT_USAGE_METRICS;
        return {
          ...prev,
          usageMetrics: {
            ...curr,
            moduleViews: {
              ...curr.moduleViews,
              [mod]: (curr.moduleViews[mod] || 0) + 1,
            },
            lastRecordedAt: new Date().toISOString(),
          },
        };
      });
      if (authToken && serverConfig.mode !== 'offline') {
        void apiFetch('/api/usage', {
          method: 'POST',
          body: JSON.stringify({ module: mod }),
        }).catch(() => undefined);
      }
    },
    [apiFetch, authToken, serverConfig.mode]
  );

  const checkServerHealth = useCallback(
    async (overrideMode?: ServerMode): Promise<boolean> => {
      const mode = overrideMode ?? serverConfig.mode;
      const base = getBaseUrl(mode);
      if (base === null) {
        setLastHealth({ ok: false });
        return false;
      }
      try {
        const res = await fetch(`${base}/api/health`, { method: 'GET', cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP error');
        const data = await res.json();
        setLastHealth({
          ok: true,
          version: data.version,
          serverTime: data.serverTime,
          dataBytes: data.dataBytes,
        });
        return true;
      } catch {
        setLastHealth({ ok: false });
        return false;
      }
    },
    [getBaseUrl, serverConfig.mode]
  );

  useEffect(() => {
    if (serverConfig.mode !== 'offline' && currentUser) {
      void checkServerHealth();
    }
  }, [serverConfig.mode, checkServerHealth, currentUser]);

  const setActiveTenantId = useCallback((id: string) => {
    setActiveTenantIdState(id);
  }, []);

  const setServerConfig = useCallback(
    (next: Partial<ServerConfig>) => {
      setServerConfigState((prev) => {
        const updated = { ...prev, ...next };
        if (next.mode && next.mode !== prev.mode) {
          const audit = pushAudit('config', 'system', next.mode, `Switched server mode from ${prev.mode} to ${next.mode}`);
          setState((s) => ({ ...s, auditLogs: [audit, ...s.auditLogs].slice(0, 600) }));
          showToast(`Server mode: ${next.mode.toUpperCase()} (local data preserved)`, 'info');
        }
        return updated;
      });
    },
    [pushAudit, showToast]
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const queueItemsForNewInvoice = useCallback(
    (items: InvoiceLineItem[], navigateToInvoices?: () => void) => {
      setPendingInvoiceItems((prev) => [...prev, ...items]);
      showToast(`Added ${items.length} item${items.length === 1 ? '' : 's'} to new invoice draft`, 'success');
      if (navigateToInvoices) navigateToInvoices();
    },
    [showToast]
  );

  const consumePendingInvoiceItems = useCallback(() => {
    const items = pendingInvoiceItems;
    if (items.length > 0) setPendingInvoiceItems([]);
    return items;
  }, [pendingInvoiceItems]);

  const upsertClient = useCallback(
    (client: Client) => {
      const updated: Client = { ...client, updatedAt: new Date().toISOString() };
      setState((prev) => {
        const exists = prev.clients.some((c) => c.id === updated.id);
        const clients = exists ? prev.clients.map((c) => (c.id === updated.id ? updated : c)) : [updated, ...prev.clients];
        const audit = pushAudit(exists ? 'update' : 'create', 'client', updated.id, `${exists ? 'Updated' : 'Added'} client ${updated.name}`, updated.tenantId);
        return { ...prev, clients, auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('client', 'upsert', updated.id, updated.tenantId, updated);
    },
    [enqueue, pushAudit]
  );

  const deleteClient = useCallback(
    (id: string) => {
      setState((prev) => {
        const target = prev.clients.find((c) => c.id === id);
        if (!target) return prev;
        const audit = pushAudit('delete', 'client', id, `Removed client ${target.name}`, target.tenantId);
        enqueue('client', 'delete', id, target.tenantId);
        return { ...prev, clients: prev.clients.filter((c) => c.id !== id), auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
    },
    [enqueue, pushAudit]
  );

  const upsertMachine = useCallback(
    (machine: Machine) => {
      const updated: Machine = { ...machine, updatedAt: new Date().toISOString() };
      setState((prev) => {
        const exists = prev.machines.some((m) => m.id === updated.id);
        const machines = exists ? prev.machines.map((m) => (m.id === updated.id ? updated : m)) : [updated, ...prev.machines];
        const audit = pushAudit(exists ? 'update' : 'create', 'machine', updated.id, `${exists ? 'Updated' : 'Registered'} ${updated.make} ${updated.model} (${updated.assetCode})`, updated.tenantId);
        return { ...prev, machines, auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('machine', 'upsert', updated.id, updated.tenantId, updated);
    },
    [enqueue, pushAudit]
  );

  const deleteMachine = useCallback(
    (id: string) => {
      setState((prev) => {
        const target = prev.machines.find((m) => m.id === id);
        if (!target) return prev;
        const audit = pushAudit('delete', 'machine', id, `Removed machine ${target.make} ${target.model} (${target.assetCode})`, target.tenantId);
        enqueue('machine', 'delete', id, target.tenantId);
        return { ...prev, machines: prev.machines.filter((m) => m.id !== id), auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
    },
    [enqueue, pushAudit]
  );

  const upsertJobCard = useCallback(
    (job: JobCard) => {
      const updated: JobCard = { ...job, updatedAt: new Date().toISOString() };
      setState((prev) => {
        const current = prev.jobCards || [];
        const exists = current.some((j) => j.id === updated.id);
        const jobCards = exists ? current.map((j) => (j.id === updated.id ? updated : j)) : [updated, ...current];
        const audit = pushAudit(
          exists ? 'update' : 'create',
          'job',
          updated.id,
          `${exists ? 'Updated' : 'Created'} job card ${updated.jobNumber} (${updated.status})`,
          updated.tenantId
        );
        return { ...prev, jobCards, auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('job', 'upsert', updated.id, updated.tenantId, updated);
    },
    [enqueue, pushAudit]
  );

  const deleteJobCard = useCallback(
    (id: string) => {
      setState((prev) => {
        const current = prev.jobCards || [];
        const target = current.find((j) => j.id === id);
        if (!target) return prev;
        const audit = pushAudit('delete', 'job', id, `Deleted job card ${target.jobNumber}`, target.tenantId);
        enqueue('job', 'delete', id, target.tenantId);
        return { ...prev, jobCards: current.filter((j) => j.id !== id), auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
    },
    [enqueue, pushAudit]
  );

  const convertJobToInvoice = useCallback(
    (job: JobCard): Invoice => {
      const today = new Date().toISOString().slice(0, 10);
      const due = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const invoice: Invoice = {
        id: createId('inv'),
        tenantId: job.tenantId,
        invoiceNumber: nextInvoiceNumber(state.invoices),
        clientId: job.clientId,
        machineId: job.machineId,
        jobCardId: job.id,
        issueDate: today,
        dueDate: due,
        currency: job.currency,
        zigRate: job.zigRate || activeTenant.zigRate || 26.8,
        vatPercent: state.systemConfig?.defaultVatPercent ?? 15,
        discountPercent: 0,
        status: 'Draft',
        poNumber: job.approvalReference || '',
        payments: [],
        notes: `Converted from Job Card ${job.jobNumber}. ${job.scopeSummary}`,
        lineItems: job.quoteItems.map((li) => ({ ...li, id: createId('li') })),
        updatedAt: new Date().toISOString(),
      };
      const updatedJob: JobCard = {
        ...job,
        status: 'Invoiced',
        linkedInvoiceId: invoice.id,
        updatedAt: new Date().toISOString(),
      };
      setState((prev) => {
        const invoices = [invoice, ...prev.invoices];
        const jobCards = (prev.jobCards || []).map((j) => (j.id === job.id ? updatedJob : j));
        const auditInv = pushAudit(
          'create',
          'invoice',
          invoice.id,
          `Created ${invoice.currency} tax invoice ${invoice.invoiceNumber} from job ${job.jobNumber}`,
          invoice.tenantId
        );
        return { ...prev, invoices, jobCards, auditLogs: [auditInv, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('invoice', 'upsert', invoice.id, invoice.tenantId, invoice);
      enqueue('job', 'upsert', updatedJob.id, updatedJob.tenantId, updatedJob);
      showToast(`Created ${invoice.currency} invoice ${invoice.invoiceNumber} from ${job.jobNumber}`, 'success');
      return invoice;
    },
    [activeTenant.zigRate, enqueue, pushAudit, showToast, state.invoices, state.systemConfig?.defaultVatPercent]
  );

  const upsertQuotation = useCallback(
    (quote: Quotation) => {
      const updated: Quotation = { ...quote, updatedAt: new Date().toISOString() };
      setState((prev) => {
        const current = prev.quotations || [];
        const exists = current.some((q) => q.id === updated.id);
        const quotations = exists ? current.map((q) => (q.id === updated.id ? updated : q)) : [updated, ...current];
        const audit = pushAudit(
          exists ? 'update' : 'create',
          'quotation',
          updated.id,
          `${exists ? 'Updated' : 'Created'} quotation ${updated.quoteNumber || nextQuoteNumber(current)} (${updated.status})`,
          updated.tenantId
        );
        return { ...prev, quotations, auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('quotation', 'upsert', updated.id, updated.tenantId, updated);
    },
    [enqueue, pushAudit]
  );

  const deleteQuotation = useCallback(
    (id: string) => {
      setState((prev) => {
        const current = prev.quotations || [];
        const target = current.find((q) => q.id === id);
        if (!target) return prev;
        const audit = pushAudit('delete', 'quotation', id, `Deleted quotation ${target.quoteNumber}`, target.tenantId);
        enqueue('quotation', 'delete', id, target.tenantId);
        return { ...prev, quotations: current.filter((q) => q.id !== id), auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
    },
    [enqueue, pushAudit]
  );

  const convertQuotationToInvoice = useCallback(
    (quote: Quotation): Invoice => {
      const today = new Date().toISOString().slice(0, 10);
      const due = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const invoice: Invoice = {
        id: createId('inv'),
        tenantId: quote.tenantId,
        invoiceNumber: nextInvoiceNumber(state.invoices),
        clientId: quote.clientId,
        machineId: quote.machineId,
        jobCardId: quote.jobCardId,
        issueDate: today,
        dueDate: due,
        currency: quote.currency,
        zigRate: quote.zigRate || activeTenant.zigRate || 26.8,
        vatPercent: quote.vatPercent ?? state.systemConfig?.defaultVatPercent ?? 15,
        discountPercent: quote.discountPercent || 0,
        status: 'Draft',
        poNumber: quote.reference || '',
        payments: [],
        notes: `Converted from Quotation ${quote.quoteNumber}. ${quote.notes || ''}`.trim(),
        lineItems: quote.lineItems.map((li) => ({ ...li, id: createId('li') })),
        updatedAt: new Date().toISOString(),
      };
      const updatedQuote: Quotation = {
        ...quote,
        status: 'Converted',
        convertedInvoiceId: invoice.id,
        updatedAt: new Date().toISOString(),
      };
      const linkedJob = quote.jobCardId
        ? (state.jobCards || []).find((j) => j.id === quote.jobCardId)
        : undefined;
      const updatedJob: JobCard | undefined = linkedJob
        ? { ...linkedJob, status: 'Invoiced', linkedInvoiceId: invoice.id, updatedAt: new Date().toISOString() }
        : undefined;

      setState((prev) => {
        const invoices = [invoice, ...prev.invoices];
        const quotations = (prev.quotations || []).map((q) => (q.id === quote.id ? updatedQuote : q));
        const jobCards = updatedJob
          ? (prev.jobCards || []).map((j) => (j.id === updatedJob.id ? updatedJob : j))
          : prev.jobCards;
        const auditInv = pushAudit(
          'create',
          'invoice',
          invoice.id,
          `Created ${invoice.currency} tax invoice ${invoice.invoiceNumber} from quotation ${quote.quoteNumber}`,
          invoice.tenantId
        );
        return { ...prev, invoices, quotations, jobCards, auditLogs: [auditInv, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('invoice', 'upsert', invoice.id, invoice.tenantId, invoice);
      enqueue('quotation', 'upsert', updatedQuote.id, updatedQuote.tenantId, updatedQuote);
      if (updatedJob) {
        enqueue('job', 'upsert', updatedJob.id, updatedJob.tenantId, updatedJob);
      }
      showToast(`Converted ${quote.quoteNumber} into ${invoice.currency} invoice ${invoice.invoiceNumber}`, 'success');
      return invoice;
    },
    [activeTenant.zigRate, enqueue, pushAudit, showToast, state.invoices, state.jobCards, state.systemConfig?.defaultVatPercent]
  );

  const upsertInvoice = useCallback(
    (invoice: Invoice) => {
      const updated: Invoice = { ...invoice, updatedAt: new Date().toISOString() };
      setState((prev) => {
        const exists = prev.invoices.some((inv) => inv.id === updated.id);
        const invoices = exists ? prev.invoices.map((inv) => (inv.id === updated.id ? updated : inv)) : [updated, ...prev.invoices];
        const audit = pushAudit(exists ? 'update' : 'create', 'invoice', updated.id, `${exists ? 'Updated' : 'Created'} invoice ${updated.invoiceNumber} (${updated.status})`, updated.tenantId);
        return { ...prev, invoices, auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('invoice', 'upsert', updated.id, updated.tenantId, updated);
    },
    [enqueue, pushAudit]
  );

  const deleteInvoice = useCallback(
    (id: string) => {
      setState((prev) => {
        const target = prev.invoices.find((inv) => inv.id === id);
        if (!target) return prev;
        const audit = pushAudit('delete', 'invoice', id, `Deleted invoice ${target.invoiceNumber}`, target.tenantId);
        enqueue('invoice', 'delete', id, target.tenantId);
        return { ...prev, invoices: prev.invoices.filter((inv) => inv.id !== id), auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
    },
    [enqueue, pushAudit]
  );

  const recordInvoicePayment = useCallback(
    (
      invoiceId: string,
      input: { date: string; amount: number; method: PaymentMethod; reference: string; notes?: string }
    ): InvoicePayment | null => {
      const target = state.invoices.find((inv) => inv.id === invoiceId);
      if (!target) return null;
      const payment: InvoicePayment = {
        id: createId('pay'),
        receiptNumber: nextReceiptNumber(state.invoices),
        date: input.date,
        amount: Number(input.amount.toFixed(2)),
        method: input.method,
        reference: input.reference.trim(),
        recordedBy: currentUser?.name || 'Accounts User',
        notes: input.notes?.trim() || undefined,
      };
      const nextPayments = [...(target.payments || []), payment];
      const tempInv: Invoice = { ...target, payments: nextPayments };
      const summary = computeInvoicePaymentsSummary(tempInv);
      const nextStatus: InvoiceStatus = summary.isFullyPaid ? 'Paid' : summary.isPartial ? 'Partial' : target.status;
      const updated: Invoice = { ...tempInv, status: nextStatus, updatedAt: new Date().toISOString() };

      setState((prev) => {
        const invoices = prev.invoices.map((inv) => (inv.id === invoiceId ? updated : inv));
        const audit = pushAudit(
          'update',
          'invoice',
          invoiceId,
          `Recorded ${target.currency} ${payment.amount.toFixed(2)} receipt ${payment.receiptNumber} (${payment.method}) on ${target.invoiceNumber}`,
          target.tenantId
        );
        return { ...prev, invoices, auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('invoice', 'upsert', updated.id, updated.tenantId, updated);
      showToast(`Receipt ${payment.receiptNumber} recorded — status: ${nextStatus}`, 'success');
      return payment;
    },
    [currentUser?.name, enqueue, pushAudit, showToast, state.invoices]
  );

  const deleteInvoicePayment = useCallback(
    (invoiceId: string, paymentId: string) => {
      const target = state.invoices.find((inv) => inv.id === invoiceId);
      if (!target) return;
      const removed = (target.payments || []).find((p) => p.id === paymentId);
      if (!removed) return;
      const nextPayments = (target.payments || []).filter((p) => p.id !== paymentId);
      const tempInv: Invoice = { ...target, payments: nextPayments };
      const summary = computeInvoicePaymentsSummary(tempInv);
      const nextStatus: InvoiceStatus = summary.isFullyPaid
        ? 'Paid'
        : summary.isPartial
        ? 'Partial'
        : target.status === 'Paid' || target.status === 'Partial'
        ? 'Issued'
        : target.status;
      const updated: Invoice = { ...tempInv, status: nextStatus, updatedAt: new Date().toISOString() };

      setState((prev) => {
        const invoices = prev.invoices.map((inv) => (inv.id === invoiceId ? updated : inv));
        const audit = pushAudit(
          'delete',
          'invoice',
          invoiceId,
          `Removed payment receipt ${removed.receiptNumber} from ${target.invoiceNumber}`,
          target.tenantId
        );
        return { ...prev, invoices, auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('invoice', 'upsert', updated.id, updated.tenantId, updated);
      showToast(`Removed receipt ${removed.receiptNumber}`, 'info');
    },
    [enqueue, pushAudit, showToast, state.invoices]
  );

  const upsertWorkbook = useCallback(
    (workbook: Workbook) => {
      const updated: Workbook = { ...workbook, updatedAt: new Date().toISOString() };
      setState((prev) => {
        const exists = prev.workbooks.some((w) => w.id === updated.id);
        const workbooks = exists ? prev.workbooks.map((w) => (w.id === updated.id ? updated : w)) : [updated, ...prev.workbooks];
        const audit = pushAudit(exists ? 'update' : 'create', 'workbook', updated.id, `Saved workbook "${updated.title}" (${updated.sheets.length} sheets)`, updated.tenantId);
        return { ...prev, workbooks, auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('workbook', 'upsert', updated.id, updated.tenantId, updated);
    },
    [enqueue, pushAudit]
  );

  const upsertTenant = useCallback(
    (tenant: Tenant) => {
      const updated: Tenant = { ...tenant, updatedAt: new Date().toISOString() };
      setState((prev) => {
        const exists = prev.tenants.some((t) => t.id === updated.id);
        const tenants = exists ? prev.tenants.map((t) => (t.id === updated.id ? updated : t)) : [...prev.tenants, updated];
        const audit = pushAudit(exists ? 'update' : 'create', 'tenant', updated.id, `${exists ? 'Updated' : 'Created'} branch tenant ${updated.name}`, updated.id);
        return { ...prev, tenants, auditLogs: [audit, ...prev.auditLogs].slice(0, 600) };
      });
      enqueue('tenant', 'upsert', updated.id, updated.id, updated);
    },
    [enqueue, pushAudit]
  );

  const saveLocalSystemConfig = useCallback((config: SystemConfig) => {
    setState((prev) => ({ ...prev, systemConfig: config }));
    setServerConfigState((prev) => ({
      ...prev,
      lanUrl: config.lanUrl || prev.lanUrl,
      cloudUrl: config.cloudUrl || prev.cloudUrl,
      autoSync: config.autoSyncEnabled,
    }));
  }, []);

  const recordCustomAudit = useCallback(
    (action: AuditAction, entity: AuditLogEntry['entity'], entityId: string, summary: string) => {
      const entry = pushAudit(action, entity, entityId, summary);
      setState((prev) => ({ ...prev, auditLogs: [entry, ...prev.auditLogs].slice(0, 600) }));
    },
    [pushAudit]
  );

  const runSyncNow = useCallback(
    async (options?: { silent?: boolean; includeFailed?: boolean }): Promise<SyncResult> => {
      const silent = Boolean(options?.silent);
      const includeFailed = Boolean(options?.includeFailed);

      const base = getBaseUrl(serverConfig.mode);
      if (base === null) {
        return {
          ok: false,
          message: '100% Offline mode is active. Switch to Local /api, Workshop LAN, or Cloud SaaS to sync.',
        };
      }
      if (!authToken) {
        return { ok: false, message: 'Sign in to sync with the server.' };
      }
      if (syncInFlightRef.current) {
        return { ok: false, message: 'Sync already in progress.' };
      }

      syncInFlightRef.current = true;
      setIsSyncing(true);
      try {
        const snapshotQueue = syncQueueRef.current;
        const opsToPush = snapshotQueue
          .filter((op) => op.status === 'pending' || (includeFailed && op.status === 'failed'))
          .slice()
          .reverse();

        if (opsToPush.length > 0) {
          const pushIds = new Set(opsToPush.map((op) => op.id));
          const pushRes = await apiFetch('/api/sync/push', {
            method: 'POST',
            body: JSON.stringify({
              operations: opsToPush.map(({ status: _s, error: _e, ...rest }) => rest),
              sourceMode: serverConfig.mode,
            }),
          });
          if (!pushRes.ok) {
            throw new Error(pushRes.status === 401 ? 'Session expired — sign in again.' : `Push failed (HTTP ${pushRes.status})`);
          }
          const pushData = await pushRes.json();
          const appliedSet = new Set<string>(pushData.appliedIds || []);
          const skippedSet = new Set<string>(pushData.skippedIds || []);
          const resolvedSet = new Set<string>([...appliedSet, ...skippedSet]);

          const hasNewerPending = syncQueueRef.current.some(
            (op) => op.status === 'pending' && !pushIds.has(op.id)
          );

          setSyncQueue((prev) =>
            prev.map((op) =>
              resolvedSet.has(op.id) ? { ...op, status: 'synced', error: undefined } : op
            )
          );
          if (pushData.state && !hasNewerPending) {
            const remote = pushData.state as AppStatePayload;
            const nextSystemConfig = { ...DEFAULT_SYSTEM_CONFIG, ...(remote.systemConfig || {}) };
            setState({
              ...remote,
              version: APP_VERSION,
              jobCards: Array.isArray(remote.jobCards) ? remote.jobCards : [],
              quotations: Array.isArray(remote.quotations) ? remote.quotations : [],
              systemConfig: nextSystemConfig,
              usageMetrics: {
                ...DEFAULT_USAGE_METRICS,
                ...(remote.usageMetrics || {}),
                moduleViews: { ...DEFAULT_USAGE_METRICS.moduleViews, ...(remote.usageMetrics?.moduleViews || {}) },
              },
              lastSyncedAt: pushData.syncedAt || new Date().toISOString(),
            });
            setServerConfigState((prev) =>
              prev.autoSync === nextSystemConfig.autoSyncEnabled
                ? prev
                : { ...prev, autoSync: nextSystemConfig.autoSyncEnabled }
            );
          }
          await checkServerHealth();
          if (!silent) {
            showToast(`Synced ${appliedSet.size} operation${appliedSet.size === 1 ? '' : 's'} with server`, 'success');
          }
          return {
            ok: true,
            message: `Synced ${appliedSet.size} applied, ${skippedSet.size} skipped.`,
            applied: appliedSet.size,
            skipped: skippedSet.size,
          };
        }

        const pullRes = await apiFetch('/api/bootstrap');
        if (!pullRes.ok) {
          throw new Error(pullRes.status === 401 ? 'Session expired — sign in again.' : `Pull failed (HTTP ${pullRes.status})`);
        }
        const remote = (await pullRes.json()) as AppStatePayload;
        const stillHasPending = syncQueueRef.current.some((op) => op.status === 'pending');
        if (!stillHasPending) {
          const nextSystemConfig = { ...DEFAULT_SYSTEM_CONFIG, ...(remote.systemConfig || {}) };
          setState({
            ...remote,
            version: APP_VERSION,
            jobCards: Array.isArray(remote.jobCards) ? remote.jobCards : [],
            quotations: Array.isArray(remote.quotations) ? remote.quotations : [],
            systemConfig: nextSystemConfig,
            usageMetrics: {
              ...DEFAULT_USAGE_METRICS,
              ...(remote.usageMetrics || {}),
              moduleViews: { ...DEFAULT_USAGE_METRICS.moduleViews, ...(remote.usageMetrics?.moduleViews || {}) },
            },
            lastSyncedAt: new Date().toISOString(),
          });
          setServerConfigState((prev) =>
            prev.autoSync === nextSystemConfig.autoSyncEnabled
              ? prev
              : { ...prev, autoSync: nextSystemConfig.autoSyncEnabled }
          );
        }
        await checkServerHealth();
        if (!silent) {
          showToast('Workspace pulled and up to date', 'success');
        }
        return { ok: true, message: 'Workspace pulled cleanly.', applied: 0, skipped: 0 };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Server unreachable — changes kept safely offline.';
        setSyncQueue((prev) =>
          prev.map((op) => (op.status === 'pending' ? { ...op, status: 'failed', error: msg } : op))
        );
        if (!silent) {
          showToast(msg, 'error');
        }
        return { ok: false, message: msg };
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
      }
    },
    [apiFetch, authToken, checkServerHealth, getBaseUrl, serverConfig.mode, showToast]
  );

  // Automatic background sync engine (runs for every signed-in role without waiting for an admin)
  const autoSyncActive = Boolean(
    currentUser && authToken && isOnline && serverConfig.mode !== 'offline' && serverConfig.autoSync
  );
  const pendingQueueCount = useMemo(
    () => syncQueue.filter((op) => op.status === 'pending').length,
    [syncQueue]
  );

  // 1) Debounced auto-push whenever local edits are queued
  useEffect(() => {
    if (!autoSyncActive || pendingQueueCount === 0) return;
    const timer = window.setTimeout(() => {
      void runSyncNow({ silent: true });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [autoSyncActive, pendingQueueCount, runSyncNow]);

  // 2) Immediate auto-sync on sign-in, reconnect, or switching back from offline mode
  useEffect(() => {
    if (!autoSyncActive) return;
    void runSyncNow({ silent: true, includeFailed: true });
  }, [autoSyncActive, currentUser?.id, serverConfig.mode, runSyncNow]);

  // 3) Periodic background pull + failed-op retry every 20s and on tab focus/visibility
  useEffect(() => {
    if (!autoSyncActive) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runSyncNow({ silent: true, includeFailed: true });
      }
    }, 20000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void runSyncNow({ silent: true, includeFailed: true });
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [autoSyncActive, runSyncNow]);

  const clearSyncedQueueItems = useCallback(() => {
    setSyncQueue((prev) => prev.filter((op) => op.status !== 'synced'));
  }, []);

  const retryFailedQueueItems = useCallback(() => {
    setSyncQueue((prev) =>
      prev.map((op) => (op.status === 'failed' ? { ...op, status: 'pending', error: undefined } : op))
    );
    showToast('Failed items re-queued for sync', 'info');
  }, [showToast]);

  const exportLocalBackup = useCallback(() => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lbf-solutions-local-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    recordCustomAudit('export', 'system', 'backup-json', 'Exported local JSON backup snapshot');
    showToast('Backup JSON downloaded', 'success');
  }, [recordCustomAudit, showToast, state]);

  const importBackupJson = useCallback(
    (data: AppStatePayload) => {
      const audit = pushAudit(
        'restore',
        'system',
        'backup-import',
        `Imported JSON backup (${data.clients.length} clients, ${data.machines.length} machines, ${data.invoices.length} invoices)`
      );
      setState({
        ...data,
        version: APP_VERSION,
        auditLogs: [audit, ...(data.auditLogs || [])].slice(0, 600),
      });
      showToast('Backup restored into local workspace', 'success');
    },
    [pushAudit, showToast]
  );

  const resetDemoData = useCallback(() => {
    const fresh = createSeedData();
    setState({
      ...fresh,
      systemConfig: { ...DEFAULT_SYSTEM_CONFIG },
      usageMetrics: { ...DEFAULT_USAGE_METRICS, moduleViews: { ...DEFAULT_USAGE_METRICS.moduleViews } },
    });
    setSyncQueue([]);
    setActiveTenantIdState('tenant-harare');
    showToast('Workspace reset to default Harare demo dataset', 'info');
  }, [showToast]);

  const value: LBFContextValue = {
    authReady,
    needsSetup,
    serverReachable,
    authToken,
    currentUser,
    permissions,
    setupInitialAdmin,
    login,
    resetPasswordWithCode,
    logout,
    refreshAuthStatus,
    apiFetch,
    state,
    activeTenantId,
    activeTenant,
    setActiveTenantId,
    serverConfig,
    setServerConfig,
    syncQueue,
    isSyncing,
    isOnline,
    lastHealth,
    theme,
    toggleTheme,
    toast,
    showToast,
    trackModuleView,
    pendingInvoiceItems,
    queueItemsForNewInvoice,
    consumePendingInvoiceItems,
    upsertClient,
    deleteClient,
    upsertMachine,
    deleteMachine,
    upsertJobCard,
    deleteJobCard,
    convertJobToInvoice,
    upsertQuotation,
    deleteQuotation,
    convertQuotationToInvoice,
    upsertInvoice,
    deleteInvoice,
    recordInvoicePayment,
    deleteInvoicePayment,
    upsertWorkbook,
    upsertTenant,
    runSyncNow,
    checkServerHealth,
    clearSyncedQueueItems,
    retryFailedQueueItems,
    exportLocalBackup,
    importBackupJson,
    resetDemoData,
    saveLocalSystemConfig,
    recordCustomAudit,
  };

  return <LBFContext.Provider value={value}>{children}</LBFContext.Provider>;
};

export function useLBF(): LBFContextValue {
  const ctx = useContext(LBFContext);
  if (!ctx) throw new Error('useLBF must be used inside LBFProvider');
  return ctx;
}
