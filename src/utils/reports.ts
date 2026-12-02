import type {
  Category,
  EMIItem,
  PaymentMethod,
  Transaction,
} from '@/types/finance';
import {
  type CategoryBreakdownItem,
  getEMIDueDateForMonth,
  isExcludedFromLedgerTotals,
} from '@/utils/calculations';
import { formatINR } from '@/utils/currency';
import {
  addMonthsToMonthYear,
  formatDateDisplay,
  formatMonthYear,
  getDaysInMonth,
  getMonthDateBounds,
  getTodayIST,
  getWeekBoundsIST,
  parseMonthKey,
  toMonthKey,
} from '@/utils/date';

export type ReportDatePreset =
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export type ChartBucketGranularity = 'daily' | 'weekly' | 'monthly';

export type PaymentMethodBucketKey = PaymentMethod | 'unspecified';

export interface ReportDateRange {
  preset: ReportDatePreset;
  start: string;
  end: string;
  label: string;
  previousStart: string;
  previousEnd: string;
  previousLabel: string;
  elapsedDays: number;
  totalDays: number;
  bucketGranularity: ChartBucketGranularity;
}

export interface ReportFilters {
  type: 'all' | 'income' | 'expense';
  categoryId: 'all' | string;
  paymentMethod: 'all' | PaymentMethodBucketKey;
}

export interface ReportSummaryMetrics {
  totalIncomePaise: number;
  totalExpensesPaise: number;
  netCashFlowPaise: number;
  prevIncomePaise: number;
  prevExpensesPaise: number;
  prevNetCashFlowPaise: number;
  incomeChangePct: number | null;
  expenseChangePct: number | null;
  netCashFlowChangePct: number | null;
  totalEMIPaidPaise: number;
  averageDailyExpensePaise: number;
  totalTransactionsCount: number;
  incomeCount: number;
  expenseCount: number;
  highestExpenseTx: Transaction | null;
  emiBurdenPct: number;
}

export interface GroupedPeriodPoint {
  key: string;
  label: string;
  fullLabel: string;
  incomePaise: number;
  expensePaise: number;
}

export interface EMIUpcomingSchedule {
  emiId: string;
  name: string;
  emiCategory?: string;
  nextDueDate: string;
  amountPaise: number;
  paidCount: number;
  totalInstallments: number | null;
  progressPct: number | null;
  isCurrentCyclePaid: boolean;
}

export interface EMIReportAnalysis {
  periodEMIPaidPaise: number;
  overallEMIPaidPaise: number;
  upcomingEMIAmountPaise: number;
  activeEMICount: number;
  unpaidCycleCount: number;
  pendingInstallmentsCount: number | null;
  outstandingLoanPaise: number | null;
  outstandingPrincipalPaise?: number | null;
  remainingScheduledPaise?: number | null;
  emiToIncomeRatioPct: number;
  upcomingSchedules: EMIUpcomingSchedule[];
}

export interface PaymentMethodBreakdownItem {
  method: PaymentMethodBucketKey;
  label: string;
  totalPaise: number;
  incomePaise: number;
  expensePaise: number;
  transactionCount: number;
  percentage: number;
}

export interface FinancialInsight {
  id: string;
  tone: 'positive' | 'neutral' | 'attention';
  title: string;
  description: string;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethodBucketKey, string> = {
  upi: 'UPI',
  cash: 'Cash',
  debit_card: 'Debit Card',
  credit_card: 'Credit Card',
  bank_transfer: 'Bank Transfer',
  unspecified: 'Not Tagged',
};

export const PAYMENT_METHOD_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'debit_card', label: 'Debit Card' },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
];

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function parseUTCDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function formatUTCDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(dateStr: string, delta: number): string {
  const d = parseUTCDate(dateStr);
  d.setUTCDate(d.getUTCDate() + delta);
  return formatUTCDate(d);
}

export function diffDaysInclusive(start: string, end: string): number {
  if (end < start) return 0;
  const ms = parseUTCDate(end).getTime() - parseUTCDate(start).getTime();
  return Math.floor(ms / 86_400_000) + 1;
}

