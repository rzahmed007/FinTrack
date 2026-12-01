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

function truncateText(text: string, maxChars: number): string {
  const clean = toAsciiSafe(text).trim();
  if (clean.length <= maxChars) return clean;
  if (maxChars <= 3) return clean.slice(0, maxChars);
  return `${clean.slice(0, maxChars - 3)}...`;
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

interface GridColumn {
  title: string;
  width: number;
  align?: 'left' | 'right';
}

interface GridCell {
  text: string;
  bold?: boolean;
  barPct?: number;
}

/**
 * Generates a grid-structured, monochrome multi-page PDF 1.4 financial report:
 * - Summary KPI 4-box grid
 * - Where You Spent Most (top spending categories with visual % bars)
 * - Expense Categories Grid (how much paid per category)
 * - Income Sources Grid (where money came from)
 * - Payment Methods Grid
 * - Transactions Ledger Grid
 */
export function buildReportPDF(payload: ReportExportPayload): string {
  const PAGE_W = 595;
  const PAGE_H = 842;
  const MARGIN_X = 36;
  const CONTENT_W = PAGE_W - MARGIN_X * 2; // 523
  const BOTTOM_LIMIT = 790;

  const categoryNames = new Map(payload.categories.map((c) => [c.id, c.name]));
  const pages: string[][] = [[]];
  let cursorY = 36;

  const currentOps = () => pages[pages.length - 1];
  const pdfY = (topY: number) => PAGE_H - topY;

  const addNewPage = () => {
    pages.push([]);
    cursorY = 40;
  };

  const ensureSpace = (heightNeeded: number) => {
    if (cursorY + heightNeeded > BOTTOM_LIMIT) {
      addNewPage();
    }
  };

  const drawBox = (
    x: number,
    topY: number,
    w: number,
    h: number,
    opts?: { fillGray?: number; strokeGray?: number; lineWidth?: number },
  ) => {
    const ops = currentOps();
    const y = PAGE_H - topY - h;
    if (opts?.fillGray !== undefined && opts?.strokeGray !== undefined) {
      ops.push(
        `${opts.fillGray} g ${opts.strokeGray} G ${opts.lineWidth ?? 0.6} w ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re B`,
      );
    } else if (opts?.fillGray !== undefined) {
      ops.push(
        `${opts.fillGray} g ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`,
      );
    } else {
      ops.push(
        `${opts?.strokeGray ?? 0.82} G ${opts?.lineWidth ?? 0.6} w ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`,
      );
    }
  };

  const drawLine = (
    x1: number,
    topY1: number,
    x2: number,
    topY2: number,
    strokeGray = 0.85,
    lineWidth = 0.5,
  ) => {
    currentOps().push(
      `${strokeGray} G ${lineWidth} w ${x1.toFixed(1)} ${pdfY(topY1).toFixed(1)} m ${x2.toFixed(1)} ${pdfY(topY2).toFixed(1)} l S`,
    );
  };

  const estimateWidth = (text: string, size: number, bold: boolean) =>
    text.length * size * (bold ? 0.55 : 0.51);

  const drawText = (
    text: string,
    x: number,
    topBaselineY: number,
    opts?: {
      bold?: boolean;
      size?: number;
      gray?: number;
      align?: 'left' | 'right';
    },
  ) => {
    const size = opts?.size ?? 9;
    const bold = Boolean(opts?.bold);
    const font = bold ? '/F2' : '/F1';
    const gray = opts?.gray ?? 0.1;
    const safe = toAsciiSafe(text);
    const drawX =
      opts?.align === 'right'
        ? x - estimateWidth(safe, size, bold)
        : x;

    currentOps().push(
      `BT ${gray} g ${font} ${size} Tf 1 0 0 1 ${drawX.toFixed(1)} ${pdfY(topBaselineY).toFixed(1)} Tm (${escapePdfString(safe)}) Tj ET`,
    );
  };

  const drawProgressBar = (
    x: number,
    topY: number,
    w: number,
    h: number,
    pct: number,
  ) => {
    drawBox(x, topY, w, h, { fillGray: 0.9 });
    const clamped = Math.max(0, Math.min(100, pct));
    if (clamped > 0) {
      const fillW = Math.max(2, (w * clamped) / 100);
      drawBox(x, topY, fillW, h, { fillGray: 0.12 });
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(34);
    drawText(title, MARGIN_X, cursorY + 12, { bold: true, size: 11, gray: 0.08 });
    if (subtitle) {
      drawText(subtitle, PAGE_W - MARGIN_X, cursorY + 12, {
        size: 8.5,
        gray: 0.45,
        align: 'right',
      });
    }
    cursorY += 18;
  };

  const drawTableGrid = (params: {
    title: string;
    subtitle: string;
    columns: GridColumn[];
    rows: GridCell[][];
    footerRow?: GridCell[];
    emptyText: string;
  }) => {
    const { title, subtitle, columns, rows, footerRow, emptyText } = params;
    const headerH = 22;
    const rowH = 21;

    drawSectionHeading(title, subtitle);

    if (rows.length === 0) {
      ensureSpace(30);
      drawBox(MARGIN_X, cursorY, CONTENT_W, 26, {
        fillGray: 0.97,
        strokeGray: 0.85,
      });
      drawText(emptyText, MARGIN_X + 10, cursorY + 16, {
        size: 8.5,
        gray: 0.42,
      });
      cursorY += 36;
      return;
    }

    const drawHeaderRow = () => {
      drawBox(MARGIN_X, cursorY, CONTENT_W, headerH, {
        fillGray: 0.1,
        strokeGray: 0.1,
      });
      let colX = MARGIN_X;
      columns.forEach((col, cIdx) => {
        if (cIdx > 0) {
          drawLine(colX, cursorY, colX, cursorY + headerH, 0.28, 0.5);
        }
        const pad = 7;
        const textX =
          col.align === 'right' ? colX + col.width - pad : colX + pad;
        drawText(col.title, textX, cursorY + 14.5, {
          bold: true,
          size: 8,
          gray: 1,
          align: col.align ?? 'left',
        });
        colX += col.width;
      });
      cursorY += headerH;
    };

    ensureSpace(headerH + rowH);
    drawHeaderRow();

    rows.forEach((cells, rIdx) => {
      if (cursorY + rowH > BOTTOM_LIMIT) {
        addNewPage();
        drawSectionHeading(`${title} (cont.)`);
        drawHeaderRow();
      }

      const isStriped = rIdx % 2 === 1;
      drawBox(MARGIN_X, cursorY, CONTENT_W, rowH, {
        fillGray: isStriped ? 0.97 : 1,
        strokeGray: 0.84,
      });

      let colX = MARGIN_X;
      columns.forEach((col, cIdx) => {
        if (cIdx > 0) {
          drawLine(colX, cursorY, colX, cursorY + rowH, 0.88, 0.5);
        }
        const cell = cells[cIdx] ?? { text: '' };
        const pad = 7;
        const maxChars = Math.max(4, Math.floor((col.width - 12) / 4.6));

        if (cell.barPct !== undefined && col.width >= 90) {
          const barW = col.width - 54;
          drawProgressBar(colX + pad, cursorY + 8, barW, 5, cell.barPct);
          drawText(cell.text, colX + col.width - pad, cursorY + 13.5, {
            bold: cell.bold,
            size: 8,
            gray: 0.2,
            align: 'right',
          });
        } else {
          const textX =
            col.align === 'right' ? colX + col.width - pad : colX + pad;
          drawText(truncateText(cell.text, maxChars), textX, cursorY + 13.5, {
            bold: cell.bold,
            size: 8.2,
            gray: 0.12,
            align: col.align ?? 'left',
          });
        }
        colX += col.width;
      });

      cursorY += rowH;
    });

    if (footerRow) {
      ensureSpace(rowH);
      drawBox(MARGIN_X, cursorY, CONTENT_W, rowH, {
        fillGray: 0.93,
        strokeGray: 0.72,
      });
      let colX = MARGIN_X;
      columns.forEach((col, cIdx) => {
        if (cIdx > 0) {
          drawLine(colX, cursorY, colX, cursorY + rowH, 0.78, 0.5);
        }
        const cell = footerRow[cIdx] ?? { text: '' };
        const pad = 7;
        const textX =
          col.align === 'right' ? colX + col.width - pad : colX + pad;
        drawText(cell.text, textX, cursorY + 13.5, {
          bold: true,
          size: 8.4,
          gray: 0.08,
          align: col.align ?? 'left',
        });
        colX += col.width;
      });
      cursorY += rowH;
    }

    cursorY += 14;
  };

  // 1. Header Banner
  drawBox(MARGIN_X, cursorY, CONTENT_W, 54, { fillGray: 0.06, strokeGray: 0.06 });
  drawText('FINTRACK FINANCIAL REPORT', MARGIN_X + 16, cursorY + 23, {
    bold: true,
    size: 14,
    gray: 1,
  });
  drawText(
    'Categories, Income Sources & Spending Breakdown',
    MARGIN_X + 16,
    cursorY + 39,
    { size: 8.5, gray: 0.78 },
  );
  drawText(payload.range.label, PAGE_W - MARGIN_X - 14, cursorY + 23, {
    bold: true,
    size: 10,
    gray: 1,
    align: 'right',
  });
  drawText(
    `${payload.range.start} to ${payload.range.end}`,
    PAGE_W - MARGIN_X - 14,
    cursorY + 39,
    { size: 8, gray: 0.78, align: 'right' },
  );
  cursorY += 68;

  // 2. KPI Summary 4-Box Grid
  const kpiGap = 8;
  const kpiW = (CONTENT_W - kpiGap * 3) / 4;
  const kpiH = 52;
  const kpis = [
    {
      label: 'NET CASH FLOW',
      value: formatRupeesPlain(payload.summary.netCashFlowPaise),
      sub: `${payload.summary.totalTransactionsCount} total tx`,
      dark: true,
    },
    {
      label: 'TOTAL INCOME',
      value: formatRupeesPlain(payload.summary.totalIncomePaise),
      sub: `${payload.summary.incomeCount} entries`,
      dark: false,
    },
    {
      label: 'TOTAL EXPENSES',
      value: formatRupeesPlain(payload.summary.totalExpensesPaise),
      sub: `${payload.summary.expenseCount} entries`,
      dark: false,
    },
    {
      label: 'AVG DAILY / EMI',
      value: formatRupeesPlain(payload.summary.averageDailyExpensePaise),
      sub: `EMI: ${formatRupeesPlain(payload.emiAnalysis.periodEMIPaidPaise)}`,
      dark: false,
    },
  ];

  kpis.forEach((card, idx) => {
    const x = MARGIN_X + idx * (kpiW + kpiGap);
    drawBox(x, cursorY, kpiW, kpiH, {
      fillGray: card.dark ? 0.1 : 0.98,
      strokeGray: card.dark ? 0.1 : 0.84,
    });
    drawText(card.label, x + 10, cursorY + 15, {
      bold: true,
      size: 7.2,
      gray: card.dark ? 0.76 : 0.45,
    });
    drawText(truncateText(card.value, 18), x + 10, cursorY + 32, {
      bold: true,
      size: 10,
      gray: card.dark ? 1 : 0.08,
    });
    drawText(truncateText(card.sub, 22), x + 10, cursorY + 44, {
      size: 7.2,
      gray: card.dark ? 0.72 : 0.45,
    });
  });
  cursorY += kpiH + 18;

  // 3. Where You Spent Most (Top 3 Highlight Grid)
  drawSectionHeading(
    'WHERE YOU SPENT MOST',
    payload.expenseBreakdown.length > 0
      ? `Top category: ${payload.expenseBreakdown[0].categoryName} (${payload.expenseBreakdown[0].percentage}%)`
      : 'No expenses in range',
  );
  if (payload.expenseBreakdown.length > 0) {
    const topThree = payload.expenseBreakdown.slice(0, 3);
    const spotGap = 8;
    const spotW = (CONTENT_W - spotGap * 2) / 3;
    const spotH = 54;
    ensureSpace(spotH + 14);

    topThree.forEach((item, idx) => {
      const x = MARGIN_X + idx * (spotW + spotGap);
      drawBox(x, cursorY, spotW, spotH, { fillGray: 0.97, strokeGray: 0.82 });
      drawText(`#${idx + 1} ${truncateText(item.categoryName, 18)}`, x + 10, cursorY + 15, {
        bold: true,
        size: 8.8,
        gray: 0.08,
      });
      drawText(formatRupeesPlain(item.totalPaise), x + 10, cursorY + 30, {
        bold: true,
        size: 9.8,
        gray: 0.1,
      });
      drawProgressBar(x + 10, cursorY + 38, spotW - 56, 5, item.percentage);
      drawText(`${item.percentage}%`, x + spotW - 10, cursorY + 43, {
        bold: true,
        size: 7.8,
        gray: 0.3,
        align: 'right',
      });
    });
    cursorY += spotH + 16;
  } else {
    ensureSpace(30);
    drawBox(MARGIN_X, cursorY, CONTENT_W, 24, { fillGray: 0.97, strokeGray: 0.85 });
    drawText('No expense categories found in this reporting period.', MARGIN_X + 10, cursorY + 15, {
      size: 8.5,
      gray: 0.42,
    });
    cursorY += 34;
  }

  // 4. Expense Categories Grid
  drawTableGrid({
    title: 'EXPENSE CATEGORIES BREAKDOWN',
    subtitle: 'How much paid per category',
    columns: [
      { title: '#', width: 26 },
      { title: 'Category', width: 155 },
      { title: 'Type', width: 68 },
      { title: 'Tx', width: 36, align: 'right' },
      { title: 'Share (%)', width: 126, align: 'right' },
      { title: 'Paid (INR)', width: 112, align: 'right' },
    ],
    rows: payload.expenseBreakdown.map((item, idx) => [
      { text: String(idx + 1) },
      { text: item.categoryName, bold: true },
      { text: item.expenseGroup === 'fixed' ? 'Fixed' : 'Personal' },
      { text: String(item.transactionCount) },
      { text: `${item.percentage}%`, barPct: item.percentage },
      { text: formatRupeesPlain(item.totalPaise), bold: true },
    ]),
    footerRow:
      payload.expenseBreakdown.length > 0
        ? [
            { text: '' },
            { text: 'TOTAL EXPENSES' },
            { text: '' },
            { text: String(payload.summary.expenseCount) },
            { text: '100%' },
            { text: formatRupeesPlain(payload.summary.totalExpensesPaise) },
          ]
        : undefined,
    emptyText: 'No expense entries in this range.',
  });

  // 5. Income Sources Grid (Where Money Came From)
  drawTableGrid({
    title: 'INCOME SOURCES (WHERE MONEY CAME FROM)',
    subtitle: 'Salary, Parents, Relatives & other inflows',
    columns: [
      { title: '#', width: 26 },
      { title: 'Income Source', width: 223 },
      { title: 'Tx', width: 36, align: 'right' },
      { title: 'Share (%)', width: 126, align: 'right' },
      { title: 'Received (INR)', width: 112, align: 'right' },
    ],
    rows: payload.incomeBreakdown.map((item, idx) => [
      { text: String(idx + 1) },
      { text: item.categoryName, bold: true },
      { text: String(item.transactionCount) },
      { text: `${item.percentage}%`, barPct: item.percentage },
      { text: formatRupeesPlain(item.totalPaise), bold: true },
    ]),
    footerRow:
      payload.incomeBreakdown.length > 0
        ? [
            { text: '' },
            { text: 'TOTAL INCOME' },
            { text: String(payload.summary.incomeCount) },
            { text: '100%' },
            { text: formatRupeesPlain(payload.summary.totalIncomePaise) },
          ]
        : undefined,
    emptyText: 'No income entries recorded in this range.',
  });

  // 6. Payment Method Grid
  drawTableGrid({
    title: 'PAYMENT METHODS',
    subtitle: 'Channel breakdown',
    columns: [
      { title: '#', width: 26 },
      { title: 'Payment Method', width: 223 },
      { title: 'Tx', width: 36, align: 'right' },
      { title: 'Share (%)', width: 126, align: 'right' },
      { title: 'Total (INR)', width: 112, align: 'right' },
    ],
    rows: payload.paymentMethods.map((pm, idx) => [
      { text: String(idx + 1) },
      { text: pm.label, bold: true },
      { text: String(pm.transactionCount) },
      { text: `${pm.percentage}%`, barPct: pm.percentage },
      { text: formatRupeesPlain(pm.totalPaise), bold: true },
    ]),
    emptyText: 'No transactions found for payment methods.',
  });

  // 7. Transactions Ledger Grid
  drawTableGrid({
    title: 'TRANSACTION LEDGER',
    subtitle: `${payload.transactions.length} recorded transaction(s)`,
    columns: [
      { title: 'Date', width: 68 },
      { title: 'Type', width: 52 },
      { title: 'Category', width: 106 },
      { title: 'Method', width: 74 },
      { title: 'Note', width: 123 },
      { title: 'Amount (INR)', width: 100, align: 'right' },
    ],
    rows: payload.transactions.slice(0, 200).map((tx) => {
      const sign = tx.type === 'income' ? '+' : '-';
      return [
        { text: tx.date },
        { text: tx.type === 'income' ? 'Income' : 'Expense' },
        { text: categoryNames.get(tx.categoryId) ?? tx.categoryId, bold: true },
        { text: PAYMENT_METHOD_LABELS[tx.paymentMethod ?? 'unspecified'] },
        { text: tx.note || '-' },
        { text: `${sign}${formatRupeesPlain(tx.amountPaise)}`, bold: true },
      ];
    }),
    emptyText: 'No transactions matching the selected filters.',
  });

  // Footer on every page
  pages.forEach((ops, idx) => {
    const footerText = `FinTrack Report  |  ${toAsciiSafe(payload.range.label)}  |  Page ${idx + 1} of ${pages.length}`;
    ops.push(
      `0.85 G 0.5 w ${MARGIN_X} ${PAGE_H - 806} m ${PAGE_W - MARGIN_X} ${PAGE_H - 806} l S`,
    );
    ops.push(
      `BT 0.45 g /F1 7.5 Tf 1 0 0 1 ${MARGIN_X} ${PAGE_H - 820} Tm (${escapePdfString(footerText)}) Tj ET`,
    );
  });

  // Build PDF object table
  const objects: string[] = [];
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

  pages.forEach((pageOps, pageIdx) => {
    const pageObjId = startObjId + pageIdx * 2;
    const contentObjId = pageObjId + 1;
    const streamData = pageOps.join('\n');

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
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
