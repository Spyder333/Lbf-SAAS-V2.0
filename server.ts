import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { createSeedData } from './src/lib/seedData.js';
import {
  APP_VERSION,
  AppStatePayload,
  AuditLogEntry,
  AuthUser,
  DEFAULT_SYSTEM_CONFIG,
  DEFAULT_USAGE_METRICS,
  JobCard,
  Quotation,
  ServerUserRecord,
  SystemConfig,
  UsageMetrics,
  UserRole,
} from './src/types/lbf.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const BASE_DATA_DIR = path.resolve(process.cwd(), process.env.LBF_DATA_DIR || 'data');
const STORE_PATH = path.resolve(BASE_DATA_DIR, 'lbf-store.json');

if (!STORE_PATH.startsWith(BASE_DATA_DIR + path.sep)) {
  throw new Error('Invalid LBF_DATA_DIR path boundary.');
}

interface PersistedServerStore extends AppStatePayload {
  users: ServerUserRecord[];
  jobCards: JobCard[];
  quotations: Quotation[];
  systemConfig: SystemConfig;
  usageMetrics: UsageMetrics;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${key}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const expected = Buffer.from(keyHex, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function sanitizeUser(u: ServerUserRecord): AuthUser & { resetCodeActive?: boolean; resetCodeExpiresAt?: string | null } {
  const { passwordHash: _ph, resetCodeHash, ...safe } = u;
  const active = Boolean(resetCodeHash && u.resetCodeExpiresAt && Date.parse(u.resetCodeExpiresAt) > Date.now());
  return { ...safe, resetCodeActive: active, resetCodeExpiresAt: active ? u.resetCodeExpiresAt : null };
}

function ensureDataDir(): void {
  if (!fs.existsSync(BASE_DATA_DIR)) {
    fs.mkdirSync(BASE_DATA_DIR, { recursive: true });
  }
}

function loadStore(): PersistedServerStore {
  ensureDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    const seed = createSeedData();
    const full: PersistedServerStore = {
      ...seed,
      version: APP_VERSION,
      users: [],
      jobCards: seed.jobCards || [],
      quotations: seed.quotations || [],
      systemConfig: { ...DEFAULT_SYSTEM_CONFIG },
      usageMetrics: { ...DEFAULT_USAGE_METRICS, moduleViews: { ...DEFAULT_USAGE_METRICS.moduleViews }, dailyActivity: [...DEFAULT_USAGE_METRICS.dailyActivity] },
    };
    saveStore(full);
    return full;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedServerStore>;
    if (!parsed || !Array.isArray(parsed.tenants) || !Array.isArray(parsed.clients)) {
      throw new Error('Corrupt store shape');
    }
    const seed = createSeedData();
    return {
      ...seed,
      ...parsed,
      version: APP_VERSION,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      jobCards: Array.isArray(parsed.jobCards) ? parsed.jobCards : (seed.jobCards || []),
      quotations: Array.isArray(parsed.quotations) ? parsed.quotations : (seed.quotations || []),
      systemConfig: { ...DEFAULT_SYSTEM_CONFIG, ...(parsed.systemConfig || {}) },
      usageMetrics: {
        ...DEFAULT_USAGE_METRICS,
        ...(parsed.usageMetrics || {}),
        moduleViews: { ...DEFAULT_USAGE_METRICS.moduleViews, ...(parsed.usageMetrics?.moduleViews || {}) },
        dailyActivity: Array.isArray(parsed.usageMetrics?.dailyActivity)
          ? parsed.usageMetrics.dailyActivity
          : [...DEFAULT_USAGE_METRICS.dailyActivity],
      },
    };
  } catch {
    const seed = createSeedData();
    const full: PersistedServerStore = {
      ...seed,
      version: APP_VERSION,
      users: [],
      jobCards: seed.jobCards || [],
      quotations: seed.quotations || [],
      systemConfig: { ...DEFAULT_SYSTEM_CONFIG },
      usageMetrics: { ...DEFAULT_USAGE_METRICS, moduleViews: { ...DEFAULT_USAGE_METRICS.moduleViews }, dailyActivity: [...DEFAULT_USAGE_METRICS.dailyActivity] },
    };
    saveStore(full);
    return full;
  }
}

function saveStore(state: PersistedServerStore): void {
  ensureDataDir();
  const tmpPath = path.resolve(BASE_DATA_DIR, `lbf-store.${Date.now()}.tmp`);
  if (!tmpPath.startsWith(BASE_DATA_DIR + path.sep)) {
    throw new Error('Unsafe temp write path.');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function normalizeTenantsOnlyHarareAndMobile(store: PersistedServerStore): void {
  const validTenants = [
    {
      id: 'tenant-harare',
      name: 'Harare Workshop',
      region: 'Harare Metropolitan',
      address: 'Carlton Road, Harare, Zimbabwe, 17032',
      phone: '077 900 4626',
      email: 'lineboringandfabrication@lbfsolutions.co.zw',
      tinNumber: '2001489302',
      vatNumber: '220048192',
      zigRate: store.systemConfig?.defaultZigRate || 26.8,
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'tenant-mobile',
      name: 'Mobile Services',
      region: 'Field Dispatch — Harare & Nationwide',
      address: 'Mobile Unit dispatched from Carlton Road, Harare, 17032',
      phone: '+263 77 900 4626',
      email: 'lineboringandfabrication@lbfsolutions.co.zw',
      tinNumber: '2001489302',
      vatNumber: '220048192',
      zigRate: store.systemConfig?.defaultZigRate || 26.8,
      updatedAt: new Date().toISOString(),
    },
  ];
  const mapTenantId = (id: string) => (id === 'tenant-harare' ? 'tenant-harare' : 'tenant-mobile');
  const hadLegacy = store.tenants.some((t) => t.id === 'tenant-bulawayo' || t.id === 'tenant-dyke' || t.name === 'Harare HQ Workshop');
  if (hadLegacy || store.tenants.length !== 2) {
    store.tenants = validTenants;
    store.clients = store.clients.map((c) => ({ ...c, tenantId: mapTenantId(c.tenantId) }));
    store.machines = store.machines.map((m) => ({ ...m, tenantId: mapTenantId(m.tenantId) }));
    store.invoices = store.invoices.map((i) => ({ ...i, tenantId: mapTenantId(i.tenantId) }));
    store.workbooks = store.workbooks.map((w) => ({ ...w, tenantId: mapTenantId(w.tenantId) }));
    store.jobCards = (store.jobCards || []).map((j) => ({ ...j, tenantId: mapTenantId(j.tenantId) }));
    store.quotations = (store.quotations || []).map((q) => ({ ...q, tenantId: mapTenantId(q.tenantId) }));
    store.auditLogs = store.auditLogs.map((l) => ({ ...l, tenantId: mapTenantId(l.tenantId) }));
    store.users = store.users.map((u) => ({ ...u, tenantId: mapTenantId(u.tenantId) }));
    saveStore(store);
  }
}

let db: PersistedServerStore = loadStore();
normalizeTenantsOnlyHarareAndMobile(db);
const serverStartedAt = new Date().toISOString();

// In-memory session tokens (never persisted in plaintext; invalidates cleanly on server restart)
interface ActiveSession {
  token: string;
  userId: string;
  role: UserRole;
  name: string;
  email: string;
  tenantId: string;
  createdAt: number;
  expiresAt: number;
  lastSeenAt: number;
}
const sessions = new Map<string, ActiveSession>();

function pruneSessions(): void {
  const now = Date.now();
  for (const [token, s] of sessions.entries()) {
    if (s.expiresAt <= now) sessions.delete(token);
  }
}

function createSession(user: ServerUserRecord): ActiveSession {
  pruneSessions();
  const ttlMs = Math.max(15, db.systemConfig.sessionTimeoutMin || 480) * 60_000;
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const session: ActiveSession = {
    token,
    userId: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    tenantId: user.tenantId,
    createdAt: now,
    expiresAt: now + ttlMs,
    lastSeenAt: now,
  };
  sessions.set(token, session);
  return session;
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    return token.length >= 20 ? token : null;
  }
  return null;
}

interface AuthedRequest extends Request {
  session?: ActiveSession;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  pruneSessions();
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const session = sessions.get(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const user = db.users.find((u) => u.id === session.userId && u.active);
  if (!user) {
    sessions.delete(token);
    res.status(401).json({ error: 'Account is disabled or removed.' });
    return;
  }
  session.lastSeenAt = Date.now();
  session.role = user.role;
  session.name = user.name;
  req.session = session;
  next();
}

function requireRoles(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.session) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.session.role)) {
      res.status(403).json({ error: `Role "${req.session.role}" does not have permission for this action.` });
      return;
    }
    next();
  };
}

