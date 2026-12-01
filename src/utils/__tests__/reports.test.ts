import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_USER_ID } from '@/data/defaults';
import {
  buildReportCSV,
  buildReportExcelXML,
  buildReportPDF,
} from '@/services/reportExportService';
import type { EMIItem, Transaction } from '@/types/finance';
import {
  calculateExpenseBreakdown,
  calculateIncomeBreakdown,
} from '@/utils/calculations';
import {
  calculateEMIReportAnalysis,
  calculateGroupedPeriodSeries,
  calculatePaymentMethodBreakdown,
  calculateReportSummaryMetrics,
  filterTransactionsForRange,
  generateFinancialInsights,
  getReportDateRange,
} from '@/utils/reports';

const tx = (overrides: Partial<Transaction>): Transaction => ({
  id: 'tx_1',
  userId: DEFAULT_USER_ID,
  type: 'expense',
  amountPaise: 10000,
  categoryId: 'food',
  date: '2026-12-02',
  createdAt: '2026-12-02T10:00:00Z',
  updatedAt: '2026-12-02T10:00:00Z',
  ...overrides,
});

describe('Reports financial calculation engine', () => {
  it('computes accurate period bounds, previous equivalent period, and elapsed days', () => {
    const monthRange = getReportDateRange('this_month', '2026-12-10');
    expect(monthRange.start).toBe('2026-12-01');
    expect(monthRange.end).toBe('2026-12-31');
    expect(monthRange.previousStart).toBe('2026-11-01');
    expect(monthRange.previousEnd).toBe('2026-11-30');
    expect(monthRange.elapsedDays).toBe(10);
    expect(monthRange.bucketGranularity).toBe('weekly');

    const weekRange = getReportDateRange('this_week', '2026-12-02');
    expect(weekRange.start).toBe('2026-11-30');
    expect(weekRange.end).toBe('2026-12-06');
    expect(weekRange.previousStart).toBe('2026-11-23');
    expect(weekRange.previousEnd).toBe('2026-11-29');
    expect(weekRange.bucketGranularity).toBe('daily');
  });

  it('excludes internal transfers and prevents double counting EMI installments', () => {
    const transactions: Transaction[] = [
      tx({ id: 'i1', type: 'income', categoryId: 'salary', amountPaise: 5000000, paymentMethod: 'bank_transfer' }),
      tx({ id: 'e1', type: 'expense', categoryId: 'food', amountPaise: 100000, paymentMethod: 'upi' }),
      // Duplicate EMI installment key must only count once in EMI paid
      tx({
        id: 'e2',
        type: 'expense',
        categoryId: 'other_expenses',
        amountPaise: 500000,
        emiId: 'emi_1',
        emiInstallmentKey: '2026-12',
        paymentMethod: 'upi',
      }),
      tx({
        id: 'e2_dup',
        type: 'expense',
        categoryId: 'other_expenses',
        amountPaise: 500000,
        emiId: 'emi_1',
        emiInstallmentKey: '2026-12',
        paymentMethod: 'upi',
      }),
      // Internal account transfer must be excluded
      tx({
        id: 'tr1',
        type: 'expense',
        categoryId: 'other_expenses',
        amountPaise: 900000,
        isInternalTransfer: true,
      }),
    ];

    const range = getReportDateRange('this_month', '2026-12-10');
    const filtered = filterTransactionsForRange(
      transactions,
      range.start,
      range.end,
    );
    expect(filtered.some((t) => t.id === 'tr1')).toBe(false);

    const metrics = calculateReportSummaryMetrics(filtered, [], range.elapsedDays);
    expect(metrics.totalIncomePaise).toBe(5000000);
    expect(metrics.totalEMIPaidPaise).toBe(500000);
    expect(metrics.emiBurdenPct).toBe(10);
    expect(metrics.expenseChangePct).toBeNull();
    expect(metrics.averageDailyExpensePaise).toBe(110000);
  });

  it('computes period-over-period percentage change, payment methods, grouped bars, and insights safely', () => {
    const currentTxs: Transaction[] = [
      tx({ id: 'i1', type: 'income', categoryId: 'salary', amountPaise: 4000000, date: '2026-12-01', paymentMethod: 'bank_transfer' }),
      tx({ id: 'i2', type: 'income', categoryId: 'relatives', amountPaise: 1000000, date: '2026-12-02', paymentMethod: 'upi' }),
      tx({ id: 'e1', type: 'expense', categoryId: 'food', amountPaise: 300000, date: '2026-12-02', paymentMethod: 'upi' }),
      tx({ id: 'e2', type: 'expense', categoryId: 'shopping', amountPaise: 100000, date: '2026-12-03', paymentMethod: 'credit_card' }),
    ];
    const prevTxs: Transaction[] = [
      tx({ id: 'p1', type: 'expense', categoryId: 'food', amountPaise: 500000, date: '2026-11-10', paymentMethod: 'cash' }),
    ];

    const range = getReportDateRange('this_month', '2026-12-10');
    const metrics = calculateReportSummaryMetrics(
      currentTxs,
      prevTxs,
      range.elapsedDays,
    );
    expect(metrics.totalExpensesPaise).toBe(400000);
    expect(metrics.prevExpensesPaise).toBe(500000);
    expect(metrics.expenseChangePct).toBe(-20);

    const paymentMethods = calculatePaymentMethodBreakdown(currentTxs);
    expect(paymentMethods[0]).toMatchObject({
      method: 'bank_transfer',
      label: 'Bank Transfer',
      totalPaise: 4000000,
    });

    const grouped = calculateGroupedPeriodSeries(currentTxs, range);
    expect(grouped.length).toBeGreaterThanOrEqual(4);
    expect(grouped[0].incomePaise).toBe(5000000);

    const emis: EMIItem[] = [
      {
        id: 'emi_ac',
        userId: DEFAULT_USER_ID,
        name: 'AC Loan',
        emiCategory: 'AC',
        categoryId: 'other_expenses',
        monthlyInstallmentPaise: 330000,
        totalInstallments: 6,
        totalLoanPaise: 1980000,
        startDate: '2026-11-05',
        dueDay: 5,
        status: 'active',
        payments: [
          {
            id: 'p1',
            emiId: 'emi_ac',
            installmentKey: '2026-11',
            installmentNumber: 1,
            amountPaise: 330000,
            paidDate: '2026-11-05',
            transactionId: 'tx_emi_1',
          },
        ],
        createdAt: '2026-11-05T00:00:00Z',
        updatedAt: '2026-11-05T00:00:00Z',
      },
    ];

    const emiAnalysis = calculateEMIReportAnalysis(
      emis,
      currentTxs,
      metrics.totalIncomePaise,
      '2026-12-02',
    );
    expect(emiAnalysis.upcomingEMIAmountPaise).toBe(330000);
    expect(emiAnalysis.pendingInstallmentsCount).toBe(5);
    expect(emiAnalysis.outstandingLoanPaise).toBe(1650000);

    const expenseBreakdown = calculateExpenseBreakdown(
      currentTxs,
      DEFAULT_CATEGORIES,
    );
    const incomeBreakdown = calculateIncomeBreakdown(
      currentTxs,
      DEFAULT_CATEGORIES,
    );

    const insights = generateFinancialInsights({
      summary: metrics,
      expenseBreakdown,
      incomeBreakdown,
      emiAnalysis,
      previousLabel: range.previousLabel,
    });
    expect(insights.some((i) => i.title.includes('down 20%'))).toBe(true);
    expect(insights.some((i) => i.title.includes('Food'))).toBe(true);

    const payload = {
      range,
      transactions: currentTxs,
      categories: DEFAULT_CATEGORIES,
      summary: metrics,
      expenseBreakdown,
      incomeBreakdown,
      emiAnalysis,
      paymentMethods,
    };
    expect(buildReportCSV(payload)).toContain('FinTrack Financial Report');
    expect(buildReportExcelXML(payload)).toContain('<Workbook');
    const pdf = buildReportPDF(payload);
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trim().endsWith('%%EOF')).toBe(true);
    expect(pdf).toContain('WHERE YOU SPENT MOST');
    expect(pdf).toContain('EXPENSE CATEGORIES BREAKDOWN');
    expect(pdf).toContain('INCOME SOURCES \\(WHERE MONEY CAME FROM\\)');
    expect(pdf).toContain('re B');
  });
});
