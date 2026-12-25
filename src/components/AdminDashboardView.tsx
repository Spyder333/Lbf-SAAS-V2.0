import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Copy,
  Download,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  formatBytes,
  formatDateTime,
  formatDuration,
} from '../lib/format';
import { getRoleLabel, ROLE_PERMISSIONS } from '../lib/rbac';
import { useLBF, validateEndpointUrl } from '../lib/store';
import {
  APP_VERSION,
  AppStatePayload,
  AuditAction,
  AuthUser,
  DEFAULT_SYSTEM_CONFIG,
  DEFAULT_USAGE_METRICS,
  ServerEndpointStatus,
  SystemConfig,
  UsageMetrics,
  UserRole,
} from '../types/lbf';

interface ServerAdminOverview {
  version: string;
  uptimeSeconds: number;
  nodeVersion: string;
  platform: string;
  dataFileBytes: number;
  lastSyncedAt: string | null;
  counts: {
    tenants: number;
    clients: number;
    machines: number;
    invoices: number;
    workbooks: number;
    auditLogs: number;
    users: number;
    activeUsers: number;
    activeSessions: number;
  };
  activeSessions: Array<{ userId: string; name: string; email: string; role: UserRole; lastSeenAt: string }>;
  usageMetrics: UsageMetrics;
  systemConfig: SystemConfig;
  users: AuthUser[];
}