function recordDailyMetric(kind: 'action' | 'login'): void {
  const today = new Date().toISOString().slice(0, 10);
  const existing = db.usageMetrics.dailyActivity.find((d) => d.date === today);
  if (existing) {
    if (kind === 'login') existing.logins += 1;
    else existing.actions += 1;
  } else {
    db.usageMetrics.dailyActivity.push({
      date: today,
      actions: kind === 'action' ? 1 : 0,
      logins: kind === 'login' ? 1 : 0,
    });
    db.usageMetrics.dailyActivity = db.usageMetrics.dailyActivity.slice(-14);
  }
  if (kind === 'login') db.usageMetrics.totalLogins += 1;
  db.usageMetrics.lastRecordedAt = new Date().toISOString();
}

function appendAudit(entry: Omit<AuditLogEntry, 'id' | 'timestamp'> & { timestamp?: string }): void {
  const newLog: AuditLogEntry = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: entry.timestamp || new Date().toISOString(),
    tenantId: entry.tenantId,
    actor: entry.actor,
    actorRole: entry.actorRole,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    summary: entry.summary,
    sourceMode: entry.sourceMode,
    details: entry.details,
  };
  db.auditLogs = [newLog, ...db.auditLogs].slice(0, 600);
  recordDailyMetric('action');
}

