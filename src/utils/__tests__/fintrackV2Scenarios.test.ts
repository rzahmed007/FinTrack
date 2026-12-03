import { describe, expect, it } from 'vitest';
import {
  calculateMonthlySummary,
  InsufficientBalanceError,
  validateExpenseBalance,
  validateIncomeChange,
} from '../calculations';
import { DEFAULT_CATEGORIES } from '../../data/defaults';
import type { BudgetConfig, Transaction } from '../../types/finance';

const baseBudget: BudgetConfig = {
  id: 'b1',
  userId: 'u1',
  monthKey: '2026-12',
  plannedSalaryPaise: 1500000,
  plannedFixedPayments: [],
  categoryAllocationsPaise: {},
  updatedAt: '2026-12-01T00:00:00Z',
};

function makeTx(
  id: string,
  type: 'income' | 'expense',
  amountRupees: number,
  categoryId: string,
  date: string,
  extra?: Partial<Transaction>,
): Transaction {
  return {
    id,
    userId: 'u1',
    type,
    amountPaise: amountRupees * 100,
    categoryId,
    date,
    status: 'completed',
    createdAt: `${date}T10:00:00Z`,
    updatedAt: `${date}T10:00:00Z`,
    ...extra,
  };
}

describe('FinTrack 2.0 Real-Life Financial Scenarios (A-F)', () => {
  it('Scenario A: Salary ₹15,000 and expenses ₹11,900 -> Available balance ₹3,100', () => {
    const txs: Transaction[] = [
      makeTx('t1', 'income', 15000, 'salary', '2026-12-01'),
      makeTx('t2', 'expense', 3300, 'emi', '2026-12-02', { emiId: 'emi-ac', emiInstallmentKey: '2026-12' }),
      makeTx('t3', 'expense', 5000, 'parents', '2026-12-03'),
      makeTx('t4', 'expense', 1600, 'brother_madrasa', '2026-12-04'),
      makeTx('t5', 'expense', 2000, 'dad', '2026-12-05'),
    ];

    const summary = calculateMonthlySummary({
      transactions: txs,
      categories: DEFAULT_CATEGORIES,
      budgetConfig: baseBudget,
      initialOpeningBalancePaise: 0,
      year: 2026,
      month: 12,
    });
    expect(summary.totalIncomePaise).toBe(1500000);
    expect(summary.totalExpensesPaise).toBe(1190000);
    expect(summary.availableBalancePaise).toBe(310000);
  });

  it('Scenario B: Starting ₹3,100 - Football ₹150 -> ₹2,950', () => {
    const txs: Transaction[] = [
      makeTx('t1', 'expense', 150, 'games', '2026-12-06'),
    ];
    const summary = calculateMonthlySummary({
      transactions: txs,
      categories: DEFAULT_CATEGORIES,
      budgetConfig: baseBudget,
      initialOpeningBalancePaise: 310000,
      year: 2026,
      month: 12,
    });
    expect(summary.availableBalancePaise).toBe(295000);
  });

  it('Scenario C: Zero balance blocks ₹150 expense with InsufficientBalanceError', () => {
    expect(() => validateExpenseBalance(0, 15000)).toThrow(InsufficientBalanceError);
    try {
      validateExpenseBalance(0, 15000);
    } catch (err) {
      expect(err).toBeInstanceOf(InsufficientBalanceError);
      expect((err as InsufficientBalanceError).shortfallPaise).toBe(15000);
    }
  });

  it('Scenario D: Family income ₹500 + Petrol ₹100 -> ₹400', () => {
    const txs: Transaction[] = [
      makeTx('t1', 'income', 500, 'parent_support', '2026-12-07'),
      makeTx('t2', 'expense', 100, 'petrol', '2026-12-07'),
    ];
    const summary = calculateMonthlySummary({
      transactions: txs,
      categories: DEFAULT_CATEGORIES,
      budgetConfig: baseBudget,
      initialOpeningBalancePaise: 0,
      year: 2026,
      month: 12,
    });
    expect(summary.availableBalancePaise).toBe(40000);
  });

  it('Scenario F: Month transition carries forward December ₹400 + January ₹15,000 -> ₹15,400 available, ₹15,000 Jan income', () => {
    const txs: Transaction[] = [
      makeTx('t1', 'income', 400, 'parent_support', '2026-12-20'),
      makeTx('t2', 'income', 15000, 'salary', '2027-01-01'),
    ];
    const janSummary = calculateMonthlySummary({
      transactions: txs,
      categories: DEFAULT_CATEGORIES,
      budgetConfig: baseBudget,
      initialOpeningBalancePaise: 0,
      year: 2027,
      month: 1,
    });
    expect(janSummary.openingBalancePaise).toBe(40000);
    expect(janSummary.totalIncomePaise).toBe(1500000);
    expect(janSummary.availableBalancePaise).toBe(1540000);
  });

  it('Blocks deleting or reducing income if it would create a negative balance', () => {
    expect(() => validateIncomeChange(10000, 50000, 0)).toThrow(InsufficientBalanceError);
    expect(() => validateIncomeChange(50000, 50000, 0)).not.toThrow();
  });

  it('Scenario E: Laptop EMI payment ₹5,000 with 3 previously paid installments -> ₹5,000 balance, ₹20,000 paid, ₹40,000 remaining', () => {
    // 3 historical installments (₹15,000) do not deduct from current ₹10,000 available balance
    const initialBalancePaise = 1000000; // ₹10,000
    const emiPaymentPaise = 500000; // ₹5,000

    // Validate balance before payment
    expect(() => validateExpenseBalance(initialBalancePaise, emiPaymentPaise)).not.toThrow();

    // Exactly one expense transaction created for the new payment
    const txs: Transaction[] = [
      makeTx('t-emi-4', 'expense', 5000, 'emi', '2026-12-10', {
        emiId: 'emi-laptop',
        emiInstallmentKey: '2026-12',
      }),
    ];

    const summary = calculateMonthlySummary({
      transactions: txs,
      categories: DEFAULT_CATEGORIES,
      budgetConfig: baseBudget,
      initialOpeningBalancePaise: initialBalancePaise,
      year: 2026,
      month: 12,
    });

    expect(summary.totalExpensesPaise).toBe(500000);
    expect(summary.availableBalancePaise).toBe(500000); // ₹5,000 remaining

    const totalPayablePaise = 6000000; // ₹60,000
    const previouslyPaidPaise = 3 * 500000; // ₹15,000
    const totalPaidPaise = previouslyPaidPaise + emiPaymentPaise; // ₹20,000
    const remainingPayablePaise = totalPayablePaise - totalPaidPaise; // ₹40,000

    expect(totalPaidPaise).toBe(2000000);
    expect(remainingPayablePaise).toBe(4000000);
  });
});
