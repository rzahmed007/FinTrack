import { describe, expect, it } from 'vitest';
import type { BudgetConfig, Category, Transaction } from '@/types/finance';
import {
  calculateExpenseBreakdown,
  calculateIncomeBreakdown,
  calculateMonthlySummary,
  calculateOpeningBalancePaise,
  calculateYearlySummary,
  validateExpenseBalance,
  validateIncomeChange,
} from '@/utils/calculations';

const emptyBudgetConfig: BudgetConfig = {
  id: 'default',
  userId: 'test-user',
  monthKey: 'default',
  plannedSalaryPaise: 0,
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
  extra: Partial<Transaction> = {}
): Transaction {
  return {
    id,
    userId: 'test-user',
    type,
    amountPaise: amountRupees * 100,
    categoryId,
    date,
    createdAt: `${date}T10:00:00Z`,
    updatedAt: `${date}T10:00:00Z`,
    ...extra,
  };
}

function makeCat(
  id: string,
  name: string,
  type: 'income' | 'expense'
): Category {
  return {
    id,
    slug: id,
    name,
    type,
    icon: type === 'income' ? 'Wallet' : 'Receipt',
    isDefault: false,
    sortOrder: 1,
  };
}

describe('FinTrack 3.0 Verification Scenarios', () => {
  it('Scenario A: Daily transactions match expected totals across Home, Activity, EMI, and Reports', () => {
    const categories: Category[] = [
      makeCat('salary', 'Salary', 'income'),
      makeCat('freelance', 'Freelance', 'income'),
      makeCat('relatives', 'Relative', 'income'),
      makeCat('laptop_emi', 'Laptop EMI', 'expense'),
      makeCat('ac_emi', 'AC EMI', 'expense'),
      makeCat('laptop_acc', 'Laptop accessories', 'expense'),
      makeCat('petrol', 'Petrol', 'expense'),
      makeCat('office_food', 'Office food', 'expense'),
    ];

    const transactions: Transaction[] = [
      makeTx('1', 'income', 15000, 'salary', '2026-12-01'),
      makeTx('2', 'expense', 7000, 'laptop_emi', '2026-12-02'),
      makeTx('3', 'expense', 3000, 'ac_emi', '2026-12-03'),
      makeTx('4', 'income', 5000, 'freelance', '2026-12-04'),
      makeTx('5', 'expense', 1500, 'laptop_acc', '2026-12-05'),
      makeTx('6', 'income', 200, 'relatives', '2026-12-06'),
      makeTx('7', 'expense', 200, 'petrol', '2026-12-07'),
      makeTx('8', 'expense', 100, 'office_food', '2026-12-08'),
      makeTx('9', 'expense', 200, 'petrol', '2026-12-09'),
    ];

    const summary = calculateMonthlySummary({
      transactions,
      categories,
      budgetConfig: emptyBudgetConfig,
      year: 2026,
      month: 12,
    });

    expect(summary.totalIncomePaise).toBe(20200 * 100);
    expect(summary.totalExpensesPaise).toBe(12000 * 100);
    expect(summary.availableBalancePaise).toBe(8200 * 100);
    expect(transactions).toHaveLength(9);

    const monthTxs = transactions.filter((t) => t.date.startsWith('2026-12'));
    const expenseBreakdown = calculateExpenseBreakdown(monthTxs, categories);
    const petrolItem = expenseBreakdown.find((b) => b.categoryId === 'petrol');
    expect(petrolItem?.totalPaise).toBe(400 * 100);

    const emiTotalPaise = expenseBreakdown
      .filter((b) => b.categoryName.toLowerCase().includes('emi'))
      .reduce((sum, b) => sum + b.totalPaise, 0);
    expect(emiTotalPaise).toBe(10000 * 100);

    const incomeBreakdown = calculateIncomeBreakdown(monthTxs, categories);
    expect(incomeBreakdown).toHaveLength(3);
  });

  it('Scenario B: EMI category grouping across Oct, Nov, Dec', () => {
    const categories: Category[] = [
      makeCat('salary', 'Salary', 'income'),
      makeCat('laptop_emi', 'Laptop EMI', 'expense'),
    ];

    const transactions: Transaction[] = [
      makeTx('inc-1', 'income', 50000, 'salary', '2026-10-01'),
      makeTx('emi-oct', 'expense', 7000, 'laptop_emi', '2026-10-05'),
      makeTx('emi-nov', 'expense', 7000, 'laptop_emi', '2026-11-05'),
      makeTx('emi-dec', 'expense', 7000, 'laptop_emi', '2026-12-05'),
    ];

    const decSummary = calculateMonthlySummary({
      transactions,
      categories,
      budgetConfig: emptyBudgetConfig,
      year: 2026,
      month: 12,
    });
    expect(decSummary.totalExpensesPaise).toBe(7000 * 100);
    expect(decSummary.availableBalancePaise).toBe((50000 - 21000) * 100);

    const laptopHistorical = transactions
      .filter((t) => t.categoryId === 'laptop_emi')
      .reduce((sum, t) => sum + t.amountPaise, 0);
    expect(laptopHistorical).toBe(21000 * 100);
  });

  it('Scenario D: Balance validation, carry-forward, and yearly summary', () => {
    const categories: Category[] = [
      makeCat('salary', 'Salary', 'income'),
      makeCat('food', 'Food', 'expense'),
    ];

    const transactions: Transaction[] = [
      makeTx('1', 'income', 10000, 'salary', '2026-11-01'),
      makeTx('2', 'expense', 4000, 'food', '2026-11-15'),
      makeTx('3', 'income', 5000, 'salary', '2026-12-01'),
    ];

    const openingDec = calculateOpeningBalancePaise(0, transactions, 2026, 12);
    expect(openingDec).toBe(6000 * 100);

    const decSummary = calculateMonthlySummary({
      transactions,
      categories,
      budgetConfig: emptyBudgetConfig,
      year: 2026,
      month: 12,
    });
    expect(decSummary.availableBalancePaise).toBe(11000 * 100);

    // Insufficient balance protection
    expect(() => validateExpenseBalance(11000 * 100, 12000 * 100)).toThrow();

    // Income deletion/reduction protection
    expect(() => validateIncomeChange(0, 10000 * 100, 11000 * 100)).not.toThrow();
    expect(() => validateIncomeChange(0, 15000 * 100, 11000 * 100)).toThrow();

    // Yearly summary
    const yearly = calculateYearlySummary(2026, transactions, categories);
    expect(yearly.totalIncomePaise).toBe(15000 * 100);
    expect(yearly.totalExpensesPaise).toBe(4000 * 100);
  });

  it('Scenario E: Legacy EMI-linked transactions are included in totals without duplication', () => {
    const categories: Category[] = [
      makeCat('salary', 'Salary', 'income'),
      makeCat('ac_emi', 'AC EMI', 'expense'),
    ];

    const transactions: Transaction[] = [
      makeTx('1', 'income', 20000, 'salary', '2026-12-01'),
      makeTx('2', 'expense', 3000, 'ac_emi', '2026-12-03', {
        emiId: 'legacy-emi-plan-1',
        emiInstallmentKey: '2026-12',
      }),
    ];

    const summary = calculateMonthlySummary({
      transactions,
      categories,
      budgetConfig: emptyBudgetConfig,
      year: 2026,
      month: 12,
    });
    expect(summary.totalExpensesPaise).toBe(3000 * 100);
    expect(summary.availableBalancePaise).toBe(17000 * 100);
  });
});
