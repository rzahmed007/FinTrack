import { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  HeartHandshake,
  ShieldCheck,
  Wallet,
} from 'lucide-react-native';
import { ChartCard } from '@/components/charts/ChartCard';
import {
  CategoryBreakdownChart,
  SpendingTrendChart,
} from '@/components/charts/MonochromeCharts';
import { BalanceCard } from '@/components/finance/BalanceCard';
import { StatCard } from '@/components/finance/StatCard';
import { TransactionCard } from '@/components/finance/TransactionCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';
import { formatINR } from '@/utils/currency';
import { formatMonthYear } from '@/utils/date';

export default function DashboardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const {
    isLoading,
    isRefreshing,
    refreshAll,
    selectedMonthYear,
    hideBalances,
    toggleHideBalances,
    summary,
    monthTransactions,
    categories,
    budgetConfig,
    expenseBreakdown,
    dailySpendingSeries,
    openQuickAdd,
  } = useFinance();

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const monthLabel = formatMonthYear(
    selectedMonthYear.year,
    selectedMonthYear.month,
  );

  const upcomingFixedPayments = useMemo(() => {
    const paidByCategory = new Map<string, number>();
    for (const tx of monthTransactions) {
      if (tx.type === 'expense') {
        paidByCategory.set(
          tx.categoryId,
          (paidByCategory.get(tx.categoryId) ?? 0) + tx.amountPaise,
        );
      }
    }

    return budgetConfig.plannedFixedPayments
      .filter((fp) => fp.active)
      .map((fp) => {
        const paidPaise = paidByCategory.get(fp.categoryId) ?? 0;
        const isPaid = paidPaise >= fp.amountPaise;
        return { ...fp, paidPaise, isPaid };
      });
  }, [budgetConfig.plannedFixedPayments, monthTransactions]);

  const recentTransactions = useMemo(
    () => monthTransactions.slice(0, 6),
    [monthTransactions],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader title="FinTrack" subtitle="Dashboard" />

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
        {isLoading ? (
          <View style={{ gap: 14 }}>
            <SkeletonLoader lines={4} />
            <SkeletonLoader lines={2} />
            <SkeletonLoader lines={2} />
            <SkeletonLoader lines={3} />
          </View>
        ) : (
          <>
            {/* Available Balance Hero */}
            <BalanceCard
              availableBalancePaise={summary.availableBalancePaise}
              openingBalancePaise={summary.openingBalancePaise}
              netCashFlowPaise={summary.netCashFlowPaise}
              monthLabel={monthLabel}
              hideBalances={hideBalances}
              onToggleHide={toggleHideBalances}
              onAddIncome={() =>
                openQuickAdd({ type: 'income', categoryId: 'salary' })
              }
              onAddExpense={() =>
                openQuickAdd({ type: 'expense', categoryId: 'food' })
              }
              onRecordEMI={() => router.push('/emi')}
            />

            {/* Overspending Alert Banner */}
            {summary.isPersonalBudgetOverspent && (
              <View
                style={{
                  borderRadius: 24,
                  borderWidth: 1,
                  borderStyle: 'dashed',
                  borderColor: colors.text,
                  backgroundColor: colors.stripeTint,
                  padding: 16,
                  gap: 12,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                  <AlertTriangle size={18} color={colors.text} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text
                      style={{
                        fontFamily: FONTS.bold,
                        fontSize: 14,
                        color: colors.text,
                      }}
                    >
                      Personal budget exceeded by{' '}
                      {formatINR(summary.overspentPaise, {
                        hideValue: hideBalances,
                      })}
                    </Text>
                    <Text
                      style={{
                        fontFamily: FONTS.regular,
                        fontSize: 12,
                        color: colors.textSecondary,
                      }}
                    >
                      Variable spending is{' '}
                      {formatINR(summary.variableExpensesPaise, {
                        hideValue: hideBalances,
                      })}{' '}
                      against a planned personal budget of{' '}
                      {formatINR(summary.plannedPersonalBudgetPaise, {
                        hideValue: hideBalances,
                      })}
                      .
                    </Text>
                  </View>
                </View>
                <Button
                  variant="outline"
                  size="sm"
                  onPress={() => router.push('/(tabs)/budget')}
                  fullWidth
                >
                  Inspect Budget
                </Button>
              </View>
            )}

            {/* Primary KPI Grid (2-column compact rows) */}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <StatCard
                label="Total Income"
                value={formatINR(summary.totalIncomePaise, {
                  hideValue: hideBalances,
                })}
                icon={<ArrowDownLeft size={16} color={colors.text} />}
                subtitle={`Salary ${formatINR(summary.salaryPaise, {
                  hideValue: hideBalances,
                })}`}
                style={{ flex: 1 }}
              />
              <StatCard
                label="Salary Received"
                value={formatINR(summary.salaryPaise, {
                  hideValue: hideBalances,
                })}
                icon={<Briefcase size={16} color={colors.text} />}
                badge={
                  summary.salaryPaise >= summary.plannedSalaryPaise
                    ? 'On Plan'
                    : 'Pending'
                }
                subtitle={`Plan: ${formatINR(summary.plannedSalaryPaise, {
                  hideValue: hideBalances,
                })}`}
                style={{ flex: 1 }}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 12 }}>
              <StatCard
                label="From Parents"
                value={formatINR(summary.parentSupportPaise, {
                  hideValue: hideBalances,
                })}
                icon={<HeartHandshake size={16} color={colors.text} />}
                badge="Separate"
                subtitle="Tracked separately"
                style={{ flex: 1 }}
              />
              <StatCard
                label="Personal Left"
                value={formatINR(summary.remainingPersonalBudgetPaise, {
                  hideValue: hideBalances,
                })}
                icon={<Wallet size={16} color={colors.text} />}
                emphasized={summary.isPersonalBudgetOverspent}
                badge={
                  summary.isPersonalBudgetOverspent
                    ? 'Over'
                    : `${summary.remainingDaysIncludingToday}d`
                }
                subtitle={
                  summary.remainingDaysIncludingToday > 0
                    ? `${formatINR(summary.dailySpendingAllowancePaise, {
                        hideValue: hideBalances,
                      })}/day`
                    : 'Month done'
                }
                style={{ flex: 1 }}
              />
            </View>

            {/* Expense Breakdown Summary */}
            <StatCard
              label="Total Expenses"
              value={formatINR(summary.totalExpensesPaise, {
                hideValue: hideBalances,
              })}
              icon={<ArrowUpRight size={16} color={colors.text} />}
              badge={`${monthTransactions.filter((t) => t.type === 'expense').length} tx`}
              subtitle={`Fixed ${formatINR(summary.fixedExpensesPaise, {
                hideValue: hideBalances,
              })} • Personal ${formatINR(summary.variableExpensesPaise, {
                hideValue: hideBalances,
              })} (${summary.personalBudgetUtilizationPct}% used)`}
            />

            {/* Spending Trend Chart */}
            <ChartCard
              title="Monthly Spending Trend"
              subtitle={`Daily expenses across ${monthLabel}`}
              rightSlot={
                <Pressable
                  onPress={() => router.push('/reports')}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 12,
                      color: colors.textSecondary,
                    }}
                  >
                    Reports
                  </Text>
                  <ArrowRight size={14} color={colors.textSecondary} />
                </Pressable>
              }
            >
              <SpendingTrendChart
                data={dailySpendingSeries}
                hideBalances={hideBalances}
              />
            </ChartCard>

            {/* Category Breakdown Chart */}
            <ChartCard
              title="Category Expense Share"
              subtitle="Actual expenses recorded this month"
              rightSlot={
                <Pressable
                  onPress={() => router.push('/expenses')}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 12,
                      color: colors.textSecondary,
                    }}
                  >
                    Expenses
                  </Text>
                  <ArrowRight size={14} color={colors.textSecondary} />
                </Pressable>
              }
            >
              {expenseBreakdown.length === 0 ? (
                <EmptyState
                  title="No expenses recorded"
                  description={`Add an expense for ${monthLabel} to view category shares.`}
                />
              ) : (
                <CategoryBreakdownChart
                  items={expenseBreakdown}
                  hideBalances={hideBalances}
                />
              )}
            </ChartCard>

            {/* Fixed Commitments */}
            <View
              style={{
                borderRadius: 24,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.card,
                padding: 18,
                gap: 14,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <ShieldCheck size={16} color={colors.text} />
                    <Text
                      style={{
                        fontFamily: FONTS.bold,
                        fontSize: 16,
                        color: colors.text,
                      }}
                    >
                      Fixed Commitments
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontFamily: FONTS.regular,
                      fontSize: 12,
                      color: colors.textSecondary,
                    }}
                  >
                    Planned vs actual recorded transactions
                  </Text>
                </View>
                <Pressable onPress={() => router.push('/(tabs)/budget')}>
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 12,
                      color: colors.textSecondary,
                    }}
                  >
                    Configure
                  </Text>
                </Pressable>
              </View>

              {upcomingFixedPayments.length === 0 ? (
                <EmptyState
                  title="No fixed commitments set"
                  description="Configure planned fixed payments in Monthly Budget to track due items here."
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() => router.push('/(tabs)/budget')}
                    >
                      Configure Budget
                    </Button>
                  }
                />
              ) : (
                <View style={{ gap: 10 }}>
                  {upcomingFixedPayments.map((fp) => (
                    <View
                      key={fp.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        borderRadius: 18,
                        borderWidth: 1,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                        paddingHorizontal: 14,
                        paddingVertical: 12,
                      }}
                    >
                      <View style={{ flex: 1, gap: 4 }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <Text
                            style={{
                              fontFamily: FONTS.bold,
                              fontSize: 14,
                              color: colors.text,
                            }}
                          >
                            {fp.label}
                          </Text>
                          {fp.isPaid ? (
                            <Badge
                              variant="default"
                              icon={<CheckCircle2 size={11} color={colors.text} />}
                            >
                              Paid
                            </Badge>
                          ) : (
                            <Badge
                              variant="striped"
                              icon={<CalendarClock size={11} color={colors.text} />}
                            >
                              Due {fp.dueDay}th
                            </Badge>
                          )}
                        </View>
                        <Text
                          style={{
                            fontFamily: FONTS.regular,
                            fontSize: 12,
                            color: colors.textSecondary,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          Planned:{' '}
                          {formatINR(fp.amountPaise, { hideValue: hideBalances })}
                        </Text>
                      </View>

                      {!fp.isPaid && (
                        <Button
                          size="sm"
                          variant="outline"
                          onPress={() => {
                            if (fp.categoryId === 'ac_emi') {
                              router.push('/emi');
                            } else {
                              openQuickAdd({
                                type: 'expense',
                                categoryId: fp.categoryId,
                              });
                            }
                          }}
                        >
                          Record
                        </Button>
                      )}
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* Recent Transactions */}
            <View
              style={{
                borderRadius: 24,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.card,
                padding: 18,
                gap: 14,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <View>
                  <Text
                    style={{
                      fontFamily: FONTS.bold,
                      fontSize: 16,
                      color: colors.text,
                    }}
                  >
                    Recent Transactions
                  </Text>
                  <Text
                    style={{
                      fontFamily: FONTS.regular,
                      fontSize: 12,
                      color: colors.textSecondary,
                    }}
                  >
                    Latest entries for {monthLabel}
                  </Text>
                </View>
                <Pressable
                  onPress={() => router.push('/(tabs)/activity')}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 12,
                      color: colors.textSecondary,
                    }}
                  >
                    View All
                  </Text>
                  <ArrowRight size={14} color={colors.textSecondary} />
                </Pressable>
              </View>

              {recentTransactions.length === 0 ? (
                <EmptyState
                  title="No transactions this month"
                  description="Tap Add Expense or Add Income to record your first entry."
                  action={
                    <Button onPress={() => openQuickAdd({ type: 'expense' })}>
                      Add Transaction
                    </Button>
                  }
                />
              ) : (
                <View style={{ gap: 10 }}>
                  {recentTransactions.map((tx) => (
                    <TransactionCard
                      key={tx.id}
                      transaction={tx}
                      category={categoryMap.get(tx.categoryId)}
                      hideBalances={hideBalances}
                      showDate
                      onEdit={(item) =>
                        openQuickAdd({ editingTransaction: item })
                      }
                    />
                  ))}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
