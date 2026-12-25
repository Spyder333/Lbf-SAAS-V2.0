import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  CheckCircle2,
  Download,
  FileCheck2,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { exportQuotationToXlsx } from '../lib/excel';
import {
  computeQuotationTotals,
  createBlankLineItem,
  createId,
  formatDateShort,
  formatMoney,
  nextQuoteNumber,
} from '../lib/format';
import { useLBF } from '../lib/store';
import {
  CurrencyCode,
  InvoiceLineItem,
  LBF_CONTACT,
  LBF_SERVICES,
  Quotation,
  QuotationStatus,
  ServiceCategoryId,
} from '../types/lbf';

interface QuotationsViewProps {
  onOpenInvoices: () => void;
}

const STATUS_FILTERS: Array<'All' | QuotationStatus> = [
  'All',
  'Draft',
  'Sent',
  'Approved',
  'Declined',
  'Expired',
  'Converted',
];

const STATUS_TEXT_CLASS: Record<QuotationStatus, string> = {
  Draft: 'text-slate-600 dark:text-slate-400',
  Sent: 'text-amber-700 dark:text-amber-400',
  Approved: 'text-emerald-700 dark:text-emerald-400',
  Declined: 'text-red-700 dark:text-red-400',
  Expired: 'text-slate-500 dark:text-slate-500',
  Converted: 'text-sky-700 dark:text-sky-400',
};