function publicStateSliceForRole(role: UserRole): AppStatePayload {
  const base: AppStatePayload = {
    version: APP_VERSION,
    lastSyncedAt: db.lastSyncedAt,
    tenants: db.tenants,
    clients:
      role === 'technician'
        ? db.clients.map((c) => ({ ...c, outstandingBalanceUsd: 0 }))
        : db.clients,
    machines: db.machines,
    jobCards:
      role === 'technician'
        ? (db.jobCards || []).map((j) => ({
            ...j,
            quoteItems: j.quoteItems.map((q) => ({ ...q, unitPriceUsd: 0 })),
          }))
        : db.jobCards || [],
    quotations: role === 'technician' ? [] : (db.quotations || []),
    invoices: role === 'technician' ? [] : db.invoices,
    workbooks: db.workbooks,
    auditLogs: role === 'admin' ? db.auditLogs : [],
    releases: db.releases,
    systemConfig: role === 'admin' ? db.systemConfig : {
      ...db.systemConfig,
      lanUrl: '',
      cloudUrl: '',
    },
    usageMetrics: role === 'admin' ? db.usageMetrics : undefined,
  };
  return base;
}

const app = express();
app.use(express.json({ limit: '5mb' }));

// CORS for LAN/Cloud desktop sync clients
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

// ---------------- Public Health & Auth Endpoints ----------------

app.get('/api/health', (_req: Request, res: Response) => {
  const fileSizeBytes = fs.existsSync(STORE_PATH) ? fs.statSync(STORE_PATH).size : 0;
  res.json({
    ok: true,
    app: 'LBF Solutions',
    version: APP_VERSION,
    startedAt: serverStartedAt,
    serverTime: new Date().toISOString(),
    dataBytes: fileSizeBytes,
    needsSetup: db.users.length === 0,
    counts: {
      tenants: db.tenants.length,
      clients: db.clients.length,
      machines: db.machines.length,
      jobCards: db.jobCards.length,
      quotations: (db.quotations || []).length,
      invoices: db.invoices.length,
      workbooks: db.workbooks.length,
      auditLogs: db.auditLogs.length,
    },
  });
});

app.get('/api/auth/status', (_req: Request, res: Response) => {
  res.json({
    needsSetup: db.users.length === 0,
    userCount: db.users.length,
    companyTagline: db.systemConfig.companyTagline,
    supportPhone: db.systemConfig.supportPhone,
  });
});

const setupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
});

app.post('/api/auth/setup', (req: Request, res: Response) => {
  if (db.users.length > 0) {
    res.status(409).json({ error: 'Initial administrator account is already configured.' });
    return;
  }
  const parsed = setupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid name, email address, and password (minimum 8 characters).' });
    return;
  }

  const now = new Date().toISOString();
  const admin: ServerUserRecord = {
    id: `usr-${crypto.randomUUID().slice(0, 8)}`,
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    role: 'admin',
    tenantId: db.tenants[0]?.id || 'tenant-harare',
    active: true,
    passwordHash: hashPassword(parsed.data.password),
    createdAt: now,
    lastLoginAt: now,
  };
  db.users.push(admin);
  recordDailyMetric('login');
  appendAudit({
    tenantId: admin.tenantId,
    actor: admin.name,
    actorRole: 'admin',
    action: 'auth',
    entity: 'user',
    entityId: admin.id,
    summary: `Initial administrator account claimed (${admin.email})`,
    sourceMode: 'local',
  });
  saveStore(db);

  const session = createSession(admin);
  res.status(201).json({
    token: session.token,
    user: sanitizeUser(admin),
    expiresAt: session.expiresAt,
  });
});