function computeElapsedDays(start: string, end: string, todayIST: string): number {
  if (todayIST < start) return 0;
  const effectiveEnd = todayIST < end ? todayIST : end;
  return Math.max(1, diffDaysInclusive(start, effectiveEnd));
}

function calculatePercentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

/**
 * Resolves current and previous equivalent date ranges plus chart bucket granularity.
 */
export function getReportDateRange(
  preset: ReportDatePreset,
  referenceDateIST: string = getTodayIST(),
  customStart?: string,
  customEnd?: string,
): ReportDateRange {
  const refMonthYear = parseMonthKey(referenceDateIST.slice(0, 7));

  if (preset === 'this_week') {
    const wb = getWeekBoundsIST(referenceDateIST);
    const prevStart = addDays(wb.start, -7);
    const prevEnd = addDays(wb.end, -7);
    return {
      preset,
      start: wb.start,
      end: wb.end,
      label: `${formatDateDisplay(wb.start, 'short')} – ${formatDateDisplay(wb.end, 'short')}`,
      previousStart: prevStart,
      previousEnd: prevEnd,
      previousLabel: 'Last Week',
      elapsedDays: computeElapsedDays(wb.start, wb.end, referenceDateIST),
      totalDays: 7,
      bucketGranularity: 'daily',
    };
  }

  if (preset === 'this_month') {
    const mb = getMonthDateBounds(refMonthYear.year, refMonthYear.month);
    const prevMY = addMonthsToMonthYear(refMonthYear, -1);
    const prevBounds = getMonthDateBounds(prevMY.year, prevMY.month);
    return {
      preset,
      start: mb.start,
      end: mb.end,
      label: formatMonthYear(refMonthYear.year, refMonthYear.month),
      previousStart: prevBounds.start,
      previousEnd: prevBounds.end,
      previousLabel: formatMonthYear(prevMY.year, prevMY.month, true),
      elapsedDays: computeElapsedDays(mb.start, mb.end, referenceDateIST),
      totalDays: getDaysInMonth(refMonthYear.year, refMonthYear.month),
      bucketGranularity: 'weekly',
    };
  }

  if (preset === 'last_month') {
    const lastMY = addMonthsToMonthYear(refMonthYear, -1);
    const mb = getMonthDateBounds(lastMY.year, lastMY.month);
    const prevMY = addMonthsToMonthYear(lastMY, -1);
    const prevBounds = getMonthDateBounds(prevMY.year, prevMY.month);
    return {
      preset,
      start: mb.start,
      end: mb.end,
      label: formatMonthYear(lastMY.year, lastMY.month),
      previousStart: prevBounds.start,
      previousEnd: prevBounds.end,
      previousLabel: formatMonthYear(prevMY.year, prevMY.month, true),
      elapsedDays: computeElapsedDays(mb.start, mb.end, referenceDateIST),
      totalDays: getDaysInMonth(lastMY.year, lastMY.month),
      bucketGranularity: 'weekly',
    };
  }

  if (preset === 'this_year') {
    const year = refMonthYear.year;
    const start = `${year}-01-01`;
    const end = `${year}-12-31`;
    const prevYear = year - 1;
    return {
      preset,
      start,
      end,
      label: `Year ${year}`,
      previousStart: `${prevYear}-01-01`,
      previousEnd: `${prevYear}-12-31`,
      previousLabel: `Year ${prevYear}`,
      elapsedDays: computeElapsedDays(start, end, referenceDateIST),
      totalDays: diffDaysInclusive(start, end),
      bucketGranularity: 'monthly',
    };
  }

  const rawStart = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart)
    ? customStart
    : getMonthDateBounds(refMonthYear.year, refMonthYear.month).start;
  const rawEnd = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd)
    ? customEnd
    : referenceDateIST;
  const start = rawStart <= rawEnd ? rawStart : rawEnd;
  const end = rawStart <= rawEnd ? rawEnd : rawStart;
  const spanDays = Math.max(1, diffDaysInclusive(start, end));
  const previousEnd = addDays(start, -1);
  const previousStart = addDays(previousEnd, -(spanDays - 1));
  const bucketGranularity: ChartBucketGranularity =
    spanDays <= 14 ? 'daily' : spanDays <= 95 ? 'weekly' : 'monthly';

  return {
    preset: 'custom',
    start,
    end,
    label: `${formatDateDisplay(start, 'short')} – ${formatDateDisplay(end, 'short')}`,
    previousStart,
    previousEnd,
    previousLabel: 'Previous Range',
    elapsedDays: computeElapsedDays(start, end, referenceDateIST),
    totalDays: spanDays,
    bucketGranularity,
  };
}

