import React, { useEffect, useMemo, useState } from 'react';
import { Banknote, Download, FileText, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { exportInvoiceToXlsx } from '../lib/excel';
import {
  computeInvoicePaymentsSummary,
  computeInvoiceTotals,
  createBlankLineItem,
  createId,
  formatCurrencyAmount,
  formatDateShort,
  formatMoney,
  nextInvoiceNumber,
} from '../lib/format';
import { useLBF } from '../lib/store';
import {
  CurrencyCode,
  Invoice,
  InvoiceLineItem,
  InvoicePayment,
  InvoiceStatus,
  LBF_CONTACT,
  LBF_SERVICES,
  PaymentMethod,
  ServiceCategoryId,
} from '../types/lbf';

interface InvoicesViewProps {
  openNewSignal: number;
}

const STATUS_FILTERS: Array<'All' | InvoiceStatus> = ['All', 'Draft', 'Issued', 'Partial', 'Paid', 'Overdue', 'Void'];
const PAYMENT_METHODS: PaymentMethod[] = ['CBZ Nostro', 'Cash', 'RTGS', 'EcoCash', 'InnBucks', 'Bank Transfer'];

export const InvoicesView: React.FC<InvoicesViewProps> = ({ openNewSignal }) => {
  const {
    state,
    activeTenantId,
    activeTenant,
    permissions,
    upsertInvoice,
    deleteInvoice,
    recordInvoicePayment,
    deleteInvoicePayment,
    pendingInvoiceItems,
    consumePendingInvoiceItems,
    showToast,
  } = useLBF();

  const [filter, setFilter] = useState<'All' | InvoiceStatus>('All');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [previewInvId, setPreviewInvId] = useState<string | null>(null);
  const [paymentModalInv, setPaymentModalInv] = useState<Invoice | null>(null);
  const [receiptView, setReceiptView] = useState<{ invoice: Invoice; payment: InvoicePayment } | null>(null);
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CBZ Nostro');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const previewInv = useMemo(
    () => (previewInvId ? state.invoices.find((i) => i.id === previewInvId) || null : null),
    [previewInvId, state.invoices]
  );

  const tenantClients = useMemo(
    () => state.clients.filter((c) => c.tenantId === activeTenantId),
    [state.clients, activeTenantId]
  );
  const tenantMachines = useMemo(
    () => state.machines.filter((m) => m.tenantId === activeTenantId),
    [state.machines, activeTenantId]
  );

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.invoices
      .filter((inv) => inv.tenantId === activeTenantId)
      .filter((inv) => filter === 'All' || inv.status === filter)
      .filter((inv) => {
        if (!q) return true;
        const clientName = state.clients.find((c) => c.id === inv.clientId)?.name || '';
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          clientName.toLowerCase().includes(q) ||
          inv.poNumber.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate));
  }, [state.invoices, state.clients, activeTenantId, filter, search]);

  const startNewInvoice = (prefillItems?: InvoiceLineItem[]) => {
    const today = new Date().toISOString().slice(0, 10);
    const due = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const defaultClient = tenantClients[0] || state.clients[0];
    setEditing({
      id: createId('inv'),
      tenantId: activeTenantId,
      invoiceNumber: nextInvoiceNumber(state.invoices),
      clientId: defaultClient?.id || '',
      machineId: tenantMachines.find((m) => m.clientId === defaultClient?.id)?.id || '',
      issueDate: today,
      dueDate: due,
      currency: 'USD',
      zigRate: activeTenant.zigRate || 26.8,
      vatPercent: 15,
      discountPercent: 0,
      status: 'Draft',
      poNumber: '',
      notes: 'Thank you for your business. 6-month workmanship warranty on precision line-bored pin housings.',
      lineItems:
        prefillItems && prefillItems.length > 0
          ? prefillItems
          : [createBlankLineItem('line-boring', 'Mobile line boring & bush machining', 'bore', 240, 2)],
      updatedAt: new Date().toISOString(),
    });
  };

  useEffect(() => {
    if (pendingInvoiceItems.length > 0) {
      const items = consumePendingInvoiceItems();
      startNewInvoice(items);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingInvoiceItems.length]);

  useEffect(() => {
    if (openNewSignal > 0) {
      startNewInvoice();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewSignal]);

  const clientMap = useMemo(() => new Map(state.clients.map((c) => [c.id, c])), [state.clients]);
  const machineMap = useMemo(() => new Map(state.machines.map((m) => [m.id, m])), [state.machines]);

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
    upsertInvoice(editing);
    setPreviewInvId(editing.id);
    setEditing(null);
    showToast(`Saved invoice ${editing.invoiceNumber}`, 'success');
  };

  const openPaymentModal = (inv: Invoice) => {
    const summary = computeInvoicePaymentsSummary(inv);
    setPaymentModalInv(inv);
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayAmount(summary.balanceInCurrency > 0 ? summary.balanceInCurrency.toFixed(2) : '');
    setPayMethod(inv.currency === 'ZiG' ? 'RTGS' : 'CBZ Nostro');
    setPayRef('');
    setPayNotes('');
  };

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalInv) return;
    const amt = parseFloat(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid payment amount greater than 0.', 'error');
      return;
    }
    const summary = computeInvoicePaymentsSummary(paymentModalInv);
    if (amt > summary.balanceInCurrency + 0.01) {
      showToast(
        `Amount exceeds remaining balance (${formatCurrencyAmount(summary.balanceInCurrency, paymentModalInv.currency)}).`,
        'error'
      );
      return;
    }
    const created = recordInvoicePayment(paymentModalInv.id, {
      date: payDate,
      amount: amt,
      method: payMethod,
      reference: payRef,
      notes: payNotes,
    });
    if (created) {
      const updatedInv: Invoice = {
        ...paymentModalInv,
        payments: [...(paymentModalInv.payments || []), created],
      };
      setPaymentModalInv(null);
      setReceiptView({ invoice: updatedInv, payment: created });
    }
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

  const quickStatusChange = (inv: Invoice, status: InvoiceStatus) => {
    upsertInvoice({ ...inv, status });
    showToast(`${inv.invoiceNumber} marked as ${status}`, 'success');
  };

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
              placeholder="Search invoice, client, PO..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="button"
            onClick={() => startNewInvoice()}
            className="px-4 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Invoice
          </button>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="no-print bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredInvoices.length === 0 ? (
          <div className="p-10 text-center">
            <FileText className="w-8 h-8 mx-auto text-slate-400 mb-2" />
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No invoices match your filter</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Create a VAT-compliant invoice or push line items directly from the 7 engineering calculators.
            </p>
            <button
              type="button"
              onClick={() => startNewInvoice()}
              className="mt-4 px-4 py-2 rounded-lg bg-[#B45309] text-white text-xs font-medium cursor-pointer"
            >
              Create First Invoice
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Invoice #</th>
                  <th className="py-3 px-4">Client / Machine</th>
                  <th className="py-3 px-4">Issue / Due</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {filteredInvoices.map((inv) => {
                  const client = clientMap.get(inv.clientId);
                  const machine = inv.machineId ? machineMap.get(inv.machineId) : undefined;
                  const totals = computeInvoiceTotals(inv);
                  const paySummary = computeInvoicePaymentsSummary(inv);
                  const statusTone =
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
                    <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {inv.invoiceNumber}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {inv.poNumber || 'No PO'} · {inv.currency}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[240px]">
                          {client?.name || 'Unknown Client'}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                          {machine ? `${machine.make} ${machine.model} (${machine.assetCode})` : 'General Workshop'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        <div>{formatDateShort(inv.issueDate)}</div>
                        <div className="text-slate-400">Due {formatDateShort(inv.dueDate)}</div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <select
                          value={inv.status}
                          aria-label={`Status for ${inv.invoiceNumber}`}
                          onChange={(e) => quickStatusChange(inv, e.target.value as InvoiceStatus)}
                          className={`text-xs font-medium bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 cursor-pointer ${statusTone}`}
                        >
                          {(['Draft', 'Issued', 'Partial', 'Paid', 'Overdue', 'Void'] as InvoiceStatus[]).map((s) => (
                            <option key={s} value={s} className="text-slate-900 bg-white">
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatMoney(totals.totalUsd, inv.currency, inv.zigRate)}
                        </div>
                        {paySummary.paidInCurrency > 0 ? (
                          <div className="text-xs text-slate-500 tabular-nums font-mono">
                            Paid {formatCurrencyAmount(paySummary.paidInCurrency, inv.currency)}
                            {paySummary.balanceInCurrency > 0.01 && ` · Due ${formatCurrencyAmount(paySummary.balanceInCurrency, inv.currency)}`}
                          </div>
                        ) : (
                          <div className="text-xs text-slate-400 tabular-nums">
                            incl. {inv.vatPercent}% VAT
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {permissions.canRecordPayments && inv.status !== 'Void' && paySummary.balanceInCurrency > 0.01 && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(inv)}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer inline-flex items-center gap-1"
                            >
                              <Banknote className="w-3.5 h-3.5" /> Pay
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewInvId(inv.id)}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            View / PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditing(inv)}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              exportInvoiceToXlsx(inv, client, machine);
                              showToast(`Exported ${inv.invoiceNumber}.xlsx`, 'success');
                            }}
                            title="Export Excel .xlsx"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          {confirmDeleteId === inv.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                deleteInvoice(inv.id);
                                setConfirmDeleteId(null);
                                showToast(`Deleted ${inv.invoiceNumber}`, 'info');
                              }}
                              className="px-2 py-1 text-xs font-medium rounded-md bg-red-600 text-white cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(inv.id)}
                              title="Delete invoice"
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

      {/* Invoice Editor Modal */}
      {editing && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-4xl my-6 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Invoice {editing.invoiceNumber}
              </h2>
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
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Invoice Number</label>
                  <input
                    required
                    value={editing.invoiceNumber}
                    onChange={(e) => setEditing({ ...editing, invoiceNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Client</label>
                  <select
                    required
                    value={editing.clientId}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        clientId: e.target.value,
                        machineId: tenantMachines.find((m) => m.clientId === e.target.value)?.id || '',
                      })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Select client…</option>
                    {state.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Machine (optional)</label>
                  <select
                    value={editing.machineId || ''}
                    onChange={(e) => setEditing({ ...editing, machineId: e.target.value || undefined })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">None / General</option>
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
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Issue Date</label>
                  <input
                    type="date"
                    value={editing.issueDate}
                    onChange={(e) => setEditing({ ...editing, issueDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={editing.dueDate}
                    onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Currency</label>
                  <select
                    value={editing.currency}
                    disabled={(editing.payments || []).length > 0}
                    onChange={(e) => setEditing({ ...editing, currency: e.target.value as CurrencyCode })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="ZiG">ZiG (Zimbabwe Gold)</option>
                  </select>
                  {(editing.payments || []).length > 0 && (
                    <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                      Locked: payments recorded. Use separate USD or ZiG invoices.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">PO Number</label>
                  <input
                    value={editing.poNumber}
                    onChange={(e) => setEditing({ ...editing, poNumber: e.target.value })}
                    placeholder="e.g. PO-MM-4901"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Line items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Service Line Items</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        lineItems: [...editing.lineItems, createBlankLineItem()],
                      })
                    }
                    className="text-xs font-medium text-[#B45309] hover:text-[#92400E] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Line
                  </button>
                </div>

                <div className="space-y-3">
                  {editing.lineItems.map((li) => (
                    <div
                      key={li.id}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800"
                    >
                      <div className="md:col-span-3">
                        <select
                          value={li.serviceId}
                          onChange={(e) => handleServiceSelect(li.id, e.target.value as ServiceCategoryId)}
                          className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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
                          placeholder="Optional engineering note (e.g. RPM, heat input kJ/mm, Hardox mass, tolerance)"
                          className="w-full px-2.5 py-1 text-xs font-mono rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-transparent text-slate-600 dark:text-slate-300"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals & Tax Parameters */}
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
                    placeholder="Payment instructions, warranty notes, dispatch terms..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="md:col-span-5 text-sm space-y-2 tabular-nums">
                  {(() => {
                    const t = computeInvoiceTotals(editing);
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
                          <span>Total Payable</span>
                          <span className="font-mono">{formatMoney(t.totalUsd, editing.currency, editing.zigRate)}</span>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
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
                Save Invoice
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Tax Invoice Modal */}
      {previewInv && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="print-sheet w-full max-w-3xl my-6 bg-white text-slate-900 rounded-xl border border-slate-200 overflow-hidden print:my-0 print:border-0">
            <div className="no-print px-6 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-600">
                Print Preview · A4 Tax Invoice
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const c = clientMap.get(previewInv.clientId);
                    const m = previewInv.machineId ? machineMap.get(previewInv.machineId) : undefined;
                    exportInvoiceToXlsx(previewInv, c, m);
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
                  onClick={() => setPreviewInvId(null)}
                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-8 md:p-10 space-y-6">
              {(() => {
                const client = clientMap.get(previewInv.clientId);
                const machine = previewInv.machineId ? machineMap.get(previewInv.machineId) : undefined;
                const totals = computeInvoiceTotals(previewInv);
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
                          <p className="text-xs text-slate-500 mt-2">{activeTenant.address}</p>
                          <p className="text-xs text-slate-500">
                            Tel: {activeTenant.phone} · Email: {activeTenant.email}
                          </p>
                          <p className="text-xs text-slate-500 font-mono mt-1">
                            TIN: {activeTenant.tinNumber} · VAT: {activeTenant.vatNumber}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-display text-xl font-bold text-slate-900">TAX INVOICE</p>
                        <p className="font-mono text-sm font-semibold text-[#B45309] mt-1">
                          {previewInv.invoiceNumber}
                        </p>
                        <p className="text-xs text-slate-600 mt-2 tabular-nums">
                          Issued: {formatDateShort(previewInv.issueDate)}
                        </p>
                        <p className="text-xs text-slate-600 tabular-nums">
                          Due: {formatDateShort(previewInv.dueDate)}
                        </p>
                        <p className="text-xs font-medium text-slate-800 mt-1">
                          Status: {previewInv.status}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-6 text-xs">
                      <div>
                        <p className="font-semibold text-slate-500 mb-1">Bill To</p>
                        <p className="text-sm font-semibold text-slate-900">{client?.name || '—'}</p>
                        <p className="text-slate-600">{client?.siteLocation || ''}</p>
                        <p className="text-slate-600">Attn: {client?.contactPerson || '—'} · {client?.phone || ''}</p>
                        <p className="text-slate-500 font-mono mt-1">
                          TIN: {client?.tinNumber || '—'} · VAT: {client?.vatNumber || '—'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-slate-500 mb-1">Equipment & Reference</p>
                        <p className="text-sm font-semibold text-slate-900">
                          {machine ? `${machine.make} ${machine.model} (${machine.assetCode})` : 'General Workshop'}
                        </p>
                        {machine && (
                          <p className="text-slate-600 font-mono">S/N: {machine.serialNumber}</p>
                        )}
                        <p className="text-slate-600 mt-1">PO #: {previewInv.poNumber || '—'}</p>
                        <p className="text-slate-600">
                          Currency: {previewInv.currency}
                          {previewInv.currency === 'ZiG' ? ` (1 USD = ${previewInv.zigRate} ZiG)` : ''}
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
                        {previewInv.lineItems.map((li) => (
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
                              {formatMoney(li.unitPriceUsd, previewInv.currency, previewInv.zigRate)}
                            </td>
                            <td className="py-3 pl-2 text-right font-mono tabular-nums font-medium">
                              {formatMoney(li.quantity * li.unitPriceUsd, previewInv.currency, previewInv.zigRate)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <div className="flex justify-end pt-2">
                      <div className="w-64 space-y-1.5 text-xs tabular-nums">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Subtotal</span>
                          <span className="font-mono">{formatMoney(totals.subtotalUsd, previewInv.currency, previewInv.zigRate)}</span>
                        </div>
                        {totals.discountUsd > 0 && (
                          <div className="flex justify-between">
                            <span className="text-slate-600">Discount ({previewInv.discountPercent}%)</span>
                            <span className="font-mono">-{formatMoney(totals.discountUsd, previewInv.currency, previewInv.zigRate)}</span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span className="text-slate-600">VAT ({previewInv.vatPercent}%)</span>
                          <span className="font-mono">{formatMoney(totals.vatUsd, previewInv.currency, previewInv.zigRate)}</span>
                        </div>
                        <div className="flex justify-between pt-2 border-t border-slate-900 text-sm font-bold">
                          <span>Total Payable</span>
                          <span className="font-mono">{formatMoney(totals.totalUsd, previewInv.currency, previewInv.zigRate)}</span>
                        </div>
                        {(() => {
                          const ps = computeInvoicePaymentsSummary(previewInv);
                          if (ps.paymentCount === 0) return null;
                          return (
                            <>
                              <div className="flex justify-between text-emerald-700">
                                <span>Less Payments Received</span>
                                <span className="font-mono">-{formatCurrencyAmount(ps.paidInCurrency, previewInv.currency)}</span>
                              </div>
                              <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-300">
                                <span>Balance Due ({previewInv.currency})</span>
                                <span className="font-mono">{formatCurrencyAmount(ps.balanceInCurrency, previewInv.currency)}</span>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Recorded Payments & Receipts History */}
                    <div className="pt-4 border-t border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-slate-700">Payment Receipts ({previewInv.currency} only)</h3>
                        {permissions.canRecordPayments && previewInv.status !== 'Void' && computeInvoicePaymentsSummary(previewInv).balanceInCurrency > 0.01 && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(previewInv)}
                            className="no-print text-xs font-medium text-[#B45309] hover:text-[#92400E] cursor-pointer"
                          >
                            + Record Payment
                          </button>
                        )}
                      </div>
                      {(previewInv.payments || []).length === 0 ? (
                        <p className="text-[11px] text-slate-400">No payments recorded yet on this invoice.</p>
                      ) : (
                        <div className="divide-y divide-slate-200 text-xs border border-slate-200 rounded-lg overflow-hidden">
                          {(previewInv.payments || []).map((p) => (
                            <div key={p.id} className="px-3 py-2 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <span className="font-mono font-semibold text-slate-900">{p.receiptNumber}</span>
                                <span className="text-slate-500"> · {formatDateShort(p.date)} · {p.method}</span>
                                {p.reference && <span className="font-mono text-slate-500"> · Ref {p.reference}</span>}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono font-semibold tabular-nums text-emerald-700">
                                  {formatCurrencyAmount(p.amount, previewInv.currency)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setReceiptView({ invoice: previewInv, payment: p })}
                                  className="no-print px-2 py-0.5 rounded border border-slate-300 text-[11px] font-medium hover:bg-slate-100 cursor-pointer"
                                >
                                  Receipt
                                </button>
                                {permissions.canDeleteRecords && (
                                  <button
                                    type="button"
                                    onClick={() => deleteInvoicePayment(previewInv.id, p.id)}
                                    title="Remove payment"
                                    className="no-print text-slate-400 hover:text-red-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-6 border-t border-slate-200 text-[11px] text-slate-500 flex justify-between gap-6">
                      <p className="max-w-md">{previewInv.notes}</p>
                      <div className="text-right whitespace-nowrap">
                        <p className="font-medium text-slate-700">Authorised Signature</p>
                        <div className="w-40 border-b border-slate-400 mt-6 ml-auto" />
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentModalInv && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRecordPayment}
            className="w-full max-w-md bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Record Payment ({paymentModalInv.currency})
                </h2>
                <p className="text-xs text-slate-500 font-mono">{paymentModalInv.invoiceNumber}</p>
              </div>
              <button type="button" onClick={() => setPaymentModalInv(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {(() => {
                const s = computeInvoicePaymentsSummary(paymentModalInv);
                return (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs tabular-nums">
                    <span className="text-slate-500">Remaining Balance Due</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {formatCurrencyAmount(s.balanceInCurrency, paymentModalInv.currency)}
                    </span>
                  </div>
                );
              })()}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Payment Date</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Amount ({paymentModalInv.currency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Reference / POP #</label>
                <input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="e.g. CBZ-DEP-88412"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Notes (optional)</label>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="e.g. 50% deposit before rig mobilization"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Payments must strictly match the invoice currency ({paymentModalInv.currency}). Issue separate USD and ZiG invoices for split settlements.
              </p>
            </div>
            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setPaymentModalInv(null)} className="px-4 py-2 text-xs text-slate-600 cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-medium cursor-pointer">
                Save & Generate Receipt
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Payment Receipt Modal */}
      {receiptView && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-start justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="print-sheet w-full max-w-xl my-8 bg-white text-slate-900 rounded-xl border border-slate-200 overflow-hidden print:my-0 print:border-0">
            <div className="no-print px-6 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Print Preview · Official Payment Receipt</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Receipt
                </button>
                <button type="button" onClick={() => setReceiptView(null)} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-8 space-y-5 text-xs">
              {(() => {
                const { invoice, payment } = receiptView;
                const client = clientMap.get(invoice.clientId);
                const summary = computeInvoicePaymentsSummary(invoice);
                const priorPaid = Math.max(0, summary.paidInCurrency - payment.amount);
                return (
                  <>
                    <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                      <div className="flex items-start gap-3">
                        <img
                          src="/assets/aistudio/images_6deecd71.jpeg"
                          alt="LBF Solutions logo"
                          className="h-12 w-12 object-contain bg-white shrink-0"
                        />
                        <div>
                          <h1 className="font-display text-xl font-bold text-slate-900">{LBF_CONTACT.company}</h1>
                          <p className="text-slate-600">{activeTenant.address}</p>
                          <p className="text-slate-500">Tel: {activeTenant.phone}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-display text-base font-bold text-slate-900">PAYMENT RECEIPT</p>
                        <p className="font-mono text-sm font-semibold text-[#B45309] mt-0.5">{payment.receiptNumber}</p>
                        <p className="text-slate-500 mt-1">{formatDateShort(payment.date)}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-slate-500 mb-0.5">Received From</p>
                        <p className="font-semibold text-sm text-slate-900">{client?.name || '—'}</p>
                        <p className="text-slate-600">{client?.phone || ''}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-slate-500 mb-0.5">Against Tax Invoice</p>
                        <p className="font-mono font-semibold text-sm text-slate-900">{invoice.invoiceNumber}</p>
                        <p className="text-slate-600">Method: {payment.method}</p>
                      </div>
                    </div>

                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <span className="font-medium text-slate-700">Amount Received ({invoice.currency})</span>
                      <span className="font-mono text-xl font-bold tabular-nums text-emerald-700">
                        {formatCurrencyAmount(payment.amount, invoice.currency)}
                      </span>
                    </div>

                    <div className="space-y-1.5 tabular-nums">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Invoice Total</span>
                        <span className="font-mono">{formatCurrencyAmount(summary.totalInCurrency, invoice.currency)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Previous Payments</span>
                        <span className="font-mono">{formatCurrencyAmount(priorPaid, invoice.currency)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">This Receipt</span>
                        <span className="font-mono">{formatCurrencyAmount(payment.amount, invoice.currency)}</span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-slate-900 font-bold text-sm">
                        <span>Remaining Balance Due</span>
                        <span className="font-mono">{formatCurrencyAmount(summary.balanceInCurrency, invoice.currency)}</span>
                      </div>
                    </div>

                    <div className="pt-2 text-slate-600 space-y-1">
                      <p>Reference: <span className="font-mono">{payment.reference || '—'}</span></p>
                      {payment.notes && <p>Notes: {payment.notes}</p>}
                      <p>Recorded By: {payment.recordedBy}</p>
                    </div>

                    <div className="pt-6 border-t border-slate-200 flex justify-between items-end text-[11px] text-slate-500">
                      <p>Thank you for your payment.</p>
                      <div className="text-right">
                        <p className="font-medium text-slate-700">Received By (Signature)</p>
                        <div className="w-40 border-b border-slate-400 mt-6 ml-auto" />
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
