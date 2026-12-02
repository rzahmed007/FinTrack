import { useEffect, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  Share,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  ListOrdered,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Tags,
  TrendingDown,
  TrendingUp,
} from 'lucide-react-native';
import { ChartCard } from '@/components/charts/ChartCard';
import {
  ReportDonutChart,
  ReportExpenseTrendChart,
  ReportGroupedBarChart,
} from '@/components/charts/MonochromeCharts';
import { StatCard } from '@/components/finance/StatCard';
import { TransactionCard } from '@/components/finance/TransactionCard';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Badge } from '@/components/ui/Badge';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { hapticLight, hapticSelection } from '@/lib/haptics';
import type { CloudFinancialReport } from '@/repositories/interfaces';
import { FONTS } from '@/lib/theme';
import {
  type ReportExportFormat,
  buildReportCSV,
  buildReportExcelXML,
  buildReportPDF,
} from '@/services/reportExportService';
import type { Category, Transaction } from '@/types/finance';
import {
  type CategoryBreakdownItem,
  calculateExpenseBreakdown,
  calculateIncomeBreakdown,
} from '@/utils/calculations';
import { formatINR } from '@/utils/currency';
import { formatDateDisplay, getMonthDateBounds, getTodayIST } from '@/utils/date';
import {
  type PaymentMethodBucketKey,
  type ReportDatePreset,
  type ReportFilters,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_OPTIONS,
  buildCategoryMap,
  calculateEMIReportAnalysis,
  calculateGroupedPeriodSeries,
  calculatePaymentMethodBreakdown,
  calculateReportSummaryMetrics,
  filterTransactionsForRange,
  generateFinancialInsights,
  getReportDateRange,
} from '@/utils/reports';

const DATE_PRESETS: { id: ReportDatePreset; label: string }[] = [
  { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'this_year', label: 'This Year' },
  { id: 'custom', label: 'Custom Range' },
];

const DEFAULT_FILTERS: ReportFilters = {
  type: 'all',
  categoryId: 'all',
  paymentMethod: 'all',
};

interface DrilldownModalState {
  title: string;
  subtitle: string;
  transactions: Transaction[];
}

interface BreakdownRowListProps {
  items: CategoryBreakdownItem[];
  categoryMap: Map<string, Category>;
  type: 'income' | 'expense';
  hideBalances: boolean;
  onSelectCategory: (item: CategoryBreakdownItem) => void;
}