const loginSchema = z.object({
  email: z.string().trim().min(3).max(160),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }
  const emailLower = parsed.data.email.toLowerCase();
  const user = db.users.find((u) => u.email.toLowerCase() === emailLower);
  if (!user || !user.active || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  user.lastLoginAt = new Date().toISOString();
  recordDailyMetric('login');
  appendAudit({
    tenantId: user.tenantId,
    actor: user.name,
    actorRole: user.role,
    action: 'auth',
    entity: 'auth',
    entityId: user.id,
    summary: `Signed in (${user.role})`,
    sourceMode: 'local',
  });
  saveStore(db);

  const session = createSession(user);
  res.json({
    token: session.token,
    user: sanitizeUser(user),
    expiresAt: session.expiresAt,
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
  const token = extractBearer(req);
  if (token) sessions.delete(token);
  if (req.session) {
    appendAudit({
      tenantId: req.session.tenantId,
      actor: req.session.name,
      actorRole: req.session.role,
      action: 'auth',
      entity: 'auth',
      entityId: req.session.userId,
      summary: `Signed out`,
      sourceMode: 'local',
    });
    saveStore(db);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = db.users.find((u) => u.id === req.session!.userId);
  if (!user) {
    res.status(401).json({ error: 'User not found' });
    return;
  }
  res.json({ user: sanitizeUser(user), expiresAt: req.session!.expiresAt });
});

const resetWithCodeSchema = z.object({
  email: z.string().trim().email().max(160),
  code: z.string().trim().min(6).max(16),
  newPassword: z.string().min(8).max(128),
});

app.post('/api/auth/reset-with-code', (req: Request, res: Response) => {
  const parsed = resetWithCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your email, 8-character reset code, and new password (min 8 chars).' });
    return;
  }
  const emailLower = parsed.data.email.toLowerCase();
  const user = db.users.find((u) => u.email.toLowerCase() === emailLower && u.active);
  if (
    !user ||
    !user.resetCodeHash ||
    !user.resetCodeExpiresAt ||
    Date.parse(user.resetCodeExpiresAt) <= Date.now()
  ) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }
  const normalizedCode = parsed.data.code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!verifyPassword(normalizedCode, user.resetCodeHash)) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  user.passwordHash = hashPassword(parsed.data.newPassword);
  user.resetCodeHash = null;
  user.resetCodeExpiresAt = null;
  // Invalidate any previous sessions for this user
  for (const [tok, s] of sessions.entries()) {
    if (s.userId === user.id) sessions.delete(tok);
  }
  appendAudit({
    tenantId: user.tenantId,
    actor: user.name,
    actorRole: user.role,
    action: 'auth',
    entity: 'user',
    entityId: user.id,
    summary: `Reset password using one-time administrator reset code`,
    sourceMode: 'local',
  });
  saveStore(db);
  res.json({ ok: true, message: 'Password updated. You can now sign in.' });
});

// ---------------- Protected Workspace Data Endpoints ----------------

app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({
    ...publicStateSliceForRole(req.session!.role),
    lastSyncedAt: new Date().toISOString(),
  });
});

const usageSchema = z.object({
  module: z.enum(['overview', 'jobs', 'quotations', 'invoices', 'fleet', 'workbook', 'calculators', 'admin', 'sync']),
});

app.post('/api/usage', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = usageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid module identifier' });
    return;
  }
  const mod = parsed.data.module;
  db.usageMetrics.moduleViews[mod] = (db.usageMetrics.moduleViews[mod] || 0) + 1;
  db.usageMetrics.lastRecordedAt = new Date().toISOString();
  saveStore(db);
  res.json({ ok: true, count: db.usageMetrics.moduleViews[mod] });
});

const syncOpSchema = z.object({
  id: z.string().min(1).max(120),
  tenantId: z.string().min(1).max(120),
  entity: z.enum(['client', 'machine', 'invoice', 'quotation', 'job', 'workbook', 'tenant']),
  action: z.enum(['upsert', 'delete']),
  entityId: z.string().min(1).max(120),
  payload: z.unknown().optional(),
  createdAt: z.string().min(1).max(80),
});

const syncPushSchema = z.object({
  operations: z.array(syncOpSchema).max(500),
  sourceMode: z.enum(['offline', 'local', 'lan', 'cloud']).optional(),
});

