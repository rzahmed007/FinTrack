import type { Category, Transaction } from '@/types/finance';
import type { CategoryBreakdownItem } from '@/utils/calculations';
import {
  type EMIReportAnalysis,
  type PaymentMethodBreakdownItem,
  type ReportDateRange,
  type ReportSummaryMetrics,
  PAYMENT_METHOD_LABELS,
} from '@/utils/reports';

export type ReportExportFormat = 'pdf' | 'excel' | 'csv';

export interface ReportExportPayload {
  range: ReportDateRange;
  transactions: Transaction[];
  categories: Category[];
  summary: ReportSummaryMetrics;
  expenseBreakdown: CategoryBreakdownItem[];
  incomeBreakdown: CategoryBreakdownItem[];
  emiAnalysis: EMIReportAnalysis;
  paymentMethods: PaymentMethodBreakdownItem[];
}

function formatRupeesPlain(paise: number): string {
  const safe = Number.isFinite(paise) ? Math.trunc(paise) : 0;
  const sign = safe < 0 ? '-' : '';
  const absRupees = Math.abs(safe) / 100;
  return `${sign}Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absRupees)}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toAsciiSafe(text: string): string {
  return text
    .replace(/₹/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/−/g, '-')
    .replace(/•/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function escapePdfString(text: string): string {
  return toAsciiSafe(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates a CSV string respecting the filtered range and categories.
 */
export function buildReportCSV(payload: ReportExportPayload): string {
  const categoryNames = new Map(payload.categories.map((c) => [c.id, c.name]));
  const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const metaRows = [
    ['FinTrack Financial Report', payload.range.label],
    ['Period Bounds', `${payload.range.start} to ${payload.range.end}`],
    ['Total Income (INR)', (payload.summary.totalIncomePaise / 100).toFixed(2)],
    ['Total Expenses (INR)', (payload.summary.totalExpensesPaise / 100).toFixed(2)],
    ['Net Cash Flow (INR)', (payload.summary.netCashFlowPaise / 100).toFixed(2)],
    ['Total EMI Paid (INR)', (payload.emiAnalysis.periodEMIPaidPaise / 100).toFixed(2)],
    [],
  ];

  const headers = [
    'Date',
    'Type',
    'Category',
    'Payment Method',
    'Amount (INR)',
    'Note',
  ];

  const txRows = payload.transactions.map((tx) => [
    tx.date,
    tx.type === 'income' ? 'Income' : 'Expense',
    categoryNames.get(tx.categoryId) ?? tx.categoryId,
    PAYMENT_METHOD_LABELS[tx.paymentMethod ?? 'unspecified'],
    (tx.amountPaise / 100).toFixed(2),
    tx.note ?? '',
  ]);

  return [...metaRows, headers, ...txRows]
    .map((row) => row.map((cell) => escapeCell(String(cell))).join(','))
    .join('\n');
}

/**
 * Generates an Excel-compatible SpreadsheetML (.xls) multi-worksheet XML document.
 */
export function buildReportExcelXML(payload: ReportExportPayload): string {
  const categoryNames = new Map(payload.categories.map((c) => [c.id, c.name]));

  const makeRow = (cells: (string | number)[], styleId?: string) => {
    const attrs = styleId ? ` ss:StyleID="${styleId}"` : '';
    const cellXml = cells
      .map((val) => {
        if (typeof val === 'number' && Number.isFinite(val)) {
          return `<Cell${attrs}><Data ss:Type="Number">${val}</Data></Cell>`;
        }
        return `<Cell${attrs}><Data ss:Type="String">${escapeXml(String(val))}</Data></Cell>`;
      })
      .join('');
    return `<Row>${cellXml}</Row>`;
  };

  const summaryRows = [
    makeRow(['FinTrack Financial Report', payload.range.label], 'Header'),
    makeRow(['Date Range', `${payload.range.start} to ${payload.range.end}`]),
    makeRow(['Total Income (INR)', payload.summary.totalIncomePaise / 100]),
    makeRow(['Total Expenses (INR)', payload.summary.totalExpensesPaise / 100]),
    makeRow(['Net Cash Flow (INR)', payload.summary.netCashFlowPaise / 100]),
    makeRow(['Total EMI Paid (INR)', payload.emiAnalysis.periodEMIPaidPaise / 100]),
    makeRow(['EMI Burden (%)', payload.emiAnalysis.emiToIncomeRatioPct]),
    makeRow([
      'Average Daily Expense (INR)',
      payload.summary.averageDailyExpensePaise / 100,
    ]),
    makeRow(['Total Transactions', payload.summary.totalTransactionsCount]),
  ].join('');

  const breakdownRows = [
    makeRow(['Type', 'Category', 'Count', 'Share (%)', 'Amount (INR)'], 'Header'),
    ...payload.incomeBreakdown.map((item) =>
      makeRow([
        'Income',
        item.categoryName,
        item.transactionCount,
        item.percentage,
        item.totalPaise / 100,
      ]),
    ),
    ...payload.expenseBreakdown.map((item) =>
      makeRow([
        'Expense',
        item.categoryName,
        item.transactionCount,
        item.percentage,
        item.totalPaise / 100,
      ]),
    ),
    ...payload.paymentMethods.map((pm) =>
      makeRow([
        'Payment Method',
        pm.label,
        pm.transactionCount,
        pm.percentage,
        pm.totalPaise / 100,
      ]),
    ),
  ].join('');

  const txRows = [
    makeRow(
      ['Date', 'Type', 'Category', 'Payment Method', 'Amount (INR)', 'Note'],
      'Header',
    ),
    ...payload.transactions.map((tx) =>
      makeRow([
        tx.date,
        tx.type === 'income' ? 'Income' : 'Expense',
        categoryNames.get(tx.categoryId) ?? tx.categoryId,
        PAYMENT_METHOD_LABELS[tx.paymentMethod ?? 'unspecified'],
        tx.amountPaise / 100,
        tx.note ?? '',
      ]),
    ),
  ].join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1"/>
      <Interior ss:Color="#F0F0F0" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Summary">
    <Table>${summaryRows}</Table>
  </Worksheet>
  <Worksheet ss:Name="Breakdowns">
    <Table>${breakdownRows}</Table>
  </Worksheet>
  <Worksheet ss:Name="Transactions">
    <Table>${txRows}</Table>
  </Worksheet>
</Workbook>`;
}

