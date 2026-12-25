import { CurrencyCode, Invoice, InvoiceLineItem, JobCard, Quotation } from '../types/lbf';

export function computeInvoiceTotals(invoice: Invoice) {
  const subtotalUsd = invoice.lineItems.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPriceUsd) || 0),
    0
  );
  const discountUsd = subtotalUsd * ((Number(invoice.discountPercent) || 0) / 100);
  const taxableUsd = Math.max(0, subtotalUsd - discountUsd);
  const vatUsd = taxableUsd * ((Number(invoice.vatPercent) || 0) / 100);
  const totalUsd = taxableUsd + vatUsd;

  return {
    subtotalUsd,
    discountUsd,
    taxableUsd,
    vatUsd,
    totalUsd,
  };
}

export function computeQuotationTotals(quote: Pick<Quotation, 'lineItems' | 'discountPercent' | 'vatPercent'>) {
  const subtotalUsd = quote.lineItems.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPriceUsd) || 0),
    0
  );
  const discountUsd = subtotalUsd * ((Number(quote.discountPercent) || 0) / 100);
  const taxableUsd = Math.max(0, subtotalUsd - discountUsd);
  const vatUsd = taxableUsd * ((Number(quote.vatPercent) || 0) / 100);
  const totalUsd = taxableUsd + vatUsd;

  return { subtotalUsd, discountUsd, taxableUsd, vatUsd, totalUsd };
}

export function computeInvoicePaymentsSummary(invoice: Invoice) {
  const totals = computeInvoiceTotals(invoice);
  const mult = invoice.currency === 'ZiG' ? invoice.zigRate : 1;
  const totalInCurrency = Number((totals.totalUsd * mult).toFixed(2));
  const payments = invoice.payments || [];
  const paidInCurrency = Number(
    payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0).toFixed(2)
  );
  const balanceInCurrency = Math.max(0, Number((totalInCurrency - paidInCurrency).toFixed(2)));
  return {
    totalInCurrency,
    paidInCurrency,
    balanceInCurrency,
    paymentCount: payments.length,
    isFullyPaid: balanceInCurrency <= 0.01 && totalInCurrency > 0,
    isPartial: paidInCurrency > 0.01 && balanceInCurrency > 0.01,
  };
}

export function formatCurrencyAmount(amount: number, currency: CurrencyCode = 'USD'): string {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
  return currency === 'ZiG' ? `ZiG ${formatted}` : `$${formatted}`;
}

export function formatMoney(
  amountUsd: number,
  currency: CurrencyCode = 'USD',
  zigRate = 26.8
): string {
  const val = currency === 'ZiG' ? amountUsd * zigRate : amountUsd;
  return formatCurrencyAmount(val, currency);
}

export function formatUsd(amount: number): string {
  return formatMoney(amount, 'USD', 1);
}

export function formatDateShort(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function nextInvoiceNumber(existing: Invoice[]): string {
  const year = new Date().getFullYear();
  let maxNum = 142;
  for (const inv of existing) {
    const match = /(\d+)$/.exec(inv.invoiceNumber);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `LBF-${year}-${String(maxNum + 1).padStart(4, '0')}`;
}

export function nextJobNumber(existing: JobCard[]): string {
  const year = new Date().getFullYear();
  let maxNum = 41;
  for (const jb of existing) {
    const match = /(\d+)$/.exec(jb.jobNumber);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `JB-${year}-${String(maxNum + 1).padStart(4, '0')}`;
}

export function nextQuoteNumber(existing: Quotation[]): string {
  const year = new Date().getFullYear();
  let maxNum = 200;
  for (const q of existing) {
    const match = /(\d+)$/.exec(q.quoteNumber);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `QTE-${year}-${String(maxNum + 1).padStart(4, '0')}`;
}

export function nextReceiptNumber(invoices: Invoice[]): string {
  const year = new Date().getFullYear();
  let maxNum = 80;
  for (const inv of invoices) {
    for (const p of inv.payments || []) {
      const match = /(\d+)$/.exec(p.receiptNumber);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
  }
  return `RCP-${year}-${String(maxNum + 1).padStart(4, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m}m ${seconds % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function createBlankLineItem(
  serviceId: InvoiceLineItem['serviceId'] = 'line-boring',
  description = '',
  unit = 'bore',
  unitPriceUsd = 240,
  quantity = 1,
  engineeringNote?: string
): InvoiceLineItem {
  return {
    id: createId('li'),
    serviceId,
    description,
    quantity,
    unit,
    unitPriceUsd,
    engineeringNote,
  };
}