export const AdminDashboardView: React.FC = () => {
  const {
    state,
    currentUser,
    permissions,
    serverConfig,
    syncQueue,
    isOnline,
    isSyncing,
    runSyncNow,
    apiFetch,
    exportLocalBackup,
    importBackupJson,
    resetDemoData,
    saveLocalSystemConfig,
    showToast,
  } = useLBF();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [section, setSection] = useState<'usage' | 'sync' | 'logs' | 'users' | 'config'>('usage');
  const [overview, setOverview] = useState<ServerAdminOverview | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | AuditAction>('all');
  const [endpointStatuses, setEndpointStatuses] = useState<ServerEndpointStatus[]>([]);
  const [checkingSync, setCheckingSync] = useState(false);

  // System config draft
  const [cfgDraft, setCfgDraft] = useState<SystemConfig>(state.systemConfig || DEFAULT_SYSTEM_CONFIG);
  const [savingConfig, setSavingConfig] = useState(false);

  // User creation modal
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('technician');
  const [newUserTenant, setNewUserTenant] = useState(state.tenants[0]?.id || 'tenant-harare');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [issuedReset, setIssuedReset] = useState<{ userName: string; email: string; code: string; expiresAt: string } | null>(null);

  const loadOverview = async () => {
    try {
      const res = await apiFetch('/api/admin/overview');
      if (!res.ok) return;
      const data = (await res.json()) as ServerAdminOverview;
      setOverview(data);
      if (data.systemConfig) setCfgDraft(data.systemConfig);
    } catch {
      setOverview(null);
    }
  };

  const probeAllServers = async () => {
    setCheckingSync(true);
    const pendingCount = syncQueue.filter((q) => q.status === 'pending').length;

    const testUrl = async (base: string | null): Promise<{ ok: boolean; detail: string }> => {
      if (!base && base !== '') return { ok: false, detail: 'Invalid URL configured' };
      try {
        const res = await fetch(`${base}/api/health`, { cache: 'no-store' });
        if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
        const d = await res.json();
        return { ok: true, detail: `Reachable · v${d.version}` };
      } catch {
        return { ok: false, detail: 'No response from host' };
      }
    };

    const localRes = await testUrl('');
    const lanBase = validateEndpointUrl(cfgDraft.lanUrl || serverConfig.lanUrl);
    const cloudBase = validateEndpointUrl(cfgDraft.cloudUrl || serverConfig.cloudUrl);
    const [lanRes, cloudRes] = await Promise.all([
      testUrl(lanBase),
      testUrl(cloudBase),
    ]);

    setEndpointStatuses([
      {
        mode: 'offline',
        label: 'Offline Browser Store',
        endpoint: 'localStorage (Isolated)',
        status: 'Connected',
        pendingCount,
        lastSyncAt: null,
        detail: `Always available · ${formatBytes(new Blob([JSON.stringify(state)]).size)} cached`,
      },
      {
        mode: 'local',
        label: 'Local Full-Stack API',
        endpoint: 'Same origin (/api)',
        status: localRes.ok ? 'Connected' : 'Unreachable',
        pendingCount: serverConfig.mode === 'local' ? pendingCount : 0,
        lastSyncAt: state.lastSyncedAt,
        detail: localRes.detail,
      },
      {
        mode: 'lan',
        label: 'Workshop LAN Host',
        endpoint: lanBase || serverConfig.lanUrl,
        status: lanRes.ok ? 'Connected' : isOnline ? 'Unreachable' : 'Offline',
        pendingCount: serverConfig.mode === 'lan' ? pendingCount : 0,
        lastSyncAt: serverConfig.mode === 'lan' ? state.lastSyncedAt : null,
        detail: lanRes.detail,
      },
      {
        mode: 'cloud',
        label: 'Cloud SaaS Endpoint',
        endpoint: cloudBase || serverConfig.cloudUrl,
        status: cloudRes.ok ? 'Connected' : isOnline ? 'Standby' : 'Offline',
        pendingCount: serverConfig.mode === 'cloud' ? pendingCount : 0,
        lastSyncAt: serverConfig.mode === 'cloud' ? state.lastSyncedAt : null,
        detail: cloudRes.ok ? cloudRes.detail : 'Remote sync endpoint unreachable',
      },
    ]);
    setCheckingSync(false);
  };

  useEffect(() => {
    void loadOverview();
    void probeAllServers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usageMetrics = overview?.usageMetrics || state.usageMetrics || DEFAULT_USAGE_METRICS;

  const moduleViewData = useMemo(
    () =>
      Object.entries(usageMetrics.moduleViews).map(([key, views]) => ({
        module: key.charAt(0).toUpperCase() + key.slice(1),
        views,
      })),
    [usageMetrics.moduleViews]
  );

  const dailyActivityData = useMemo(
    () =>
      usageMetrics.dailyActivity.map((d) => ({
        day: d.date.slice(5),
        actions: d.actions,
        logins: d.logins,
      })),
    [usageMetrics.dailyActivity]
  );

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return state.auditLogs.filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.actor.toLowerCase().includes(q) ||
        (log.actorRole || '').toLowerCase().includes(q) ||
        log.entity.toLowerCase().includes(q)
      );
    });
  }, [state.auditLogs, auditSearch, actionFilter]);

  const handleSaveSystemConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canEditSystemConfig) {
      showToast('Only Administrators can update system configuration.', 'error');
      return;
    }
    setSavingConfig(true);
    try {
      const res = await apiFetch('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify({
          defaultVatPercent: Number(cfgDraft.defaultVatPercent),
          defaultZigRate: Number(cfgDraft.defaultZigRate),
          sessionTimeoutMin: Math.round(Number(cfgDraft.sessionTimeoutMin)),
          lanUrl: cfgDraft.lanUrl.trim(),
          cloudUrl: cfgDraft.cloudUrl.trim(),
          autoSyncEnabled: Boolean(cfgDraft.autoSyncEnabled),
          companyTagline: cfgDraft.companyTagline.trim(),
          supportPhone: cfgDraft.supportPhone.trim(),
          supportEmail: cfgDraft.supportEmail.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save config');
      saveLocalSystemConfig(data.systemConfig);
      await loadOverview();
      showToast('System configuration saved and logged.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save configuration.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newUserName,
          email: newUserEmail,
          role: newUserRole,
          tenantId: newUserTenant,
          password: newUserPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create user');
      setShowAddUser(false);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      await loadOverview();
      showToast(`Created account for ${data.user.name} (${getRoleLabel(data.user.role)})`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create user', 'error');
    }
  };

  const handleUpdateUser = async (id: string, patch: { role?: UserRole; active?: boolean }) => {
    try {
      const res = await apiFetch(`/api/admin/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      await loadOverview();
      showToast('User permissions updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleDeleteUser = async (id: string, name: string) => {
    try {
      const res = await apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete user');
      await loadOverview();
      showToast(`Removed user ${name}`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleGenerateResetCode = async (user: AuthUser) => {
    try {
      const res = await apiFetch(`/api/admin/users/${user.id}/reset-code`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate reset code');
      setIssuedReset({
        userName: user.name,
        email: user.email,
        code: data.code,
        expiresAt: data.expiresAt,
      });
      await loadOverview();
      showToast(`Reset code generated for ${user.name}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reset code generation failed', 'error');
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AppStatePayload;
      if (!parsed || !Array.isArray(parsed.tenants) || !Array.isArray(parsed.clients)) {
        throw new Error('Invalid backup format');
      }
      importBackupJson(parsed);
    } catch {
      showToast('Invalid JSON backup file.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const totalViews = Object.values(usageMetrics.moduleViews).reduce((s, n) => s + n, 0);
  const pendingCount = syncQueue.filter((q) => q.status === 'pending').length;

  return (
    <div className="space-y-6">
      {/* Top Admin KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Module Views & Logins</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {totalViews}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {usageMetrics.totalLogins} recorded sign-ins
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Sessions & Staff</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {overview?.counts.activeSessions ?? 1}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {overview?.counts.activeUsers ?? 1} active of {overview?.counts.users ?? 1} user(s)
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Sync Queue & Mode</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {pendingCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Mode: {serverConfig.mode.toUpperCase()} · {isOnline ? 'Online' : 'Offline'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Server Runtime</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            v{APP_VERSION}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums truncate">
            {overview ? `Up ${formatDuration(overview.uptimeSeconds)} · ${formatBytes(overview.dataFileBytes)}` : 'Cached view'}
          </p>
        </div>
      </section>

      {/* Section Sub-Nav */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg">
          {([
            ['usage', 'Usage Metrics'],
            ['sync', 'Sync Status'],
            ['logs', 'Activity Logs'],
            ['users', 'Users & Roles'],
            ['config', 'System Config'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                section === id
                  ? 'bg-white dark:bg-[#121820] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            void loadOverview();
            void probeAllServers();
          }}
          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checkingSync ? 'animate-spin' : ''}`} />
          Refresh Admin Data
        </button>
      </div>

      {/* 1. Usage Metrics */}
      {section === 'usage' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Module Usage Breakdown
            </h2>
            <p className="text-xs text-slate-500 mb-4">Page visits recorded across the portal</p>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={moduleViewData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="module" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', border: 'none', borderRadius: '8px', color: '#F8FAFC', fontSize: '12px' }} />
                  <Bar dataKey="views" fill="#B45309" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Daily Activity & Sign-Ins
            </h2>
            <p className="text-xs text-slate-500 mb-4">Actions logged vs. user logins per day</p>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyActivityData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', border: 'none', borderRadius: '8px', color: '#F8FAFC', fontSize: '12px' }} />
                  <Line type="monotone" dataKey="actions" stroke="#334155" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="logins" stroke="#B45309" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Active Sessions Table */}
          <div className="lg:col-span-2 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Currently Active Sessions
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2.5 px-5">User</th>
                    <th className="py-2.5 px-4">Email</th>
                    <th className="py-2.5 px-4">Role</th>
                    <th className="py-2.5 px-5 text-right">Last Seen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {(overview?.activeSessions || []).map((s) => (
                    <tr key={`${s.userId}-${s.lastSeenAt}`}>
                      <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">{s.name}</td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">{s.email}</td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{getRoleLabel(s.role)}</td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-500">{formatDateTime(s.lastSeenAt)}</td>
                    </tr>
                  ))}
                  {(!overview || overview.activeSessions.length === 0) && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-500">
                        {currentUser?.name} ({getRoleLabel(currentUser?.role || 'admin')}) — active session
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. Sync Status Across Offline & Cloud Servers */}
      {section === 'sync' && (
        <div className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Server & Offline Sync Matrix
              </h2>
              <p className="text-xs text-slate-500">
                Live reachability checks across isolated offline storage, local Express API, workshop LAN, and cloud SaaS.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void probeAllServers()}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Ping All Servers
              </button>
              <button
                type="button"
                disabled={isSyncing || serverConfig.mode === 'offline'}
                onClick={() => void runSyncNow()}
                className="px-3.5 py-1.5 rounded-lg bg-[#B45309] text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                Sync Now ({pendingCount})
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-5">Environment</th>
                  <th className="py-3 px-4">Endpoint</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Queued</th>
                  <th className="py-3 px-4">Last Sync</th>
                  <th className="py-3 px-5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {endpointStatuses.map((ep) => {
                  const statusTone =
                    ep.status === 'Connected'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : ep.status === 'Standby'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-red-700 dark:text-red-400';
                  return (
                    <tr key={ep.mode}>
                      <td className="py-3.5 px-5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {ep.label}
                        {serverConfig.mode === ep.mode && (
                          <span className="ml-2 text-[11px] font-mono text-[#B45309]">(Active)</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-400">{ep.endpoint}</td>
                      <td className={`py-3.5 px-4 font-medium ${statusTone}`}>{ep.status}</td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">{ep.pendingCount}</td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {ep.lastSyncAt ? formatDateTime(ep.lastSyncAt) : '—'}
                      </td>
                      <td className="py-3.5 px-5 text-slate-600 dark:text-slate-400">{ep.detail}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. User Activity Logs */}
      {section === 'logs' && (
        <div className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                User Activity & Change Logs
              </h2>
              <p className="text-xs text-slate-500">Tracks sign-ins, record edits, sync operations, and configuration changes.</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Search actor, action..."
                  className="pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 w-44"
                />
              </div>
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value as 'all' | AuditAction)}
                className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="all">All actions</option>
                <option value="auth">Sign-in / Auth</option>
                <option value="config">System Config</option>
                <option value="create">Create</option>
                <option value="update">Update</option>
                <option value="delete">Delete</option>
                <option value="sync">Sync</option>
                <option value="export">Export</option>
                <option value="restore">Restore</option>
              </select>
            </div>
          </div>
          <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-3">User / Role</th>
                  <th className="py-2.5 px-3">Event</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-4">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No matching activity logs.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{log.actor}</span>
                        {log.actorRole && (
                          <span className="text-slate-500"> · {getRoleLabel(log.actorRole)}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-medium capitalize whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {log.action} · {log.entity}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 uppercase whitespace-nowrap">
                        {log.sourceMode}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{log.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Users & Role-Level Access Management */}
      {section === 'users' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Team Accounts & Roles
                </h2>
                <p className="text-xs text-slate-500">
                  Passwords are hashed server-side using salted scrypt before storage.
                </p>
              </div>
              {permissions.canManageUsers && (
                <button
                  type="button"
                  onClick={() => setShowAddUser(true)}
                  className="px-3.5 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add Staff User
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-3 px-5">Name / Email</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Branch</th>
                    <th className="py-3 px-4">Last Sign-In</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {(overview?.users || []).map((u) => {
                    const isSelf = u.id === currentUser?.id;
                    const branch = state.tenants.find((t) => t.id === u.tenantId)?.name || u.tenantId;
                    return (
                      <tr key={u.id}>
                        <td className="py-3 px-5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {u.name} {isSelf && <span className="text-[#B45309] font-normal">(You)</span>}
                          </div>
                          <div className="font-mono text-slate-500">{u.email}</div>
                        </td>
                        <td className="py-3 px-4">
                          {permissions.canManageUsers ? (
                            <select
                              value={u.role}
                              onChange={(e) => void handleUpdateUser(u.id, { role: e.target.value as UserRole })}
                              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                            >
                              {(['admin', 'manager', 'accounts', 'technician'] as UserRole[]).map((r) => (
                                <option key={r} value={r}>{getRoleLabel(r)}</option>
                              ))}
                            </select>
                          ) : (
                            getRoleLabel(u.role)
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{branch}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}
                        </td>
                        <td className="py-3 px-4 font-medium">
                          <span className={u.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
                            {u.active ? 'Active' : 'Disabled'}
                          </span>
                          {u.resetCodeActive && u.resetCodeExpiresAt && (
                            <div className="text-[11px] font-normal text-amber-700 dark:text-amber-400">
                              Reset code active until {formatDateTime(u.resetCodeExpiresAt)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          {permissions.canManageUsers && (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleGenerateResetCode(u)}
                                className="px-2 py-1 rounded border border-amber-300 dark:border-amber-700 text-[#B45309] dark:text-amber-400 text-xs inline-flex items-center gap-1 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
                              >
                                <KeyRound className="w-3 h-3" /> Reset Code
                              </button>
                              {!isSelf && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateUser(u.id, { active: !u.active })}
                                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
                                  >
                                    {u.active ? 'Disable' : 'Enable'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteUser(u.id, u.name)}
                                    aria-label={`Delete ${u.name}`}
                                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Role Permission Matrix Reference */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {(['admin', 'manager', 'accounts', 'technician'] as UserRole[]).map((role) => (
              <div key={role} className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {ROLE_PERMISSIONS[role].label}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {ROLE_PERMISSIONS[role].summary}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. System Configuration Updates & Backups */}
      {section === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleSaveSystemConfig(e)}
            className="lg:col-span-8 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  System Configuration
                </h2>
                <p className="text-xs text-slate-500">
                  Last updated {formatDateTime(cfgDraft.updatedAt)} by {cfgDraft.updatedBy}
                </p>
              </div>
              {!permissions.canEditSystemConfig && (
                <span className="text-xs text-amber-700 dark:text-amber-400 font-medium">Read-only</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Default VAT (%)</label>
                <input
                  type="number"
                  step="0.5"
                  disabled={!permissions.canEditSystemConfig}
                  value={cfgDraft.defaultVatPercent}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, defaultVatPercent: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Default ZiG / USD Rate</label>
                <input
                  type="number"
                  step="0.1"
                  disabled={!permissions.canEditSystemConfig}
                  value={cfgDraft.defaultZigRate}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, defaultZigRate: parseFloat(e.target.value) || 26.8 })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Session Timeout (min)</label>
                <input
                  type="number"
                  min={15}
                  disabled={!permissions.canEditSystemConfig}
                  value={cfgDraft.sessionTimeoutMin}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, sessionTimeoutMin: parseInt(e.target.value, 10) || 480 })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Workshop LAN Server URL</label>
                <input
                  disabled={!permissions.canEditSystemConfig}
                  value={cfgDraft.lanUrl}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, lanUrl: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Cloud SaaS Sync URL</label>
                <input
                  disabled={!permissions.canEditSystemConfig}
                  value={cfgDraft.cloudUrl}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, cloudUrl: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Support Phone</label>
                <input
                  disabled={!permissions.canEditSystemConfig}
                  value={cfgDraft.supportPhone}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, supportPhone: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Support Email</label>
                <input
                  type="email"
                  disabled={!permissions.canEditSystemConfig}
                  value={cfgDraft.supportEmail}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, supportEmail: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Company Tagline</label>
                <input
                  disabled={!permissions.canEditSystemConfig}
                  value={cfgDraft.companyTagline}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, companyTagline: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                disabled={!permissions.canEditSystemConfig}
                checked={cfgDraft.autoSyncEnabled}
                onChange={(e) => setCfgDraft({ ...cfgDraft, autoSyncEnabled: e.target.checked })}
                className="accent-[#B45309]"
              />
              Auto-sync all signed-in users immediately on edit, on reconnect, and every 20s (no admin action needed)
            </label>

            {permissions.canEditSystemConfig && (
              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-5 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-medium cursor-pointer disabled:opacity-50"
                >
                  {savingConfig ? 'Saving…' : 'Save & Log Config Update'}
                </button>
              </div>
            )}
          </form>

          {/* Backups & Recovery */}
          <div className="lg:col-span-4 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Backups & Recovery
            </h2>
            <p className="text-xs text-slate-500">
              Export or restore workshop data JSON snapshots (user password hashes are always excluded from exports).
            </p>
            <button
              type="button"
              onClick={exportLocalBackup}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export Backup JSON
            </button>
            {permissions.canManageBackups && (
              <>
                <input ref={fileInputRef} type="file" accept="application/json" onChange={(e) => void handleRestoreFile(e)} className="hidden" />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Restore Backup JSON
                </button>
                {confirmReset ? (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        resetDemoData();
                        setConfirmReset(false);
                      }}
                      className="flex-1 py-2 rounded-lg bg-red-600 text-white text-xs font-medium cursor-pointer"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="w-full px-3 py-2 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset Demo Data
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Add User Modal */}
      {showAddUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateUser(e)}
            className="w-full max-w-md bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Add Staff Account</h3>
              <button type="button" onClick={() => setShowAddUser(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Full Name</label>
                <input required value={newUserName} onChange={(e) => setNewUserName(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Email Address</label>
                <input required type="email" value={newUserEmail} onChange={(e) => setNewUserEmail(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Role</label>
                  <select value={newUserRole} onChange={(e) => setNewUserRole(e.target.value as UserRole)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                    {(['admin', 'manager', 'accounts', 'technician'] as UserRole[]).map((r) => (
                      <option key={r} value={r}>{getRoleLabel(r)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Branch</label>
                  <select value={newUserTenant} onChange={(e) => setNewUserTenant(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                    {state.tenants.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Temporary Password (min 8 chars)</label>
                <input required minLength={8} type="password" value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50 dark:bg-slate-900/50">
              <button type="button" onClick={() => setShowAddUser(false)} className="px-4 py-2 text-xs text-slate-600 cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#B45309] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Create User
              </button>
            </div>
          </form>
        </div>
      )}
      {/* One-Time Password Reset Code Modal */}
      {issuedReset && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                One-Time Reset Code
              </h3>
              <button type="button" onClick={() => setIssuedReset(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Share this single-use code with <strong className="text-slate-900 dark:text-slate-100">{issuedReset.userName}</strong> ({issuedReset.email}). They can click <span className="font-medium">&ldquo;Have a reset code?&rdquo;</span> on the Sign In screen.
              </p>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <span className="font-mono text-2xl font-bold tracking-[0.18em] text-[#B45309] dark:text-amber-400">
                  {issuedReset.code}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(issuedReset.code);
                    showToast('Reset code copied to clipboard', 'success');
                  }}
                  className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Expires {formatDateTime(issuedReset.expiresAt)}. Only a salted hash is stored on the server, so this code will not be shown again once closed.
              </p>
            </div>
            <div className="px-6 py-3 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setIssuedReset(null)}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-[#B45309] text-white text-xs font-medium cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