/**
 * Generates a valid multi-page PDF 1.4 binary document without native dependencies.
 */
export function buildReportPDF(payload: ReportExportPayload): string {
  const categoryNames = new Map(payload.categories.map((c) => [c.id, c.name]));

  interface PdfLine {
    text: string;
    bold?: boolean;
    size?: number;
  }

  const lines: PdfLine[] = [
    { text: 'FINTRACK - FINANCIAL REPORT', bold: true, size: 15 },
    {
      text: `Period: ${payload.range.label} (${payload.range.start} to ${payload.range.end})`,
      size: 10,
    },
    { text: '--------------------------------------------------------------------------', size: 9 },
    { text: 'SUMMARY', bold: true, size: 11 },
    {
      text: `Net Cash Flow:       ${formatRupeesPlain(payload.summary.netCashFlowPaise)}`,
      bold: true,
      size: 10,
    },
    {
      text: `Total Income:        ${formatRupeesPlain(payload.summary.totalIncomePaise)}`,
      size: 10,
    },
    {
      text: `Total Expenses:      ${formatRupeesPlain(payload.summary.totalExpensesPaise)}`,
      size: 10,
    },
    {
      text: `Total EMI Paid:      ${formatRupeesPlain(payload.emiAnalysis.periodEMIPaidPaise)} (${payload.emiAnalysis.emiToIncomeRatioPct}% of income)`,
      size: 10,
    },
    {
      text: `Avg Daily Expense:   ${formatRupeesPlain(payload.summary.averageDailyExpensePaise)}`,
      size: 10,
    },
    {
      text: `Transactions:        ${payload.summary.totalTransactionsCount}`,
      size: 10,
    },
    { text: '', size: 8 },
    { text: 'INCOME SOURCES', bold: true, size: 11 },
  ];

  if (payload.incomeBreakdown.length === 0) {
    lines.push({ text: '  No income recorded in this range.', size: 9 });
  } else {
    for (const item of payload.incomeBreakdown) {
      lines.push({
        text: `  - ${item.categoryName}: ${formatRupeesPlain(item.totalPaise)} (${item.percentage}%, ${item.transactionCount} entries)`,
        size: 9,
      });
    }
  }

  lines.push({ text: '', size: 8 });
  lines.push({ text: 'EXPENSE CATEGORIES', bold: true, size: 11 });
  if (payload.expenseBreakdown.length === 0) {
    lines.push({ text: '  No expenses recorded in this range.', size: 9 });
  } else {
    for (const item of payload.expenseBreakdown) {
      lines.push({
        text: `  - ${item.categoryName}: ${formatRupeesPlain(item.totalPaise)} (${item.percentage}%, ${item.transactionCount} entries)`,
        size: 9,
      });
    }
  }

  lines.push({ text: '', size: 8 });
  lines.push({ text: 'PAYMENT METHODS', bold: true, size: 11 });
  if (payload.paymentMethods.length === 0) {
    lines.push({ text: '  No transactions in this range.', size: 9 });
  } else {
    for (const pm of payload.paymentMethods) {
      lines.push({
        text: `  - ${pm.label}: ${formatRupeesPlain(pm.totalPaise)} (${pm.percentage}%, ${pm.transactionCount} tx)`,
        size: 9,
      });
    }
  }

  lines.push({ text: '', size: 8 });
  lines.push({
    text: `TRANSACTIONS (${payload.transactions.length})`,
    bold: true,
    size: 11,
  });

  if (payload.transactions.length === 0) {
    lines.push({ text: '  No transactions matching filters.', size: 9 });
  } else {
    for (const tx of payload.transactions.slice(0, 200)) {
      const cat = categoryNames.get(tx.categoryId) ?? tx.categoryId;
      const sign = tx.type === 'income' ? '+' : '-';
      const method = PAYMENT_METHOD_LABELS[tx.paymentMethod ?? 'unspecified'];
      const note = tx.note ? ` - ${tx.note.slice(0, 32)}` : '';
      lines.push({
        text: `  ${tx.date} | ${sign}${formatRupeesPlain(tx.amountPaise)} | ${cat} | ${method}${note}`,
        size: 8.5,
      });
    }
  }

  // Paginate lines (52 lines per US-Letter / A4 safe height)
  const linesPerPage = 48;
  const pages: PdfLine[][] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) {
    pages.push([{ text: 'FinTrack Report', bold: true, size: 14 }]);
  }

  // Build PDF object table
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Helvetica Regular, 4: Helvetica Bold
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  const pageObjectIds: number[] = [];
  const startObjId = 5;
  pages.forEach((_, idx) => {
    pageObjectIds.push(startObjId + idx * 2);
  });

  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`,
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
  );

  pages.forEach((pageLines, pageIdx) => {
    const pageObjId = startObjId + pageIdx * 2;
    const contentObjId = pageObjId + 1;

    const streamOps: string[] = ['BT'];
    let y = 760;
    for (const line of pageLines) {
      const font = line.bold ? '/F2' : '/F1';
      const fontSize = line.size ?? 10;
      streamOps.push(`${font} ${fontSize} Tf`);
      streamOps.push(`1 0 0 1 42 ${y} Tm`);
      streamOps.push(`(${escapePdfString(line.text)}) Tj`);
      y -= fontSize + 4.5;
    }
    streamOps.push(`ET`);
    const streamData = streamOps.join('\n');

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${streamData.length} >>\nstream\n${streamData}\nendstream\nendobj\n`,
    );
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return pdf;
}