export function filterTransactionsForRange(
  transactions: Transaction[],
  start: string,
  end: string,
  filters?: Partial<ReportFilters>,
): Transaction[] {
  const typeFilter = filters?.type ?? 'all';
  const categoryFilter = filters?.categoryId ?? 'all';
  const methodFilter = filters?.paymentMethod ?? 'all';

  return transactions.filter((tx) => {
    if (isExcludedFromLedgerTotals(tx)) return false;
    if (tx.date < start || tx.date > end) return false;
    if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
    if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) {
      return false;
    }
    if (methodFilter !== 'all') {
      const txMethod: PaymentMethodBucketKey = tx.paymentMethod ?? 'unspecified';
      if (txMethod !== methodFilter) return false;
    }
    return true;
  });
}

function sumDeduplicatedEMIPaise(transactions: Transaction[]): number {
  const seenInstallments = new Set<string>();
  let total = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.emiId) continue;
    const key = tx.emiInstallmentKey
      ? `${tx.emiId}::${tx.emiInstallmentKey}`
      : tx.id;
    if (seenInstallments.has(key)) continue;
    seenInstallments.add(key);
    total += tx.amountPaise;
  }

  return total;
}

export function calculateReportSummaryMetrics(
  currentTxs: Transaction[],
  previousTxs: Transaction[],
  elapsedDays: number,
): ReportSummaryMetrics {
  let totalIncomePaise = 0;
  let totalExpensesPaise = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let highestExpenseTx: Transaction | null = null;

  for (const tx of currentTxs) {
    if (tx.type === 'income') {
      totalIncomePaise += tx.amountPaise;
      incomeCount += 1;
    } else {
      totalExpensesPaise += tx.amountPaise;
      expenseCount += 1;
      if (!highestExpenseTx || tx.amountPaise > highestExpenseTx.amountPaise) {
        highestExpenseTx = tx;
      }
    }
  }

  let prevIncomePaise = 0;
  let prevExpensesPaise = 0;
  for (const tx of previousTxs) {
    if (tx.type === 'income') {
      prevIncomePaise += tx.amountPaise;
    } else {
      prevExpensesPaise += tx.amountPaise;
    }
  }

  const netCashFlowPaise = totalIncomePaise - totalExpensesPaise;
  const prevNetCashFlowPaise = prevIncomePaise - prevExpensesPaise;
  const totalEMIPaidPaise = sumDeduplicatedEMIPaise(currentTxs);
  const averageDailyExpensePaise =
    elapsedDays > 0 ? Math.round(totalExpensesPaise / elapsedDays) : 0;
  const emiBurdenPct =
    totalIncomePaise > 0
      ? Math.round((totalEMIPaidPaise / totalIncomePaise) * 1000) / 10
      : 0;

  return {
    totalIncomePaise,
    totalExpensesPaise,
    netCashFlowPaise,
    prevIncomePaise,
    prevExpensesPaise,
    prevNetCashFlowPaise,
    incomeChangePct: calculatePercentChange(totalIncomePaise, prevIncomePaise),
    expenseChangePct: calculatePercentChange(
      totalExpensesPaise,
      prevExpensesPaise,
    ),
    netCashFlowChangePct: calculatePercentChange(
      netCashFlowPaise,
      prevNetCashFlowPaise,
    ),
    totalEMIPaidPaise,
    averageDailyExpensePaise,
    totalTransactionsCount: currentTxs.length,
    incomeCount,
    expenseCount,
    highestExpenseTx,
    emiBurdenPct,
  };
}

