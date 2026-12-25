import React, { useEffect, useState } from 'react';
import {
  Activity,
  Calculator,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Sun,
  Truck,
  WifiOff,
  X,
} from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { CalculatorsView } from './components/CalculatorsView';
import { FleetView } from './components/FleetView';
import { InvoicesView } from './components/InvoicesView';
import { JobsView } from './components/JobsView';
import { LoginGate } from './components/LoginGate';
import { NavTab, OverviewView } from './components/OverviewView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuotationsView } from './components/QuotationsView';
import { SyncSetupView } from './components/SyncSetupView';
import { WorkbookView } from './components/WorkbookView';
import { canAccessTab, getRoleLabel } from './lib/rbac';
import { LBFProvider, useLBF } from './lib/store';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'jobs', label: 'Job Cards', icon: ClipboardList },
  { id: 'quotations', label: 'Quotations', icon: FileCheck2 },
  { id: 'invoices', label: 'Tax Invoices', icon: FileText },
  { id: 'fleet', label: 'Fleet & Clients', icon: Truck },
  { id: 'workbook', label: 'Excel Workbook', icon: FileSpreadsheet },
  { id: 'calculators', label: '7 Calculators', icon: Calculator },
  { id: 'admin', label: 'Administration', icon: Activity },
  { id: 'sync', label: 'Sync & Setup', icon: RefreshCw },
];

const WorkspaceShell: React.FC = () => {
  const {
    currentUser,
    permissions,
    logout,
    state,
    activeTenantId,
    setActiveTenantId,
    serverConfig,
    syncQueue,
    isOnline,
    isSyncing,
    runSyncNow,
    trackModuleView,
    theme,
    toggleTheme,
    toast,
  } = useLBF();

  const [tab, setTab] = useState<NavTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newInvoiceSignal, setNewInvoiceSignal] = useState(0);

  // Enforce allowed tab if role changes or user lacks permission
  useEffect(() => {
    if (currentUser && !canAccessTab(currentUser.role, tab)) {
      setTab('overview');
    }
  }, [currentUser, tab]);

  // Track real module visits for Admin Usage Metrics
  useEffect(() => {
    if (currentUser) {
      trackModuleView(tab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, currentUser?.id]);

  // Gate entire app behind LoginGate before entering main workspace
  if (!currentUser) {
    return <LoginGate />;
  }

  const allowedNavItems = NAV_ITEMS.filter((item) => canAccessTab(currentUser.role, item.id));
  const pendingCount = syncQueue.filter((q) => q.status === 'pending').length;
  const activeNavLabel = allowedNavItems.find((n) => n.id === tab)?.label || 'Overview';

  const navigate = (next: NavTab) => {
    if (!canAccessTab(currentUser.role, next)) return;
    setTab(next);
    setSidebarOpen(false);
  };

  const handleStartNewInvoice = () => {
    if (!permissions.canEditInvoices) return;
    setTab('invoices');
    setSidebarOpen(false);
    setNewInvoiceSignal((n) => n + 1);
  };

  return (
    <div className="min-h-screen flex bg-[#F6F7F8] text-[#111827] dark:bg-[#0B0F14] dark:text-[#F3F4F6]">
      {sidebarOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-[#10161E] border-r border-slate-200 dark:border-slate-800 flex flex-col transform transition-transform duration-200 lg:translate-x-0 lg:static lg:shrink-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <img
              src="/assets/aistudio/images_6deecd71.jpeg"
              alt="LBF Line Boring & Fabrication Solutions logo"
              className="h-9 w-9 rounded-md object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
              LBF Solutions
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 rounded-md text-slate-500 lg:hidden cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Workspace sections">
          {allowedNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-[#B45309] dark:text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'sync' && pendingCount > 0 && (
                  <span className={`font-mono text-[11px] tabular-nums ${isActive ? 'text-amber-200' : 'text-[#B45309] dark:text-amber-400'}`}>
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{currentUser.name}</div>
              <div className="text-slate-500 dark:text-slate-400 truncate">{getRoleLabel(currentUser.role)}</div>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              title="Sign out"
              className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          {currentUser.role !== 'technician' && (
            <div>
              <label htmlFor="tenant-select" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Active Branch
              </label>
              <select
                id="tenant-select"
                value={activeTenantId}
                onChange={(e) => setActiveTenantId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                {state.tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <PWAInstallButton compact />
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 h-16 px-4 md:px-8 bg-white/95 dark:bg-[#10161E]/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 whitespace-nowrap">
                LBF Solutions
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-600">/</span>
              <span className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {permissions.canSyncServers && (
              <button
                type="button"
                onClick={() => {
                  if (serverConfig.mode === 'offline') navigate('sync');
                  else void runSyncNow();
                }}
                title="Sync workspace"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                {serverConfig.mode === 'offline' ? 'Offline' : pendingCount > 0 ? `Sync (${pendingCount})` : 'Sync'}
              </button>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            {permissions.canEditInvoices && (
              <button
                type="button"
                onClick={handleStartNewInvoice}
                className="px-3.5 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                New Invoice
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-[1440px] w-full mx-auto">
          {tab === 'overview' && (
            <OverviewView onNavigate={navigate} onStartNewInvoice={handleStartNewInvoice} />
          )}
          {tab === 'jobs' && canAccessTab(currentUser.role, 'jobs') && (
            <JobsView onOpenInvoices={() => navigate('invoices')} />
          )}
          {tab === 'quotations' && canAccessTab(currentUser.role, 'quotations') && (
            <QuotationsView onOpenInvoices={() => navigate('invoices')} />
          )}
          {tab === 'invoices' && canAccessTab(currentUser.role, 'invoices') && (
            <InvoicesView openNewSignal={newInvoiceSignal} />
          )}
          {tab === 'fleet' && canAccessTab(currentUser.role, 'fleet') && <FleetView />}
          {tab === 'workbook' && canAccessTab(currentUser.role, 'workbook') && (
            <WorkbookView onGoToInvoices={() => navigate('invoices')} />
          )}
          {tab === 'calculators' && canAccessTab(currentUser.role, 'calculators') && (
            <CalculatorsView onGoToInvoices={() => navigate('invoices')} />
          )}
          {tab === 'admin' && canAccessTab(currentUser.role, 'admin') && <AdminDashboardView />}
          {tab === 'sync' && canAccessTab(currentUser.role, 'sync') && <SyncSetupView />}
        </main>
      </div>

      {!isOnline && (
        <div className="no-print fixed bottom-4 left-4 z-50 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-2 border border-amber-500">
          <WifiOff className="w-3.5 h-3.5 text-amber-400" />
          Offline Mode — All edits saved locally
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`no-print fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg text-xs font-medium shadow-lg border ${
            toast.tone === 'error'
              ? 'bg-red-700 text-white border-red-800'
              : toast.tone === 'info'
              ? 'bg-slate-900 text-white border-slate-700'
              : 'bg-emerald-800 text-white border-emerald-900'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <LBFProvider>
      <WorkspaceShell />
    </LBFProvider>
  );
}
