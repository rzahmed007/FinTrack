import { useMemo, useState } from 'react';
import {
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CreditCard,
} from 'lucide-react-native';
import { StatCard } from '@/components/finance/StatCard';
import { TransactionCard } from '@/components/finance/TransactionCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import {
  calculateExpenseBreakdown,
  calculateIncomeBreakdown,
} from '@/utils/calculations';
import { formatINR } from '@/utils/currency';
import { formatDateDisplay, getTodayIST } from '@/utils/date';
import {
  type PaymentMethodBucketKey,
  type ReportDatePreset,
  buildCategoryMap,
  calculateEMIReportAnalysis,
  calculatePaymentMethodBreakdown,
  calculateReportSummaryMetrics,
  filterTransactionsForRange,
  getReportDateRange,
} from '@/utils/reports';

type DetailedReportKind =
  | 'income'
  | 'expense'
  | 'category'
  | 'emi'
  | 'payment_method'
  | 'transactions';

const REPORT_TITLES: Record<DetailedReportKind, string> = {
  income: 'Income Report',
  expense: 'Expense Report',
  category: 'Category Report',
  emi: 'EMI Report',
  payment_method: 'Payment Method Report',
  transactions: 'Transaction Report',
};

export default function ReportDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    kind?: string;
    preset?: string;
    start?: string;
    end?: string;
    type?: string;
    categoryId?: string;
    paymentMethod?: string;
  }>();

  const kind: DetailedReportKind =
    params.kind && params.kind in REPORT_TITLES
      ? (params.kind as DetailedReportKind)
      : 'transactions';

  const {
    transactions,
    categories,
    emis,
    hideBalances,
    openQuickAdd,
  } = useFinance();
  const { colors } = useTheme();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryTab, setCategoryTab] = useState<'expense' | 'income'>(
    'expense',
  );

  const todayIST = getTodayIST();
  const preset = (params.preset as ReportDatePreset) || 'this_month';
  const range = useMemo(
    () => getReportDateRange(preset, todayIST, params.start, params.end),
    [preset, todayIST, params.start, params.end],
  );

  const categoryMap = useMemo(
    () => buildCategoryMap(categories),
    [categories],
  );

  const baseTransactions = useMemo(
    () =>
      filterTransactionsForRange(transactions, range.start, range.end, {
        type:
          kind === 'income'
            ? 'income'
            : kind === 'expense'
              ? 'expense'
              : ((params.type as 'all' | 'income' | 'expense') ?? 'all'),
        categoryId: params.categoryId ?? 'all',
        paymentMethod:
          (params.paymentMethod as 'all' | PaymentMethodBucketKey) ?? 'all',
      }),
    [
      transactions,
      range.start,
      range.end,
      kind,
      params.type,
      params.categoryId,
      params.paymentMethod,
    ],
  );

  const allInRange = useMemo(
    () => filterTransactionsForRange(transactions, range.start, range.end),
    [transactions, range.start, range.end],
  );

  const prevTransactions = useMemo(
    () =>
      filterTransactionsForRange(
        transactions,
        range.previousStart,
        range.previousEnd,
      ),
    [transactions, range.previousStart, range.previousEnd],
  );

  const metrics = useMemo(
    () =>
      calculateReportSummaryMetrics(
        allInRange,
        prevTransactions,
        range.elapsedDays,
      ),
    [allInRange, prevTransactions, range.elapsedDays],
  );

  const emiAnalysis = useMemo(
    () =>
      calculateEMIReportAnalysis(
        emis,
        allInRange,
        metrics.totalIncomePaise,
        todayIST,
      ),
    [emis, allInRange, metrics.totalIncomePaise, todayIST],
  );

  const expenseBreakdown = useMemo(
    () => calculateExpenseBreakdown(baseTransactions, categories),
    [baseTransactions, categories],
  );

  const incomeBreakdown = useMemo(
    () => calculateIncomeBreakdown(baseTransactions, categories),
    [baseTransactions, categories],
  );

  const paymentMethods = useMemo(
    () => calculatePaymentMethodBreakdown(baseTransactions),
    [baseTransactions],
  );

  const emiTransactions = useMemo(
    () => baseTransactions.filter((tx) => Boolean(tx.emiId)),
    [baseTransactions],
  );

  const searchedTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const source = kind === 'emi' ? emiTransactions : baseTransactions;
    if (!q) return source;
    return source.filter((tx) => {
      const catName = categoryMap.get(tx.categoryId)?.name ?? tx.categoryId;
      return (
        catName.toLowerCase().includes(q) ||
        (tx.note ?? '').toLowerCase().includes(q) ||
        tx.date.includes(q)
      );
    });
  }, [searchQuery, kind, emiTransactions, baseTransactions, categoryMap]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader
        title={REPORT_TITLES[kind]}
        subtitle={range.label}
        showBack
        showMonthSelector={false}
        showHideToggle
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 48,
          gap: 16,
        }}
      >
        {(kind === 'income' || kind === 'expense') && (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <StatCard
              label={kind === 'income' ? 'Total Income' : 'Total Expenses'}
              value={formatINR(
                kind === 'income'
                  ? incomeBreakdown.reduce((s, i) => s + i.totalPaise, 0)
                  : expenseBreakdown.reduce((s, i) => s + i.totalPaise, 0),
                { forceDecimals: true, hideValue: hideBalances },
              )}
              icon={
                kind === 'income' ? (
                  <ArrowDownLeft size={16} color={colors.text} />
                ) : (
                  <ArrowUpRight size={16} color={colors.text} />
                )
              }
              subtitle={`${baseTransactions.length} entries`}
              emphasized
              style={{ flex: 1 }}
            />
            <StatCard
              label="Top Category"
              value={
                (kind === 'income' ? incomeBreakdown[0] : expenseBreakdown[0])
                  ? formatINR(
                      (kind === 'income'
                        ? incomeBreakdown[0]
                        : expenseBreakdown[0]
                      ).totalPaise,
                      { forceDecimals: true, hideValue: hideBalances },
                    )
                  : '₹0.00'
              }
              subtitle={
                (kind === 'income' ? incomeBreakdown[0] : expenseBreakdown[0])
                  ?.categoryName ?? 'No entries'
              }
              style={{ flex: 1 }}
            />
          </View>
        )}

        {kind === 'category' && (
          <>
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
              {(['expense', 'income'] as const).map((t) => {
                const active = categoryTab === t;
                return (
                  <TouchableOpacity
                    key={t}
                    activeOpacity={0.8}
                    onPress={() => {
                      void hapticSelection();
                      setCategoryTab(t);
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
                      {t === 'expense' ? 'Expense Categories' : 'Income Sources'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={{ gap: 10 }}>
              {(categoryTab === 'expense'
                ? expenseBreakdown
                : incomeBreakdown
              ).map((item) => {
                const cat = categoryMap.get(item.categoryId);
                return (
                  <View
                    key={item.categoryId}
                    style={{
                      borderRadius: 18,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.card,
                      padding: 14,
                      gap: 10,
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
                            backgroundColor: colors.surface,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <CategoryIcon
                            icon={cat?.icon}
                            size={16}
                            color={colors.text}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              fontFamily: FONTS.bold,
                              fontSize: 14,
                              color: colors.text,
                            }}
                          >
                            {item.categoryName}
                          </Text>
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
                      <Text
                        style={{
                          fontFamily: FONTS.extrabold,
                          fontSize: 15,
                          color: colors.text,
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {formatINR(item.totalPaise, {
                          forceDecimals: true,
                          hideValue: hideBalances,
                        })}
                      </Text>
                    </View>
                    <View
                      style={{
                        height: 6,
                        width: '100%',
                        borderRadius: 9999,
                        backgroundColor: colors.surface,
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
                  </View>
                );
              })}

              {(categoryTab === 'expense' ? expenseBreakdown : incomeBreakdown)
                .length === 0 && (
                <EmptyState
                  title="No category data"
                  description="No transactions matched this reporting period."
                />
              )}
            </View>
          </>
        )}

        {kind === 'emi' && (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <StatCard
                label="EMI Paid (Period)"
                value={formatINR(emiAnalysis.periodEMIPaidPaise, {
                  forceDecimals: true,
                  hideValue: hideBalances,
                })}
                icon={<CalendarClock size={16} color={colors.text} />}
                subtitle={`${emiAnalysis.emiToIncomeRatioPct}% of period income`}
                emphasized
                style={{ flex: 1 }}
              />
              <StatCard
                label="Upcoming EMI"
                value={formatINR(emiAnalysis.upcomingEMIAmountPaise, {
                  forceDecimals: true,
                  hideValue: hideBalances,
                })}
                subtitle={
                  emiAnalysis.pendingInstallmentsCount !== null
                    ? `${emiAnalysis.pendingInstallmentsCount} installments pending`
                    : `${emiAnalysis.unpaidCycleCount} active unpaid`
                }
                style={{ flex: 1 }}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 12 }}>
              <StatCard
                label="Outstanding Loan"
                value={
                  emiAnalysis.outstandingLoanPaise !== null
                    ? formatINR(emiAnalysis.outstandingLoanPaise, {
                        forceDecimals: true,
                        hideValue: hideBalances,
                      })
                    : 'Not configured'
                }
                subtitle={`${emiAnalysis.activeEMICount} active EMI(s)`}
                style={{ flex: 1 }}
              />
              <StatCard
                label="Cumulative Paid"
                value={formatINR(emiAnalysis.overallEMIPaidPaise, {
                  forceDecimals: true,
                  hideValue: hideBalances,
                })}
                subtitle="Across all EMIs"
                style={{ flex: 1 }}
              />
            </View>

            {emiAnalysis.upcomingSchedules.length > 0 && (
              <View
                style={{
                  borderRadius: 20,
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
                    fontSize: 14,
                    color: colors.text,
                  }}
                >
                  Active EMI Schedules
                </Text>
                {emiAnalysis.upcomingSchedules.map((sch) => (
                  <View
                    key={sch.emiId}
                    style={{
                      borderRadius: 14,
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
                        gap: 8,
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Text
                            style={{
                              fontFamily: FONTS.bold,
                              fontSize: 14,
                              color: colors.text,
                            }}
                          >
                            {sch.name}
                          </Text>
                          {sch.emiCategory && (
                            <Badge variant="outline">{sch.emiCategory}</Badge>
                          )}
                        </View>
                        <Text
                          style={{
                            fontFamily: FONTS.medium,
                            fontSize: 11,
                            color: colors.textSecondary,
                          }}
                        >
                          Next due: {formatDateDisplay(sch.nextDueDate, 'medium')}
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontFamily: FONTS.extrabold,
                          fontSize: 14,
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

                    {sch.totalInstallments !== null && sch.progressPct !== null && (
                      <View style={{ gap: 4 }}>
                        <Text
                          style={{
                            fontFamily: FONTS.medium,
                            fontSize: 11,
                            color: colors.textSecondary,
                          }}
                        >
                          {sch.paidCount} of {sch.totalInstallments} installments
                          paid ({sch.progressPct}%)
                        </Text>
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
                              width: `${sch.progressPct}%`,
                              borderRadius: 9999,
                              backgroundColor: colors.primary,
                            }}
                          />
                        </View>
                      </View>
                    )}
                  </View>
                ))}
              </View>
            )}

            <Button
              variant="outline"
              onPress={() => router.push('/emi')}
              fullWidth
            >
              Open EMI Manager
            </Button>
          </View>
        )}

        {kind === 'payment_method' && (
          <View style={{ gap: 10 }}>
            {paymentMethods.map((pm) => (
              <View
                key={pm.method}
                style={{
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  padding: 14,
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
                        backgroundColor: colors.surface,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <CreditCard size={16} color={colors.text} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontFamily: FONTS.bold,
                          fontSize: 14,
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
                  <Text
                    style={{
                      fontFamily: FONTS.extrabold,
                      fontSize: 15,
                      color: colors.text,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {formatINR(pm.totalPaise, {
                      forceDecimals: true,
                      hideValue: hideBalances,
                    })}
                  </Text>
                </View>

                <View
                  style={{
                    height: 6,
                    borderRadius: 9999,
                    backgroundColor: colors.surface,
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
              </View>
            ))}

            {paymentMethods.length === 0 && (
              <EmptyState
                title="No payment data"
                description="Add transactions with UPI, Cash, Card, or Bank Transfer to inspect channels."
              />
            )}
          </View>
        )}

        {kind !== 'category' && (
          <View style={{ gap: 12 }}>
            <Input
              placeholder="Search entries by category, note, or date..."
              value={searchQuery}
              onChangeText={setSearchQuery}
            />

            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 12,
                color: colors.textSecondary,
              }}
            >
              {searchedTransactions.length}{' '}
              {searchedTransactions.length === 1
                ? 'transaction'
                : 'transactions'}
            </Text>

            {searchedTransactions.length === 0 ? (
              <EmptyState
                title="No matching transactions"
                description="Try adjusting your search or reporting range."
              />
            ) : (
              <View style={{ gap: 10 }}>
                {searchedTransactions.map((tx) => (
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
        )}
      </ScrollView>
    </View>
  );
}