app.post('/api/sync/push', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = syncPushSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sync payload', issues: parsed.error.issues });
    return;
  }

  const session = req.session!;
  const { operations, sourceMode = 'local' } = parsed.data;
  const appliedIds: string[] = [];
  const skippedIds: string[] = [];

  const getCollection = (entity: string): Array<{ id: string; updatedAt?: string }> => {
    switch (entity) {
      case 'client': return db.clients;
      case 'machine': return db.machines;
      case 'job': return db.jobCards;
      case 'quotation': return db.quotations;
      case 'invoice': return db.invoices;
      case 'workbook': return db.workbooks;
      case 'tenant': return db.tenants;
      default: return [];
    }
  };

  const canWriteEntity = (entity: string, action: string): boolean => {
    if (session.role === 'admin') return true;
    if (action === 'delete') return false;
    if (session.role === 'manager') return entity !== 'tenant';
    if (session.role === 'accounts') return ['client', 'invoice', 'quotation', 'job', 'workbook'].includes(entity);
    if (session.role === 'technician') return entity === 'machine' || entity === 'job';
    return false;
  };

  for (const op of operations) {
    if (!canWriteEntity(op.entity, op.action)) {
      skippedIds.push(op.id);
      continue;
    }

    const col = getCollection(op.entity);
    const idx = col.findIndex((item) => item.id === op.entityId);

    if (op.action === 'delete') {
      if (idx !== -1) {
        col.splice(idx, 1);
        appendAudit({
          tenantId: op.tenantId,
          actor: session.name,
          actorRole: session.role,
          action: 'delete',
          entity: op.entity,
          entityId: op.entityId,
          summary: `Deleted ${op.entity} (${op.entityId}) via sync`,
          sourceMode,
        });
      }
      appliedIds.push(op.id);
      continue;
    }

    if (op.action === 'upsert' && op.payload && typeof op.payload === 'object') {
      const record = op.payload as { id: string; updatedAt?: string; name?: string; invoiceNumber?: string; model?: string; title?: string };
      if (record.id !== op.entityId) {
        skippedIds.push(op.id);
        continue;
      }
      const existing = idx !== -1 ? col[idx] : null;
      const incomingTime = record.updatedAt ? Date.parse(record.updatedAt) : Date.parse(op.createdAt);
      const existingTime = existing?.updatedAt ? Date.parse(existing.updatedAt) : 0;

      if (existing && incomingTime < existingTime) {
        skippedIds.push(op.id);
        continue;
      }

      if (idx !== -1) {
        col[idx] = record as never;
      } else {
        col.unshift(record as never);
      }

      const label = record.invoiceNumber || record.name || record.model || record.title || op.entityId;
      appendAudit({
        tenantId: op.tenantId,
        actor: session.name,
        actorRole: session.role,
        action: idx !== -1 ? 'update' : 'create',
        entity: op.entity,
        entityId: op.entityId,
        summary: `${idx !== -1 ? 'Updated' : 'Created'} ${op.entity} ${label} via bi-directional sync`,
        sourceMode,
      });
      appliedIds.push(op.id);
    } else {
      skippedIds.push(op.id);
    }
  }

  const syncedAt = new Date().toISOString();
  db.lastSyncedAt = syncedAt;
  if (operations.length > 0) {
    appendAudit({
      tenantId: operations[0].tenantId,
      actor: session.name,
      actorRole: session.role,
      action: 'sync',
      entity: 'sync',
      entityId: `sync-${Date.now()}`,
      summary: `Bi-directional sync: ${appliedIds.length} applied, ${skippedIds.length} skipped`,
      sourceMode,
    });
  }
  saveStore(db);

  res.json({
    ok: true,
    appliedIds,
    skippedIds,
    syncedAt,
    state: publicStateSliceForRole(session.role),
  });
});

// ---------------- Admin & RBAC Management Endpoints ----------------

app.get('/api/admin/overview', requireAuth, requireRoles('admin'), (_req: AuthedRequest, res: Response) => {
  pruneSessions();
  const fileSizeBytes = fs.existsSync(STORE_PATH) ? fs.statSync(STORE_PATH).size : 0;
  const activeSessionsList = Array.from(sessions.values()).map((s) => ({
    userId: s.userId,
    name: s.name,
    email: s.email,
    role: s.role,
    lastSeenAt: new Date(s.lastSeenAt).toISOString(),
  }));

  res.json({
    version: APP_VERSION,
    startedAt: serverStartedAt,
    uptimeSeconds: Math.floor(process.uptime()),
    nodeVersion: process.version,
    platform: process.platform,
    dataFileBytes: fileSizeBytes,
    lastSyncedAt: db.lastSyncedAt,
    counts: {
      tenants: db.tenants.length,
      clients: db.clients.length,
      machines: db.machines.length,
      invoices: db.invoices.length,
      workbooks: db.workbooks.length,
      auditLogs: db.auditLogs.length,
      users: db.users.length,
      activeUsers: db.users.filter((u) => u.active).length,
      activeSessions: activeSessionsList.length,
    },
    activeSessions: activeSessionsList,
    usageMetrics: db.usageMetrics,
    systemConfig: db.systemConfig,
    users: db.users.map(sanitizeUser),
    releases: db.releases,
    recentAudit: db.auditLogs.slice(0, 120),
  });
});

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  role: z.enum(['admin', 'manager', 'accounts', 'technician']),
  tenantId: z.string().min(1).max(120),
  password: z.string().min(8).max(128),
});

