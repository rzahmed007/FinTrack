import { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  Share,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Download,
  Plus,
  TrendingUp,
  Wallet,
} from 'lucide-react-native';
import { ChartCard } from '@/components/charts/ChartCard';
import {
  CategoryBreakdownChart,
  IncomeVsExpenseBarChart,
  SpendingTrendChart,
} from '@/components/charts/MonochromeCharts';
import { StatCard } from '@/components/finance/StatCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { hapticLight, hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import { exportTransactionsToCSV } from '@/services/financeService';
import type { Category, Transaction } from '@/types/finance';
import {
  type CategoryBreakdownItem,
  calculateExpenseBreakdown,
  calculateIncomeBreakdown,
  isFixedExpenseCategory,
} from '@/utils/calculations';
import { formatINR } from '@/utils/currency';
import {
  formatDateDisplay,
  getMonthDateBounds,
  getTodayIST,
  getWeekBoundsIST,
} from '@/utils/date';

type ReportGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
type ReportFocus = 'all' | 'income' | 'expenses';

interface BreakdownSectionProps {
  title: string;
  subtitle: string;
  items: CategoryBreakdownItem[];
  transactions: Transaction[];
  categoryMap: Map<string, Category>;
  type: 'income' | 'expense';
  emptyTitle: string;
  emptyDescription: string;
  addButtonLabel: string;
  onAddPress: () => void;
  hideBalances: boolean;
}

