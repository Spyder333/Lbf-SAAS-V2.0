import React, { useState } from 'react';
import { Check, Cloud, Copy, Download, HardDrive, Laptop, Network, RefreshCw, Terminal, WifiOff } from 'lucide-react';
import { formatDateTime } from '../lib/format';
import { useLBF, validateEndpointUrl } from '../lib/store';
import { ServerMode } from '../types/lbf';
import { PWAInstallButton } from './PWAInstallButton';

const MODE_OPTIONS: Array<{
  id: ServerMode;
  title: string;
  subtitle: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'offline',
    title: '100% Offline',
    subtitle: 'Isolated local browser',
    desc: 'Zero network traffic. All accounts, invoices, workbooks, and calculators run locally and queue edits for later sync.',
    icon: WifiOff,
  },
  {
    id: 'local',
    title: 'Local Full-Stack',
    subtitle: 'Same-origin /api',
    desc: 'Syncs with the Express server running on this computer and saves atomically to data/lbf-store.json.',
    icon: HardDrive,
  },
  {
    id: 'lan',
    title: 'Workshop LAN',
    subtitle: 'Shared office Wi-Fi',
    desc: 'Connects field laptops on the workshop router to one central PC hosting LBF Solutions.',
    icon: Network,
  },
  {
    id: 'cloud',
    title: 'Cloud SaaS',
    subtitle: 'Remote HTTPS server',
    desc: 'Bi-directional sync between Harare Workshop and Mobile Services field rigs over HTTPS.',
    icon: Cloud,
  },
];