/**
 * Aggregates transactions into daily, weekly, or monthly buckets covering the full date range.
 */
export function calculateGroupedPeriodSeries(
  transactions: Transaction[],
  range: ReportDateRange,
): GroupedPeriodPoint[] {
  const buckets: GroupedPeriodPoint[] = [];
  const bucketIndex = new Map<string, number>();

  if (range.bucketGranularity === 'daily') {
    const total = diffDaysInclusive(range.start, range.end);
    for (let i = 0; i < total; i++) {
      const dateStr = addDays(range.start, i);
      const day = parseUTCDate(dateStr);
      const weekday = new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        weekday: 'short',
      }).format(day);
      const label = total <= 7 ? weekday : `${dateStr.slice(8, 10)}`;
      bucketIndex.set(dateStr, buckets.length);
      buckets.push({
        key: dateStr,
        label,
        fullLabel: formatDateDisplay(dateStr, 'medium'),
        incomePaise: 0,
        expensePaise: 0,
      });
    }

    for (const tx of transactions) {
      const idx = bucketIndex.get(tx.date);
      if (idx === undefined) continue;
      if (tx.type === 'income') {
        buckets[idx].incomePaise += tx.amountPaise;
      } else {
        buckets[idx].expensePaise += tx.amountPaise;
      }
    }
    return buckets;
  }

  if (range.bucketGranularity === 'monthly') {
    const startYear = parseInt(range.start.slice(0, 4), 10);
    const startMonth = parseInt(range.start.slice(5, 7), 10);
    const endYear = parseInt(range.end.slice(0, 4), 10);
    const endMonth = parseInt(range.end.slice(5, 7), 10);

    let y = startYear;
    let m = startMonth;
    while (y < endYear || (y === endYear && m <= endMonth)) {
      const key = toMonthKey(y, m);
      bucketIndex.set(key, buckets.length);
      buckets.push({
        key,
        label: MONTH_SHORT[m - 1] ?? key,
        fullLabel: formatMonthYear(y, m),
        incomePaise: 0,
        expensePaise: 0,
      });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }

    for (const tx of transactions) {
      const idx = bucketIndex.get(tx.date.slice(0, 7));
      if (idx === undefined) continue;
      if (tx.type === 'income') {
        buckets[idx].incomePaise += tx.amountPaise;
      } else {
        buckets[idx].expensePaise += tx.amountPaise;
      }
    }
    return buckets;
  }

  // Weekly 7-day buckets from range.start..range.end
  const totalDays = Math.max(1, diffDaysInclusive(range.start, range.end));
  const weekStarts: { start: string; end: string }[] = [];
  for (let offset = 0; offset < totalDays; offset += 7) {
    const wStart = addDays(range.start, offset);
    const wEnd = addDays(wStart, 6);
    const clampedEnd = wEnd <= range.end ? wEnd : range.end;
    const idx = buckets.length;
    weekStarts.push({ start: wStart, end: clampedEnd });
    buckets.push({
      key: `${wStart}_${clampedEnd}`,
      label: `W${idx + 1}`,
      fullLabel: `${formatDateDisplay(wStart, 'short')} – ${formatDateDisplay(clampedEnd, 'short')}`,
      incomePaise: 0,
      expensePaise: 0,
    });
  }

  for (const tx of transactions) {
    const idx = weekStarts.findIndex(
      (w) => tx.date >= w.start && tx.date <= w.end,
    );
    if (idx === -1) continue;
    if (tx.type === 'income') {
      buckets[idx].incomePaise += tx.amountPaise;
    } else {
      buckets[idx].expensePaise += tx.amountPaise;
    }
  }

  return buckets;
}

