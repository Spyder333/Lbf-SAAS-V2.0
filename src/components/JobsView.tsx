import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  FileText,
  LayoutGrid,
  List,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  createBlankLineItem,
  createId,
  formatDateShort,
  formatMoney,
  nextJobNumber,
} from '../lib/format';
import { useLBF } from '../lib/store';
import {
  CurrencyCode,
  InvoiceLineItem,
  JobCard,
  JobCardStatus,
  LBF_CONTACT,
  LBF_SERVICES,
  ServiceCategoryId,
} from '../types/lbf';

interface JobsViewProps {
  onOpenInvoices: () => void;
}

const JOB_STATUSES: JobCardStatus[] = [
  'Intake',
  'Quoted',
  'Approved',
  'In Progress',
  'Completed',
  'Invoiced',
];

const ASSIGNED_UNITS = [
  'Bay 1 — Line Boring',
  'Bay 2 — Hardox & Bucket',
  'Bay 3 — Welding & Fabrication',
  'Mobile Rig 1 (Harare)',
  'Mobile Rig 2 (Field Dispatch)',
];

const PRIORITIES: JobCard['priority'][] = ['Standard', 'Urgent', 'Shutdown'];

function statusTextTone(status: JobCardStatus): string {
  if (status === 'Invoiced' || status === 'Completed') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'In Progress') return 'text-amber-700 dark:text-amber-400';
  if (status === 'Approved') return 'text-sky-700 dark:text-sky-400';
  if (status === 'Quoted') return 'text-indigo-700 dark:text-indigo-400';
  return 'text-slate-600 dark:text-slate-400';
}

function priorityTextTone(priority: JobCard['priority']): string {
  if (priority === 'Shutdown') return 'text-red-700 dark:text-red-400';
  if (priority === 'Urgent') return 'text-amber-700 dark:text-amber-400';
  return 'text-slate-500 dark:text-slate-400';
}

function quoteSubtotalUsd(items: InvoiceLineItem[]): number {
  return items.reduce((s, li) => s + (Number(li.quantity) || 0) * (Number(li.unitPriceUsd) || 0), 0);
}