app.post('/api/admin/users', requireAuth, requireRoles('admin'), (req: AuthedRequest, res: Response) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide name, valid email, role, branch, and password (8+ chars).' });
    return;
  }
  const emailLower = parsed.data.email.toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
    res.status(409).json({ error: 'A user with this email already exists.' });
    return;
  }
  const now = new Date().toISOString();
  const newUser: ServerUserRecord = {
    id: `usr-${crypto.randomUUID().slice(0, 8)}`,
    name: parsed.data.name,
    email: emailLower,
    role: parsed.data.role,
    tenantId: parsed.data.tenantId,
    active: true,
    passwordHash: hashPassword(parsed.data.password),
    createdAt: now,
    lastLoginAt: null,
  };
  db.users.push(newUser);
  appendAudit({
    tenantId: newUser.tenantId,
    actor: req.session!.name,
    actorRole: req.session!.role,
    action: 'create',
    entity: 'user',
    entityId: newUser.id,
    summary: `Created user ${newUser.name} (${newUser.role})`,
    sourceMode: 'local',
  });
  saveStore(db);
  res.status(201).json({ user: sanitizeUser(newUser) });
});

const updateUserSchema = z.object({
  role: z.enum(['admin', 'manager', 'accounts', 'technician']).optional(),
  active: z.boolean().optional(),
  tenantId: z.string().min(1).max(120).optional(),
  newPassword: z.string().min(8).max(128).optional(),
});

app.put('/api/admin/users/:id', requireAuth, requireRoles('admin'), (req: AuthedRequest, res: Response) => {
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user update payload.' });
    return;
  }
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const changes: string[] = [];
  if (parsed.data.role && parsed.data.role !== target.role) {
    // Prevent removing the last active admin
    if (target.role === 'admin' && parsed.data.role !== 'admin') {
      const activeAdmins = db.users.filter((u) => u.role === 'admin' && u.active);
      if (activeAdmins.length <= 1) {
        res.status(400).json({ error: 'At least one active Administrator must remain.' });
        return;
      }
    }
    changes.push(`role ${target.role} → ${parsed.data.role}`);
    target.role = parsed.data.role;
  }
  if (typeof parsed.data.active === 'boolean' && parsed.data.active !== target.active) {
    if (!parsed.data.active && target.id === req.session!.userId) {
      res.status(400).json({ error: 'You cannot deactivate your own active account.' });
      return;
    }
    changes.push(parsed.data.active ? 'activated' : 'deactivated');
    target.active = parsed.data.active;
    if (!target.active) {
      for (const [tok, s] of sessions.entries()) {
        if (s.userId === target.id) sessions.delete(tok);
      }
    }
  }
  if (parsed.data.tenantId && parsed.data.tenantId !== target.tenantId) {
    changes.push(`branch changed`);
    target.tenantId = parsed.data.tenantId;
  }
  if (parsed.data.newPassword) {
    target.passwordHash = hashPassword(parsed.data.newPassword);
    changes.push('password reset');
  }
  if (changes.length > 0) {
    appendAudit({
      tenantId: target.tenantId,
      actor: req.session!.name,
      actorRole: req.session!.role,
      action: 'update',
      entity: 'user',
      entityId: target.id,
      summary: `Updated user ${target.name}: ${changes.join(', ')}`,
      sourceMode: 'local',
    });
    saveStore(db);
  }
  res.json({ user: sanitizeUser(target) });
});