export function calculateEMIReportAnalysis(
  emis: EMIItem[],
  periodTransactions: Transaction[],
  totalIncomePaise: number,
  referenceDateIST: string = getTodayIST(),
): EMIReportAnalysis {
  const periodEMIPaidPaise = sumDeduplicatedEMIPaise(periodTransactions);
  const currentMonthKey = referenceDateIST.slice(0, 7);
  const refMY = parseMonthKey(currentMonthKey);

  let overallEMIPaidPaise = 0;
  let upcomingEMIAmountPaise = 0;
  let unpaidCycleCount = 0;
  let hasConfiguredTenure = false;
  let pendingInstallmentsSum = 0;
  let hasConfiguredLoan = false;
  let outstandingLoanSum = 0;

  const activeEMIs = emis.filter((e) => e.status === 'active');
  const upcomingSchedules: EMIUpcomingSchedule[] = [];

  for (const emi of emis) {
    const paidForEmi = emi.payments.reduce((sum, p) => sum + p.amountPaise, 0);
    overallEMIPaidPaise += paidForEmi;

    if (emi.status !== 'active') continue;

    if (emi.totalInstallments !== null) {
      hasConfiguredTenure = true;
      pendingInstallmentsSum += Math.max(
        0,
        emi.totalInstallments - emi.payments.length,
      );
    }

    if (emi.totalLoanPaise !== null) {
      hasConfiguredLoan = true;
      outstandingLoanSum += Math.max(0, emi.totalLoanPaise - paidForEmi);
    }

    const isCurrentCyclePaid = emi.payments.some(
      (p) => p.installmentKey === currentMonthKey,
    );
    const targetMY = isCurrentCyclePaid
      ? addMonthsToMonthYear(refMY, 1)
      : refMY;
    const nextDueDate = getEMIDueDateForMonth(
      emi.dueDay,
      targetMY.year,
      targetMY.month,
    );

    if (!isCurrentCyclePaid) {
      upcomingEMIAmountPaise += emi.monthlyInstallmentPaise;
      unpaidCycleCount += 1;
    }

    const progressPct =
      emi.totalInstallments && emi.totalInstallments > 0
        ? Math.min(
            100,
            Math.round((emi.payments.length / emi.totalInstallments) * 1000) /
              10,
          )
        : null;

    upcomingSchedules.push({
      emiId: emi.id,
      name: emi.name,
      emiCategory: emi.emiCategory,
      nextDueDate,
      amountPaise: emi.monthlyInstallmentPaise,
      paidCount: emi.payments.length,
      totalInstallments: emi.totalInstallments,
      progressPct,
      isCurrentCyclePaid,
    });
  }

  upcomingSchedules.sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));

  const emiToIncomeRatioPct =
    totalIncomePaise > 0
      ? Math.round((periodEMIPaidPaise / totalIncomePaise) * 1000) / 10
      : 0;

  return {
    periodEMIPaidPaise,
    overallEMIPaidPaise,
    upcomingEMIAmountPaise,
    activeEMICount: activeEMIs.length,
    unpaidCycleCount,
    pendingInstallmentsCount: hasConfiguredTenure ? pendingInstallmentsSum : null,
    outstandingLoanPaise: hasConfiguredLoan ? outstandingLoanSum : null,
    emiToIncomeRatioPct,
    upcomingSchedules,
  };
}

export function calculatePaymentMethodBreakdown(
  transactions: Transaction[],
): PaymentMethodBreakdownItem[] {
  const stats = new Map<
    PaymentMethodBucketKey,
    { total: number; income: number; expense: number; count: number }
  >();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (isExcludedFromLedgerTotals(tx)) continue;
    const key: PaymentMethodBucketKey = tx.paymentMethod ?? 'unspecified';
    grandTotal += tx.amountPaise;
    const prev = stats.get(key) ?? {
      total: 0,
      income: 0,
      expense: 0,
      count: 0,
    };
    prev.total += tx.amountPaise;
    if (tx.type === 'income') {
      prev.income += tx.amountPaise;
    } else {
      prev.expense += tx.amountPaise;
    }
    prev.count += 1;
    stats.set(key, prev);
  }

  const items: PaymentMethodBreakdownItem[] = [];
  for (const [method, val] of stats.entries()) {
    items.push({
      method,
      label: PAYMENT_METHOD_LABELS[method],
      totalPaise: val.total,
      incomePaise: val.income,
      expensePaise: val.expense,
      transactionCount: val.count,
      percentage:
        grandTotal > 0 ? Math.round((val.total / grandTotal) * 1000) / 10 : 0,
    });
  }

  return items.sort((a, b) => b.totalPaise - a.totalPaise);
}

