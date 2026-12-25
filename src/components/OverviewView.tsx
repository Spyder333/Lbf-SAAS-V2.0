import React, { useMemo } from 'react';
import { ArrowRight, Calculator, FileSpreadsheet, Mail, MapPin, Phone, Truck, Wrench } from 'lucide-react';
import { computeInvoicePaymentsSummary, computeInvoiceTotals, formatDateShort, formatUsd } from '../lib/format';
import { useLBF } from '../lib/store';
import { LBF_CONTACT, LBF_SERVICES } from '../types/lbf';

const HERO_IMG = '/assets/aistudio/images__2__295312ff.jpeg';
const LINEBORING_IMG = '/assets/aistudio/images__4__7be74c48.jpeg';
const BUCKET_IMG = '/assets/aistudio/images__1__ca7338e3.jpeg';
const CUTTING_IMG = '/assets/aistudio/images__3__7cd5dd8d.jpeg';

export type NavTab = 'overview' | 'jobs' | 'quotations' | 'invoices' | 'fleet' | 'workbook' | 'calculators' | 'admin' | 'sync';

interface OverviewViewProps {
  onNavigate: (tab: NavTab) => void;
  onStartNewInvoice: () => void;
}

const SafePhoto: React.FC<{ src: string; alt: string; className?: string; label: string }> = ({
  src,
  alt,
  className = '',
  label,
}) => {
  const [failed, setFailed] = React.useState(false);
  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900 text-slate-300 ${className}`}
      >
        <Wrench className="w-8 h-8 mb-2 text-amber-500" />
        <span className="text-xs font-medium">{label}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const OverviewView: React.FC<OverviewViewProps> = ({ onNavigate, onStartNewInvoice }) => {
  const { state, activeTenantId, activeTenant, syncQueue, serverConfig, permissions } = useLBF();

  const tenantInvoices = useMemo(
    () => state.invoices.filter((i) => i.tenantId === activeTenantId),
    [state.invoices, activeTenantId]
  );
  const tenantMachines = useMemo(
    () => state.machines.filter((m) => m.tenantId === activeTenantId),
    [state.machines, activeTenantId]
  );
  const tenantClients = useMemo(
    () => state.clients.filter((c) => c.tenantId === activeTenantId),
    [state.clients, activeTenantId]
  );

  const metrics = useMemo(() => {
    let billedUsd = 0;
    let outstandingUsd = 0;
    let overdueCount = 0;
    for (const inv of tenantInvoices) {
      if (inv.status === 'Void') continue;
      const t = computeInvoiceTotals(inv).totalUsd;
      billedUsd += t;
      if (inv.status === 'Issued' || inv.status === 'Overdue' || inv.status === 'Partial') {
        const pay = computeInvoicePaymentsSummary(inv);
        const balUsd = inv.currency === 'ZiG' ? pay.balanceInCurrency / (inv.zigRate || 26.8) : pay.balanceInCurrency;
        outstandingUsd += balUsd;
      }
      if (inv.status === 'Overdue') overdueCount++;
    }
    const pendingSync = syncQueue.filter((q) => q.status === 'pending').length;
    const outOfSpecBores = tenantMachines.reduce(
      (sum, m) => sum + m.pinBores.filter((b) => Math.abs(b.measuredMm - b.nominalMm) > b.toleranceMm).length,
      0
    );
    return { billedUsd, outstandingUsd, overdueCount, pendingSync, outOfSpecBores };
  }, [tenantInvoices, tenantMachines, syncQueue]);

  const recentInvoices = tenantInvoices.slice(0, 5);
  const clientMap = useMemo(() => new Map(state.clients.map((c) => [c.id, c])), [state.clients]);

  return (
    <div className="space-y-8">
      {/* Split Hero Anchor */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-0 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden items-stretch">
        <div className="lg:col-span-6 p-6 md:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {activeTenant.name} · {activeTenant.region} · Mode: {serverConfig.mode === 'offline' ? 'Isolated Offline' : serverConfig.mode.toUpperCase()}
            </p>
            <h1 className="mt-3 font-display text-2xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight [text-wrap:balance]">
              Precision mobile line boring and bucket rebuilding.
            </h1>
            <p className="mt-3 text-sm md:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              {LBF_CONTACT.tagline}. Manage client fleets, bore tolerances, VAT-compliant invoices, Excel BOQs, and all seven engineering calculators from one desktop workspace — online or completely disconnected.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {permissions.canEditInvoices && (
              <button
                type="button"
                onClick={onStartNewInvoice}
                className="px-4 py-2.5 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Create Tax Invoice
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('calculators')}
              className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Calculator className="w-4 h-4" />
              Open 7 Calculators
            </button>
            <button
              type="button"
              onClick={() => onNavigate('workbook')}
              className="px-3 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel Workbook
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 relative min-h-[240px] lg:min-h-[320px] bg-slate-900">
          <SafePhoto
            src={HERO_IMG}
            alt="LBF Solutions technician welding and rebuilding a heavy mining excavator bucket"
            label="Heavy Bucket Rebuild"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-end p-5">
            <p className="text-xs text-slate-100 leading-relaxed">
              Harare Workshop & Mobile Field Services · Excavators, wheel loaders, jaw crushers, and articulated haul trucks
            </p>
          </div>
        </div>
      </section>

      {/* Full-width 4-column KPI strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        {permissions.canViewFinancials ? (
          <>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Active Billed (Branch)</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatUsd(metrics.billedUsd)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {tenantInvoices.length} invoices recorded
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Outstanding Receivables</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatUsd(metrics.outstandingUsd)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {metrics.overdueCount > 0 ? `${metrics.overdueCount} overdue awaiting follow-up` : 'No overdue invoices'}
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Bores Out of Tolerance</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {metrics.outOfSpecBores}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Scheduled for weld & bore
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Access Level</p>
              <p className="mt-1.5 font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                Technician
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Billing figures restricted
              </p>
            </div>
          </>
        )}
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Tracked Machinery</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {tenantMachines.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {tenantClients.length} clients · {metrics.outOfSpecBores} bores above tolerance
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Sync Queue</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.pendingSync}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {metrics.pendingSync === 0 ? 'All local edits stored cleanly' : 'Pending bi-directional push'}
          </p>
        </div>
      </section>

      {/* Main content row: Recent Invoices table (authorized roles) + Core Capabilities */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {permissions.canViewFinancials ? (
          <div className="lg:col-span-7 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent Tax Invoices
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('invoices')}
                className="text-xs font-medium text-[#B45309] hover:text-[#92400E] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                View all <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {recentInvoices.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">No invoices logged for this branch yet.</p>
                {permissions.canEditInvoices && (
                  <button
                    type="button"
                    onClick={onStartNewInvoice}
                    className="mt-3 px-4 py-2 rounded-lg bg-[#B45309] text-white text-xs font-medium cursor-pointer"
                  >
                    Create First Invoice
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-5">Invoice</th>
                      <th className="py-3 px-4">Client</th>
                      <th className="py-3 px-4">Issued</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                    {recentInvoices.map((inv) => {
                      const client = clientMap.get(inv.clientId);
                      const total = computeInvoiceTotals(inv).totalUsd;
                      const statusClass =
                        inv.status === 'Paid'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : inv.status === 'Partial'
                          ? 'text-sky-700 dark:text-sky-400'
                          : inv.status === 'Overdue'
                          ? 'text-red-700 dark:text-red-400'
                          : inv.status === 'Issued'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400';
                      return (
                        <tr
                          key={inv.id}
                          onClick={() => onNavigate('invoices')}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-5 font-mono text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {inv.invoiceNumber}
                          </td>
                          <td className="py-3 px-4 text-slate-700 dark:text-slate-300 truncate max-w-[180px]">
                            {client?.name || 'Unknown Client'}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                            {formatDateShort(inv.issueDate)}
                          </td>
                          <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${statusClass}`}>
                            {inv.status}
                          </td>
                          <td className="py-3 px-5 text-right font-mono text-xs font-medium tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatUsd(total)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="lg:col-span-7 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Active Workshop Equipment
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('fleet')}
                className="text-xs font-medium text-[#B45309] hover:text-[#92400E] inline-flex items-center gap-1 cursor-pointer"
              >
                Open Fleet <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
              {tenantMachines.map((m) => (
                <li key={m.id} className="px-5 py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-xs mr-2">{m.assetCode}</span>
                      {m.make} {m.model}
                    </p>
                    <p className="text-xs text-slate-500">S/N {m.serialNumber} · {m.pinBores.length} logged pin bores</p>
                  </div>
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{m.status}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 7 Core Services Reference List */}
        <div className="lg:col-span-5 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              7 Core LBF Services
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('calculators')}
              className="text-xs font-medium text-[#B45309] hover:text-[#92400E] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Calculators
            </button>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {LBF_SERVICES.map((svc, idx) => (
              <li
                key={svc.id}
                className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    0{idx + 1}. {svc.shortName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{svc.description}</p>
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0">
                  {formatUsd(svc.defaultRateUsd)}/{svc.unit}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Completed Work Gallery: Real LBF Workshop & Field Photos */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Our Workshop & Field Work
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('jobs')}
            className="text-xs font-medium text-[#B45309] hover:text-[#92400E] inline-flex items-center gap-1 cursor-pointer"
          >
            View Job Cards <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <article className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
            <div className="aspect-[4/3] bg-slate-900 overflow-hidden">
              <SafePhoto
                src={LINEBORING_IMG}
                alt="Portable line boring bar setup machining an orange loader pin housing"
                label="Portable Line Boring"
                className="w-full h-full object-cover object-center"
              />
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Mobile & Bay Machining</p>
                <h3 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Precision Line Boring
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Portable boring bar rig with digital feed control restoring worn boom, stick, and linkage pin housings back to H7 tolerance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('fleet')}
                className="mt-3 text-xs font-medium text-[#B45309] hover:text-[#92400E] inline-flex items-center gap-1.5 self-start cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" /> Fleet & Pin Bores
              </button>
            </div>
          </article>

          <article className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
            <div className="aspect-[4/3] bg-slate-900 overflow-hidden">
              <SafePhoto
                src={BUCKET_IMG}
                alt="Completed yellow excavator rock bucket with new teeth and side shrouds in Harare workshop"
                label="Bucket Rebuild"
                className="w-full h-full object-cover object-center"
              />
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Harare Workshop · Complete Overhaul</p>
                <h3 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Bucket Rebuilds & Hardfacing
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Full rock bucket restoration with Hardox cutting edges, new ground-engaging teeth, adapters, side cutters, and protective finish.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calculators')}
                className="mt-3 text-xs font-medium text-[#B45309] hover:text-[#92400E] inline-flex items-center gap-1.5 self-start cursor-pointer"
              >
                Wear & Hardox Calculators <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </article>

          <article className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
            <div className="aspect-[4/3] bg-slate-900 overflow-hidden">
              <SafePhoto
                src={CUTTING_IMG}
                alt="Track-guided oxy-fuel torch precision cutting heavy wear steel plate"
                label="Precision Steel Cutting"
                className="w-full h-full object-cover object-center"
              />
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Fabrication & Plate Prep</p>
                <h3 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Track Cutting & Fabrication
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Automated track torch cutting for heavy wear plates, ear lugs, bevel edges, and custom bucket fabrication components.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calculators')}
                className="mt-3 text-xs font-medium text-[#B45309] hover:text-[#92400E] inline-flex items-center gap-1.5 self-start cursor-pointer"
              >
                Fabrication Calculators <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* Harare Headquarters Dispatch Contact Footer */}
      <footer className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-slate-400" />
            {LBF_CONTACT.address}
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
            <Phone className="w-3.5 h-3.5 text-slate-400" />
            {LBF_CONTACT.phone} · WhatsApp {LBF_CONTACT.whatsapp}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-slate-400" />
            {LBF_CONTACT.email}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('sync')}
          className="text-xs font-medium text-slate-900 dark:text-slate-100 underline underline-offset-4 hover:text-[#B45309] whitespace-nowrap shrink-0 self-start md:self-auto cursor-pointer"
        >
          Fresh PC Setup & Sync
        </button>
      </footer>
    </div>
  );
};