function BreakdownSection({
  title,
  subtitle,
  items,
  transactions,
  categoryMap,
  type,
  emptyTitle,
  emptyDescription,
  addButtonLabel,
  onAddPress,
  hideBalances,
}: BreakdownSectionProps) {
  const { colors } = useTheme();
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(
    null,
  );

  const groupedTransactions = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of transactions) {
      if (tx.type !== type) continue;
      const list = map.get(tx.categoryId) ?? [];
      list.push(tx);
      map.set(tx.categoryId, list);
    }
    return map;
  }, [transactions, type]);

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      rightSlot={
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            void hapticLight();
            onAddPress();
          }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            borderRadius: 9999,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 10,
            paddingVertical: 6,
          }}
        >
          <Plus size={12} color={colors.text} />
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 11,
              color: colors.text,
            }}
          >
            {addButtonLabel}
          </Text>
        </TouchableOpacity>
      }
    >
      {items.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <View style={{ gap: 16 }}>
          <CategoryBreakdownChart items={items} hideBalances={hideBalances} />

          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: colors.border,
              paddingTop: 14,
              gap: 10,
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                letterSpacing: 0.7,
                textTransform: 'uppercase',
                color: colors.textSecondary,
              }}
            >
              {type === 'income'
                ? 'All Income Sources (Tap to view entries)'
                : 'All Expense Categories (Tap to view entries)'}
            </Text>

            {items.map((item) => {
              const cat = categoryMap.get(item.categoryId);
              const isExpanded = expandedCategoryId === item.categoryId;
              const categoryEntries =
                groupedTransactions.get(item.categoryId) ?? [];

              return (
                <View
                  key={item.categoryId}
                  style={{
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    overflow: 'hidden',
                  }}
                >
                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={() => {
                      void hapticSelection();
                      setExpandedCategoryId(isExpanded ? null : item.categoryId);
                    }}
                    style={{ padding: 12, gap: 8 }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          flex: 1,
                        }}
                      >
                        <View
                          style={{
                            height: 34,
                            width: 34,
                            borderRadius: 9999,
                            backgroundColor: colors.card,
                            borderWidth: 1,
                            borderColor: colors.border,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <CategoryIcon
                            icon={cat?.icon}
                            size={15}
                            color={colors.text}
                          />
                        </View>

                        <View style={{ flex: 1, gap: 2 }}>
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                              flexWrap: 'wrap',
                            }}
                          >
                            <Text
                              numberOfLines={1}
                              style={{
                                fontFamily: FONTS.bold,
                                fontSize: 13,
                                color: colors.text,
                              }}
                            >
                              {item.categoryName}
                            </Text>
                            {type === 'expense' &&
                              item.expenseGroup === 'fixed' && (
                                <Badge variant="outline">Fixed</Badge>
                              )}
                          </View>
                          <Text
                            style={{
                              fontFamily: FONTS.medium,
                              fontSize: 11,
                              color: colors.textSecondary,
                            }}
                          >
                            {item.transactionCount}{' '}
                            {item.transactionCount === 1 ? 'entry' : 'entries'}{' '}
                            • {item.percentage}%
                          </Text>
                        </View>
                      </View>

                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONTS.extrabold,
                            fontSize: 14,
                            color: colors.text,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {type === 'income' ? '+' : '−'}
                          {formatINR(item.totalPaise, {
                            hideValue: hideBalances,
                          })}
                        </Text>
                        {isExpanded ? (
                          <ChevronUp size={15} color={colors.textSecondary} />
                        ) : (
                          <ChevronDown size={15} color={colors.textSecondary} />
                        )}
                      </View>
                    </View>

                    <View
                      style={{
                        height: 5,
                        width: '100%',
                        borderRadius: 9999,
                        backgroundColor: colors.border,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          height: '100%',
                          width: `${Math.min(100, Math.max(4, item.percentage))}%`,
                          borderRadius: 9999,
                          backgroundColor: colors.primary,
                        }}
                      />
                    </View>
                  </TouchableOpacity>

                  {isExpanded && categoryEntries.length > 0 && (
                    <View
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: colors.border,
                        backgroundColor: colors.card,
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        gap: 8,
                      }}
                    >
                      {categoryEntries.map((entry) => (
                        <View
                          key={entry.id}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <Text
                              numberOfLines={1}
                              style={{
                                fontFamily: FONTS.medium,
                                fontSize: 12,
                                color: colors.text,
                              }}
                            >
                              {entry.note || item.categoryName}
                            </Text>
                            <Text
                              style={{
                                fontFamily: FONTS.regular,
                                fontSize: 11,
                                color: colors.textSecondary,
                              }}
                            >
                              {formatDateDisplay(entry.date, 'short')}
                            </Text>
                          </View>
                          <Text
                            style={{
                              fontFamily: FONTS.bold,
                              fontSize: 12,
                              color: colors.text,
                              fontVariant: ['tabular-nums'],
                            }}
                          >
                            {type === 'income' ? '+' : '−'}
                            {formatINR(entry.amountPaise, {
                              hideValue: hideBalances,
                            })}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </View>
      )}
    </ChartCard>
  );
}

export function ReportsView({ showBack = false }: { showBack?: boolean }) {
  const {
    transactions,
    categories,
    selectedMonthYear,
    yearlySummary,
    dailySpendingSeries,
    hideBalances,
    isRefreshing,
    refreshAll,
    openQuickAdd,
  } = useFinance();
  const { colors } = useTheme();
  const { showToast } = useToast();

  const todayIST = getTodayIST();
  const [granularity, setGranularity] = useState<ReportGranularity>('monthly');
  const [focus, setFocus] = useState<ReportFocus>('all');
  const [customStart, setCustomStart] = useState(
    getMonthDateBounds(selectedMonthYear.year, selectedMonthYear.month).start,
  );
  const [customEnd, setCustomEnd] = useState(todayIST);
  const [exporting, setExporting] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const dateRange = useMemo(() => {
    if (granularity === 'daily') {
      return { start: todayIST, end: todayIST, label: `Today (${todayIST})` };
    }
    if (granularity === 'weekly') {
      const wb = getWeekBoundsIST(todayIST);
      return { start: wb.start, end: wb.end, label: `${wb.start} to ${wb.end}` };
    }
    if (granularity === 'monthly') {
      const mb = getMonthDateBounds(
        selectedMonthYear.year,
        selectedMonthYear.month,
      );
      return {
        start: mb.start,
        end: mb.end,
        label: `${selectedMonthYear.year}-${String(selectedMonthYear.month).padStart(2, '0')}`,
      };
    }
    if (granularity === 'yearly') {
      return {
        start: `${selectedMonthYear.year}-01-01`,
        end: `${selectedMonthYear.year}-12-31`,
        label: `Year ${selectedMonthYear.year}`,
      };
    }
    return {
      start: customStart || '1970-01-01',
      end: customEnd || '2999-12-31',
      label: `${customStart || '...'} to ${customEnd || '...'}`,
    };
  }, [granularity, todayIST, selectedMonthYear, customStart, customEnd]);

  const periodTransactions = useMemo(
    () =>
      transactions.filter(
        (tx) => tx.date >= dateRange.start && tx.date <= dateRange.end,
      ),
    [transactions, dateRange],
  );

  const periodMetrics = useMemo(() => {
    let income = 0;
    let incomeCount = 0;
    let fixed = 0;
    let variable = 0;
    let expenseCount = 0;

    for (const tx of periodTransactions) {
      if (tx.type === 'income') {
        income += tx.amountPaise;
        incomeCount += 1;
      } else {
        expenseCount += 1;
        if (tx.emiId || isFixedExpenseCategory(tx.categoryId, categoryMap)) {
          fixed += tx.amountPaise;
        } else {
          variable += tx.amountPaise;
        }
      }
    }

    return {
      income,
      incomeCount,
      fixed,
      variable,
      expenses: fixed + variable,
      expenseCount,
      cashFlow: income - (fixed + variable),
    };
  }, [periodTransactions, categoryMap]);

  const incomeBreakdown = useMemo(
    () => calculateIncomeBreakdown(periodTransactions, categories),
    [periodTransactions, categories],
  );

  const expenseBreakdown = useMemo(
    () => calculateExpenseBreakdown(periodTransactions, categories),
    [periodTransactions, categories],
  );

  const topIncomeSource = incomeBreakdown[0] ?? null;

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const names = new Map(categories.map((c) => [c.id, c.name]));
      const csv = exportTransactionsToCSV(periodTransactions, names);
      const file = new File(Paths.cache, `fintrack-report-${granularity}.csv`);
      file.create({ overwrite: true });
      await file.write(csv);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/csv',
          dialogTitle: 'Export FinTrack CSV Report',
        });
      } else {
        await Share.share({
          title: `fintrack-report-${granularity}.csv`,
          message: csv,
        });
      }

      showToast({
        variant: 'success',
        title: 'CSV report exported',
        description: `${periodTransactions.length} transaction(s) prepared.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Unable to export CSV.',
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader
        title="Reports"
        subtitle={dateRange.label}
        showBack={showBack}
        showHideToggle
      />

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
        {/* Period Switcher */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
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
              { id: 'daily', label: 'Daily' },
              { id: 'weekly', label: 'Weekly' },
              { id: 'monthly', label: 'Monthly' },
              { id: 'yearly', label: 'Yearly' },
              { id: 'custom', label: 'Custom' },
            ] as const
          ).map((item) => {
            const active = granularity === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.8}
                onPress={() => {
                  void hapticSelection();
                  setGranularity(item.id);
                }}
                style={{
                  minHeight: 38,
                  paddingHorizontal: 16,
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
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {granularity === 'custom' && (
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
            <DatePicker
              label="Start Date"
              value={customStart}
              onChange={setCustomStart}
            />
            <DatePicker
              label="End Date"
              value={customEnd}
              onChange={setCustomEnd}
            />
          </View>
        )}

        {/* Report KPIs */}
        <Animated.View entering={FadeInDown.duration(260)} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <StatCard
              label="Period Income"
              value={formatINR(periodMetrics.income, { hideValue: hideBalances })}
              icon={<ArrowDownLeft size={16} color={colors.text} />}
              subtitle={`${periodMetrics.incomeCount} income ${
                periodMetrics.incomeCount === 1 ? 'entry' : 'entries'
              }`}
              style={{ flex: 1 }}
            />
            <StatCard
              label="Period Expenses"
              value={formatINR(periodMetrics.expenses, {
                hideValue: hideBalances,
              })}
              icon={<ArrowUpRight size={16} color={colors.text} />}
              subtitle={`${periodMetrics.expenseCount} expense ${
                periodMetrics.expenseCount === 1 ? 'entry' : 'entries'
              }`}
              style={{ flex: 1 }}
            />
          </View>

          <View style={{ flexDirection: 'row', gap: 12 }}>
            <StatCard
              label="Net Cash Flow"
              value={formatINR(periodMetrics.cashFlow, {
                showSign: true,
                hideValue: hideBalances,
              })}
              icon={<TrendingUp size={16} color={colors.text} />}
              emphasized
              subtitle="Income minus expenses"
              style={{ flex: 1 }}
            />
            <StatCard
              label="Top Income Source"
              value={
                topIncomeSource
                  ? formatINR(topIncomeSource.totalPaise, {
                      hideValue: hideBalances,
                    })
                  : '₹0'
              }
              icon={<Wallet size={16} color={colors.text} />}
              subtitle={
                topIncomeSource
                  ? `${topIncomeSource.categoryName} (${topIncomeSource.percentage}%)`
                  : 'No income in range'
              }
              style={{ flex: 1 }}
            />
          </View>
        </Animated.View>

        {/* Focus Switcher: All / Income Sources / Expenses */}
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
              { id: 'all', label: 'All' },
              { id: 'income', label: 'Income Sources' },
              { id: 'expenses', label: 'Expenses' },
            ] as const
          ).map((tab) => {
            const active = focus === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                activeOpacity={0.8}
                onPress={() => {
                  void hapticSelection();
                  setFocus(tab.id);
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
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Where Money Came From (Income by Category: Parents, Salary, Relatives, etc.) */}
        {(focus === 'all' || focus === 'income') && (
          <Animated.View entering={FadeInDown.duration(260).delay(40)}>
            <BreakdownSection
              title="Where Money Came From"
              subtitle={`Salary, Parents, Relatives & other sources • ${dateRange.label}`}
              items={incomeBreakdown}
              transactions={periodTransactions}
              categoryMap={categoryMap}
              type="income"
              emptyTitle="No income recorded in range"
              emptyDescription="Add Salary, Parents, Relatives, or other income to see your source breakdown."
              addButtonLabel="Add Income"
              onAddPress={() =>
                openQuickAdd({ type: 'income', categoryId: 'parent_support' })
              }
              hideBalances={hideBalances}
            />
          </Animated.View>
        )}

        {/* Expense Categories Breakdown */}
        {(focus === 'all' || focus === 'expenses') && (
          <Animated.View entering={FadeInDown.duration(260).delay(80)}>
            <BreakdownSection
              title="Expense Categories"
              subtitle={`Spending breakdown • ${dateRange.label}`}
              items={expenseBreakdown}
              transactions={periodTransactions}
              categoryMap={categoryMap}
              type="expense"
              emptyTitle="No expenses in range"
              emptyDescription="Adjust the reporting range or add an expense to view category shares."
              addButtonLabel="Add Expense"
              onAddPress={() =>
                openQuickAdd({ type: 'expense', categoryId: 'food' })
              }
              hideBalances={hideBalances}
            />
          </Animated.View>
        )}

        {focus === 'all' && (
          <>
            <ChartCard
              title={`Yearly Income vs Expenses (${selectedMonthYear.year})`}
              subtitle={`Annual Income: ${formatINR(
                yearlySummary.totalIncomePaise,
                { hideValue: hideBalances },
              )} • Expenses: ${formatINR(yearlySummary.totalExpensesPaise, {
                hideValue: hideBalances,
              })}`}
            >
              <IncomeVsExpenseBarChart
                months={yearlySummary.months}
                hideBalances={hideBalances}
              />
            </ChartCard>

            <ChartCard
              title="Daily Spending Trend (Selected Month)"
              subtitle="Calculated directly from the central transaction ledger"
            >
              <SpendingTrendChart
                data={dailySpendingSeries}
                hideBalances={hideBalances}
              />
            </ChartCard>
          </>
        )}

        <Button
          variant="outline"
          isLoading={exporting}
          onPress={() => void handleExportCSV()}
          leftIcon={<Download size={16} color={colors.text} />}
          fullWidth
        >
          Export CSV ({periodTransactions.length} rows)
        </Button>
      </ScrollView>
    </View>
  );
}