export const SyncSetupView: React.FC = () => {
  const {
    state,
    serverConfig,
    setServerConfig,
    syncQueue,
    isSyncing,
    isOnline,
    lastHealth,
    runSyncNow,
    checkServerHealth,
    clearSyncedQueueItems,
    retryFailedQueueItems,
    showToast,
  } = useLBF();

  const [lanDraft, setLanDraft] = useState(serverConfig.lanUrl);
  const [cloudDraft, setCloudDraft] = useState(serverConfig.cloudUrl);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const pendingCount = syncQueue.filter((q) => q.status === 'pending').length;
  const failedCount = syncQueue.filter((q) => q.status === 'failed').length;
  const syncedCount = syncQueue.filter((q) => q.status === 'synced').length;

  const copyQuickStart = () => {
    const cmd = 'npm install && npm run build && npm start';
    void navigator.clipboard?.writeText(cmd);
    setCopiedCmd(true);
    showToast('Copied startup command', 'info');
    window.setTimeout(() => setCopiedCmd(false), 2000);
  };

  const saveUrls = () => {
    const validLan = validateEndpointUrl(lanDraft);
    const validCloud = validateEndpointUrl(cloudDraft);
    if (!validLan) {
      showToast('Enter a valid http:// or https:// URL for Workshop LAN.', 'error');
      return;
    }
    if (!validCloud) {
      showToast('Enter a valid http:// or https:// URL for Cloud SaaS.', 'error');
      return;
    }
    setServerConfig({ lanUrl: validLan, cloudUrl: validCloud });
    showToast('Server endpoints updated cleanly.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Multi-Server Switcher */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Multi-Server Switching
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch environments anytime without losing local records. Browser connectivity: {isOnline ? 'Online' : 'Offline'}.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void checkServerHealth()}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              Test Connection
            </button>
            <button
              type="button"
              disabled={isSyncing || serverConfig.mode === 'offline'}
              onClick={() => void runSyncNow()}
              className="px-4 py-1.5 rounded-lg bg-[#B45309] hover:bg-[#92400E] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing…' : `Sync Now (${pendingCount})`}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = serverConfig.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setServerConfig({ mode: opt.id })}
                className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#121820] border-[#B45309] ring-1 ring-[#B45309]'
                    : 'bg-white dark:bg-[#121820] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon className={`w-5 h-5 ${active ? 'text-[#B45309]' : 'text-slate-500'}`} />
                  {active && (
                    <span className="text-[11px] font-medium text-[#B45309]">Active</span>
                  )}
                </div>
                <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {opt.title}
                </h3>
                <p className="text-xs text-slate-500">{opt.subtitle}</p>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {opt.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Endpoint URL Config */}
        <div className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs text-slate-500 mb-1">Workshop LAN Server URL</label>
            <input
              value={lanDraft}
              onChange={(e) => setLanDraft(e.target.value)}
              placeholder="http://192.168.1.50:3000"
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div className="md:col-span-5">
            <label className="block text-xs text-slate-500 mb-1">Cloud SaaS Endpoint URL</label>
            <input
              value={cloudDraft}
              onChange={(e) => setCloudDraft(e.target.value)}
              placeholder="https://cloud.lbfsolutions.co.zw"
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={saveUrls}
              className="w-full py-2 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
            >
              Save URLs
            </button>
          </div>
          <div className="md:col-span-12 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-1 border-t border-slate-100 dark:border-slate-800/70">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>Last sync: {state.lastSyncedAt ? formatDateTime(state.lastSyncedAt) : 'Not yet synced'}</span>
              <span aria-hidden="true">·</span>
              <span>
                Server health:{' '}
                {serverConfig.mode === 'offline'
                  ? 'Bypassed (Isolated Offline)'
                  : lastHealth?.ok
                  ? `Reachable (v${lastHealth.version})`
                  : 'Unreachable (operating safely offline)'}
              </span>
            </div>
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={serverConfig.autoSync}
                onChange={(e) => setServerConfig({ autoSync: e.target.checked })}
                className="accent-[#B45309]"
              />
              Auto-sync edits immediately &amp; refresh every 20s
            </label>
          </div>
        </div>
      </section>

      {/* Bi-Directional Sync Queue */}
      <section className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Bi-Directional Sync Queue
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {pendingCount} pending · {failedCount} failed · {syncedCount} synced
            </p>
          </div>
          <div className="flex items-center gap-2">
            {failedCount > 0 && (
              <button
                type="button"
                onClick={retryFailedQueueItems}
                className="px-3 py-1.5 rounded-md border border-amber-300 text-amber-800 dark:text-amber-300 text-xs font-medium cursor-pointer"
              >
                Retry Failed
              </button>
            )}
            {syncedCount > 0 && (
              <button
                type="button"
                onClick={clearSyncedQueueItems}
                className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Clear Synced
              </button>
            )}
          </div>
        </div>
        {syncQueue.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Queue is empty. Any offline edits to clients, machines, invoices, or workbooks appear here automatically.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Created</th>
                  <th className="py-2.5 px-3">Operation</th>
                  <th className="py-2.5 px-3">Record ID</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {syncQueue.map((op) => (
                  <tr key={op.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(op.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200 capitalize">
                      {op.action} {op.entity}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">{op.entityId}</td>
                    <td
                      className={`py-2.5 px-4 font-medium ${
                        op.status === 'synced'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : op.status === 'failed'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {op.status}
                      {op.error ? ` — ${op.error}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Fresh Company Computer / Desktop Setup Guide */}
      <section className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
              <Laptop className="w-5 h-5 text-[#B45309]" />
              Run on a Fresh Company Computer or Desktop
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Install as a standalone desktop app via Chrome/Edge, or drop a one-click launcher into the project folder on any workshop PC.
            </p>
          </div>
          <PWAInstallButton />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
          <div className="space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">1. Install Node.js LTS</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              On a fresh Windows or macOS desktop, install Node.js LTS once (from nodejs.org). No SQL database or Docker setup is required.
            </p>
          </div>
          <div className="space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">2. Run the One-Click Launcher</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Place <code className="font-mono">start-lbf.bat</code> (Windows) or <code className="font-mono">start-lbf.sh</code> (macOS/Linux) in the app folder and double-click. It installs, builds, starts <code className="font-mono">:3000</code>, and opens your browser.
            </p>
          </div>
          <div className="space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">3. Pin for Offline Access</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Use Chrome or Edge &ldquo;Install LBF Portal&rdquo; to create a desktop icon. The service worker caches the entire app shell so it opens even with Wi-Fi off.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/api/launcher/windows"
            download="start-lbf.bat"
            className="px-4 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download Windows Launcher (.bat)
          </a>
          <a
            href="/api/launcher/unix"
            download="start-lbf.sh"
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download macOS / Linux (.sh)
          </a>
          <button
            type="button"
            onClick={copyQuickStart}
            className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer"
          >
            <Terminal className="w-3.5 h-3.5" />
            npm install && npm run build && npm start
            {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
          </button>
        </div>
      </section>
    </div>
  );
};
