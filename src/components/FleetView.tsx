import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Search, Trash2, X } from 'lucide-react';
import { createId, formatDateShort, formatUsd } from '../lib/format';
import { useLBF } from '../lib/store';
import { BoreMeasurement, Client, Machine, MachineCategory } from '../types/lbf';

export const FleetView: React.FC = () => {
  const { state, activeTenantId, permissions, upsertClient, deleteClient, upsertMachine, deleteMachine, showToast } = useLBF();

  const [tab, setTab] = useState<'machines' | 'clients'>('machines');
  const [search, setSearch] = useState('');
  const [expandedMachineId, setExpandedMachineId] = useState<string | null>(null);
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null);
  const [editingClient, setEditingClient] = useState<Client | null>(null);

  const clientMap = useMemo(() => new Map(state.clients.map((c) => [c.id, c])), [state.clients]);

  const tenantClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.clients
      .filter((c) => c.tenantId === activeTenantId)
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.contactPerson.toLowerCase().includes(q) ||
          c.siteLocation.toLowerCase().includes(q)
      );
  }, [state.clients, activeTenantId, search]);

  const tenantMachines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.machines
      .filter((m) => m.tenantId === activeTenantId)
      .filter((m) => {
        if (!q) return true;
        const cName = clientMap.get(m.clientId)?.name || '';
        return (
          m.assetCode.toLowerCase().includes(q) ||
          m.make.toLowerCase().includes(q) ||
          m.model.toLowerCase().includes(q) ||
          m.serialNumber.toLowerCase().includes(q) ||
          cName.toLowerCase().includes(q)
        );
      });
  }, [state.machines, activeTenantId, search, clientMap]);

  const openNewMachine = () => {
    const firstClient = state.clients.find((c) => c.tenantId === activeTenantId) || state.clients[0];
    setEditingMachine({
      id: createId('mch'),
      tenantId: activeTenantId,
      clientId: firstClient?.id || '',
      assetCode: `EX-${String(state.machines.length + 1).padStart(2, '0')}`,
      category: 'Excavator',
      make: '',
      model: '',
      serialNumber: '',
      year: new Date().getFullYear(),
      hours: 0,
      status: 'Active',
      lastServiceDate: new Date().toISOString().slice(0, 10),
      pinBores: [
        { id: createId('b'), label: 'Boom Foot Pin Bore', nominalMm: 100, measuredMm: 100.04, toleranceMm: 0.06, notes: '' },
      ],
      notes: '',
      updatedAt: new Date().toISOString(),
    });
  };

  const openNewClient = () => {
    setEditingClient({
      id: createId('cli'),
      tenantId: activeTenantId,
      name: '',
      contactPerson: '',
      phone: '',
      whatsapp: '',
      email: '',
      siteLocation: '',
      vatNumber: '',
      tinNumber: '',
      creditTermsDays: 30,
      outstandingBalanceUsd: 0,
      notes: '',
      updatedAt: new Date().toISOString(),
    });
  };

  const updateBore = (id: string, patch: Partial<BoreMeasurement>) => {
    if (!editingMachine) return;
    setEditingMachine({
      ...editingMachine,
      pinBores: editingMachine.pinBores.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('machines')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'machines'
                ? 'bg-white dark:bg-[#121820] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Machinery Fleet ({tenantMachines.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('clients')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'clients'
                ? 'bg-white dark:bg-[#121820] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Client Accounts ({tenantClients.length})
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'machines' ? 'Search serial, asset, model...' : 'Search client, site, contact...'}
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          {((tab === 'machines' && permissions.canManageMachines) ||
            (tab === 'clients' && permissions.canManageClients)) && (
            <button
              type="button"
              onClick={() => (tab === 'machines' ? openNewMachine() : openNewClient())}
              className="px-4 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {tab === 'machines' ? 'Add Machine' : 'Add Client'}
            </button>
          )}
        </div>
      </div>

      {/* Machinery List with expandable Pin Bore tolerances */}
      {tab === 'machines' && (
        <div className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800">
          {tenantMachines.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No machines logged yet. Click &ldquo;Add Machine&rdquo; to track excavators, loaders, crushers, and pin bore specs.
            </div>
          ) : (
            tenantMachines.map((m) => {
              const client = clientMap.get(m.clientId);
              const isOpen = expandedMachineId === m.id;
              const outCount = m.pinBores.filter((b) => Math.abs(b.measuredMm - b.nominalMm) > b.toleranceMm).length;

              return (
                <div key={m.id}>
                  <div className="p-4 md:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{m.assetCode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{m.serialNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{m.hours.toLocaleString()} hrs</span>
                      </div>
                      <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        {m.make} {m.model} <span className="font-normal text-sm text-slate-500">({m.year})</span>
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        {client?.name || 'Unassigned'} · {m.status} · Last serviced {formatDateShort(m.lastServiceDate)}
                        {outCount > 0 ? ` · ${outCount} bore${outCount === 1 ? '' : 's'} out of tolerance` : ' · Bores nominal'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExpandedMachineId(isOpen ? null : m.id)}
                        className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Pin Bores ({m.pinBores.length})
                        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      {permissions.canManageMachines && (
                        <button
                          type="button"
                          onClick={() => setEditingMachine(m)}
                          className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                      {permissions.canDeleteRecords && (
                        <button
                          type="button"
                          onClick={() => {
                            deleteMachine(m.id);
                            showToast(`Removed ${m.assetCode}`, 'info');
                          }}
                          aria-label={`Delete ${m.assetCode}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isOpen && (
                    <div className="px-5 pb-5 pt-2 bg-slate-50/70 dark:bg-slate-900/40 border-t border-slate-100 dark:border-slate-800">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                              <th className="py-2 pr-4">Bore Location</th>
                              <th className="py-2 px-3 text-right">Nominal (mm)</th>
                              <th className="py-2 px-3 text-right">Measured (mm)</th>
                              <th className="py-2 px-3 text-right">Delta (mm)</th>
                              <th className="py-2 px-3 text-right">Tolerance (±)</th>
                              <th className="py-2 px-3">Condition</th>
                              <th className="py-2 pl-3">Notes</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                            {m.pinBores.map((b) => {
                              const delta = b.measuredMm - b.nominalMm;
                              const outOfSpec = Math.abs(delta) > b.toleranceMm;
                              return (
                                <tr key={b.id}>
                                  <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">{b.label}</td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{b.nominalMm.toFixed(2)}</td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{b.measuredMm.toFixed(2)}</td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                    {delta >= 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">±{b.toleranceMm.toFixed(2)}</td>
                                  <td className={`py-2.5 px-3 font-medium ${outOfSpec ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                                    {outOfSpec ? 'Weld & Bore' : 'Within Spec'}
                                  </td>
                                  <td className="py-2.5 pl-3 text-slate-500">{b.notes || '—'}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {m.notes && <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">{m.notes}</p>}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Client Accounts Table */}
      {tab === 'clients' && (
        <div className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {tenantClients.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No client accounts found. Add a client to start tracking machinery and issuing tax invoices.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5">Client / Site</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">TIN / VAT</th>
                    <th className="py-3 px-4 text-right">Machines</th>
                    {permissions.canViewFinancials && <th className="py-3 px-4 text-right">Balance (USD)</th>}
                    {permissions.canManageClients && <th className="py-3 px-5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                  {tenantClients.map((c) => {
                    const count = state.machines.filter((m) => m.clientId === c.id).length;
                    return (
                      <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3.5 px-5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{c.name}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">{c.siteLocation}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <div className="text-slate-800 dark:text-slate-200">{c.contactPerson}</div>
                          <div className="text-slate-500 font-mono">{c.phone} · {c.email}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                          <div>TIN {c.tinNumber || '—'}</div>
                          <div>VAT {c.vatNumber || '—'}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {count}
                        </td>
                        {permissions.canViewFinancials && (
                          <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatUsd(c.outstandingBalanceUsd)}
                          </td>
                        )}
                        {permissions.canManageClients && (
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setEditingClient(c)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                            >
                              Edit
                            </button>
                            {permissions.canDeleteRecords && (
                              <button
                                type="button"
                                onClick={() => {
                                  deleteClient(c.id);
                                  showToast(`Removed ${c.name}`, 'info');
                                }}
                                aria-label={`Delete ${c.name}`}
                                className="p-1.5 ml-1 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Machine Modal */}
      {editingMachine && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-y-auto">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              upsertMachine(editingMachine);
              setEditingMachine(null);
              showToast(`Saved ${editingMachine.make} ${editingMachine.model}`, 'success');
            }}
            className="w-full max-w-3xl my-6 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Machine Record & Pin Bores</h2>
              <button type="button" onClick={() => setEditingMachine(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Client Owner</label>
                  <select
                    required
                    value={editingMachine.clientId}
                    onChange={(e) => setEditingMachine({ ...editingMachine, clientId: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {state.clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Asset Code</label>
                  <input
                    required
                    value={editingMachine.assetCode}
                    onChange={(e) => setEditingMachine({ ...editingMachine, assetCode: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Category</label>
                  <select
                    value={editingMachine.category}
                    onChange={(e) => setEditingMachine({ ...editingMachine, category: e.target.value as MachineCategory })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {(['Excavator', 'Loader', 'Crusher', 'Haul Truck', 'Dozer', 'Other'] as MachineCategory[]).map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Make</label>
                  <input
                    required
                    value={editingMachine.make}
                    onChange={(e) => setEditingMachine({ ...editingMachine, make: e.target.value })}
                    placeholder="Caterpillar"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Model</label>
                  <input
                    required
                    value={editingMachine.model}
                    onChange={(e) => setEditingMachine({ ...editingMachine, model: e.target.value })}
                    placeholder="349D2 L"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Serial Number</label>
                  <input
                    required
                    value={editingMachine.serialNumber}
                    onChange={(e) => setEditingMachine({ ...editingMachine, serialNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Year</label>
                  <input
                    type="number"
                    value={editingMachine.year}
                    onChange={(e) => setEditingMachine({ ...editingMachine, year: parseInt(e.target.value, 10) || 2020 })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Operating Hours</label>
                  <input
                    type="number"
                    value={editingMachine.hours}
                    onChange={(e) => setEditingMachine({ ...editingMachine, hours: parseInt(e.target.value, 10) || 0 })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Status</label>
                  <select
                    value={editingMachine.status}
                    onChange={(e) => setEditingMachine({ ...editingMachine, status: e.target.value as Machine['status'] })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {(['Active', 'In Workshop', 'Field Dispatch', 'Standby'] as Machine['status'][]).map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Pin Bore Measurements</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingMachine({
                        ...editingMachine,
                        pinBores: [
                          ...editingMachine.pinBores,
                          { id: createId('b'), label: 'New Pin Bore', nominalMm: 90, measuredMm: 90.02, toleranceMm: 0.06, notes: '' },
                        ],
                      })
                    }
                    className="text-xs font-medium text-[#B45309] cursor-pointer"
                  >
                    + Add Bore
                  </button>
                </div>
                <div className="space-y-2">
                  {editingMachine.pinBores.map((b) => (
                    <div key={b.id} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        value={b.label}
                        onChange={(e) => updateBore(b.id, { label: e.target.value })}
                        placeholder="Label"
                        className="col-span-4 px-2 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={b.nominalMm}
                        onChange={(e) => updateBore(b.id, { nominalMm: parseFloat(e.target.value) || 0 })}
                        placeholder="Nom"
                        className="col-span-2 px-2 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={b.measuredMm}
                        onChange={(e) => updateBore(b.id, { measuredMm: parseFloat(e.target.value) || 0 })}
                        placeholder="Meas"
                        className="col-span-2 px-2 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={b.toleranceMm}
                        onChange={(e) => updateBore(b.id, { toleranceMm: parseFloat(e.target.value) || 0 })}
                        placeholder="Tol"
                        className="col-span-1 px-1.5 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <input
                        value={b.notes}
                        onChange={(e) => updateBore(b.id, { notes: e.target.value })}
                        placeholder="Notes"
                        className="col-span-2 px-2 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditingMachine({
                            ...editingMachine,
                            pinBores: editingMachine.pinBores.filter((x) => x.id !== b.id),
                          })
                        }
                        className="col-span-1 flex justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3 bg-slate-50 dark:bg-slate-900/50">
              <button type="button" onClick={() => setEditingMachine(null)} className="px-4 py-2 text-sm text-slate-600 cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-[#B45309] text-white text-sm font-medium cursor-pointer">Save Machine</button>
            </div>
          </form>
        </div>
      )}

      {/* Client Modal */}
      {editingClient && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-4 overflow-y-auto">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              upsertClient(editingClient);
              setEditingClient(null);
              showToast(`Saved client ${editingClient.name}`, 'success');
            }}
            className="w-full max-w-2xl my-8 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Client Account</h2>
              <button type="button" onClick={() => setEditingClient(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Company Name</label>
                <input
                  required
                  value={editingClient.name}
                  onChange={(e) => setEditingClient({ ...editingClient, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Contact Person</label>
                <input
                  value={editingClient.contactPerson}
                  onChange={(e) => setEditingClient({ ...editingClient, contactPerson: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Site Location</label>
                <input
                  value={editingClient.siteLocation}
                  onChange={(e) => setEditingClient({ ...editingClient, siteLocation: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Phone</label>
                <input
                  value={editingClient.phone}
                  onChange={(e) => setEditingClient({ ...editingClient, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Email</label>
                <input
                  type="email"
                  value={editingClient.email}
                  onChange={(e) => setEditingClient({ ...editingClient, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">TIN Number</label>
                <input
                  value={editingClient.tinNumber}
                  onChange={(e) => setEditingClient({ ...editingClient, tinNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">VAT Number</label>
                <input
                  value={editingClient.vatNumber}
                  onChange={(e) => setEditingClient({ ...editingClient, vatNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Outstanding Balance (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editingClient.outstandingBalanceUsd}
                  onChange={(e) =>
                    setEditingClient({ ...editingClient, outstandingBalanceUsd: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Credit Terms (Days)</label>
                <input
                  type="number"
                  value={editingClient.creditTermsDays}
                  onChange={(e) => setEditingClient({ ...editingClient, creditTermsDays: parseInt(e.target.value, 10) || 30 })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3 bg-slate-50 dark:bg-slate-900/50">
              <button type="button" onClick={() => setEditingClient(null)} className="px-4 py-2 text-sm text-slate-600 cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-[#B45309] text-white text-sm font-medium cursor-pointer">Save Client</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