function BreakdownRowList({
  items,
  categoryMap,
  type,
  hideBalances,
  onSelectCategory,
}: BreakdownRowListProps) {
  const { colors } = useTheme();

  return (
    <View style={{ gap: 10 }}>
      {items.map((item) => {
        const cat = categoryMap.get(item.categoryId);
        return (
          <TouchableOpacity
            key={item.categoryId}
            activeOpacity={0.78}
            onPress={() => {
              void hapticLight();
              onSelectCategory(item);
            }}
            style={{
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              padding: 12,
              gap: 8,
            }}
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
                    height: 36,
                    width: 36,
                    borderRadius: 9999,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.card,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CategoryIcon icon={cat?.icon} size={15} color={colors.text} />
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
                    {type === 'expense' && item.expenseGroup === 'fixed' && (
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
                    {item.transactionCount === 1 ? 'entry' : 'entries'} •{' '}
                    {item.percentage}%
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
                  {formatINR(item.totalPaise, {
                    forceDecimals: true,
                    hideValue: hideBalances,
                  })}
                </Text>
                <ChevronRight size={14} color={colors.textSecondary} />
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
                  width: `${Math.min(100, Math.max(3, item.percentage))}%`,
                  borderRadius: 9999,
                  backgroundColor: colors.primary,
                }}
              />
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function ReportsView({ showBack = false }: { showBack?: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const {
    isLoading,
    isRefreshing,
    refreshAll,
    reportVersion,
    fetchCloudReport,
    transactions,
    categories,
    emis,
    selectedMonthYear,
    hideBalances,
    toggleHideBalances,
    openQuickAdd,
  } = useFinance();
  const { colors, isDark } = useTheme();
  const { showToast } = useToast();

  const todayIST = getTodayIST();
  const defaultCustomStart = getMonthDateBounds(
    selectedMonthYear.year,
    selectedMonthYear.month,
  ).start;

  const [preset, setPreset] = useState<ReportDatePreset>('this_month');
  const [customStart, setCustomStart] = useState(defaultCustomStart);
  const [customEnd, setCustomEnd] = useState(todayIST);
  const [filters, setFilters] = useState<ReportFilters>(DEFAULT_FILTERS);

  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [customRangeSheetOpen, setCustomRangeSheetOpen] = useState(false);
  const [exportSheetOpen, setExportSheetOpen] = useState(false);
  const [drilldown, setDrilldown] = useState<DrilldownModalState | null>(null);
  const [exportingFormat, setExportingFormat] =
    useState<ReportExportFormat | null>(null);
  const [cloudReport, setCloudReport] = useState<CloudFinancialReport | null>(
    null,
  );
  const [cloudReportError, setCloudReportError] = useState<string | null>(null);

  const range = useMemo(
    () => getReportDateRange(preset, todayIST, customStart, customEnd),
    [preset, todayIST, customStart, customEnd],
  );

  useEffect(() => {
    let active = true;
    fetchCloudReport(range, filters)
      .then((res) => {
        if (active) {
          setCloudReportError(null);
          setCloudReport(res);
        }
      })
      .catch((err) => {
        if (active) {
          setCloudReportError(
            err instanceof Error
              ? err.message
              : 'Unable to load cloud report.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [fetchCloudReport, range, filters, reportVersion]);

  const categoryMap = useMemo(() => buildCategoryMap(categories), [categories]);

  const activeFilterCount =
    (filters.type !== 'all' ? 1 : 0) +
    (filters.categoryId !== 'all' ? 1 : 0) +
    (filters.paymentMethod !== 'all' ? 1 : 0);

  const periodTransactions = useMemo(
    () =>
      filterTransactionsForRange(
        transactions,
        range.start,
        range.end,
        filters,
      ),
    [transactions, range.start, range.end, filters],
  );

  const previousPeriodTransactions = useMemo(
    () =>
      filterTransactionsForRange(
        transactions,
        range.previousStart,
        range.previousEnd,
        filters,
      ),
    [transactions, range.previousStart, range.previousEnd, filters],
  );

  const derivedMetrics = useMemo(
    () =>
      calculateReportSummaryMetrics(
        periodTransactions,
        previousPeriodTransactions,
        range.elapsedDays,
      ),
    [periodTransactions, previousPeriodTransactions, range.elapsedDays],
  );
  const metrics = cloudReport?.summary ?? derivedMetrics;

  const derivedGroupedSeries = useMemo(
    () => calculateGroupedPeriodSeries(periodTransactions, range),
    [periodTransactions, range],
  );
  const groupedSeries = cloudReport?.groupedSeries ?? derivedGroupedSeries;

  const highestSpendingPeriod = useMemo(() => {
    if (groupedSeries.length === 0) return null;
    let maxPoint = groupedSeries[0];
    for (const pt of groupedSeries) {
      if (pt.expensePaise > maxPoint.expensePaise) {
        maxPoint = pt;
      }
    }
    return maxPoint.expensePaise > 0 ? maxPoint : null;
  }, [groupedSeries]);

  const derivedExpenseBreakdown = useMemo(
    () => calculateExpenseBreakdown(periodTransactions, categories),
    [periodTransactions, categories],
  );
  const expenseBreakdown =
    cloudReport?.expenseBreakdown ?? derivedExpenseBreakdown;

  const derivedIncomeBreakdown = useMemo(
    () => calculateIncomeBreakdown(periodTransactions, categories),
    [periodTransactions, categories],
  );
  const incomeBreakdown = cloudReport?.incomeBreakdown ?? derivedIncomeBreakdown;

  const derivedEmiAnalysis = useMemo(
    () =>
      calculateEMIReportAnalysis(
        emis,
        periodTransactions,
        metrics.totalIncomePaise,
        todayIST,
      ),
    [emis, periodTransactions, metrics.totalIncomePaise, todayIST],
  );
  const emiAnalysis = cloudReport?.emiAnalysis ?? derivedEmiAnalysis;

  const derivedPaymentMethods = useMemo(
    () => calculatePaymentMethodBreakdown(periodTransactions),
    [periodTransactions],
  );
  const paymentMethods = cloudReport?.paymentMethods ?? derivedPaymentMethods;

  const insights = useMemo(
    () =>
      generateFinancialInsights({
        summary: metrics,
        expenseBreakdown,
        incomeBreakdown,
        emiAnalysis,
        previousLabel: range.previousLabel,
        hideBalances,
      }),
    [
      metrics,
      expenseBreakdown,
      incomeBreakdown,
      emiAnalysis,
      range.previousLabel,
      hideBalances,
    ],
  );

  const openDetailedReport = (kind: string) => {
    void hapticLight();
    router.push({
      pathname: '/report-detail',
      params: {
        kind,
        preset: range.preset,
        start: range.start,
        end: range.end,
        type: filters.type,
        categoryId: filters.categoryId,
        paymentMethod: filters.paymentMethod,
      },
    });
  };

  const handleExport = async (format: ReportExportFormat) => {
    setExportingFormat(format);
    try {
      const payload = {
        range,
        transactions: periodTransactions,
        categories,
        summary: metrics,
        expenseBreakdown,
        incomeBreakdown,
        emiAnalysis,
        paymentMethods,
      };

      const ext =
        format === 'pdf' ? 'pdf' : format === 'excel' ? 'xls' : 'csv';
      const mimeType =
        format === 'pdf'
          ? 'application/pdf'
          : format === 'excel'
            ? 'application/vnd.ms-excel'
            : 'text/csv';

      const uti =
        format === 'pdf'
          ? 'com.adobe.pdf'
          : format === 'excel'
            ? 'com.microsoft.excel.xls'
            : 'public.comma-separated-values-text';

      const content =
        format === 'pdf'
          ? buildReportPDF(payload)
          : format === 'excel'
            ? buildReportExcelXML(payload)
            : buildReportCSV(payload);

      const fileName = `fintrack-report-${range.preset}.${ext}`;
      const file = new File(Paths.cache, fileName);
      file.create({ overwrite: true });
      await file.write(content);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType,
          UTI: uti,
          dialogTitle: `Export FinTrack ${format.toUpperCase()} Report`,
        });
      } else {
        await Share.share({
          title: fileName,
          message: content,
        });
      }

      setExportSheetOpen(false);
      showToast({
        variant: 'success',
        title: `${format.toUpperCase()} report ready`,
        description: `${periodTransactions.length} transaction(s) exported for ${range.label}.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Export failed',
        description:
          err instanceof Error ? err.message : 'Unable to export report.',
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const enterAnim = (delayMs: number) =>
    reducedMotion ? undefined : FadeInDown.duration(260).delay(delayMs);

  const heroChangeLabel = cloudReportError
    ? `Offline fallback • ${range.label}`
    : metrics.netCashFlowChangePct !== null
      ? `${metrics.netCashFlowChangePct >= 0 ? '↑' : '↓'} ${Math.abs(metrics.netCashFlowChangePct)}% vs ${range.previousLabel}`
      : `Current • ${range.label}`;

  const highestExpenseCategoryName = metrics.highestExpenseTx
    ? categoryMap.get(metrics.highestExpenseTx.categoryId)?.name ??
      metrics.highestExpenseTx.categoryId
    : 'No expenses';

  const detailedReportCards = [
    {
      kind: 'income',
      title: 'Income Report',
      description: 'Salary, Parents, Relatives & other inflows',
      icon: ArrowDownLeft,
    },
    {
      kind: 'expense',
      title: 'Expense Report',
      description: 'Fixed bills, personal spending & EMI outflows',
      icon: ArrowUpRight,
    },
    {
      kind: 'category',
      title: 'Category Report',
      description: 'Ranked share across all categories',
      icon: Tags,
    },
    {
      kind: 'emi',
      title: 'EMI Report',
      description: 'Installment progress, dues & loan ratio',
      icon: CalendarClock,
    },
    {
      kind: 'payment_method',
      title: 'Payment Method Report',
      description: 'UPI, Cash, Cards & Bank Transfer usage',
      icon: CreditCard,
    },
    {
      kind: 'transactions',
      title: 'Transaction Report',
      description: 'Searchable ledger for the selected range',
      icon: ListOrdered,
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Section 1 — Header */}
      <View
        style={{
          paddingTop: Math.max(insets.top, 8) + 8,
          paddingBottom: 14,
          paddingHorizontal: 20,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          backgroundColor: colors.background,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            flex: 1,
          }}
        >
          {showBack && (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => router.back()}
              accessibilityLabel="Go back"
              hitSlop={8}
              style={{
                height: 40,
                width: 40,
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.card,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ChevronLeft size={20} color={colors.text} />
            </TouchableOpacity>
          )}
          <View style={{ flex: 1 }}>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 20,
                color: colors.text,
                letterSpacing: -0.3,
              }}
            >
              Reports
            </Text>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONTS.regular,
                fontSize: 12,
                color: colors.textSecondary,
              }}
            >
              Understand your financial activity.
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              void hapticLight();
              toggleHideBalances();
            }}
            accessibilityLabel={hideBalances ? 'Show values' : 'Hide values'}
            style={{
              height: 40,
              width: 40,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.card,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {hideBalances ? (
              <EyeOff size={16} color={colors.text} />
            ) : (
              <Eye size={16} color={colors.text} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              void hapticLight();
              setFilterSheetOpen(true);
            }}
            accessibilityLabel="Filter reports"
            style={{
              height: 40,
              width: 40,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor:
                activeFilterCount > 0 ? colors.primary : colors.border,
              backgroundColor:
                activeFilterCount > 0 ? colors.primary : colors.card,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <SlidersHorizontal
              size={16}
              color={
                activeFilterCount > 0 ? colors.primaryForeground : colors.text
              }
            />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              void hapticLight();
              setExportSheetOpen(true);
            }}
            accessibilityLabel="Export report"
            style={{
              height: 40,
              width: 40,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.card,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Download size={16} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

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
          paddingBottom: 96,
          gap: 16,
        }}
      >
        {/* Section 2 — Date Range Filter */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
        >
          {DATE_PRESETS.map((item) => {
            const active = preset === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.8}
                onPress={() => {
                  void hapticSelection();
                  setPreset(item.id);
                  if (item.id === 'custom') {
                    setCustomRangeSheetOpen(true);
                  }
                }}
                style={{
                  minHeight: 40,
                  paddingHorizontal: 16,
                  borderRadius: 9999,
                  borderWidth: 1,
                  borderColor: active ? colors.primary : colors.border,
                  backgroundColor: active ? colors.primary : colors.card,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: active ? FONTS.bold : FONTS.medium,
                    fontSize: 12,
                    color: active ? colors.primaryForeground : colors.text,
                  }}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {preset === 'custom' && (
          <TouchableOpacity
            activeOpacity={0.78}
            onPress={() => {
              void hapticLight();
              setCustomRangeSheetOpen(true);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              paddingHorizontal: 14,
              paddingVertical: 11,
              gap: 8,
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.medium,
                fontSize: 12,
                color: colors.text,
              }}
            >
              Custom: {range.label}
            </Text>
            <Text
              style={{
                fontFamily: FONTS.bold,
                fontSize: 12,
                color: colors.text,
                textDecorationLine: 'underline',
              }}
            >
              Change Dates
            </Text>
          </TouchableOpacity>
        )}

        {activeFilterCount > 0 && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderRadius: 14,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              paddingHorizontal: 14,
              paddingVertical: 10,
              gap: 8,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONTS.medium,
                fontSize: 12,
                color: colors.text,
                flex: 1,
              }}
            >
              Active filters ({activeFilterCount}) •{' '}
              {filters.type !== 'all' ? filters.type.toUpperCase() : 'All'}{' '}
              {filters.categoryId !== 'all'
                ? `• ${categoryMap.get(filters.categoryId)?.name ?? filters.categoryId}`
                : ''}{' '}
              {filters.paymentMethod !== 'all'
                ? `• ${PAYMENT_METHOD_LABELS[filters.paymentMethod]}`
                : ''}
            </Text>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                void hapticSelection();
                setFilters(DEFAULT_FILTERS);
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 12,
                  color: colors.text,
                  textDecorationLine: 'underline',
                }}
              >
                Reset
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {isLoading ? (
          <View style={{ gap: 16 }}>
            <SkeletonLoader lines={4} />
            <SkeletonLoader lines={3} />
            <SkeletonLoader lines={4} />
          </View>
        ) : (
          <>
            {/* Section 3 — Financial Summary */}
            <Animated.View entering={enterAnim(0)} style={{ gap: 12 }}>
              <View
                style={{
                  borderRadius: 24,
                  backgroundColor: isDark ? '#141414' : '#000000',
                  borderWidth: isDark ? 1 : 0,
                  borderColor: '#2A2A2A',
                  padding: 20,
                  gap: 16,
                  shadowColor: '#000',
                  shadowOpacity: 0.1,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 3,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 11,
                      letterSpacing: 0.8,
                      textTransform: 'uppercase',
                      color: 'rgba(255,255,255,0.68)',
                    }}
                  >
                    Net Cash Flow
                  </Text>
                  <View
                    style={{
                      borderRadius: 9999,
                      backgroundColor: 'rgba(255,255,255,0.12)',
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: FONTS.semibold,
                        fontSize: 11,
                        color: '#FFFFFF',
                      }}
                    >
                      {heroChangeLabel}
                    </Text>
                  </View>
                </View>

                <AnimatedNumber
                  valuePaise={metrics.netCashFlowPaise}
                  forceDecimals
                  showSign
                  hideValue={hideBalances}
                  adjustsFontSizeToFit
                  style={{
                    fontFamily: FONTS.extrabold,
                    fontSize: 32,
                    color: '#FFFFFF',
                    letterSpacing: -0.6,
                  }}
                />

                <View
                  style={{
                    flexDirection: 'row',
                    borderTopWidth: 1,
                    borderTopColor: 'rgba(255,255,255,0.12)',
                    paddingTop: 14,
                    gap: 12,
                  }}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text
                      style={{
                        fontFamily: FONTS.medium,
                        fontSize: 11,
                        color: 'rgba(255,255,255,0.65)',
                      }}
                    >
                      Total Income
                    </Text>
                    <AnimatedNumber
                      valuePaise={metrics.totalIncomePaise}
                      forceDecimals
                      hideValue={hideBalances}
                      adjustsFontSizeToFit
                      style={{
                        fontFamily: FONTS.bold,
                        fontSize: 16,
                        color: '#FFFFFF',
                      }}
                    />
                    <Text
                      style={{
                        fontFamily: FONTS.medium,
                        fontSize: 10,
                        color: 'rgba(255,255,255,0.55)',
                      }}
                    >
                      {metrics.incomeChangePct !== null
                        ? `${metrics.incomeChangePct >= 0 ? '+' : ''}${metrics.incomeChangePct}% vs ${range.previousLabel}`
                        : `${metrics.incomeCount} entries`}
                    </Text>
                  </View>

                  <View
                    style={{
                      width: 1,
                      backgroundColor: 'rgba(255,255,255,0.12)',
                    }}
                  />

                  <View style={{ flex: 1, gap: 4 }}>
                    <Text
                      style={{
                        fontFamily: FONTS.medium,
                        fontSize: 11,
                        color: 'rgba(255,255,255,0.65)',
                      }}
                    >
                      Total Expenses
                    </Text>
                    <AnimatedNumber
                      valuePaise={metrics.totalExpensesPaise}
                      forceDecimals
                      hideValue={hideBalances}
                      adjustsFontSizeToFit
                      style={{
                        fontFamily: FONTS.bold,
                        fontSize: 16,
                        color: '#FFFFFF',
                      }}
                    />
                    <Text
                      style={{
                        fontFamily: FONTS.medium,
                        fontSize: 10,
                        color: 'rgba(255,255,255,0.55)',
                      }}
                    >
                      {metrics.expenseChangePct !== null
                        ? `${metrics.expenseChangePct >= 0 ? '+' : ''}${metrics.expenseChangePct}% vs ${range.previousLabel}`
                        : `${metrics.expenseCount} entries`}
                    </Text>
                  </View>
                </View>
              </View>

              {/* 4 Compact Summary Cards */}
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <StatCard
                  label="Total EMI Paid"
                  value={formatINR(metrics.totalEMIPaidPaise, {
                    forceDecimals: true,
                    hideValue: hideBalances,
                  })}
                  icon={<CalendarClock size={15} color={colors.text} />}
                  subtitle={`${metrics.emiBurdenPct}% of income`}
                  style={{ flex: 1 }}
                />
                <StatCard
                  label="Avg Daily Expense"
                  value={formatINR(metrics.averageDailyExpensePaise, {
                    forceDecimals: true,
                    hideValue: hideBalances,
                  })}
                  icon={<TrendingDown size={15} color={colors.text} />}
                  subtitle={`${range.elapsedDays} elapsed days`}
                  style={{ flex: 1 }}
                />
              </View>

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <StatCard
                  label="Transactions"
                  value={String(metrics.totalTransactionsCount)}
                  icon={<ListOrdered size={15} color={colors.text} />}
                  subtitle={`${metrics.incomeCount} in • ${metrics.expenseCount} out`}
                  style={{ flex: 1 }}
                />
                <StatCard
                  label="Highest Expense"
                  value={formatINR(metrics.highestExpenseTx?.amountPaise ?? 0, {
                    forceDecimals: true,
                    hideValue: hideBalances,
                  })}
                  icon={<ArrowUpRight size={15} color={colors.text} />}
                  subtitle={highestExpenseCategoryName}
                  style={{ flex: 1 }}
                />
              </View>
            </Animated.View>

            {/* Section 4 — Income vs Expenses */}
            <Animated.View entering={enterAnim(40)}>
              <ChartCard
                title="Income vs Expenses"
                subtitle={`${range.bucketGranularity.charAt(0).toUpperCase() + range.bucketGranularity.slice(1)} comparison • ${range.label}`}
              >
                {metrics.totalIncomePaise === 0 &&
                metrics.totalExpensesPaise === 0 ? (
                  <EmptyState
                    title="No cash flow in range"
                    description="Record income or expenses in this date range to view comparison bars."
                  />
                ) : (
                  <ReportGroupedBarChart
                    series={groupedSeries}
                    hideBalances={hideBalances}
                  />
                )}
              </ChartCard>
            </Animated.View>

            {/* Section 5 — Expense Breakdown */}
            <Animated.View entering={enterAnim(80)}>
              <ChartCard
                title="Expense Breakdown"
                subtitle={`Category shares • Tap any category for transactions`}
                rightSlot={
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      void hapticLight();
                      openQuickAdd({ type: 'expense', categoryId: 'food' });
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
                      Expense
                    </Text>
                  </TouchableOpacity>
                }
              >
                {expenseBreakdown.length === 0 ? (
                  <EmptyState
                    title="No expenses recorded"
                    description="No expenses fall within the selected date range and filters."
                  />
                ) : (
                  <View style={{ gap: 16 }}>
                    <ReportDonutChart
                      items={expenseBreakdown}
                      totalLabel="Total Expenses"
                      totalPaise={metrics.totalExpensesPaise}
                      hideBalances={hideBalances}
                    />
                    <BreakdownRowList
                      items={expenseBreakdown}
                      categoryMap={categoryMap}
                      type="expense"
                      hideBalances={hideBalances}
                      onSelectCategory={(item) =>
                        setDrilldown({
                          title: item.categoryName,
                          subtitle: `${item.transactionCount} expense ${item.transactionCount === 1 ? 'entry' : 'entries'} • ${range.label}`,
                          transactions: periodTransactions.filter(
                            (tx) =>
                              tx.type === 'expense' &&
                              tx.categoryId === item.categoryId,
                          ),
                        })
                      }
                    />
                  </View>
                )}
              </ChartCard>
            </Animated.View>

            {/* Section 6 — Income Sources */}
            <Animated.View entering={enterAnim(120)}>
              <ChartCard
                title="Income Sources"
                subtitle="Where you received money from • Tap to inspect"
                rightSlot={
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      void hapticLight();
                      openQuickAdd({
                        type: 'income',
                        categoryId: 'parent_support',
                      });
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
                      Income
                    </Text>
                  </TouchableOpacity>
                }
              >
                {incomeBreakdown.length === 0 ? (
                  <EmptyState
                    title="No income recorded"
                    description="Add Salary, Parents, Relatives, or other income sources to see inflows."
                  />
                ) : (
                  <BreakdownRowList
                    items={incomeBreakdown}
                    categoryMap={categoryMap}
                    type="income"
                    hideBalances={hideBalances}
                    onSelectCategory={(item) =>
                      setDrilldown({
                        title: item.categoryName,
                        subtitle: `${item.transactionCount} income ${item.transactionCount === 1 ? 'entry' : 'entries'} • ${range.label}`,
                        transactions: periodTransactions.filter(
                          (tx) =>
                            tx.type === 'income' &&
                            tx.categoryId === item.categoryId,
                        ),
                      })
                    }
                  />
                )}
              </ChartCard>
            </Animated.View>

            {/* Section 7 — EMI Analysis */}
            <Animated.View entering={enterAnim(160)}>
              <ChartCard
                title="EMI Analysis"
                subtitle={`${emiAnalysis.activeEMICount} active EMI schedule(s)`}
                rightSlot={
                  <Button
                    variant="outline"
                    size="sm"
                    onPress={() => openDetailedReport('emi')}
                  >
                    View Details
                  </Button>
                }
              >
                {emis.length === 0 && emiAnalysis.periodEMIPaidPaise === 0 ? (
                  <EmptyState
                    title="No EMI schedules yet"
                    description="Add an EMI in the EMI manager to monitor installment burden and upcoming dues."
                  />
                ) : (
                  <View style={{ gap: 14 }}>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View
                        style={{
                          flex: 1,
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: colors.border,
                          backgroundColor: colors.surface,
                          padding: 12,
                          gap: 4,
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONTS.semibold,
                            fontSize: 11,
                            color: colors.textSecondary,
                          }}
                        >
                          Paid (Period)
                        </Text>
                        <Text
                          style={{
                            fontFamily: FONTS.extrabold,
                            fontSize: 16,
                            color: colors.text,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {formatINR(emiAnalysis.periodEMIPaidPaise, {
                            forceDecimals: true,
                            hideValue: hideBalances,
                          })}
                        </Text>
                      </View>

                      <View
                        style={{
                          flex: 1,
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: colors.border,
                          backgroundColor: colors.surface,
                          padding: 12,
                          gap: 4,
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONTS.semibold,
                            fontSize: 11,
                            color: colors.textSecondary,
                          }}
                        >
                          Upcoming EMI
                        </Text>
                        <Text
                          style={{
                            fontFamily: FONTS.extrabold,
                            fontSize: 16,
                            color: colors.text,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {formatINR(emiAnalysis.upcomingEMIAmountPaise, {
                            forceDecimals: true,
                            hideValue: hideBalances,
                          })}
                        </Text>
                      </View>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View
                        style={{
                          flex: 1,
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: colors.border,
                          backgroundColor: colors.surface,
                          padding: 12,
                          gap: 4,
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONTS.semibold,
                            fontSize: 11,
                            color: colors.textSecondary,
                          }}
                        >
                          Pending Installments
                        </Text>
                        <Text
                          style={{
                            fontFamily: FONTS.bold,
                            fontSize: 14,
                            color: colors.text,
                          }}
                        >
                          {emiAnalysis.pendingInstallmentsCount !== null
                            ? `${emiAnalysis.pendingInstallmentsCount} left`
                            : `${emiAnalysis.unpaidCycleCount} unpaid this cycle`}
                        </Text>
                      </View>

                      <View
                        style={{
                          flex: 1,
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: colors.border,
                          backgroundColor: colors.surface,
                          padding: 12,
                          gap: 4,
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONTS.semibold,
                            fontSize: 11,
                            color: colors.textSecondary,
                          }}
                        >
                          Outstanding Loan
                        </Text>
                        <Text
                          style={{
                            fontFamily: FONTS.bold,
                            fontSize: 14,
                            color: colors.text,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {emiAnalysis.outstandingLoanPaise !== null
                            ? formatINR(emiAnalysis.outstandingLoanPaise, {
                                forceDecimals: true,
                                hideValue: hideBalances,
                              })
                            : 'Flexible tenure'}
                        </Text>
                      </View>
                    </View>

                    <View
                      style={{
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: FONTS.medium,
                          fontSize: 12,
                          color: colors.textSecondary,
                        }}
                      >
                        EMI-to-Income Ratio
                      </Text>
                      <Text
                        style={{
                          fontFamily: FONTS.extrabold,
                          fontSize: 13,
                          color: colors.text,
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {emiAnalysis.emiToIncomeRatioPct}%
                      </Text>
                    </View>

                    {emiAnalysis.upcomingSchedules.length > 0 && (
                      <View style={{ gap: 8 }}>
                        <Text
                          style={{
                            fontFamily: FONTS.semibold,
                            fontSize: 11,
                            letterSpacing: 0.7,
                            textTransform: 'uppercase',
                            color: colors.textSecondary,
                          }}
                        >
                          Upcoming Payment Dates
                        </Text>
                        {emiAnalysis.upcomingSchedules.slice(0, 3).map((sch) => (
                          <View
                            key={sch.emiId}
                            style={{
                              borderRadius: 14,
                              borderWidth: 1,
                              borderColor: colors.border,
                              backgroundColor: colors.card,
                              padding: 11,
                              gap: 6,
                            }}
                          >
                            <View
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                              }}
                            >
                              <View style={{ flex: 1 }}>
                                <Text
                                  numberOfLines={1}
                                  style={{
                                    fontFamily: FONTS.bold,
                                    fontSize: 13,
                                    color: colors.text,
                                  }}
                                >
                                  {sch.name}
                                </Text>
                                <Text
                                  style={{
                                    fontFamily: FONTS.regular,
                                    fontSize: 11,
                                    color: colors.textSecondary,
                                  }}
                                >
                                  Due {formatDateDisplay(sch.nextDueDate, 'medium')}
                                </Text>
                              </View>
                              <Text
                                style={{
                                  fontFamily: FONTS.extrabold,
                                  fontSize: 13,
                                  color: colors.text,
                                  fontVariant: ['tabular-nums'],
                                }}
                              >
                                {formatINR(sch.amountPaise, {
                                  forceDecimals: true,
                                  hideValue: hideBalances,
                                })}
                              </Text>
                            </View>
                            {sch.progressPct !== null &&
                              sch.totalInstallments !== null && (
                                <View style={{ gap: 4 }}>
                                  <View
                                    style={{
                                      height: 4,
                                      borderRadius: 9999,
                                      backgroundColor: colors.surface,
                                      overflow: 'hidden',
                                    }}
                                  >
                                    <View
                                      style={{
                                        height: '100%',
                                        width: `${sch.progressPct}%`,
                                        borderRadius: 9999,
                                        backgroundColor: colors.primary,
                                      }}
                                    />
                                  </View>
                                  <Text
                                    style={{
                                      fontFamily: FONTS.medium,
                                      fontSize: 10,
                                      color: colors.textSecondary,
                                    }}
                                  >
                                    {sch.paidCount}/{sch.totalInstallments}{' '}
                                    installments ({sch.progressPct}%)
                                  </Text>
                                </View>
                              )}
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                )}
              </ChartCard>
            </Animated.View>

            {/* Section 8 — Expense Trends */}
            <Animated.View entering={enterAnim(200)}>
              <ChartCard
                title="Expense Trends"
                subtitle={`Spending velocity • ${range.label}`}
              >
                {metrics.totalExpensesPaise === 0 &&
                metrics.prevExpensesPaise === 0 ? (
                  <EmptyState
                    title="No spending trend yet"
                    description="Log expenses in this period to track changes over time."
                  />
                ) : (
                  <View style={{ gap: 14 }}>
                    <ReportExpenseTrendChart
                      series={groupedSeries}
                      hideBalances={hideBalances}
                    />

                    <View
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: colors.border,
                        paddingTop: 12,
                        gap: 8,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONTS.medium,
                            fontSize: 12,
                            color: colors.textSecondary,
                          }}
                        >
                          Current Period Expenses
                        </Text>
                        <Text
                          style={{
                            fontFamily: FONTS.bold,
                            fontSize: 12,
                            color: colors.text,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {formatINR(metrics.totalExpensesPaise, {
                            forceDecimals: true,
                            hideValue: hideBalances,
                          })}
                        </Text>
                      </View>

                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONTS.medium,
                            fontSize: 12,
                            color: colors.textSecondary,
                          }}
                        >
                          Previous Period ({range.previousLabel})
                        </Text>
                        <Text
                          style={{
                            fontFamily: FONTS.bold,
                            fontSize: 12,
                            color: colors.text,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {formatINR(metrics.prevExpensesPaise, {
                            forceDecimals: true,
                            hideValue: hideBalances,
                          })}
                        </Text>
                      </View>

                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONTS.medium,
                            fontSize: 12,
                            color: colors.textSecondary,
                          }}
                        >
                          Change vs Previous
                        </Text>
                        <Text
                          style={{
                            fontFamily: FONTS.bold,
                            fontSize: 12,
                            color: colors.text,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {metrics.expenseChangePct !== null
                            ? `${metrics.expenseChangePct > 0 ? '+' : ''}${metrics.expenseChangePct}%`
                            : 'N/A (no prior spend)'}
                        </Text>
                      </View>

                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONTS.medium,
                            fontSize: 12,
                            color: colors.textSecondary,
                          }}
                        >
                          Highest Spending Period
                        </Text>
                        <Text
                          style={{
                            fontFamily: FONTS.bold,
                            fontSize: 12,
                            color: colors.text,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {highestSpendingPeriod
                            ? `${highestSpendingPeriod.fullLabel} (${formatINR(highestSpendingPeriod.expensePaise, { compact: true, hideValue: hideBalances })})`
                            : 'None'}
                        </Text>
                      </View>

                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONTS.medium,
                            fontSize: 12,
                            color: colors.textSecondary,
                          }}
                        >
                          Average Daily Spending
                        </Text>
                        <Text
                          style={{
                            fontFamily: FONTS.bold,
                            fontSize: 12,
                            color: colors.text,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {formatINR(metrics.averageDailyExpensePaise, {
                            forceDecimals: true,
                            hideValue: hideBalances,
                          })}
                        </Text>
                      </View>
                    </View>
                  </View>
                )}
              </ChartCard>
            </Animated.View>

            {/* Section 9 — Payment Method Analysis */}
            <Animated.View entering={enterAnim(240)}>
              <ChartCard
                title="Payment Method Analysis"
                subtitle="UPI, Cash, Debit Card, Credit Card & Bank Transfer"
              >
                {paymentMethods.length === 0 ? (
                  <EmptyState
                    title="No transactions in range"
                    description="Transactions tagged with UPI, Cash, Cards, or Bank Transfer will group here."
                  />
                ) : (
                  <View style={{ gap: 10 }}>
                    {paymentMethods.map((pm) => (
                      <TouchableOpacity
                        key={pm.method}
                        activeOpacity={0.78}
                        onPress={() => {
                          void hapticLight();
                          setDrilldown({
                            title: pm.label,
                            subtitle: `${pm.transactionCount} transactions • ${range.label}`,
                            transactions: periodTransactions.filter(
                              (tx) =>
                                (tx.paymentMethod ?? 'unspecified') === pm.method,
                            ),
                          });
                        }}
                        style={{
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: colors.border,
                          backgroundColor: colors.surface,
                          padding: 12,
                          gap: 8,
                        }}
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
                                borderWidth: 1,
                                borderColor: colors.border,
                                backgroundColor: colors.card,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <CreditCard size={15} color={colors.text} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text
                                style={{
                                  fontFamily: FONTS.bold,
                                  fontSize: 13,
                                  color: colors.text,
                                }}
                              >
                                {pm.label}
                              </Text>
                              <Text
                                style={{
                                  fontFamily: FONTS.medium,
                                  fontSize: 11,
                                  color: colors.textSecondary,
                                }}
                              >
                                {pm.transactionCount}{' '}
                                {pm.transactionCount === 1
                                  ? 'transaction'
                                  : 'transactions'}{' '}
                                • {pm.percentage}%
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
                              {formatINR(pm.totalPaise, {
                                forceDecimals: true,
                                hideValue: hideBalances,
                              })}
                            </Text>
                            <ChevronRight
                              size={14}
                              color={colors.textSecondary}
                            />
                          </View>
                        </View>

                        <View
                          style={{
                            height: 5,
                            borderRadius: 9999,
                            backgroundColor: colors.border,
                            overflow: 'hidden',
                          }}
                        >
                          <View
                            style={{
                              height: '100%',
                              width: `${Math.min(100, Math.max(3, pm.percentage))}%`,
                              borderRadius: 9999,
                              backgroundColor: colors.primary,
                            }}
                          />
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </ChartCard>
            </Animated.View>

            {/* Section 10 — Financial Insights */}
            <Animated.View entering={enterAnim(280)}>
              <ChartCard
                title="Financial Insights"
                subtitle="Generated directly from your ledger"
              >
                {insights.length === 0 ? (
                  <EmptyState
                    title="No insights for empty period"
                    description="Once transactions exist in the selected range, real insights will appear here."
                  />
                ) : (
                  <View style={{ gap: 10 }}>
                    {insights.map((insight) => {
                      const Icon =
                        insight.tone === 'positive'
                          ? TrendingUp
                          : insight.tone === 'attention'
                            ? AlertCircle
                            : Sparkles;
                      return (
                        <View
                          key={insight.id}
                          style={{
                            borderRadius: 16,
                            borderWidth: 1,
                            borderColor: colors.border,
                            backgroundColor: colors.surface,
                            padding: 13,
                            flexDirection: 'row',
                            alignItems: 'flex-start',
                            gap: 10,
                          }}
                        >
                          <View
                            style={{
                              height: 30,
                              width: 30,
                              borderRadius: 9999,
                              borderWidth: 1,
                              borderColor: colors.border,
                              backgroundColor: colors.card,
                              alignItems: 'center',
                              justifyContent: 'center',
                              marginTop: 1,
                            }}
                          >
                            <Icon size={14} color={colors.text} />
                          </View>
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text
                              style={{
                                fontFamily: FONTS.bold,
                                fontSize: 13,
                                color: colors.text,
                              }}
                            >
                              {insight.title}
                            </Text>
                            <Text
                              style={{
                                fontFamily: FONTS.regular,
                                fontSize: 12,
                                color: colors.textSecondary,
                                lineHeight: 17,
                              }}
                            >
                              {insight.description}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </ChartCard>
            </Animated.View>

            {/* Section 11 — Detailed Reports */}
            <Animated.View entering={enterAnim(320)} style={{ gap: 10 }}>
              <View style={{ paddingHorizontal: 4, gap: 2 }}>
                <Text
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 16,
                    color: colors.text,
                  }}
                >
                  Detailed Reports
                </Text>
                <Text
                  style={{
                    fontFamily: FONTS.regular,
                    fontSize: 12,
                    color: colors.textSecondary,
                  }}
                >
                  Open focused breakdown screens for {range.label}
                </Text>
              </View>

              <View
                style={{
                  borderRadius: 24,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  overflow: 'hidden',
                }}
              >
                {detailedReportCards.map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <TouchableOpacity
                      key={item.kind}
                      activeOpacity={0.75}
                      onPress={() => openDetailedReport(item.kind)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        paddingHorizontal: 16,
                        paddingVertical: 14,
                        borderBottomWidth:
                          idx === detailedReportCards.length - 1 ? 0 : 1,
                        borderBottomColor: colors.border,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          flex: 1,
                        }}
                      >
                        <View
                          style={{
                            height: 38,
                            width: 38,
                            borderRadius: 9999,
                            borderWidth: 1,
                            borderColor: colors.border,
                            backgroundColor: colors.surface,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon size={16} color={colors.text} />
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text
                            style={{
                              fontFamily: FONTS.bold,
                              fontSize: 14,
                              color: colors.text,
                            }}
                          >
                            {item.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{
                              fontFamily: FONTS.regular,
                              fontSize: 12,
                              color: colors.textSecondary,
                            }}
                          >
                            {item.description}
                          </Text>
                        </View>
                      </View>
                      <ChevronRight size={17} color={colors.textSecondary} />
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Animated.View>

            {/* Section 12 — Export Reports */}
            <Animated.View entering={enterAnim(360)}>
              <ChartCard
                title="Export Reports"
                subtitle={`Export filtered data (${periodTransactions.length} entries • ${range.label})`}
              >
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={exportingFormat === 'pdf'}
                    onPress={() => void handleExport('pdf')}
                    leftIcon={<FileText size={14} color={colors.text} />}
                    style={{ flex: 1 }}
                  >
                    PDF
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={exportingFormat === 'excel'}
                    onPress={() => void handleExport('excel')}
                    leftIcon={<FileSpreadsheet size={14} color={colors.text} />}
                    style={{ flex: 1 }}
                  >
                    Excel
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={exportingFormat === 'csv'}
                    onPress={() => void handleExport('csv')}
                    leftIcon={<Download size={14} color={colors.text} />}
                    style={{ flex: 1 }}
                  >
                    CSV
                  </Button>
                </View>
              </ChartCard>
            </Animated.View>
          </>
        )}
      </ScrollView>

      {/* Filter BottomSheet */}
      <BottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter Report"
        description={`Narrow down results for ${range.label}`}
      >
        <View style={{ gap: 16 }}>
          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                letterSpacing: 0.7,
                textTransform: 'uppercase',
                color: colors.textSecondary,
              }}
            >
              Transaction Type
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'income', label: 'Income' },
                  { id: 'expense', label: 'Expenses' },
                ] as const
              ).map((opt) => {
                const active = filters.type === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    activeOpacity={0.8}
                    onPress={() => {
                      void hapticSelection();
                      setFilters((prev) => ({
                        ...prev,
                        type: opt.id,
                        categoryId: 'all',
                      }));
                    }}
                    style={{
                      flex: 1,
                      minHeight: 38,
                      borderRadius: 9999,
                      borderWidth: 1,
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active ? colors.primary : colors.card,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: active ? FONTS.bold : FONTS.medium,
                        fontSize: 12,
                        color: active ? colors.primaryForeground : colors.text,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                letterSpacing: 0.7,
                textTransform: 'uppercase',
                color: colors.textSecondary,
              }}
            >
              Category
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  void hapticSelection();
                  setFilters((prev) => ({ ...prev, categoryId: 'all' }));
                }}
                style={{
                  minHeight: 36,
                  paddingHorizontal: 14,
                  borderRadius: 9999,
                  borderWidth: 1,
                  borderColor:
                    filters.categoryId === 'all'
                      ? colors.primary
                      : colors.border,
                  backgroundColor:
                    filters.categoryId === 'all' ? colors.primary : colors.card,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.semibold,
                    fontSize: 12,
                    color:
                      filters.categoryId === 'all'
                        ? colors.primaryForeground
                        : colors.text,
                  }}
                >
                  All Categories
                </Text>
              </TouchableOpacity>

              {categories
                .filter(
                  (c) => filters.type === 'all' || c.type === filters.type,
                )
                .map((cat) => {
                  const active = filters.categoryId === cat.id;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      activeOpacity={0.8}
                      onPress={() => {
                        void hapticSelection();
                        setFilters((prev) => ({
                          ...prev,
                          categoryId: cat.id,
                        }));
                      }}
                      style={{
                        minHeight: 36,
                        paddingHorizontal: 14,
                        borderRadius: 9999,
                        borderWidth: 1,
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active ? colors.primary : colors.card,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: active ? FONTS.bold : FONTS.medium,
                          fontSize: 12,
                          color: active ? colors.primaryForeground : colors.text,
                        }}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
            </ScrollView>
          </View>

          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                letterSpacing: 0.7,
                textTransform: 'uppercase',
                color: colors.textSecondary,
              }}
            >
              Payment Method
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {(
                [
                  { value: 'all', label: 'All Methods' },
                  ...PAYMENT_METHOD_OPTIONS,
                  { value: 'unspecified', label: 'Not Tagged' },
                ] as {
                  value: 'all' | PaymentMethodBucketKey;
                  label: string;
                }[]
              ).map((pm) => {
                const active = filters.paymentMethod === pm.value;
                return (
                  <TouchableOpacity
                    key={pm.value}
                    activeOpacity={0.8}
                    onPress={() => {
                      void hapticSelection();
                      setFilters((prev) => ({
                        ...prev,
                        paymentMethod: pm.value,
                      }));
                    }}
                    style={{
                      minHeight: 36,
                      paddingHorizontal: 14,
                      borderRadius: 9999,
                      borderWidth: 1,
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active ? colors.primary : colors.card,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: active ? FONTS.bold : FONTS.medium,
                        fontSize: 12,
                        color: active ? colors.primaryForeground : colors.text,
                      }}
                    >
                      {pm.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <View style={{ flexDirection: 'row', gap: 10, paddingTop: 6 }}>
            <Button
              variant="outline"
              onPress={() => {
                setFilters(DEFAULT_FILTERS);
                setFilterSheetOpen(false);
              }}
              style={{ flex: 1 }}
            >
              Reset
            </Button>
            <Button
              onPress={() => setFilterSheetOpen(false)}
              style={{ flex: 1 }}
            >
              Apply
            </Button>
          </View>
        </View>
      </BottomSheet>

      {/* Export BottomSheet */}
      <BottomSheet
        open={exportSheetOpen}
        onClose={() => setExportSheetOpen(false)}
        title="Export Report"
        description={`${range.label} • ${periodTransactions.length} transactions`}
      >
        <View style={{ gap: 10 }}>
          <Button
            variant="outline"
            isLoading={exportingFormat === 'pdf'}
            onPress={() => void handleExport('pdf')}
            leftIcon={<FileText size={16} color={colors.text} />}
            fullWidth
          >
            Export as PDF (.pdf)
          </Button>
          <Button
            variant="outline"
            isLoading={exportingFormat === 'excel'}
            onPress={() => void handleExport('excel')}
            leftIcon={<FileSpreadsheet size={16} color={colors.text} />}
            fullWidth
          >
            Export as Excel Workbook (.xls)
          </Button>
          <Button
            variant="outline"
            isLoading={exportingFormat === 'csv'}
            onPress={() => void handleExport('csv')}
            leftIcon={<Download size={16} color={colors.text} />}
            fullWidth
          >
            Export as CSV (.csv)
          </Button>
        </View>
      </BottomSheet>

      {/* Custom Date Range BottomSheet */}
      <BottomSheet
        open={customRangeSheetOpen}
        onClose={() => setCustomRangeSheetOpen(false)}
        title="Custom Date Range"
        description="Choose start and end dates for your report"
      >
        <View style={{ gap: 14 }}>
          <DatePicker
            label="Start Date"
            inlineMode
            value={customStart}
            onChange={setCustomStart}
          />
          <DatePicker
            label="End Date"
            inlineMode
            value={customEnd}
            onChange={setCustomEnd}
          />
          <Button onPress={() => setCustomRangeSheetOpen(false)} fullWidth>
            Apply Range
          </Button>
        </View>
      </BottomSheet>

      {/* Category / Payment Method Drilldown BottomSheet */}
      <BottomSheet
        open={drilldown !== null}
        onClose={() => setDrilldown(null)}
        title={drilldown?.title ?? 'Transactions'}
        description={drilldown?.subtitle}
      >
        <View style={{ gap: 10 }}>
          {drilldown?.transactions.map((tx) => (
            <TransactionCard
              key={tx.id}
              transaction={tx}
              category={categoryMap.get(tx.categoryId)}
              hideBalances={hideBalances}
              showDate
              onEdit={(item) => {
                setDrilldown(null);
                openQuickAdd({ editingTransaction: item });
              }}
            />
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}
