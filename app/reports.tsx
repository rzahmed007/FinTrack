import { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  Text,
  View,
} from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  HeartHandshake,
  TrendingUp,
} from 'lucide-react-native';
import { ChartCard } from '@/components/charts/ChartCard';
import {
  CategoryBreakdownChart,
  IncomeVsExpenseBarChart,
  SpendingTrendChart,
} from '@/components/charts/MonochromeCharts';
import { StatCard } from '@/components/finance/StatCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Button } from '@/components/ui/Button';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import { exportTransactionsToCSV } from '@/services/financeService';
import {
  calculateExpenseBreakdown,
  isFixedExpenseCategory,
} from '@/utils/calculations';
import { formatINR } from '@/utils/currency';
import {
  getMonthDateBounds,
  getTodayIST,
  getWeekBoundsIST,
} from '@/utils/date';

type ReportGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export default function ReportsScreen() {
  const {
    transactions,
    categories,
    selectedMonthYear,
    yearlySummary,
    dailySpendingSeries,
    hideBalances,
    isRefreshing,
    refreshAll,
  } = useFinance();
  const { colors } = useTheme();
  const { showToast } = useToast();

  const todayIST = getTodayIST();
  const [granularity, setGranularity] = useState<ReportGranularity>('monthly');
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
    let parentSupport = 0;
    let fixed = 0;
    let variable = 0;

    for (const tx of periodTransactions) {
      if (tx.type === 'income') {
        income += tx.amountPaise;
        if (tx.categoryId === 'parent_support') {
          parentSupport += tx.amountPaise;
        }
      } else {
        if (isFixedExpenseCategory(tx.categoryId, categoryMap)) {
          fixed += tx.amountPaise;
        } else {
          variable += tx.amountPaise;
        }
      }
    }

    return {
      income,
      parentSupport,
      fixed,
      variable,
      expenses: fixed + variable,
      cashFlow: income - (fixed + variable),
    };
  }, [periodTransactions, categoryMap]);

  const periodBreakdown = useMemo(
    () => calculateExpenseBreakdown(periodTransactions, categories),
    [periodTransactions, categories],
  );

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
      <MobileHeader title="Reports" subtitle={dateRange.label} showBack />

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
          variant="outline"
          isLoading={exporting}
          onPress={() => void handleExportCSV()}
          leftIcon={<Download size={16} color={colors.text} />}
          fullWidth
        >
          Export CSV ({periodTransactions.length} rows)
        </Button>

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
              <Pressable
                key={item.id}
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
              </Pressable>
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
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <StatCard
            label="Period Income"
            value={formatINR(periodMetrics.income, { hideValue: hideBalances })}
            icon={<ArrowDownLeft size={16} color={colors.text} />}
            subtitle={`Parent: ${formatINR(periodMetrics.parentSupport, {
              hideValue: hideBalances,
            })}`}
            style={{ flex: 1 }}
          />
          <StatCard
            label="Period Expenses"
            value={formatINR(periodMetrics.expenses, { hideValue: hideBalances })}
            icon={<ArrowUpRight size={16} color={colors.text} />}
            subtitle={`Fixed ${formatINR(periodMetrics.fixed, {
              hideValue: hideBalances,
            })}`}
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
            label="Parent Support"
            value={formatINR(periodMetrics.parentSupport, {
              hideValue: hideBalances,
            })}
            icon={<HeartHandshake size={16} color={colors.text} />}
            subtitle={`Year: ${formatINR(yearlySummary.totalParentSupportPaise, {
              hideValue: hideBalances,
            })}`}
            style={{ flex: 1 }}
          />
        </View>

        {/* Charts */}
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
          title="Category Breakdown"
          subtitle={`Expenses within ${dateRange.label}`}
        >
          {periodBreakdown.length === 0 ? (
            <EmptyState
              title="No expenses in range"
              description="Adjust the reporting range to view category shares."
            />
          ) : (
            <CategoryBreakdownChart
              items={periodBreakdown}
              hideBalances={hideBalances}
            />
          )}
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
      </ScrollView>
    </View>
  );
}