export const QuotationsView: React.FC<QuotationsViewProps> = ({ onOpenInvoices }) => {
  const {
    state,
    activeTenantId,
    activeTenant,
    currentUser,
    permissions,
    upsertQuotation,
    deleteQuotation,
    convertQuotationToInvoice,
    showToast,
  } = useLBF();

  const [filter, setFilter] = useState<'All' | QuotationStatus>('All');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Quotation | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const quotations = state.quotations || [];
  const jobCards = state.jobCards || [];

  const clientMap = useMemo(() => new Map(state.clients.map((c) => [c.id, c])), [state.clients]);
  const machineMap = useMemo(() => new Map(state.machines.map((m) => [m.id, m])), [state.machines]);
  const jobMap = useMemo(() => new Map(jobCards.map((j) => [j.id, j])), [jobCards]);

  const tenantClients = useMemo(
    () => state.clients.filter((c) => c.tenantId === activeTenantId),
    [state.clients, activeTenantId]
  );
  const tenantMachines = useMemo(
    () => state.machines.filter((m) => m.tenantId === activeTenantId),
    [state.machines, activeTenantId]
  );
  const tenantJobs = useMemo(
    () => jobCards.filter((j) => j.tenantId === activeTenantId),
    [jobCards, activeTenantId]
  );

  const tenantQuotes = useMemo(
    () => quotations.filter((q) => q.tenantId === activeTenantId),
    [quotations, activeTenantId]
  );

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenantQuotes
      .filter((item) => filter === 'All' || item.status === filter)
      .filter((item) => {
        if (!q) return true;
        const clientName = clientMap.get(item.clientId)?.name || '';
        const machine = item.machineId ? machineMap.get(item.machineId) : undefined;
        const job = item.jobCardId ? jobMap.get(item.jobCardId) : undefined;
        return (
          item.quoteNumber.toLowerCase().includes(q) ||
          clientName.toLowerCase().includes(q) ||
          (item.reference || '').toLowerCase().includes(q) ||
          (machine ? `${machine.make} ${machine.model} ${machine.assetCode}`.toLowerCase().includes(q) : false) ||
          (job ? job.jobNumber.toLowerCase().includes(q) : false)
        );
      })
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate));
  }, [tenantQuotes, filter, search, clientMap, machineMap, jobMap]);

  // Separate USD and ZiG totals strictly — never mix currencies
  const summary = useMemo(() => {
    let openUsdTotal = 0;
    let openUsdCount = 0;
    let openZigTotal = 0;
    let openZigCount = 0;
    let approvedCount = 0;
    for (const qt of tenantQuotes) {
      if (qt.status === 'Approved') approvedCount++;
      if (qt.status === 'Converted' || qt.status === 'Declined' || qt.status === 'Expired') continue;
      const t = computeQuotationTotals(qt).totalUsd;
      if (qt.currency === 'ZiG') {
        openZigTotal += t * (qt.zigRate || activeTenant.zigRate || 26.8);
        openZigCount++;
      } else {
        openUsdTotal += t;
        openUsdCount++;
      }
    }
    return { openUsdTotal, openUsdCount, openZigTotal, openZigCount, approvedCount };
  }, [tenantQuotes, activeTenant.zigRate]);

  const previewQuote = useMemo(
    () => (previewId ? quotations.find((q) => q.id === previewId) || null : null),
    [previewId, quotations]
  );

  const startNewQuotation = () => {
    const today = new Date().toISOString().slice(0, 10);
    const validUntil = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const defaultClient = tenantClients[0] || state.clients[0];
    setEditing({
      id: createId('qte'),
      tenantId: activeTenantId,
      quoteNumber: nextQuoteNumber(quotations),
      clientId: defaultClient?.id || '',
      machineId: tenantMachines.find((m) => m.clientId === defaultClient?.id)?.id || '',
      jobCardId: '',
      issueDate: today,
      validUntil,
      currency: 'USD',
      zigRate: activeTenant.zigRate || state.systemConfig?.defaultZigRate || 26.8,
      vatPercent: state.systemConfig?.defaultVatPercent ?? 15,
      discountPercent: 0,
      status: 'Draft',
      reference: '',
      lineItems: [createBlankLineItem('line-boring', 'Mobile line boring & bush machining', 'bore', 240, 2)],
      notes: 'Quotation valid for 14 days. Separate USD and ZiG invoicing applies. 50% deposit confirms dispatch booking.',
      updatedAt: new Date().toISOString(),
    });
  };

  const applyJobCardPrefill = (jobId: string) => {
    if (!editing) return;
    if (!jobId) {
      setEditing({ ...editing, jobCardId: '' });
      return;
    }
    const job = jobMap.get(jobId);
    if (!job) return;
    const isConverted = editing.status === 'Converted';
    setEditing({
      ...editing,
      jobCardId: job.id,
      tenantId: job.tenantId,
      clientId: job.clientId || editing.clientId,
      machineId: job.machineId || '',
      currency: isConverted ? editing.currency : job.currency,
      zigRate: job.zigRate || editing.zigRate,
      reference: editing.reference || job.approvalReference || job.jobNumber,
      notes: job.scopeSummary
        ? `Scope (${job.jobNumber}): ${job.scopeSummary}${job.boreNotes ? ` · ${job.boreNotes}` : ''}`
        : editing.notes,
      lineItems:
        job.quoteItems && job.quoteItems.length > 0
          ? job.quoteItems.map((li) => ({ ...li, id: createId('li') }))
          : editing.lineItems,
    });
    showToast(`Pre-filled quote from ${job.jobNumber} (${job.currency})`, 'info');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editing.clientId) {
      showToast('Please select a client before saving.', 'error');
      return;
    }
    if (editing.lineItems.length === 0) {
      showToast('Add at least one line item.', 'error');
      return;
    }
    const clean: Quotation = {
      ...editing,
      machineId: editing.machineId || undefined,
      jobCardId: editing.jobCardId || undefined,
    };
    upsertQuotation(clean);
    setPreviewId(clean.id);
    setEditing(null);
    showToast(`Saved quotation ${clean.quoteNumber}`, 'success');
  };

  const handleApprove = (qt: Quotation) => {
    if (!permissions.canApproveQuotes) return;
    const approved: Quotation = {
      ...qt,
      status: 'Approved',
      approvedBy: currentUser?.name || 'Manager',
      approvedAt: new Date().toISOString(),
    };
    upsertQuotation(approved);
    if (editing?.id === qt.id) setEditing(approved);
    showToast(`${qt.quoteNumber} marked Approved`, 'success');
  };

  const handleConvert = (qt: Quotation) => {
    if (!permissions.canEditInvoices) return;
    if (qt.status === 'Converted' || qt.convertedInvoiceId) {
      onOpenInvoices();
      return;
    }
    convertQuotationToInvoice(qt);
    setEditing(null);
    setPreviewId(null);
    onOpenInvoices();
  };

  const quickStatusChange = (qt: Quotation, status: QuotationStatus) => {
    if (qt.status === 'Converted') return;
    const patch: Partial<Quotation> = { status };
    if (status === 'Approved') {
      patch.approvedBy = currentUser?.name || 'Manager';
      patch.approvedAt = new Date().toISOString();
    }
    upsertQuotation({ ...qt, ...patch });
    showToast(`${qt.quoteNumber} marked as ${status}`, 'success');
  };

  const updateLineItem = (id: string, patch: Partial<InvoiceLineItem>) => {
    if (!editing) return;
    setEditing({
      ...editing,
      lineItems: editing.lineItems.map((li) => (li.id === id ? { ...li, ...patch } : li)),
    });
  };

  const handleServiceSelect = (id: string, serviceId: ServiceCategoryId) => {
    const svc = LBF_SERVICES.find((s) => s.id === serviceId);
    if (!svc) return;
    updateLineItem(id, {
      serviceId,
      unit: svc.unit,
      unitPriceUsd: svc.defaultRateUsd,
      description: svc.name,
    });
  };

  const previewTenant = useMemo(
    () => (previewQuote ? state.tenants.find((t) => t.id === previewQuote.tenantId) || activeTenant : activeTenant),
    [previewQuote, state.tenants, activeTenant]
  );

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg self-start">
          {STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === st
                  ? 'bg-white dark:bg-[#121820] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search quote, client, job..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121820] text-slate-900 dark:text-slate-100"
            />
          </div>
          {permissions.canEditInvoices && (
            <button
              type="button"
              onClick={startNewQuotation}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Quotation
            </button>
          )}
        </div>
      </div>

      {/* Quiet separate-currency summary strip */}
      <section className="no-print grid grid-cols-1 sm:grid-cols-3 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Open USD Quotes</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(summary.openUsdTotal, 'USD', 1)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.openUsdCount} active USD quote{summary.openUsdCount === 1 ? '' : 's'}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Open ZiG Quotes</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {`ZiG ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(summary.openZigTotal)}`}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.openZigCount} active ZiG quote{summary.openZigCount === 1 ? '' : 's'}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Approved &amp; Ready to Invoice</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {summary.approvedCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Separate USD and ZiG documents only
          </p>
        </div>
      </section>

      {/* Quotations Table */}
      <div className="no-print bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredQuotes.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <FileCheck2 className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No quotations match your filter for {activeTenant.name}.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create a new single-currency quotation or pre-fill one directly from an existing job card.
            </p>
            {permissions.canEditInvoices && (
              <button
                type="button"
                onClick={startNewQuotation}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                New Quotation
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Quote #</th>
                  <th className="py-3 px-4">Client / Machine / Job</th>
                  <th className="py-3 px-4">Issued / Valid Until</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Total (incl. VAT)</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {filteredQuotes.map((qt) => {
                  const client = clientMap.get(qt.clientId);
                  const machine = qt.machineId ? machineMap.get(qt.machineId) : undefined;
                  const job = qt.jobCardId ? jobMap.get(qt.jobCardId) : undefined;
                  const totals = computeQuotationTotals(qt);
                  const isConverted = qt.status === 'Converted' || Boolean(qt.convertedInvoiceId);

                  return (
                    <tr key={qt.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-5 align-top whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {qt.quoteNumber}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {qt.currency}
                          {qt.reference ? ` · ${qt.reference}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {client?.name || 'Unknown Client'}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {machine ? `${machine.make} ${machine.model} (${machine.assetCode})` : 'General Workshop'}
                          {job ? ` · ${job.jobNumber}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        <div>{formatDateShort(qt.issueDate)}</div>
                        <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                          Valid: {formatDateShort(qt.validUntil)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        {permissions.canEditInvoices && !isConverted ? (
                          <select
                            aria-label={`Status for ${qt.quoteNumber}`}
                            value={qt.status}
                            onChange={(e) => quickStatusChange(qt, e.target.value as QuotationStatus)}
                            className={`text-xs font-medium bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 cursor-pointer ${STATUS_TEXT_CLASS[qt.status]}`}
                          >
                            <option value="Draft">Draft</option>
                            <option value="Sent">Sent</option>
                            <option value="Approved">Approved</option>
                            <option value="Declined">Declined</option>
                            <option value="Expired">Expired</option>
                          </select>
                        ) : (
                          <span className={`text-xs font-medium ${STATUS_TEXT_CLASS[qt.status]}`}>
                            {qt.status}
                          </span>
                        )}
                        {qt.approvedBy && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            By {qt.approvedBy}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatMoney(totals.totalUsd, qt.currency, qt.zigRate)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {qt.lineItems.length} item{qt.lineItems.length === 1 ? '' : 's'} · VAT {qt.vatPercent}%
                        </div>
                      </td>
                      <td className="py-3.5 px-5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewId(qt.id)}
                            title="View / Print Quotation"
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {permissions.canEditInvoices && (
                            <button
                              type="button"
                              onClick={() => setEditing({ ...qt, lineItems: qt.lineItems.map((l) => ({ ...l })) })}
                              title="Edit Quotation"
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {permissions.canEditInvoices && !isConverted && (
                            <button
                              type="button"
                              onClick={() => handleConvert(qt)}
                              title="Convert to Tax Invoice"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[#B45309] hover:bg-amber-50 dark:hover:bg-amber-950/40 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <ArrowRightCircle className="w-3.5 h-3.5" />
                              Invoice
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => exportQuotationToXlsx(qt, client, machine)}
                            title="Export Excel (.xlsx)"
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          {permissions.canDeleteRecords && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(qt.id)}
                              title="Delete Quotation"
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quotation Editor Modal */}
      {editing && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-4xl my-6 bg-white dark:bg-[#121820] rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {quotations.some((q) => q.id === editing.id) ? `Edit ${editing.quoteNumber}` : 'New Quotation'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Single-currency quotation · Link a job card to pre-fill scope and line items
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close editor"
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Branch
                  </label>
                  <select
                    value={editing.tenantId}
                    onChange={(e) => setEditing({ ...editing, tenantId: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {state.tenants.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={editing.status}
                    disabled={editing.status === 'Converted'}
                    onChange={(e) => setEditing({ ...editing, status: e.target.value as QuotationStatus })}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  >
                    <option value="Draft">Draft</option>
                    <option value="Sent">Sent</option>
                    <option value="Approved">Approved</option>
                    <option value="Declined">Declined</option>
                    <option value="Expired">Expired</option>
                    {editing.status === 'Converted' && <option value="Converted">Converted</option>}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    value={editing.issueDate}
                    onChange={(e) => setEditing({ ...editing, issueDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Valid Until
                  </label>
                  <input
                    type="date"
                    value={editing.validUntil}
                    onChange={(e) => setEditing({ ...editing, validUntil: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Client
                  </label>
                  <select
                    value={editing.clientId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const firstMachine = state.machines.find((m) => m.clientId === cid);
                      setEditing({ ...editing, clientId: cid, machineId: firstMachine?.id || '' });
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Select client...</option>
                    {state.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Machine (Optional)
                  </label>
                  <select
                    value={editing.machineId || ''}
                    onChange={(e) => setEditing({ ...editing, machineId: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">General Workshop</option>
                    {state.machines
                      .filter((m) => !editing.clientId || m.clientId === editing.clientId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.make} {m.model} ({m.assetCode})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Linked Job Card (Pre-fill)
                  </label>
                  <select
                    value={editing.jobCardId || ''}
                    onChange={(e) => applyJobCardPrefill(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">No linked job card</option>
                    {tenantJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.jobNumber} · {clientMap.get(j.clientId)?.name || 'Client'} ({j.currency})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Currency (Locked after convert)
                  </label>
                  <select
                    value={editing.currency}
                    disabled={editing.status === 'Converted'}
                    onChange={(e) => setEditing({ ...editing, currency: e.target.value as CurrencyCode })}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="ZiG">ZiG</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Quote #
                  </label>
                  <input
                    value={editing.quoteNumber}
                    onChange={(e) => setEditing({ ...editing, quoteNumber: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Client Reference / RFQ #
                  </label>
                  <input
                    value={editing.reference}
                    onChange={(e) => setEditing({ ...editing, reference: e.target.value })}
                    placeholder="e.g. RFQ-2026-88 or PO reference"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Line items */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Quoted Services &amp; Line Items
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        lineItems: [
                          ...editing.lineItems,
                          createBlankLineItem('line-boring', 'Mobile line boring & bush machining', 'bore', 240, 1),
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309] hover:text-[#92400E] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Line
                  </button>
                </div>

                <div className="space-y-2">
                  {editing.lineItems.map((li) => (
                    <div
                      key={li.id}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40"
                    >
                      <div className="md:col-span-3">
                        <select
                          value={li.serviceId}
                          onChange={(e) => handleServiceSelect(li.id, e.target.value as ServiceCategoryId)}
                          className="w-full px-2 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          {LBF_SERVICES.map((svc) => (
                            <option key={svc.id} value={svc.id}>
                              {svc.shortName}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-4">
                        <input
                          value={li.description}
                          onChange={(e) => updateLineItem(li.id, { description: e.target.value })}
                          placeholder="Service description"
                          className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="md:col-span-1">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={li.quantity}
                          onChange={(e) => updateLineItem(li.id, { quantity: parseFloat(e.target.value) || 0 })}
                          placeholder="Qty"
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="md:col-span-1">
                        <input
                          value={li.unit}
                          onChange={(e) => updateLineItem(li.id, { unit: e.target.value })}
                          placeholder="Unit"
                          className="w-full px-2 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={li.unitPriceUsd}
                          onChange={(e) => updateLineItem(li.id, { unitPriceUsd: parseFloat(e.target.value) || 0 })}
                          placeholder="USD Rate"
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="md:col-span-1 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setEditing({
                              ...editing,
                              lineItems: editing.lineItems.filter((x) => x.id !== li.id),
                            })
                          }
                          aria-label="Remove line"
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="md:col-span-12">
                        <input
                          value={li.engineeringNote || ''}
                          onChange={(e) => updateLineItem(li.id, { engineeringNote: e.target.value })}
                          placeholder="Optional engineering note (e.g. bore diameter, H7 tolerance, Hardox grade, welding pass spec)"
                          className="w-full px-2.5 py-1 text-xs font-mono rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-transparent text-slate-600 dark:text-slate-300"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals & Notes */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="md:col-span-7 space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">VAT (%)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={editing.vatPercent}
                        onChange={(e) => setEditing({ ...editing, vatPercent: parseFloat(e.target.value) || 0 })}
                        className="w-full px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Discount (%)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={editing.discountPercent}
                        onChange={(e) => setEditing({ ...editing, discountPercent: parseFloat(e.target.value) || 0 })}
                        className="w-full px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">ZiG Rate / USD</label>
                      <input
                        type="number"
                        step="0.1"
                        value={editing.zigRate}
                        onChange={(e) => setEditing({ ...editing, zigRate: parseFloat(e.target.value) || 26.8 })}
                        className="w-full px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={editing.notes}
                    onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                    placeholder="Validity terms, lead time, deposit conditions, warranty notes..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="md:col-span-5 text-sm space-y-2 tabular-nums">
                  {(() => {
                    const t = computeQuotationTotals(editing);
                    return (
                      <>
                        <div className="flex justify-between text-slate-600 dark:text-slate-400">
                          <span>Subtotal</span>
                          <span className="font-mono">{formatMoney(t.subtotalUsd, editing.currency, editing.zigRate)}</span>
                        </div>
                        {t.discountUsd > 0 && (
                          <div className="flex justify-between text-slate-600 dark:text-slate-400">
                            <span>Discount ({editing.discountPercent}%)</span>
                            <span className="font-mono">-{formatMoney(t.discountUsd, editing.currency, editing.zigRate)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-slate-600 dark:text-slate-400">
                          <span>VAT ({editing.vatPercent}%)</span>
                          <span className="font-mono">{formatMoney(t.vatUsd, editing.currency, editing.zigRate)}</span>
                        </div>
                        <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-base font-bold text-slate-900 dark:text-slate-100">
                          <span>Estimated Total</span>
                          <span className="font-mono">{formatMoney(t.totalUsd, editing.currency, editing.zigRate)}</span>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {permissions.canApproveQuotes && editing.status !== 'Approved' && editing.status !== 'Converted' && (
                  <button
                    type="button"
                    onClick={() => handleApprove(editing)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-medium cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve Quote
                  </button>
                )}
                {permissions.canEditInvoices &&
                  quotations.some((q) => q.id === editing.id) &&
                  editing.status !== 'Converted' && (
                    <button
                      type="button"
                      onClick={() => handleConvert(editing)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
                    >
                      <ArrowRightCircle className="w-3.5 h-3.5" />
                      Convert to Tax Invoice
                    </button>
                  )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-medium cursor-pointer"
                >
                  Save Quotation
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Printable A4 Quotation Modal */}
      {previewQuote && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="print-sheet w-full max-w-3xl my-6 bg-white text-slate-900 rounded-xl border border-slate-200 overflow-hidden print:my-0 print:border-0">
            <div className="no-print px-6 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-600">
                Print Preview · A4 Quotation
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {permissions.canEditInvoices && previewQuote.status !== 'Converted' && (
                  <button
                    type="button"
                    onClick={() => handleConvert(previewQuote)}
                    className="px-3 py-1.5 rounded-md bg-[#B45309] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowRightCircle className="w-3.5 h-3.5" /> Convert to Invoice
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const c = clientMap.get(previewQuote.clientId);
                    const m = previewQuote.machineId ? machineMap.get(previewQuote.machineId) : undefined;
                    exportQuotationToXlsx(previewQuote, c, m);
                  }}
                  className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Excel .xlsx
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewId(null)}
                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-8 md:p-10 space-y-6">
              {(() => {
                const client = clientMap.get(previewQuote.clientId);
                const machine = previewQuote.machineId ? machineMap.get(previewQuote.machineId) : undefined;
                const job = previewQuote.jobCardId ? jobMap.get(previewQuote.jobCardId) : undefined;
                const totals = computeQuotationTotals(previewQuote);
                return (
                  <>
                    <div className="flex items-start justify-between gap-6 border-b border-slate-200 pb-6">
                      <div className="flex items-start gap-3">
                        <img
                          src="/assets/aistudio/images_6deecd71.jpeg"
                          alt="LBF Solutions logo"
                          className="h-14 w-14 object-contain bg-white shrink-0"
                        />
                        <div>
                          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                            {LBF_CONTACT.company}
                          </h1>
                          <p className="text-xs text-slate-600 mt-1">{LBF_CONTACT.tagline}</p>
                          <p className="text-xs text-slate-500 mt-2">{previewTenant.address}</p>
                          <p className="text-xs text-slate-500">
                            Tel: {previewTenant.phone} · Email: {previewTenant.email}
                          </p>
                          <p className="text-xs text-slate-500 font-mono mt-1">
                            TIN: {previewTenant.tinNumber} · VAT: {previewTenant.vatNumber}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-display text-xl font-bold text-slate-900">QUOTATION</p>
                        <p className="font-mono text-sm font-semibold text-[#B45309] mt-1">
                          {previewQuote.quoteNumber}
                        </p>
                        <p className="text-xs text-slate-600 mt-2 tabular-nums">
                          Issued: {formatDateShort(previewQuote.issueDate)}
                        </p>
                        <p className="text-xs text-slate-600 tabular-nums">
                          Valid Until: {formatDateShort(previewQuote.validUntil)}
                        </p>
                        <p className="text-xs font-medium text-slate-800 mt-1">
                          Status: {previewQuote.status}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-6 text-xs">
                      <div>
                        <p className="font-semibold text-slate-500 mb-1">Prepared For</p>
                        <p className="text-sm font-semibold text-slate-900">{client?.name || '—'}</p>
                        <p className="text-slate-600">{client?.siteLocation || ''}</p>
                        <p className="text-slate-600">
                          Attn: {client?.contactPerson || '—'} · {client?.phone || ''}
                        </p>
                        <p className="text-slate-500 font-mono mt-1">
                          TIN: {client?.tinNumber || '—'} · VAT: {client?.vatNumber || '—'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-slate-500 mb-1">Equipment &amp; Reference</p>
                        <p className="text-sm font-semibold text-slate-900">
                          {machine ? `${machine.make} ${machine.model} (${machine.assetCode})` : 'General Workshop'}
                        </p>
                        {machine && <p className="text-slate-600 font-mono">S/N: {machine.serialNumber}</p>}
                        <p className="text-slate-600 mt-1">
                          Ref: {previewQuote.reference || '—'}
                          {job ? ` · Job: ${job.jobNumber}` : ''}
                        </p>
                        <p className="text-slate-600">
                          Currency: {previewQuote.currency}
                          {previewQuote.currency === 'ZiG' ? ` (1 USD = ${previewQuote.zigRate} ZiG)` : ''}
                        </p>
                      </div>
                    </div>

                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-y border-slate-900 text-slate-900 font-semibold">
                          <th className="py-2.5 pr-3">Description</th>
                          <th className="py-2.5 px-2 text-right">Qty</th>
                          <th className="py-2.5 px-2">Unit</th>
                          <th className="py-2.5 px-2 text-right">Unit Price</th>
                          <th className="py-2.5 pl-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {previewQuote.lineItems.map((li) => (
                          <tr key={li.id}>
                            <td className="py-3 pr-3">
                              <div className="font-medium text-slate-900">{li.description}</div>
                              {li.engineeringNote && (
                                <div className="text-[11px] font-mono text-slate-500 mt-0.5">{li.engineeringNote}</div>
                              )}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums">{li.quantity}</td>
                            <td className="py-3 px-2 text-slate-600">{li.unit}</td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums">
                              {formatMoney(li.unitPriceUsd, previewQuote.currency, previewQuote.zigRate)}
                            </td>
                            <td className="py-3 pl-2 text-right font-mono tabular-nums font-medium">
                              {formatMoney(li.quantity * li.unitPriceUsd, previewQuote.currency, previewQuote.zigRate)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <div className="flex justify-end pt-2">
                      <div className="w-64 space-y-1.5 text-xs tabular-nums">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Subtotal</span>
                          <span className="font-mono">
                            {formatMoney(totals.subtotalUsd, previewQuote.currency, previewQuote.zigRate)}
                          </span>
                        </div>
                        {totals.discountUsd > 0 && (
                          <div className="flex justify-between">
                            <span className="text-slate-600">Discount ({previewQuote.discountPercent}%)</span>
                            <span className="font-mono">
                              -{formatMoney(totals.discountUsd, previewQuote.currency, previewQuote.zigRate)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span className="text-slate-600">VAT ({previewQuote.vatPercent}%)</span>
                          <span className="font-mono">
                            {formatMoney(totals.vatUsd, previewQuote.currency, previewQuote.zigRate)}
                          </span>
                        </div>
                        <div className="flex justify-between pt-2 border-t border-slate-900 text-sm font-bold text-slate-900">
                          <span>Estimated Total</span>
                          <span className="font-mono">
                            {formatMoney(totals.totalUsd, previewQuote.currency, previewQuote.zigRate)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {previewQuote.notes && (
                      <div className="pt-4 border-t border-slate-200 text-xs text-slate-600 leading-relaxed">
                        <p className="font-semibold text-slate-800 mb-1">Terms &amp; Notes</p>
                        <p>{previewQuote.notes}</p>
                        <p className="mt-1 text-slate-500">
                          Valid until {formatDateShort(previewQuote.validUntil)}. Final tax invoice is issued in {previewQuote.currency} upon approval.
                        </p>
                      </div>
                    )}

                    {/* Client Acceptance Signature Block */}
                    <div className="grid grid-cols-2 gap-8 pt-8 mt-6 border-t border-slate-200 text-xs text-slate-600">
                      <div>
                        <p className="font-semibold text-slate-800">Prepared By ({previewTenant.name})</p>
                        <div className="mt-8 border-b border-slate-400" />
                        <p className="mt-1 text-[11px] text-slate-500">
                          Name &amp; Signature · Date: {formatDateShort(previewQuote.issueDate)}
                        </p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-800">Client Acceptance</p>
                        <div className="mt-8 border-b border-slate-400" />
                        <p className="mt-1 text-[11px] text-slate-500">
                          Authorized Signatory · PO # · Date
                        </p>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#121820] rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Delete quotation?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              This removes the quotation record permanently from the workspace and queues a delete sync operation.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteQuotation(confirmDeleteId);
                  setConfirmDeleteId(null);
                  showToast('Quotation removed', 'info');
                }}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