app.delete('/api/admin/users/:id', requireAuth, requireRoles('admin'), (req: AuthedRequest, res: Response) => {
  const idx = db.users.findIndex((u) => u.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const target = db.users[idx];
  if (target.id === req.session!.userId) {
    res.status(400).json({ error: 'Cannot delete the currently signed-in account.' });
    return;
  }
  if (target.role === 'admin' && db.users.filter((u) => u.role === 'admin' && u.active).length <= 1) {
    res.status(400).json({ error: 'At least one active Administrator must remain.' });
    return;
  }
  db.users.splice(idx, 1);
  for (const [tok, s] of sessions.entries()) {
    if (s.userId === target.id) sessions.delete(tok);
  }
  appendAudit({
    tenantId: target.tenantId,
    actor: req.session!.name,
    actorRole: req.session!.role,
    action: 'delete',
    entity: 'user',
    entityId: target.id,
    summary: `Removed user account ${target.name} (${target.email})`,
    sourceMode: 'local',
  });
  saveStore(db);
  res.json({ ok: true });
});

app.post('/api/admin/users/:id/reset-code', requireAuth, requireRoles('admin'), (req: AuthedRequest, res: Response) => {
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  const code = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  target.resetCodeHash = hashPassword(code);
  target.resetCodeExpiresAt = expiresAt;
  appendAudit({
    tenantId: target.tenantId,
    actor: req.session!.name,
    actorRole: req.session!.role,
    action: 'auth',
    entity: 'user',
    entityId: target.id,
    summary: `Generated one-time 24h password reset code for ${target.name} (${target.email})`,
    sourceMode: 'local',
  });
  saveStore(db);
  res.json({ ok: true, code, expiresAt, user: sanitizeUser(target) });
});

const systemConfigSchema = z.object({
  defaultVatPercent: z.number().min(0).max(50),
  defaultZigRate: z.number().positive().max(10000),
  sessionTimeoutMin: z.number().int().min(15).max(10080),
  lanUrl: z.string().trim().max(240),
  cloudUrl: z.string().trim().max(240),
  autoSyncEnabled: z.boolean(),
  companyTagline: z.string().trim().min(2).max(200),
  supportPhone: z.string().trim().min(4).max(60),
  supportEmail: z.string().trim().email().max(160),
});

app.put('/api/admin/config', requireAuth, requireRoles('admin'), (req: AuthedRequest, res: Response) => {
  const parsed = systemConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid system configuration values.' });
    return;
  }
  const prev = db.systemConfig;
  const next = parsed.data;
  const diffs: string[] = [];
  if (prev.defaultVatPercent !== next.defaultVatPercent) diffs.push(`VAT ${prev.defaultVatPercent}%→${next.defaultVatPercent}%`);
  if (prev.defaultZigRate !== next.defaultZigRate) diffs.push(`ZiG ${prev.defaultZigRate}→${next.defaultZigRate}`);
  if (prev.sessionTimeoutMin !== next.sessionTimeoutMin) diffs.push(`Session TTL ${prev.sessionTimeoutMin}→${next.sessionTimeoutMin}m`);
  if (prev.autoSyncEnabled !== next.autoSyncEnabled) diffs.push(`Auto-sync ${prev.autoSyncEnabled ? 'ON' : 'OFF'}→${next.autoSyncEnabled ? 'ON' : 'OFF'}`);
  if (prev.lanUrl !== next.lanUrl) diffs.push('LAN URL updated');
  if (prev.cloudUrl !== next.cloudUrl) diffs.push('Cloud URL updated');
  if (prev.supportPhone !== next.supportPhone) diffs.push(`Phone updated`);
  if (prev.supportEmail !== next.supportEmail) diffs.push(`Email updated`);
  if (prev.companyTagline !== next.companyTagline) diffs.push(`Tagline updated`);

  db.systemConfig = {
    ...next,
    updatedAt: new Date().toISOString(),
    updatedBy: req.session!.name,
  };
  appendAudit({
    tenantId: req.session!.tenantId,
    actor: req.session!.name,
    actorRole: req.session!.role,
    action: 'config',
    entity: 'system',
    entityId: 'system-config',
    summary: diffs.length > 0 ? `Updated system config: ${diffs.join(', ')}` : 'Saved system configuration',
    sourceMode: 'local',
  });
  saveStore(db);
  res.json({ ok: true, systemConfig: db.systemConfig });
});

