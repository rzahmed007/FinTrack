import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  Pencil,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { BudgetProgressCard } from '@/components/finance/BudgetProgressCard';
import { StatCard } from '@/components/finance/StatCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Badge } from '@/components/ui/Badge';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { generateId } from '@/lib/utils';
import { FONTS } from '@/lib/theme';
import type { BudgetConfig, PlannedFixedPayment } from '@/types/finance';
import {
  formatINR,
  formatRupeeInputValue,
  rupeesToPaise,
} from '@/utils/currency';
import { formatMonthYear } from '@/utils/date';

interface DraftFixedRow {
  id: string;
  categoryId: string;
  label: string;
  amount: string;
  dueDay: string;
}

export default function BudgetScreen() {
  const {
    selectedMonthYear,
    budgetConfig,
    summary,
    categoryBudgetStatuses,
    categories,
    hideBalances,
    isRefreshing,
    refreshAll,
    saveBudgetConfig,
  } = useFinance();
  const { colors } = useTheme();

  const [editOpen, setEditOpen] = useState(false);
  const [plannedSalaryInput, setPlannedSalaryInput] = useState('');
  const [draftFixedRows, setDraftFixedRows] = useState<DraftFixedRow[]>([]);
  const [allocInputs, setAllocInputs] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const openEditModal = () => {
    setPlannedSalaryInput(
      formatRupeeInputValue(budgetConfig.plannedSalaryPaise),
    );
    setDraftFixedRows(
      budgetConfig.plannedFixedPayments.map((fp) => ({
        id: fp.id,
        categoryId: fp.categoryId,
        label: fp.label,
        amount: formatRupeeInputValue(fp.amountPaise),
        dueDay: String(fp.dueDay),
      })),
    );

    const al: Record<string, string> = {};
    for (const cat of categories) {
      if (cat.type === 'expense' && cat.expenseGroup !== 'fixed') {
        al[cat.id] = formatRupeeInputValue(
          budgetConfig.categoryAllocationsPaise[cat.id] ?? 0,
        );
      }
    }
    setAllocInputs(al);
    setEditOpen(true);
  };

  const addFixedRow = () => {
    const defaultCat =
      categories.find(
        (c) => c.type === 'expense' && c.expenseGroup === 'fixed',
      ) ?? expenseCategories[0];
    setDraftFixedRows((prev) => [
      ...prev,
      {
        id: generateId('fp'),
        categoryId: defaultCat?.id ?? 'other_expenses',
        label: defaultCat?.name ?? 'Fixed Payment',
        amount: '',
        dueDay: '5',
      },
    ]);
  };

  const removeFixedRow = (id: string) => {
    setDraftFixedRows((prev) => prev.filter((r) => r.id !== id));
  };

  const updateFixedRow = (id: string, patch: Partial<DraftFixedRow>) => {
    setDraftFixedRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  };

  const monthLabel = formatMonthYear(
    selectedMonthYear.year,
    selectedMonthYear.month,
  );

  const draftPlannedSalary = rupeesToPaise(plannedSalaryInput);
  const draftFixedTotal = draftFixedRows.reduce(
    (sum, row) => sum + rupeesToPaise(row.amount),
    0,
  );
  const draftPersonalBudget = draftPlannedSalary - draftFixedTotal;
  const draftAllocatedSum = Object.values(allocInputs).reduce(
    (sum, v) => sum + rupeesToPaise(v),
    0,
  );

  const handleSaveBudget = async () => {
    setIsSaving(true);
    try {
      const nextAllocations: Record<string, number> = {};
      for (const [catId, strVal] of Object.entries(allocInputs)) {
        nextAllocations[catId] = rupeesToPaise(strVal);
      }

      const nextFixed: PlannedFixedPayment[] = draftFixedRows
        .filter((r) => r.label.trim() && rupeesToPaise(r.amount) > 0)
        .map((r) => ({
          id: r.id,
          categoryId: r.categoryId,
          label: r.label.trim(),
          amountPaise: rupeesToPaise(r.amount),
          dueDay: Math.min(28, Math.max(1, parseInt(r.dueDay, 10) || 1)),
          active: true,
        }));

      const nextConfig: BudgetConfig = {
        ...budgetConfig,
        plannedSalaryPaise: draftPlannedSalary,
        plannedFixedPayments: nextFixed,
        categoryAllocationsPaise: nextAllocations,
      };
      await saveBudgetConfig(nextConfig);
      setEditOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader title="Monthly Budget" subtitle={monthLabel} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void refreshAll(true)}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={{
          padding: 16,
          paddingBottom: 40,
          gap: 16,
        }}
      >
        <Button
          onPress={openEditModal}
          leftIcon={<Pencil size={15} color={colors.primaryForeground} />}
          fullWidth
        >
          Edit Budget Plan
        </Button>

        {/* Salary -> Fixed -> Personal Breakdown Banner */}
        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            padding: 18,
            gap: 12,
          }}
        >
          <View
            style={{
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              padding: 14,
              gap: 4,
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                textTransform: 'uppercase',
                letterSpacing: 0.7,
                color: colors.textSecondary,
              }}
            >
              Planned Salary
            </Text>
            <Text
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 22,
                color: colors.text,
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatINR(summary.plannedSalaryPaise, { hideValue: hideBalances })}
            </Text>
          </View>

          <View
            style={{
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              padding: 14,
              gap: 4,
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                textTransform: 'uppercase',
                letterSpacing: 0.7,
                color: colors.textSecondary,
              }}
            >
              − Planned Fixed Payments
            </Text>
            <Text
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 22,
                color: colors.text,
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatINR(summary.plannedFixedPaymentsPaise, {
                hideValue: hideBalances,
              })}
            </Text>
          </View>

          <View
            style={{
              borderRadius: 16,
              backgroundColor: colors.primary,
              padding: 14,
              gap: 4,
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                textTransform: 'uppercase',
                letterSpacing: 0.7,
                color: colors.primaryForeground,
                opacity: 0.78,
              }}
            >
              = Planned Personal Budget
            </Text>
            <Text
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 24,
                color: colors.primaryForeground,
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatINR(summary.plannedPersonalBudgetPaise, {
                hideValue: hideBalances,
              })}
            </Text>
          </View>

          <Text
            style={{
              fontFamily: FONTS.regular,
              fontSize: 12,
              color: colors.textSecondary,
            }}
          >
            Planned payments are projections only and are never counted as
            completed transactions until you record them.
          </Text>
        </View>

        {/* KPIs */}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <StatCard
            label="Personal Spent"
            value={formatINR(summary.variableExpensesPaise, {
              hideValue: hideBalances,
            })}
            icon={<Wallet size={16} color={colors.text} />}
            subtitle={`${summary.personalBudgetUtilizationPct}% used`}
            style={{ flex: 1 }}
          />
          <StatCard
            label="Remaining"
            value={formatINR(summary.remainingPersonalBudgetPaise, {
              hideValue: hideBalances,
            })}
            icon={
              summary.isPersonalBudgetOverspent ? (
                <AlertTriangle size={16} color={colors.text} />
              ) : (
                <Wallet size={16} color={colors.text} />
              )
            }
            emphasized={summary.isPersonalBudgetOverspent}
            badge={summary.isPersonalBudgetOverspent ? 'Over' : 'On Plan'}
            subtitle={
              summary.isPersonalBudgetOverspent
                ? `Over by ${formatINR(summary.overspentPaise, {
                    hideValue: hideBalances,
                  })}`
                : 'Personal budget left'
            }
            style={{ flex: 1 }}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <StatCard
            label="Remaining Days"
            value={`${summary.remainingDaysIncludingToday} days`}
            icon={<CalendarDays size={16} color={colors.text} />}
            subtitle="Including today (IST)"
            style={{ flex: 1 }}
          />
          <StatCard
            label="Daily Allowance"
            value={formatINR(summary.dailySpendingAllowancePaise, {
              hideValue: hideBalances,
            })}
            icon={<Wallet size={16} color={colors.text} />}
            subtitle="Safe daily limit"
            style={{ flex: 1 }}
          />
        </View>

        {/* Category-wise Allocations */}
        <View style={{ gap: 12 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 17,
                  color: colors.text,
                }}
              >
                Category Allocations
              </Text>
              <Text
                style={{
                  fontFamily: FONTS.regular,
                  fontSize: 12,
                  color: colors.textSecondary,
                }}
              >
                Allocated limits vs actual spending
              </Text>
            </View>
            <Badge variant="outline">Monochrome</Badge>
          </View>

          {categoryBudgetStatuses.map((status) => (
            <BudgetProgressCard
              key={status.categoryId}
              title={status.categoryName}
              icon={categoryMap.get(status.categoryId)?.icon}
              allocatedPaise={status.allocatedPaise}
              actualPaise={status.actualPaise}
              remainingPaise={status.remainingPaise}
              utilizationPct={status.utilizationPct}
              isOverspent={status.isOverspent}
              hasZeroBudget={status.hasZeroBudget}
              hideBalances={hideBalances}
            />
          ))}
        </View>
      </ScrollView>

      {/* Edit Budget BottomSheet */}
      <BottomSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Monthly Budget"
        description="Set salary plan, fixed commitments, and category limits."
      >
        <View style={{ gap: 18 }}>
          <View
            style={{
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              padding: 14,
              gap: 10,
            }}
          >
            <CurrencyInput
              label="Planned Monthly Salary"
              value={plannedSalaryInput}
              onChange={setPlannedSalaryInput}
            />
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.regular,
                  fontSize: 12,
                  color: colors.textSecondary,
                }}
              >
                Resulting Personal Budget:
              </Text>
              <Text
                style={{
                  fontFamily: FONTS.extrabold,
                  fontSize: 14,
                  color: colors.text,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {formatINR(draftPersonalBudget)}
              </Text>
            </View>
          </View>

          <View style={{ gap: 10 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 11,
                  letterSpacing: 0.7,
                  textTransform: 'uppercase',
                  color: colors.textSecondary,
                }}
              >
                Planned Fixed Commitments
              </Text>
              <Button
                size="sm"
                variant="outline"
                onPress={addFixedRow}
                leftIcon={<Plus size={14} color={colors.text} />}
              >
                Add Fixed
              </Button>
            </View>

            {draftFixedRows.length === 0 ? (
              <Text
                style={{
                  fontFamily: FONTS.regular,
                  fontSize: 12,
                  color: colors.textSecondary,
                  textAlign: 'center',
                  paddingVertical: 14,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderStyle: 'dashed',
                  borderColor: colors.border,
                }}
              >
                No planned fixed payments added yet.
              </Text>
            ) : (
              <View style={{ gap: 10 }}>
                {draftFixedRows.map((row) => (
                  <View
                    key={row.id}
                    style={{
                      borderRadius: 18,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                      padding: 12,
                      gap: 10,
                    }}
                  >
                    <Select
                      label="Category"
                      value={row.categoryId}
                      onChange={(catId) => {
                        const cat = categoryMap.get(catId);
                        updateFixedRow(row.id, {
                          categoryId: catId,
                          label: cat?.name ?? row.label,
                        });
                      }}
                      options={expenseCategories.map((c) => ({
                        value: c.id,
                        label: c.name,
                      }))}
                    />
                    <Input
                      label="Label"
                      value={row.label}
                      onChangeText={(val) =>
                        updateFixedRow(row.id, { label: val })
                      }
                    />
                    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <CurrencyInput
                          label="Amount"
                          value={row.amount}
                          onChange={(val) =>
                            updateFixedRow(row.id, { amount: val })
                          }
                        />
                      </View>
                      <View style={{ width: 84 }}>
                        <Input
                          label="Due Day"
                          keyboardType="number-pad"
                          value={row.dueDay}
                          onChangeText={(val) =>
                            updateFixedRow(row.id, { dueDay: val })
                          }
                        />
                      </View>
                      <Button
                        variant="outline"
                        size="icon"
                        onPress={() => removeFixedRow(row.id)}
                        accessibilityLabel="Remove fixed payment"
                      >
                        <Trash2 size={16} color={colors.text} />
                      </Button>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>

          <View style={{ gap: 10 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 11,
                  letterSpacing: 0.7,
                  textTransform: 'uppercase',
                  color: colors.textSecondary,
                }}
              >
                Personal Category Limits
              </Text>
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 12,
                  color: colors.textSecondary,
                  fontVariant: ['tabular-nums'],
                }}
              >
                Sum: {formatINR(draftAllocatedSum)}
              </Text>
            </View>

            {categories
              .filter((c) => c.type === 'expense' && c.expenseGroup !== 'fixed')
              .map((cat) => (
                <CurrencyInput
                  key={cat.id}
                  label={cat.name}
                  value={allocInputs[cat.id] ?? ''}
                  onChange={(val) =>
                    setAllocInputs((prev) => ({ ...prev, [cat.id]: val }))
                  }
                />
              ))}
          </View>

          <View style={{ gap: 10, paddingTop: 6 }}>
            <Button
              onPress={() => void handleSaveBudget()}
              isLoading={isSaving}
              leftIcon={<Check size={16} color={colors.primaryForeground} />}
              fullWidth
            >
              Save Budget Plan
            </Button>
            <Button
              variant="outline"
              onPress={() => setEditOpen(false)}
              fullWidth
            >
              Cancel
            </Button>
          </View>
        </View>
      </BottomSheet>
    </View>
  );
}
