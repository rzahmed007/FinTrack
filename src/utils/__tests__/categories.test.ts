import { describe, expect, it } from 'vitest';
import { calculateMonthlySummary } from '../calculations';
import type { BudgetConfig, Category, Transaction } from '../../types/finance';

const budget: BudgetConfig = {
  id: 'b1',
  userId: 'u1',
  monthKey: '2026-12',
  plannedSalaryPaise: 0,
  plannedFixedPayments: [],
  categoryAllocationsPaise: {},
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('Dynamic Category Management & Historical Preservation', () => {
  it('calculates income, expense, and available balance using custom categories', () => {
    const categories: Category[] = [
      { id: 'cat-sal', name: 'Salary', type: 'income', icon: 'Briefcase', color: '#16A34A', isDefault: false, isArchived: false, sortOrder: 1 },
      { id: 'cat-pet', name: 'Petrol', type: 'expense', expenseGroup: 'variable', icon: 'Fuel', color: '#DC2626', isDefault: false, isArchived: false, sortOrder: 2 },
    ];
    const txs: Transaction[] = [
      { id: 't1', userId: 'u1', type: 'income', amountPaise: 1500000, categoryId: 'cat-sal', date: '2026-12-01', status: 'completed', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' },
      { id: 't2', userId: 'u1', type: 'expense', amountPaise: 50000, categoryId: 'cat-pet', date: '2026-12-02', status: 'completed', createdAt: '2026-12-02T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z' },
    ];

    const summary = calculateMonthlySummary({
      transactions: txs,
      categories,
      budgetConfig: budget,
      initialOpeningBalancePaise: 0,
      year: 2026,
      month: 12,
    });

    expect(summary.totalIncomePaise).toBe(1500000);
    expect(summary.totalExpensesPaise).toBe(50000);
    expect(summary.availableBalancePaise).toBe(1450000);
  });

  it('preserves historical transactions and totals when a category is archived', () => {
    const archivedCategories: Category[] = [
      { id: 'cat-sal', name: 'Salary', type: 'income', icon: 'Briefcase', isDefault: false, isArchived: false, sortOrder: 1 },
      { id: 'cat-pet', name: 'Petrol', type: 'expense', expenseGroup: 'variable', icon: 'Fuel', isDefault: false, isArchived: true, sortOrder: 2 },
    ];
    const txs: Transaction[] = [
      { id: 't1', userId: 'u1', type: 'income', amountPaise: 1500000, categoryId: 'cat-sal', date: '2026-12-01', status: 'completed', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' },
      { id: 't2', userId: 'u1', type: 'expense', amountPaise: 50000, categoryId: 'cat-pet', date: '2026-12-02', status: 'completed', createdAt: '2026-12-02T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z' },
    ];

    const summary = calculateMonthlySummary({
      transactions: txs,
      categories: archivedCategories,
      budgetConfig: budget,
      initialOpeningBalancePaise: 0,
      year: 2026,
      month: 12,
    });

    expect(summary.totalExpensesPaise).toBe(50000);
    expect(summary.availableBalancePaise).toBe(1450000);
  });
});