app.get('/api/backup', requireAuth, requireRoles('admin'), (_req: AuthedRequest, res: Response) => {
  const stamp = new Date().toISOString().slice(0, 10);
  const { users: _omitUsers, ...exportPayload } = db;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="lbf-solutions-backup-${stamp}.json"`);
  res.send(JSON.stringify(exportPayload, null, 2));
});

const restoreSchema = z.object({
  tenants: z.array(z.any()).min(1),
  clients: z.array(z.any()),
  machines: z.array(z.any()),
  jobCards: z.array(z.any()).optional(),
  quotations: z.array(z.any()).optional(),
  invoices: z.array(z.any()),
  workbooks: z.array(z.any()),
  auditLogs: z.array(z.any()).optional(),
  releases: z.array(z.any()).optional(),
});

app.post('/api/restore', requireAuth, requireRoles('admin'), (req: AuthedRequest, res: Response) => {
  const parsed = restoreSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid backup JSON structure' });
    return;
  }
  db = {
    ...db,
    version: APP_VERSION,
    lastSyncedAt: new Date().toISOString(),
    tenants: parsed.data.tenants,
    clients: parsed.data.clients,
    machines: parsed.data.machines,
    jobCards: Array.isArray(parsed.data.jobCards) ? parsed.data.jobCards : db.jobCards,
    quotations: Array.isArray(parsed.data.quotations) ? parsed.data.quotations : db.quotations,
    invoices: parsed.data.invoices,
    workbooks: parsed.data.workbooks,
    auditLogs: Array.isArray(parsed.data.auditLogs) ? parsed.data.auditLogs : [],
    releases: Array.isArray(parsed.data.releases) && parsed.data.releases.length > 0 ? parsed.data.releases : db.releases,
  };
  appendAudit({
    tenantId: req.session!.tenantId,
    actor: req.session!.name,
    actorRole: req.session!.role,
    action: 'restore',
    entity: 'system',
    entityId: 'backup-restore',
    summary: `Restored backup (${db.clients.length} clients, ${db.machines.length} machines, ${db.invoices.length} invoices)`,
    sourceMode: 'local',
  });
  saveStore(db);
  res.json({ ok: true, state: publicStateSliceForRole(req.session!.role) });
});

app.get('/api/launcher/:platform', (req: Request, res: Response) => {
  const platform = req.params.platform;
  if (platform === 'windows') {
    const bat = [
      '@echo off',
      'title LBF Solutions - Local Workshop Server',
      'echo ======================================================',
      'echo   LBF Solutions - Heavy Mobile Line Boring Portal',
      'echo   Carlton Road, Harare, Zimbabwe',
      'echo ======================================================',
      'where node >nul 2>nul',
      'if %ERRORLEVEL% NEQ 0 (',
      '  echo [ERROR] Node.js is not installed. Please install Node.js LTS from https://nodejs.org',
      '  pause',
      '  exit /b 1',
      ')',
      'if not exist node_modules (',
      '  if exist offline-deps\\npm-cache (',
      '    echo Installing dependencies offline from offline-deps\\npm-cache ...',
      '    call npm ci --offline --legacy-peer-deps --no-audit --no-fund --cache offline-deps\\npm-cache',
      '  ) else (',
      '    echo Installing dependencies for first-time setup...',
      '    call npm install --legacy-peer-deps',
      '  )',
      ')',
      'if not exist dist\\server.js (',
      '  echo Building production bundle...',
      '  call npm run build',
      ')',
      'echo Starting LBF Solutions on http://localhost:3000 ...',
      'start "" "http://localhost:3000"',
      'node dist\\server.js',
      'pause',
    ].join('\r\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="start-lbf.bat"');
    res.send(bat);
    return;
  }

  if (platform === 'unix') {
    const sh = [
      '#!/usr/bin/env bash',
      'set -e',
      'echo "======================================================"',
      'echo "  LBF Solutions - Heavy Mobile Line Boring Portal"',
      'echo "  Carlton Road, Harare, Zimbabwe"',
      'echo "======================================================"',
      'if ! command -v node >/dev/null 2>&1; then',
      '  echo "Node.js is required. Install Node.js LTS from https://nodejs.org"',
      '  exit 1',
      'fi',
      'if [ ! -d "node_modules" ]; then',
      '  if [ -d "offline-deps/npm-cache" ]; then',
      '    echo "Installing dependencies offline from offline-deps/npm-cache ..."',
      '    npm ci --offline --legacy-peer-deps --no-audit --no-fund --cache offline-deps/npm-cache',
      '  else',
      '    echo "Installing dependencies for first-time setup..."',
      '    npm install --legacy-peer-deps',
      '  fi',
      'fi',
      'if [ ! -f "dist/server.js" ]; then',
      '  echo "Building production bundle..."',
      '  npm run build',
      'fi',
      'echo "Starting LBF Solutions on http://localhost:3000 ..."',
      '(sleep 2 && (xdg-open http://localhost:3000 || open http://localhost:3000 || true)) >/dev/null 2>&1 &',
      'node dist/server.js',
    ].join('\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="start-lbf.sh"');
    res.send(sh);
    return;
  }

  res.status(404).json({ error: 'Supported launchers: windows, unix' });
});

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, __filename.endsWith('dist/server.js') ? '.' : 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LBF Solutions Portal running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LBF Solutions server:', err);
  process.exit(1);
});
