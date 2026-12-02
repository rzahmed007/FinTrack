import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import {
  ArrowUpRight,
  Calendar,
  Plus,
  ShieldCheck,
  Wallet,
} from 'lucide-react-native';
import { StatCard } from '@/components/finance/StatCard';
import { TransactionCard } from '@/components/finance/TransactionCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import { isFixedExpenseCategory } from '@/utils/calculations';
import { formatINR } from '@/utils/currency';
import {
  formatMonthYear,
  getTodayIST,
  getWeekBoundsIST,
} from '@/utils/date';

const QUICK_CATEGORIES = [
  { id: 'petrol', label: 'Petrol' },
  { id: 'food', label: 'Food' },
  { id: 'games', label: 'Games' },
  { id: 'mobile_recharge', label: 'Mobile Recharge' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'medical', label: 'Medical' },
];

export default function ExpensesScreen() {
  const {
    transactions,
    monthTransactions,
    categories,
    selectedMonthYear,
    summary,
    hideBalances,
    isRefreshing,
    refreshAll,
    openQuickAdd,
  } = useFinance();
  const { colors } = useTheme();

  const [groupTab, setGroupTab] = useState<'all' | 'fixed' | 'variable'>('all');

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const resolveExpenseCategoryId = (slug: string) =>
    categories.find(
      (c) => (c.slug === slug || c.id === slug) && c.type === 'expense',
    )?.id ?? slug;

  const todayIST = getTodayIST();
  const weekBounds = useMemo(() => getWeekBoundsIST(todayIST), [todayIST]);

  const periodTotals = useMemo(() => {
    let todayTotal = 0;
    let weekTotal = 0;

    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      if (tx.date === todayIST) todayTotal += tx.amountPaise;
      if (tx.date >= weekBounds.start && tx.date <= weekBounds.end) {
        weekTotal += tx.amountPaise;
      }
    }
    return { todayTotal, weekTotal };
  }, [transactions, todayIST, weekBounds]);

  const monthExpenses = useMemo(
    () => monthTransactions.filter((tx) => tx.type === 'expense'),
    [monthTransactions],
  );

  const fixedExpenses = useMemo(
    () =>
      monthExpenses.filter((tx) =>
        isFixedExpenseCategory(tx.categoryId, categoryMap),
      ),
    [monthExpenses, categoryMap],
  );

  const variableExpenses = useMemo(
    () =>
      monthExpenses.filter(
        (tx) => !isFixedExpenseCategory(tx.categoryId, categoryMap),
      ),
    [monthExpenses, categoryMap],
  );

  const visibleExpenses =
    groupTab === 'fixed'
      ? fixedExpenses
      : groupTab === 'variable'
        ? variableExpenses
        : monthExpenses;

  const monthLabel = formatMonthYear(
    selectedMonthYear.year,
    selectedMonthYear.month,
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader title="Expenses" subtitle={monthLabel} showBack />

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
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 48,
          gap: 16,
        }}
      >
        <Button
          onPress={() =>
            openQuickAdd({
              type: 'expense',
              categoryId: resolveExpenseCategoryId('petrol'),
            })
          }
          leftIcon={<Plus size={16} color={colors.primaryForeground} />}
          fullWidth
        >
          Add Expense
        </Button>

        {/* Daily, Weekly & Monthly Summaries */}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <StatCard
            label="Today"
            value={formatINR(periodTotals.todayTotal, { hideValue: hideBalances })}
            icon={<Calendar size={16} color={colors.text} />}
            subtitle="Asia/Kolkata"
            style={{ flex: 1 }}
          />
          <StatCard
            label="This Week"
            value={formatINR(periodTotals.weekTotal, { hideValue: hideBalances })}
            icon={<ArrowUpRight size={16} color={colors.text} />}
            subtitle={`${weekBounds.start.slice(5)} to ${weekBounds.end.slice(5)}`}
            style={{ flex: 1 }}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <StatCard
            label="Fixed Paid"
            value={formatINR(summary.fixedExpensesPaise, {
              hideValue: hideBalances,
            })}
            icon={<ShieldCheck size={16} color={colors.text} />}
            subtitle="Commitments"
            style={{ flex: 1 }}
          />
          <StatCard
            label="Personal"
            value={formatINR(summary.variableExpensesPaise, {
              hideValue: hideBalances,
            })}
            icon={<Wallet size={16} color={colors.text} />}
            subtitle="Daily spending"
            emphasized
            style={{ flex: 1 }}
          />
        </View>

        {/* Quick Daily Entry */}
        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            padding: 16,
            gap: 12,
          }}
        >
          <Text
            style={{
              fontFamily: FONTS.bold,
              fontSize: 11,
              letterSpacing: 0.8,
              textTransform: 'uppercase',
              color: colors.textSecondary,
            }}
          >
            Quick Daily Entry
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {QUICK_CATEGORIES.map((quick) => (
              <Button
                key={quick.id}
                size="sm"
                variant="outline"
                onPress={() =>
                  openQuickAdd({
                    type: 'expense',
                    categoryId: resolveExpenseCategoryId(quick.id),
                  })
                }
                leftIcon={<Plus size={13} color={colors.text} />}
              >
                {quick.label}
              </Button>
            ))}
          </View>
        </View>

        {/* Segmented Switcher */}
        <View
          style={{
            flexDirection: 'row',
            borderRadius: 9999,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            padding: 4,
            gap: 4,
          }}
        >
          {(
            [
              { key: 'all', label: `All (${monthExpenses.length})` },
              { key: 'fixed', label: `Fixed (${fixedExpenses.length})` },
              { key: 'variable', label: `Personal (${variableExpenses.length})` },
            ] as const
          ).map((tab) => {
            const active = groupTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => {
                  void hapticSelection();
                  setGroupTab(tab.key);
                }}
                style={{
                  flex: 1,
                  minHeight: 38,
                  borderRadius: 9999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? colors.primary : 'transparent',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.semibold,
                    fontSize: 12,
                    color: active
                      ? colors.primaryForeground
                      : colors.textSecondary,
                  }}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Expense List */}
        {visibleExpenses.length === 0 ? (
          <EmptyState
            title="No expenses in this view"
            description={`Record an expense for ${monthLabel} using Quick Daily Entry above.`}
            action={
              <Button onPress={() => openQuickAdd({ type: 'expense' })}>
                Add Expense
              </Button>
            }
          />
        ) : (
          <View style={{ gap: 10 }}>
            {visibleExpenses.map((tx) => (
              <TransactionCard
                key={tx.id}
                transaction={tx}
                category={categoryMap.get(tx.categoryId)}
                hideBalances={hideBalances}
                showDate
                onEdit={(item) => openQuickAdd({ editingTransaction: item })}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
