import * as XLSX from 'xlsx';
import { Client, Invoice, LBF_CONTACT, Machine, Quotation, Workbook, WorkbookSheet } from '../types/lbf';
import { computeInvoiceTotals, computeQuotationTotals, createId } from './format';

export function exportInvoiceToXlsx(invoice: Invoice, client?: Client, machine?: Machine): void {
  const totals = computeInvoiceTotals(invoice);
  const mult = invoice.currency === 'ZiG' ? invoice.zigRate : 1;

  const headerRows: (string | number)[][] = [
    [LBF_CONTACT.company, '', '', '', '', 'TAX INVOICE'],
    [LBF_CONTACT.tagline, '', '', '', 'Invoice #:', invoice.invoiceNumber],
    [LBF_CONTACT.address, '', '', '', 'Issue Date:', invoice.issueDate],
    [`Phone: ${LBF_CONTACT.phone} | WhatsApp: ${LBF_CONTACT.whatsapp}`, '', '', '', 'Due Date:', invoice.dueDate],
    [`Email: ${LBF_CONTACT.email}`, '', '', '', 'PO Number:', invoice.poNumber || '—'],
    [],
    ['Bill To:', client?.name || 'Unknown Client', '', '', 'Machine:', machine ? `${machine.make} ${machine.model} (${machine.assetCode})` : '—'],
    ['Site:', client?.siteLocation || '—', '', '', 'Serial No:', machine?.serialNumber || '—'],
    ['VAT No:', client?.vatNumber || '—', '', '', 'Currency:', `${invoice.currency}${invoice.currency === 'ZiG' ? ` (1 USD = ${invoice.zigRate} ZiG)` : ''}`],
    [],
    ['Service', 'Description', 'Engineering Spec', 'Qty', 'Unit', `Unit Price (${invoice.currency})`, `Line Total (${invoice.currency})`],
  ];

  const itemRows: (string | number)[][] = invoice.lineItems.map((li) => [
    li.serviceId,
    li.description,
    li.engineeringNote || '',
    li.quantity,
    li.unit,
    Number((li.unitPriceUsd * mult).toFixed(2)),
    Number((li.quantity * li.unitPriceUsd * mult).toFixed(2)),
  ]);

  const footerRows: (string | number)[][] = [
    [],
    ['', '', '', '', '', 'Subtotal', Number((totals.subtotalUsd * mult).toFixed(2))],
    ['', '', '', '', '', `Discount (${invoice.discountPercent}%)`, Number((-totals.discountUsd * mult).toFixed(2))],
    ['', '', '', '', '', `VAT (${invoice.vatPercent}%)`, Number((totals.vatUsd * mult).toFixed(2))],
    ['', '', '', '', '', `Total Payable (${invoice.currency})`, Number((totals.totalUsd * mult).toFixed(2))],
    [],
    ['Notes:', invoice.notes || ''],
  ];

  const ws = XLSX.utils.aoa_to_sheet([...headerRows, ...itemRows, ...footerRows]);
  ws['!cols'] = [
    { wch: 18 },
    { wch: 42 },
    { wch: 30 },
    { wch: 8 },
    { wch: 10 },
    { wch: 18 },
    { wch: 18 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Tax Invoice');
  XLSX.writeFile(wb, `${invoice.invoiceNumber}.xlsx`);
}

export function exportQuotationToXlsx(quote: Quotation, client?: Client, machine?: Machine): void {
  const totals = computeQuotationTotals(quote);
  const mult = quote.currency === 'ZiG' ? quote.zigRate : 1;

  const headerRows: (string | number)[][] = [
    [LBF_CONTACT.company, '', '', '', '', 'QUOTATION'],
    [LBF_CONTACT.tagline, '', '', '', 'Quote #:', quote.quoteNumber],
    [LBF_CONTACT.address, '', '', '', 'Issue Date:', quote.issueDate],
    [`Phone: ${LBF_CONTACT.phone} | WhatsApp: ${LBF_CONTACT.whatsapp}`, '', '', '', 'Valid Until:', quote.validUntil],
    [`Email: ${LBF_CONTACT.email}`, '', '', '', 'Reference:', quote.reference || '—'],
    [],
    ['Prepared For:', client?.name || 'Unknown Client', '', '', 'Machine:', machine ? `${machine.make} ${machine.model} (${machine.assetCode})` : '—'],
    ['Site:', client?.siteLocation || '—', '', '', 'Serial No:', machine?.serialNumber || '—'],
    ['VAT No:', client?.vatNumber || '—', '', '', 'Currency:', `${quote.currency}${quote.currency === 'ZiG' ? ` (1 USD = ${quote.zigRate} ZiG)` : ''}`],
    [],
    ['Service', 'Description', 'Engineering Spec', 'Qty', 'Unit', `Unit Price (${quote.currency})`, `Line Total (${quote.currency})`],
  ];

  const itemRows: (string | number)[][] = quote.lineItems.map((li) => [
    li.serviceId,
    li.description,
    li.engineeringNote || '',
    li.quantity,
    li.unit,
    Number((li.unitPriceUsd * mult).toFixed(2)),
    Number((li.quantity * li.unitPriceUsd * mult).toFixed(2)),
  ]);

  const footerRows: (string | number)[][] = [
    [],
    ['', '', '', '', '', 'Subtotal', Number((totals.subtotalUsd * mult).toFixed(2))],
    ['', '', '', '', '', `Discount (${quote.discountPercent}%)`, Number((-totals.discountUsd * mult).toFixed(2))],
    ['', '', '', '', '', `VAT (${quote.vatPercent}%)`, Number((totals.vatUsd * mult).toFixed(2))],
    ['', '', '', '', '', `Estimated Total (${quote.currency})`, Number((totals.totalUsd * mult).toFixed(2))],
    [],
    ['Terms & Notes:', quote.notes || ''],
  ];

  const ws = XLSX.utils.aoa_to_sheet([...headerRows, ...itemRows, ...footerRows]);
  ws['!cols'] = [{ wch: 18 }, { wch: 42 }, { wch: 30 }, { wch: 8 }, { wch: 10 }, { wch: 18 }, { wch: 18 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Quotation');
  XLSX.writeFile(wb, `${quote.quoteNumber}.xlsx`);
}

export function exportWorkbookToXlsx(workbook: Workbook): void {
  const wb = XLSX.utils.book_new();
  for (const sheet of workbook.sheets) {
    const aoa = sheet.rows.map((row) =>
      row.map((cell) => {
        if (typeof cell === 'string' && cell.trim().startsWith('=')) {
          return { f: cell.trim().slice(1) };
        }
        const cleaned = cell.replace(/,/g, '');
        if (cleaned !== '' && /^-?\d+(\.\d+)?$/.test(cleaned)) {
          return Number(cleaned);
        }
        return cell;
      })
    );
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const safeName = sheet.name.replace(/[:\\/?*[\]]/g, '').slice(0, 31) || 'Sheet';
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }
  const filename = `${workbook.title.replace(/[^a-z0-9-_]+/gi, '_')}.xlsx`;
  XLSX.writeFile(wb, filename);
}

export async function importXlsxFile(file: File): Promise<WorkbookSheet[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheets: WorkbookSheet[] = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const range = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : { s: { r: 0, c: 0 }, e: { r: 9, c: 5 } };
    const rows: string[][] = [];
    const maxR = Math.min(range.e.r, 120);
    const maxC = Math.min(range.e.c, 20);
    for (let r = range.s.r; r <= maxR; r++) {
      const row: string[] = [];
      for (let c = range.s.c; c <= maxC; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = ws[addr];
        if (!cell) {
          row.push('');
        } else if (cell.f) {
          row.push(`=${cell.f}`);
        } else {
          row.push(cell.v !== undefined && cell.v !== null ? String(cell.v) : '');
        }
      }
      rows.push(row);
    }
    return {
      id: createId('sh'),
      name,
      rows: rows.length > 0 ? rows : [['Item', 'Qty', 'Rate', 'Total']],
    };
  });
  return sheets;
}