/**
 * Generates concise, strictly data-backed financial insights.
 */
export function generateFinancialInsights(params: {
  summary: ReportSummaryMetrics;
  expenseBreakdown: CategoryBreakdownItem[];
  incomeBreakdown: CategoryBreakdownItem[];
  emiAnalysis: EMIReportAnalysis;
  previousLabel: string;
  hideBalances?: boolean;
}): FinancialInsight[] {
  const {
    summary,
    expenseBreakdown,
    incomeBreakdown,
    emiAnalysis,
    previousLabel,
    hideBalances = false,
  } = params;

  const insights: FinancialInsight[] = [];

  if (summary.expenseChangePct !== null && summary.prevExpensesPaise > 0) {
    const absPct = Math.abs(summary.expenseChangePct);
    if (summary.expenseChangePct < 0) {
      insights.push({
        id: 'expense-delta',
        tone: 'positive',
        title: `Expenses down ${absPct}% vs ${previousLabel}`,
        description: `Spent ${formatINR(summary.totalExpensesPaise, { hideValue: hideBalances })} compared to ${formatINR(summary.prevExpensesPaise, { hideValue: hideBalances })} previously.`,
      });
    } else if (summary.expenseChangePct > 0) {
      insights.push({
        id: 'expense-delta',
        tone: 'attention',
        title: `Expenses up ${absPct}% vs ${previousLabel}`,
        description: `Spent ${formatINR(summary.totalExpensesPaise, { hideValue: hideBalances })} compared to ${formatINR(summary.prevExpensesPaise, { hideValue: hideBalances })} previously.`,
      });
    } else {
      insights.push({
        id: 'expense-delta',
        tone: 'neutral',
        title: `Expenses matched ${previousLabel}`,
        description: `Total spending stayed steady at ${formatINR(summary.totalExpensesPaise, { hideValue: hideBalances })}.`,
      });
    }
  }

  if (expenseBreakdown.length > 0) {
    const topExpense = expenseBreakdown[0];
    insights.push({
      id: 'top-expense',
      tone: 'neutral',
      title: `${topExpense.categoryName} is your highest expense (${topExpense.percentage}%)`,
      description: `${formatINR(topExpense.totalPaise, { hideValue: hideBalances })} across ${topExpense.transactionCount} ${topExpense.transactionCount === 1 ? 'transaction' : 'transactions'}.`,
    });
  }

  if (incomeBreakdown.length > 0) {
    const topIncome = incomeBreakdown[0];
    insights.push({
      id: 'top-income',
      tone: 'positive',
      title: `${topIncome.categoryName} contributed ${topIncome.percentage}% of income`,
      description: `Received ${formatINR(topIncome.totalPaise, { hideValue: hideBalances })} from ${topIncome.categoryName} in this period.`,
    });
  }

  if (emiAnalysis.periodEMIPaidPaise > 0 && summary.totalIncomePaise > 0) {
    insights.push({
      id: 'emi-burden',
      tone: emiAnalysis.emiToIncomeRatioPct >= 35 ? 'attention' : 'neutral',
      title: `EMI payments equal ${emiAnalysis.emiToIncomeRatioPct}% of period income`,
      description: `${formatINR(emiAnalysis.periodEMIPaidPaise, { hideValue: hideBalances })} paid toward EMIs out of ${formatINR(summary.totalIncomePaise, { hideValue: hideBalances })} earned.`,
    });
  }

  if (summary.averageDailyExpensePaise > 0) {
    insights.push({
      id: 'daily-avg',
      tone: 'neutral',
      title: `Average daily spend is ${formatINR(summary.averageDailyExpensePaise, { hideValue: hideBalances })}`,
      description: `Calculated across the elapsed days in this reporting period.`,
    });
  }

  return insights;
}

export function buildCategoryMap(categories: Category[]): Map<string, Category> {
  return new Map(categories.map((c) => [c.id, c]));
}