export const JobsView: React.FC<JobsViewProps> = ({ onOpenInvoices }) => {
  const {
    state,
    activeTenantId,
    activeTenant,
    currentUser,
    permissions,
    upsertJobCard,
    deleteJobCard,
    convertJobToInvoice,
    showToast,
  } = useLBF();

  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');
  const [statusFilter, setStatusFilter] = useState<'All' | JobCardStatus>('All');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<JobCard | null>(null);
  const [previewJob, setPreviewJob] = useState<JobCard | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [approvalRefDraft, setApprovalRefDraft] = useState('');

  const isTech = currentUser?.role === 'technician';
  const allJobs = useMemo(() => state.jobCards || [], [state.jobCards]);
  const clientMap = useMemo(() => new Map(state.clients.map((c) => [c.id, c])), [state.clients]);
  const machineMap = useMemo(() => new Map(state.machines.map((m) => [m.id, m])), [state.machines]);
  const tenantMap = useMemo(() => new Map(state.tenants.map((t) => [t.id, t])), [state.tenants]);

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allJobs
      .filter((jb) => (isTech ? true : jb.tenantId === activeTenantId))
      .filter((jb) => statusFilter === 'All' || jb.status === statusFilter)
      .filter((jb) => {
        if (!q) return true;
        const c = clientMap.get(jb.clientId)?.name || '';
        const m = jb.machineId ? machineMap.get(jb.machineId) : undefined;
        const mText = m ? `${m.make} ${m.model} ${m.assetCode}` : '';
        return (
          jb.jobNumber.toLowerCase().includes(q) ||
          c.toLowerCase().includes(q) ||
          mText.toLowerCase().includes(q) ||
          jb.assignedUnit.toLowerCase().includes(q) ||
          jb.assignedTechnician.toLowerCase().includes(q) ||
          jb.scopeSummary.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [allJobs, activeTenantId, clientMap, isTech, machineMap, search, statusFilter]);

  const tenantClients = useMemo(
    () => state.clients.filter((c) => c.tenantId === activeTenantId),
    [state.clients, activeTenantId]
  );

  const openNewJob = () => {
    const defaultClient = tenantClients[0] || state.clients[0];
    const defaultMachine = state.machines.find((m) => m.clientId === defaultClient?.id);
    setEditing({
      id: createId('job'),
      tenantId: activeTenantId,
      jobNumber: nextJobNumber(allJobs),
      clientId: defaultClient?.id || '',
      machineId: defaultMachine?.id,
      status: 'Intake',
      priority: 'Standard',
      assignedUnit: activeTenantId === 'tenant-mobile' ? 'Mobile Rig 1 (Harare)' : 'Bay 1 — Line Boring',
      assignedTechnician: currentUser?.name || '',
      scheduledDate: new Date().toISOString().slice(0, 10),
      currency: 'USD',
      zigRate: activeTenant.zigRate || 26.8,
      scopeSummary: '',
      boreNotes: '',
      quoteItems: [],
      updatedAt: new Date().toISOString(),
    });
    setApprovalRefDraft('');
  };

  const openEditJob = (job: JobCard) => {
    setEditing({
      ...job,
      quoteItems: job.quoteItems.map((li) => ({ ...li })),
    });
    setApprovalRefDraft(job.approvalReference || '');
  };

  const handleSaveJob = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editing.clientId) {
      showToast('Select a client for this job card.', 'error');
      return;
    }
    const next: JobCard = {
      ...editing,
      approvalReference: approvalRefDraft.trim() || editing.approvalReference,
      updatedAt: new Date().toISOString(),
    };
    upsertJobCard(next);
    setEditing(null);
    showToast(`Saved job card ${next.jobNumber}`, 'success');
  };

  const handleStatusChange = (job: JobCard, status: JobCardStatus) => {
    upsertJobCard({ ...job, status });
    if (previewJob?.id === job.id) setPreviewJob({ ...job, status });
    showToast(`${job.jobNumber} moved to ${status}`, 'success');
  };

  const handleApproveQuote = () => {
    if (!editing) return;
    if (!permissions.canApproveQuotes) return;
    const ref = approvalRefDraft.trim() || `APP-${editing.jobNumber}`;
    const approved: JobCard = {
      ...editing,
      status: 'Approved',
      approvalReference: ref,
      approvedBy: currentUser?.name || 'Manager',
      approvedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    upsertJobCard(approved);
    setEditing(approved);
    setApprovalRefDraft(ref);
    showToast(`Quote approved on ${approved.jobNumber}`, 'success');
  };

  const handleConvert = (job: JobCard) => {
    if (!permissions.canEditInvoices) return;
    if (job.quoteItems.length === 0) {
      showToast('Add at least one quote line item before converting to a tax invoice.', 'error');
      return;
    }
    convertJobToInvoice(job);
    setEditing(null);
    setPreviewJob(null);
    onOpenInvoices();
  };

  const addQuoteLine = () => {
    if (!editing) return;
    setEditing({
      ...editing,
      quoteItems: [
        ...editing.quoteItems,
        createBlankLineItem('line-boring', 'Mobile line boring & bush machining', 'bore', 240, 1),
      ],
    });
  };

  const updateQuoteLine = (id: string, patch: Partial<InvoiceLineItem>) => {
    if (!editing) return;
    setEditing({
      ...editing,
      quoteItems: editing.quoteItems.map((li) => (li.id === id ? { ...li, ...patch } : li)),
    });
  };

  const handleQuoteService = (id: string, serviceId: ServiceCategoryId) => {
    const svc = LBF_SERVICES.find((s) => s.id === serviceId);
    if (!svc) return;
    updateQuoteLine(id, {
      serviceId,
      unit: svc.unit,
      unitPriceUsd: svc.defaultRateUsd,
      description: svc.name,
    });
  };

  const vatRate = state.systemConfig?.defaultVatPercent ?? 15;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg self-start">
          {(['All', ...JOB_STATUSES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === st
                  ? 'bg-white dark:bg-[#121820] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search job #, client, rig..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="inline-flex p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('board')}
              aria-label="Board view"
              className={`p-1.5 rounded-md cursor-pointer ${
                viewMode === 'board'
                  ? 'bg-white dark:bg-[#121820] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={`p-1.5 rounded-md cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-[#121820] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          {permissions.canManageJobs && (
            <button
              type="button"
              onClick={openNewJob}
              className="px-4 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Job Card
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {filteredJobs.length === 0 ? (
        <div className="no-print bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <ClipboardList className="w-8 h-8 mx-auto text-slate-400 mb-2" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No job cards found</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Track intake, quotes, bay/rig dispatch, bore notes, and invoice conversion here.
          </p>
          {permissions.canManageJobs && (
            <button
              type="button"
              onClick={openNewJob}
              className="mt-4 px-4 py-2 rounded-lg bg-[#B45309] text-white text-xs font-medium cursor-pointer"
            >
              Create Job Card
            </button>
          )}
        </div>
      ) : viewMode === 'board' ? (
        /* Dispatch Board */
        <div className="no-print grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {JOB_STATUSES.filter((st) => statusFilter === 'All' || statusFilter === st).map((stage) => {
            const items = filteredJobs.filter((j) => j.status === stage);
            return (
              <section
                key={stage}
                className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h2 className={`text-xs font-semibold uppercase tracking-wide ${statusTextTone(stage)}`}>
                    {stage}
                  </h2>
                  <span className="font-mono text-xs tabular-nums text-slate-500">{items.length}</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {items.length === 0 ? (
                    <p className="px-4 py-6 text-xs text-slate-400 text-center">No jobs in {stage}</p>
                  ) : (
                    items.map((job) => {
                      const client = clientMap.get(job.clientId);
                      const machine = job.machineId ? machineMap.get(job.machineId) : undefined;
                      const quoteTotal = quoteSubtotalUsd(job.quoteItems) * (1 + vatRate / 100);
                      return (
                        <article key={job.id} className="p-4 space-y-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => openEditJob(job)}
                                className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-[#B45309] cursor-pointer"
                              >
                                {job.jobNumber}
                              </button>
                              <p className="text-xs text-slate-500 truncate">
                                <span className={priorityTextTone(job.priority)}>{job.priority}</span>
                                {' · '}
                                {formatDateShort(job.scheduledDate)}
                              </p>
                            </div>
                            {permissions.canViewFinancials && job.quoteItems.length > 0 && (
                              <div className="text-right shrink-0">
                                <p className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                  {formatMoney(quoteTotal, job.currency, job.zigRate)}
                                </p>
                                <p className="text-[11px] text-slate-400">{job.currency} est.</p>
                              </div>
                            )}
                          </div>

                          <div>
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {client?.name || 'Unknown Client'}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {machine ? `${machine.make} ${machine.model} (${machine.assetCode})` : 'General Workshop'}
                            </p>
                          </div>

                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {job.scopeSummary || 'No scope summary recorded yet.'}
                          </p>

                          <div className="text-[11px] text-slate-500">
                            {job.assignedUnit} · {job.assignedTechnician || 'Unassigned'}
                          </div>

                          <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800/70">
                            <button
                              type="button"
                              onClick={() => openEditJob(job)}
                              className="text-xs font-medium text-[#B45309] hover:text-[#92400E] cursor-pointer"
                            >
                              {isTech ? 'Update Bore Notes' : 'Open / Quote'}
                            </button>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPreviewJob(job)}
                                title="Print job card"
                                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              {permissions.canEditInvoices && !job.linkedInvoiceId && job.quoteItems.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleConvert(job)}
                                  className="text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-[#B45309] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5" /> Invoice
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <div className="no-print bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Job #</th>
                  <th className="py-3 px-4">Client / Machine</th>
                  <th className="py-3 px-4">Bay / Rig & Tech</th>
                  <th className="py-3 px-4">Stage</th>
                  {permissions.canViewFinancials && <th className="py-3 px-4 text-right">Quote Est.</th>}
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {filteredJobs.map((job) => {
                  const client = clientMap.get(job.clientId);
                  const machine = job.machineId ? machineMap.get(job.machineId) : undefined;
                  const quoteTotal = quoteSubtotalUsd(job.quoteItems) * (1 + vatRate / 100);
                  return (
                    <tr key={job.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {job.jobNumber}
                        </div>
                        <div className="text-xs text-slate-500">
                          <span className={priorityTextTone(job.priority)}>{job.priority}</span> · {formatDateShort(job.scheduledDate)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[220px]">
                          {client?.name || 'Unknown'}
                        </div>
                        <div className="text-xs text-slate-500 truncate max-w-[220px]">
                          {machine ? `${machine.make} ${machine.model} (${machine.assetCode})` : 'General Workshop'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <div>{job.assignedUnit}</div>
                        <div className="text-slate-400">{job.assignedTechnician || 'Unassigned'}</div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <select
                          value={job.status}
                          aria-label={`Stage for ${job.jobNumber}`}
                          onChange={(e) => handleStatusChange(job, e.target.value as JobCardStatus)}
                          className={`text-xs font-medium bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 cursor-pointer ${statusTextTone(job.status)}`}
                        >
                          {JOB_STATUSES.map((s) => (
                            <option key={s} value={s} className="text-slate-900 bg-white">
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      {permissions.canViewFinancials && (
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {job.quoteItems.length > 0 ? (
                            <>
                              <div className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                {formatMoney(quoteTotal, job.currency, job.zigRate)}
                              </div>
                              <div className="text-[11px] text-slate-400">{job.currency} incl. VAT</div>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      )}
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditJob(job)}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {isTech ? 'Update' : 'Open'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewJob(job)}
                            title="Print sheet"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {permissions.canDeleteRecords && (
                            confirmDeleteId === job.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  deleteJobCard(job.id);
                                  setConfirmDeleteId(null);
                                  showToast(`Deleted ${job.jobNumber}`, 'info');
                                }}
                                className="px-2 py-1 text-xs font-medium rounded-md bg-red-600 text-white cursor-pointer"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(job.id)}
                                title="Delete job card"
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Job Card Editor Modal */}
      {editing && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveJob}
            className="w-full max-w-4xl my-6 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Job Card {editing.jobNumber}
                </h2>
                <p className="text-xs text-slate-500">
                  {tenantMap.get(editing.tenantId)?.name || 'Harare Workshop'}
                  {editing.approvedAt ? ` · Approved by ${editing.approvedBy}` : ''}
                  {editing.linkedInvoiceId ? ' · Converted to Tax Invoice' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Branch</label>
                  <select
                    value={editing.tenantId}
                    disabled={isTech}
                    onChange={(e) => setEditing({ ...editing, tenantId: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                  >
                    {state.tenants.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Stage</label>
                  <select
                    value={editing.status}
                    onChange={(e) => setEditing({ ...editing, status: e.target.value as JobCardStatus })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {JOB_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Priority</label>
                  <select
                    value={editing.priority}
                    disabled={isTech}
                    onChange={(e) => setEditing({ ...editing, priority: e.target.value as JobCard['priority'] })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Scheduled Date</label>
                  <input
                    type="date"
                    disabled={isTech}
                    value={editing.scheduledDate}
                    onChange={(e) => setEditing({ ...editing, scheduledDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Client</label>
                  <select
                    required
                    disabled={isTech}
                    value={editing.clientId}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        clientId: e.target.value,
                        machineId: state.machines.find((m) => m.clientId === e.target.value)?.id,
                      })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                  >
                    <option value="">Select client…</option>
                    {state.clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Machine</label>
                  <select
                    disabled={isTech}
                    value={editing.machineId || ''}
                    onChange={(e) => setEditing({ ...editing, machineId: e.target.value || undefined })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                  >
                    <option value="">General Workshop / No Asset</option>
                    {state.machines
                      .filter((m) => !editing.clientId || m.clientId === editing.clientId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>{m.make} {m.model} ({m.assetCode})</option>
                      ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Assigned Bay / Mobile Rig</label>
                  <select
                    disabled={isTech}
                    value={editing.assignedUnit}
                    onChange={(e) => setEditing({ ...editing, assignedUnit: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                  >
                    {ASSIGNED_UNITS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Assigned Technician</label>
                  <input
                    disabled={isTech}
                    value={editing.assignedTechnician}
                    onChange={(e) => setEditing({ ...editing, assignedTechnician: e.target.value })}
                    placeholder="e.g. Kudzai Banda"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Scope Summary</label>
                  <textarea
                    rows={3}
                    value={editing.scopeSummary}
                    onChange={(e) => setEditing({ ...editing, scopeSummary: e.target.value })}
                    placeholder="Describe line boring, welding, Hardox plate replacement, or gearbox work..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Pin Bore / Field Inspection Notes</label>
                  <textarea
                    rows={3}
                    value={editing.boreNotes}
                    onChange={(e) => setEditing({ ...editing, boreNotes: e.target.value })}
                    placeholder="Nominal vs measured diameters, ovality, bush tolerances, weld passes..."
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              {/* Pre-filled Quote Section — Hidden from Field Technicians */}
              {permissions.canViewFinancials && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Pre-Filled Quote (Single Currency)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Approve before converting to a separate USD or ZiG tax invoice.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={editing.currency}
                        disabled={Boolean(editing.linkedInvoiceId)}
                        onChange={(e) => setEditing({ ...editing, currency: e.target.value as CurrencyCode })}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="USD">USD ($)</option>
                        <option value="ZiG">ZiG</option>
                      </select>
                      <button
                        type="button"
                        onClick={addQuoteLine}
                        className="text-xs font-medium text-[#B45309] hover:text-[#92400E] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Quote Line
                      </button>
                    </div>
                  </div>

                  {editing.quoteItems.length === 0 ? (
                    <p className="text-xs text-slate-400 p-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center">
                      No quote items yet. Add service lines to prepare a customer quote.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {editing.quoteItems.map((li) => (
                        <div
                          key={li.id}
                          className="grid grid-cols-1 md:grid-cols-12 gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800"
                        >
                          <div className="md:col-span-3">
                            <select
                              value={li.serviceId}
                              onChange={(e) => handleQuoteService(li.id, e.target.value as ServiceCategoryId)}
                              className="w-full px-2 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            >
                              {LBF_SERVICES.map((svc) => (
                                <option key={svc.id} value={svc.id}>{svc.shortName}</option>
                              ))}
                            </select>
                          </div>
                          <div className="md:col-span-4">
                            <input
                              value={li.description}
                              onChange={(e) => updateQuoteLine(li.id, { description: e.target.value })}
                              placeholder="Quote line description"
                              className="w-full px-2 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div className="md:col-span-1">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={li.quantity}
                              onChange={(e) => updateQuoteLine(li.id, { quantity: parseFloat(e.target.value) || 0 })}
                              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div className="md:col-span-1">
                            <input
                              value={li.unit}
                              onChange={(e) => updateQuoteLine(li.id, { unit: e.target.value })}
                              className="w-full px-2 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={li.unitPriceUsd}
                              onChange={(e) => updateQuoteLine(li.id, { unitPriceUsd: parseFloat(e.target.value) || 0 })}
                              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div className="md:col-span-1 flex items-center justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setEditing({
                                  ...editing,
                                  quoteItems: editing.quoteItems.filter((x) => x.id !== li.id),
                                })
                              }
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Approval & Totals Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
                    <div className="flex flex-wrap items-end gap-2">
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Client PO / Approval Ref</label>
                        <input
                          value={approvalRefDraft}
                          onChange={(e) => setApprovalRefDraft(e.target.value)}
                          placeholder="e.g. PO-MM-4910"
                          className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      {permissions.canApproveQuotes && !editing.linkedInvoiceId && (
                        <button
                          type="button"
                          onClick={handleApproveQuote}
                          className="px-3 py-1.5 rounded-lg border border-sky-300 dark:border-sky-700 text-sky-800 dark:text-sky-300 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-sky-50 dark:hover:bg-sky-950/30 cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve Quote
                        </button>
                      )}
                    </div>

                    <div className="text-right tabular-nums">
                      <p className="text-xs text-slate-500">
                        Quote Est. (incl. {vatRate}% VAT)
                      </p>
                      <p className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
                        {formatMoney(quoteSubtotalUsd(editing.quoteItems) * (1 + vatRate / 100), editing.currency, editing.zigRate)}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewJob(editing)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Sheet
                </button>
                {permissions.canEditInvoices && !editing.linkedInvoiceId && editing.quoteItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleConvert(editing)}
                    className="px-3 py-2 rounded-lg border border-amber-400 dark:border-amber-700 text-[#B45309] dark:text-amber-400 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" /> Convert to Tax Invoice ({editing.currency})
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-medium cursor-pointer"
                >
                  Save Job Card
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Printable A4 Job Card / Quote Sheet */}
      {previewJob && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="print-sheet w-full max-w-3xl my-6 bg-white text-slate-900 rounded-xl border border-slate-200 overflow-hidden print:my-0 print:border-0">
            <div className="no-print px-6 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-600">
                Print Preview · {permissions.canViewFinancials ? 'Job Card & Pre-Invoice Quote' : 'Workshop Job Card'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewJob(null)}
                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-8 md:p-10 space-y-6">
              {(() => {
                const client = clientMap.get(previewJob.clientId);
                const machine = previewJob.machineId ? machineMap.get(previewJob.machineId) : undefined;
                const branch = tenantMap.get(previewJob.tenantId) || activeTenant;
                const subtotal = quoteSubtotalUsd(previewJob.quoteItems);
                const vat = subtotal * (vatRate / 100);
                const total = subtotal + vat;
                return (
                  <>
                    <div className="flex items-start justify-between gap-6 border-b border-slate-200 pb-5">
                      <div className="flex items-start gap-3">
                        <img
                          src="/assets/aistudio/images_6deecd71.jpeg"
                          alt="LBF Solutions logo"
                          className="h-12 w-12 object-contain bg-white shrink-0"
                        />
                        <div>
                          <h1 className="font-display text-2xl font-bold text-slate-900">{LBF_CONTACT.company}</h1>
                          <p className="text-xs text-slate-600 mt-1">{branch.name} · {branch.address}</p>
                          <p className="text-xs text-slate-500">Tel: {branch.phone} · Email: {branch.email}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-display text-lg font-bold text-slate-900">
                          {permissions.canViewFinancials ? 'JOB CARD & QUOTE' : 'WORKSHOP JOB CARD'}
                        </p>
                        <p className="font-mono text-sm font-semibold text-[#B45309] mt-1">{previewJob.jobNumber}</p>
                        <p className="text-xs text-slate-600 mt-1">
                          Stage: {previewJob.status} · Priority: {previewJob.priority}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-6 text-xs">
                      <div>
                        <p className="font-semibold text-slate-500 mb-1">Client & Site</p>
                        <p className="text-sm font-semibold text-slate-900">{client?.name || '—'}</p>
                        <p className="text-slate-600">{client?.siteLocation || ''}</p>
                        <p className="text-slate-600">{client?.contactPerson || ''} · {client?.phone || ''}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-slate-500 mb-1">Equipment & Dispatch</p>
                        <p className="text-sm font-semibold text-slate-900">
                          {machine ? `${machine.make} ${machine.model} (${machine.assetCode})` : 'General Workshop'}
                        </p>
                        <p className="text-slate-600">{previewJob.assignedUnit}</p>
                        <p className="text-slate-600">Tech: {previewJob.assignedTechnician || '—'} · {formatDateShort(previewJob.scheduledDate)}</p>
                      </div>
                    </div>

                    <div className="space-y-3 text-xs border-t border-slate-200 pt-4">
                      <div>
                        <p className="font-semibold text-slate-500 mb-1">Scope of Work</p>
                        <p className="text-slate-800 whitespace-pre-line">{previewJob.scopeSummary || '—'}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-500 mb-1">Pin Bore & Workshop Notes</p>
                        <p className="font-mono text-slate-800 whitespace-pre-line">{previewJob.boreNotes || '—'}</p>
                      </div>
                    </div>

                    {permissions.canViewFinancials && previewJob.quoteItems.length > 0 && (
                      <>
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-y border-slate-900 font-semibold">
                              <th className="py-2 pr-3">Quoted Work Item</th>
                              <th className="py-2 px-2 text-right">Qty</th>
                              <th className="py-2 px-2">Unit</th>
                              <th className="py-2 px-2 text-right">Rate</th>
                              <th className="py-2 pl-2 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {previewJob.quoteItems.map((li) => (
                              <tr key={li.id}>
                                <td className="py-2.5 pr-3 font-medium">{li.description}</td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums">{li.quantity}</td>
                                <td className="py-2.5 px-2">{li.unit}</td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                                  {formatMoney(li.unitPriceUsd, previewJob.currency, previewJob.zigRate)}
                                </td>
                                <td className="py-2.5 pl-2 text-right font-mono tabular-nums font-medium">
                                  {formatMoney(li.quantity * li.unitPriceUsd, previewJob.currency, previewJob.zigRate)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        <div className="flex justify-end">
                          <div className="w-64 space-y-1 text-xs tabular-nums">
                            <div className="flex justify-between">
                              <span className="text-slate-600">Subtotal ({previewJob.currency})</span>
                              <span className="font-mono">{formatMoney(subtotal, previewJob.currency, previewJob.zigRate)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-600">VAT ({vatRate}%)</span>
                              <span className="font-mono">{formatMoney(vat, previewJob.currency, previewJob.zigRate)}</span>
                            </div>
                            <div className="flex justify-between pt-2 border-t border-slate-900 font-bold text-sm">
                              <span>Estimated Total</span>
                              <span className="font-mono">{formatMoney(total, previewJob.currency, previewJob.zigRate)}</span>
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    <div className="pt-8 border-t border-slate-200 grid grid-cols-2 gap-8 text-[11px] text-slate-600">
                      <div>
                        <p className="font-medium text-slate-800">Workshop Technician Sign-Off</p>
                        <div className="w-48 border-b border-slate-400 mt-8" />
                      </div>
                      <div className="text-right">
                        <p className="font-medium text-slate-800">
                          Customer Approval {previewJob.approvalReference ? `(Ref: ${previewJob.approvalReference})` : ''}
                        </p>
                        <div className="w-48 border-b border-slate-400 mt-8 ml-auto" />
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
