import React, { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Download, Plus, Trash2, Upload } from 'lucide-react';
import { exportWorkbookToXlsx, importXlsxFile } from '../lib/excel';
import { createBlankLineItem, createId } from '../lib/format';
import { evaluateSheet, indexToColLetters } from '../lib/formula';
import { useLBF } from '../lib/store';
import { LBF_SERVICES, ServiceCategoryId, Workbook, WorkbookSheet } from '../types/lbf';

interface WorkbookViewProps {
  onGoToInvoices: () => void;
}

export const WorkbookView: React.FC<WorkbookViewProps> = ({ onGoToInvoices }) => {
  const { state, activeTenantId, permissions, upsertWorkbook, queueItemsForNewInvoice, showToast } = useLBF();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const workbook: Workbook = useMemo(() => {
    const found =
      state.workbooks.find((w) => w.tenantId === activeTenantId) ||
      state.workbooks[0];
    return (
      found || {
        id: createId('wb'),
        tenantId: activeTenantId,
        title: 'LBF Workshop Estimating Workbook',
        sheets: [
          {
            id: createId('sh'),
            name: 'Sheet 1',
            rows: [
              ['Item', 'Service', 'Qty', 'Unit', 'Unit Rate (USD)', 'Line Total'],
              ['Sample Line Bore', 'line-boring', '2', 'bore', '240', '=C2*E2'],
              ['Total', '', '', '', '', '=SUM(F2:F2)'],
            ],
          },
        ],
        updatedAt: new Date().toISOString(),
      }
    );
  }, [state.workbooks, activeTenantId]);

  const [activeSheetId, setActiveSheetId] = useState<string>(workbook.sheets[0]?.id || '');
  const [selected, setSelected] = useState<{ r: number; c: number }>({ r: 1, c: 5 });
  const [checkedRows, setCheckedRows] = useState<Set<number>>(new Set([1]));

  const sheet: WorkbookSheet =
    workbook.sheets.find((s) => s.id === activeSheetId) || workbook.sheets[0];

  const evaluated = useMemo(() => evaluateSheet(sheet.rows), [sheet.rows]);

  const colCount = useMemo(
    () => Math.max(6, sheet.rows.reduce((max, r) => Math.max(max, r.length), 0)),
    [sheet.rows]
  );

  const saveSheetRows = (nextRows: string[][]) => {
    const updatedSheets = workbook.sheets.map((s) =>
      s.id === sheet.id ? { ...s, rows: nextRows } : s
    );
    upsertWorkbook({ ...workbook, sheets: updatedSheets });
  };

  const updateCell = (r: number, c: number, value: string) => {
    const nextRows = sheet.rows.map((row) => [...row]);
    while (nextRows.length <= r) nextRows.push(Array(colCount).fill(''));
    while (nextRows[r].length < colCount) nextRows[r].push('');
    nextRows[r][c] = value;
    saveSheetRows(nextRows);
  };

  const addRow = () => {
    const nextRows = [...sheet.rows.map((r) => [...r]), Array(colCount).fill('')];
    saveSheetRows(nextRows);
  };

  const addColumn = () => {
    const nextRows = sheet.rows.map((r) => [...r, '']);
    saveSheetRows(nextRows);
  };

  const addSheet = () => {
    const newSh: WorkbookSheet = {
      id: createId('sh'),
      name: `Sheet ${workbook.sheets.length + 1}`,
      rows: [
        ['Item', 'Service', 'Qty', 'Unit', 'Unit Rate (USD)', 'Line Total'],
        ['', 'line-boring', '1', 'bore', '240', '=C2*E2'],
        ['Subtotal', '', '', '', '', '=SUM(F2:F2)'],
      ],
    };
    upsertWorkbook({ ...workbook, sheets: [...workbook.sheets, newSh] });
    setActiveSheetId(newSh.id);
  };

  const deleteCurrentSheet = () => {
    if (workbook.sheets.length <= 1) {
      showToast('Keep at least one sheet in the workbook.', 'info');
      return;
    }
    const nextSheets = workbook.sheets.filter((s) => s.id !== sheet.id);
    upsertWorkbook({ ...workbook, sheets: nextSheets });
    setActiveSheetId(nextSheets[0].id);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const sheets = await importXlsxFile(file);
      upsertWorkbook({
        ...workbook,
        title: file.name.replace(/\.(xlsx|xls|csv)$/i, ''),
        sheets,
      });
      setActiveSheetId(sheets[0].id);
      showToast(`Imported ${sheets.length} sheet(s) from ${file.name}`, 'success');
    } catch {
      showToast('Could not parse file. Use a valid .xlsx, .xls, or .csv spreadsheet.', 'error');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const toggleRowCheck = (r: number) => {
    setCheckedRows((prev) => {
      const next = new Set(prev);
      if (next.has(r)) next.delete(r);
      else next.add(r);
      return next;
    });
  };

  const pushSelectedToInvoice = () => {
    const validIds = new Set(LBF_SERVICES.map((s) => s.id));
    const items = Array.from(checkedRows)
      .filter((r) => r > 0 && r < sheet.rows.length)
      .sort((a, b) => a - b)
      .map((r) => {
        const raw = sheet.rows[r] || [];
        const evalRow = evaluated[r] || [];
        const desc = String(raw[0] || '').trim();
        const svcCandidate = String(raw[1] || '').trim() as ServiceCategoryId;
        const serviceId: ServiceCategoryId = validIds.has(svcCandidate) ? svcCandidate : 'line-boring';
        const qty = Number(evalRow[2]) || Number(raw[2]) || 1;
        const unit = String(raw[3] || 'unit').trim() || 'unit';
        const rate = Number(evalRow[4]) || Number(raw[4]) || 0;
        if (!desc) return null;
        return createBlankLineItem(serviceId, desc, unit, rate, qty, `From workbook: ${sheet.name} row ${r + 1}`);
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (items.length === 0) {
      showToast('Select at least one priced data row (with description) to push.', 'info');
      return;
    }
    queueItemsForNewInvoice(items, onGoToInvoices);
  };

  const activeRawValue = sheet.rows[selected.r]?.[selected.c] ?? '';
  const activeCoord = `${indexToColLetters(selected.c)}${selected.r + 1}`;

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={workbook.title}
            onChange={(e) => upsertWorkbook({ ...workbook, title: e.target.value })}
            aria-label="Workbook title"
            className="font-display text-base font-semibold bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-[#B45309] rounded-md px-2 py-1 text-slate-900 dark:text-slate-100"
          />
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Supports =SUM, =AVERAGE, =MIN, =MAX, =COUNT, =ROUND, =IF
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={(e) => void handleImport(e)} className="hidden" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121820] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Import .xlsx
          </button>
          <button
            type="button"
            onClick={() => {
              exportWorkbookToXlsx(workbook);
              showToast(`Exported ${workbook.title}.xlsx`, 'success');
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121820] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export .xlsx
          </button>
          {permissions.canEditInvoices && (
            <button
              type="button"
              onClick={pushSelectedToInvoice}
              className="px-3.5 py-1.5 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Push {checkedRows.size} Row{checkedRows.size === 1 ? '' : 's'} to Invoice
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Formula Bar */}
      <div className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800">
        <div className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 min-w-[52px] text-center">
          {activeCoord}
        </div>
        <span className="font-mono text-xs text-slate-400">fx</span>
        <input
          value={activeRawValue}
          onChange={(e) => updateCell(selected.r, selected.c, e.target.value)}
          placeholder="Enter value or formula e.g. =SUM(F2:F6)"
          className="flex-1 bg-transparent text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none px-1"
        />
        <div className="hidden sm:flex items-center gap-1.5">
          <button
            type="button"
            onClick={addRow}
            className="px-2.5 py-1 rounded-md text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            + Row
          </button>
          <button
            type="button"
            onClick={addColumn}
            className="px-2.5 py-1 rounded-md text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            + Col
          </button>
        </div>
      </div>

      {/* Spreadsheet Grid */}
      <div className="bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
                <th className="w-10 py-2 px-2 text-center font-mono text-slate-400 border-r border-slate-200 dark:border-slate-800">
                  Sel
                </th>
                <th className="w-10 py-2 px-2 text-center font-mono text-slate-400 border-r border-slate-200 dark:border-slate-800">
                  #
                </th>
                {Array.from({ length: colCount }, (_, c) => (
                  <th
                    key={c}
                    className="min-w-[125px] py-2 px-3 text-center font-mono font-medium text-slate-500 border-r border-slate-200 dark:border-slate-800 last:border-r-0"
                  >
                    {indexToColLetters(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, r) => (
                <tr key={r} className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0">
                  <td className="text-center border-r border-slate-200 dark:border-slate-800">
                    {r > 0 ? (
                      <input
                        type="checkbox"
                        checked={checkedRows.has(r)}
                        onChange={() => toggleRowCheck(r)}
                        aria-label={`Select row ${r + 1} for invoice push`}
                        className="accent-[#B45309] cursor-pointer"
                      />
                    ) : null}
                  </td>
                  <td className="py-1.5 text-center font-mono text-slate-400 bg-slate-50/70 dark:bg-slate-900/40 border-r border-slate-200 dark:border-slate-800">
                    {r + 1}
                  </td>
                  {Array.from({ length: colCount }, (_, c) => {
                    const isSelected = selected.r === r && selected.c === c;
                    const raw = row[c] ?? '';
                    const isFormula = raw.trim().startsWith('=');
                    const computed = evaluated[r]?.[c] ?? '';
                    const display = isSelected
                      ? raw
                      : typeof computed === 'number'
                      ? computed.toLocaleString('en-US', { maximumFractionDigits: 2 })
                      : String(computed);
                    const isNumeric = typeof computed === 'number';

                    return (
                      <td
                        key={c}
                        className={`p-0 border-r border-slate-200/70 dark:border-slate-800/70 last:border-r-0 ${
                          isSelected ? 'ring-2 ring-inset ring-[#B45309] bg-amber-50/30 dark:bg-amber-950/20' : ''
                        } ${r === 0 ? 'bg-slate-50/80 dark:bg-slate-900/50 font-semibold' : ''}`}
                      >
                        <input
                          value={display}
                          onFocus={() => setSelected({ r, c })}
                          onChange={(e) => updateCell(r, c, e.target.value)}
                          className={`w-full px-2.5 py-2 bg-transparent focus:outline-none text-slate-900 dark:text-slate-100 ${
                            isNumeric && !isSelected ? 'text-right font-mono tabular-nums' : isFormula ? 'font-mono text-amber-800 dark:text-amber-300' : ''
                          }`}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Sheet Tabs Footer */}
        <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1">
            {workbook.sheets.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActiveSheetId(s.id);
                  setSelected({ r: 1, c: 0 });
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  s.id === sheet.id
                    ? 'bg-white dark:bg-[#121820] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {s.name}
              </button>
            ))}
            <button
              type="button"
              onClick={addSheet}
              title="Add sheet"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={deleteCurrentSheet}
            className="text-xs text-slate-500 hover:text-red-600 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Remove Sheet
          </button>
        </div>
      </div>
    </div>
  );
};
