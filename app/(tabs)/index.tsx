import { useMemo } from 'react';
import {
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  HeartHandshake,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react-native';
import { ChartCard } from '@/components/charts/ChartCard';
import {
  CategoryBreakdownChart,
  SpendingTrendChart,
} from '@/components/charts/MonochromeCharts';
import { MonthSelector } from '@/components/finance/MonthSelector';
import { TransactionCard } from '@/components/finance/TransactionCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useAuth } from '@/contexts/AuthContext';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticLight } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import { formatINR } from '@/utils/currency';
import { formatMonthYear } from '@/utils/date';

function getISTGreeting(): string {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      hour12: false,
    }).format(new Date());
    const hour = parseInt(hourStr, 10);
    if (hour < 12) return 'Good morning!';
    if (hour < 17) return 'Good afternoon!';
    return 'Good evening!';
  } catch {
    return 'Welcome back!';
  }
}

export default function DashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { colors, isDark } = useTheme();
  const {
    isLoading,
    isRefreshing,
    refreshAll,
    selectedMonthYear,
    setSelectedMonthYear,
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
    () => monthTransactions.slice(0, 5),
    [monthTransactions],
  );

  const initials = (user?.name ?? 'FT')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const formattedBalance = formatINR(summary.availableBalancePaise, {
    hideValue: hideBalances,
  });
  const isNegativeBalance =
    !hideBalances && summary.availableBalancePaise < 0;
  const balanceNumberOnly = hideBalances
    ? '•••••'
    : formattedBalance.replace(/^−?₹/, '');

  const quickActions = [
    {
      key: 'expense',
      label: 'Expense',
      icon: ArrowUpRight,
      filled: true,
      onPress: () => openQuickAdd({ type: 'expense', categoryId: 'food' }),
    },
    {
      key: 'income',
      label: 'Income',
      icon: ArrowDownLeft,
      filled: false,
      onPress: () => openQuickAdd({ type: 'income', categoryId: 'salary' }),
    },
    {
      key: 'emi',
      label: 'EMI',
      icon: CalendarClock,
      filled: false,
      onPress: () => router.push('/emi'),
    },
    {
      key: 'reports',
      label: 'Reports',
      icon: BarChart3,
      filled: false,
      onPress: () => router.push('/reports'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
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
          paddingTop: Math.max(insets.top, 12) + 8,
          paddingBottom: 42,
          paddingHorizontal: 18,
          gap: 22,
        }}
      >
        {/* Top Greeting Header (Reference-inspired) */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              void hapticLight();
              router.push('/(tabs)/profile');
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              flex: 1,
            }}
          >
            <View
              style={{
                height: 44,
                width: 44,
                borderRadius: 9999,
                backgroundColor: colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.extrabold,
                  fontSize: 15,
                  color: colors.primaryForeground,
                }}
              >
                {initials}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontFamily: FONTS.medium,
                  fontSize: 12,
                  color: colors.textSecondary,
                }}
              >
                {getISTGreeting()}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: FONTS.extrabold,
                  fontSize: 16,
                  color: colors.text,
                }}
              >
                {user?.name ?? 'FinTrack User'}
              </Text>
            </View>
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                void hapticLight();
                router.push('/(tabs)/activity');
              }}
              accessibilityLabel="Search transactions"
              style={{
                height: 40,
                width: 40,
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Search size={17} color={colors.text} />
            </TouchableOpacity>
            <ThemeToggle />
          </View>
        </View>

        {isLoading ? (
          <View style={{ gap: 14 }}>
            <SkeletonLoader lines={3} />
            <SkeletonLoader lines={2} />
            <SkeletonLoader lines={3} />
          </View>
        ) : (
          <>
            {/* Centered Hero Available Balance */}
            <Animated.View
              entering={FadeInDown.duration(220)}
              style={{
                alignItems: 'center',
                paddingTop: 4,
                paddingBottom: 2,
                gap: 8,
              }}
            >
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={toggleHideBalances}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.medium,
                    fontSize: 13,
                    color: colors.textSecondary,
                  }}
                >
                  Available Balance
                </Text>
                {hideBalances ? (
                  <EyeOff size={15} color={colors.textSecondary} />
                ) : (
                  <Eye size={15} color={colors.textSecondary} />
                )}
              </TouchableOpacity>

              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'baseline',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 34,
                    color: colors.textSecondary,
                    marginRight: 2,
                  }}
                >
                  {isNegativeBalance ? '−₹' : '₹'}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{
                    fontFamily: FONTS.extrabold,
                    fontSize: 42,
                    lineHeight: 48,
                    color: colors.text,
                    letterSpacing: -1,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {balanceNumberOnly}
                </Text>
              </View>

              {/* Month Switcher + Opening / Net Cash Flow Strip */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginTop: 2,
                }}
              >
                <MonthSelector
                  value={selectedMonthYear}
                  onChange={setSelectedMonthYear}
                  compact
                />
                <View
                  style={{
                    borderRadius: 9999,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 11,
                      color: colors.text,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    Net{' '}
                    {formatINR(summary.netCashFlowPaise, {
                      showSign: true,
                      hideValue: hideBalances,
                    })}
                  </Text>
                </View>
              </View>
            </Animated.View>

            {/* 4 Circular Quick Action Buttons */}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingHorizontal: 6,
              }}
            >
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <TouchableOpacity
                    key={action.key}
                    activeOpacity={0.78}
                    onPress={() => {
                      void hapticLight();
                      action.onPress();
                    }}
                    style={{
                      alignItems: 'center',
                      gap: 8,
                      width: 72,
                    }}
                  >
                    <View
                      style={{
                        height: 56,
                        width: 56,
                        borderRadius: 9999,
                        backgroundColor: action.filled
                          ? colors.primary
                          : colors.surface,
                        borderWidth: action.filled ? 0 : 1,
                        borderColor: colors.border,
                        alignItems: 'center',
                        justifyContent: 'center',
                        shadowColor: '#000',
                        shadowOpacity: isDark ? 0.25 : 0.05,
                        shadowRadius: 8,
                        shadowOffset: { width: 0, height: 3 },
                        elevation: 2,
                      }}
                    >
                      <Icon
                        size={22}
                        color={
                          action.filled ? colors.primaryForeground : colors.text
                        }
                      />
                    </View>
                    <Text
                      style={{
                        fontFamily: FONTS.semibold,
                        fontSize: 12,
                        color: colors.text,
                      }}
                    >
                      {action.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 2-Column Income (mo) & Expense (mo) Cards (Reference-inspired) */}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  void hapticLight();
                  router.push('/income');
                }}
                style={{
                  flex: 1,
                  borderRadius: 24,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  padding: 18,
                  gap: 16,
                  shadowColor: '#000',
                  shadowOpacity: isDark ? 0.2 : 0.04,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 2,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 15,
                      color: colors.text,
                    }}
                  >
                    Income{' '}
                    <Text
                      style={{
                        fontFamily: FONTS.regular,
                        fontSize: 12,
                        color: colors.textSecondary,
                      }}
                    >
                      (mo)
                    </Text>
                  </Text>
                  <ChevronRight size={16} color={colors.textSecondary} />
                </View>

                <View style={{ gap: 4 }}>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={{
                      fontFamily: FONTS.extrabold,
                      fontSize: 22,
                      color: colors.text,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {formatINR(summary.totalIncomePaise, {
                      hideValue: hideBalances,
                    })}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: FONTS.medium,
                      fontSize: 11,
                      color: colors.textSecondary,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    Salary{' '}
                    {formatINR(summary.salaryPaise, {
                      compact: true,
                      hideValue: hideBalances,
                    })}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  void hapticLight();
                  router.push('/expenses');
                }}
                style={{
                  flex: 1,
                  borderRadius: 24,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  padding: 18,
                  gap: 16,
                  shadowColor: '#000',
                  shadowOpacity: isDark ? 0.2 : 0.04,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 2,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 15,
                      color: colors.text,
                    }}
                  >
                    Expense{' '}
                    <Text
                      style={{
                        fontFamily: FONTS.regular,
                        fontSize: 12,
                        color: colors.textSecondary,
                      }}
                    >
                      (mo)
                    </Text>
                  </Text>
                  <ChevronRight size={16} color={colors.textSecondary} />
                </View>

                <View style={{ gap: 4 }}>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={{
                      fontFamily: FONTS.extrabold,
                      fontSize: 22,
                      color: colors.text,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {formatINR(summary.totalExpensesPaise, {
                      hideValue: hideBalances,
                    })}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: FONTS.medium,
                      fontSize: 11,
                      color: colors.textSecondary,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {summary.personalBudgetUtilizationPct}% budget used
                  </Text>
                </View>
              </TouchableOpacity>
            </View>

            {/* Overspending Alert Banner (only when personal budget exceeded) */}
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
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    gap: 10,
                  }}
                >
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
                      of{' '}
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

            {/* FinTrack Core Highlights: Extra from Parents & Safe Daily Allowance */}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  void hapticLight();
                  router.push('/income');
                }}
                style={{
                  flex: 1,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderStyle: 'dashed',
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  padding: 14,
                  gap: 6,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 11,
                      color: colors.textSecondary,
                    }}
                  >
                    From Parents
                  </Text>
                  <HeartHandshake size={14} color={colors.text} />
                </View>
                <Text
                  style={{
                    fontFamily: FONTS.extrabold,
                    fontSize: 16,
                    color: colors.text,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {formatINR(summary.parentSupportPaise, {
                    hideValue: hideBalances,
                  })}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  void hapticLight();
                  router.push('/(tabs)/budget');
                }}
                style={{
                  flex: 1,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  padding: 14,
                  gap: 6,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 11,
                      color: colors.textSecondary,
                    }}
                  >
                    Daily Safe Limit
                  </Text>
                  <Wallet size={14} color={colors.text} />
                </View>
                <Text
                  style={{
                    fontFamily: FONTS.extrabold,
                    fontSize: 16,
                    color: colors.text,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {summary.remainingDaysIncludingToday > 0
                    ? `${formatINR(summary.dailySpendingAllowancePaise, {
                        hideValue: hideBalances,
                      })}/d`
                    : 'Month done'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Recent Transactions Section (Reference-inspired Elevated Container) */}
            <View style={{ gap: 12 }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 2,
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 16,
                    color: colors.text,
                  }}
                >
                  Recent Transactions
                </Text>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => {
                    void hapticLight();
                    router.push('/(tabs)/activity');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 13,
                      color: colors.textSecondary,
                    }}
                  >
                    See all
                  </Text>
                  <ChevronRight size={15} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              {recentTransactions.length === 0 ? (
                <EmptyState
                  title="No transactions this month"
                  description="Tap Expense or Income above to record your first entry."
                  action={
                    <Button onPress={() => openQuickAdd({ type: 'expense' })}>
                      Add Transaction
                    </Button>
                  }
                />
              ) : (
                <View
                  style={{
                    borderRadius: 24,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    padding: 10,
                    gap: 8,
                  }}
                >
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

            {/* Fixed Commitments Tracker */}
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
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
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
                    Planned vs actual recorded payments • {monthLabel}
                  </Text>
                </View>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => router.push('/(tabs)/budget')}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 12,
                      color: colors.textSecondary,
                    }}
                  >
                    Configure
                  </Text>
                </TouchableOpacity>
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
                              icon={
                                <CheckCircle2 size={11} color={colors.text} />
                              }
                            >
                              Paid
                            </Badge>
                          ) : (
                            <Badge
                              variant="striped"
                              icon={
                                <CalendarClock size={11} color={colors.text} />
                              }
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
                          {formatINR(fp.amountPaise, {
                            hideValue: hideBalances,
                          })}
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

            {/* Spending Trend Chart */}
            <ChartCard
              title="Monthly Spending Trend"
              subtitle={`Daily expenses across ${monthLabel}`}
              rightSlot={
                <TouchableOpacity
                  activeOpacity={0.7}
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
                </TouchableOpacity>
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
                <TouchableOpacity
                  activeOpacity={0.7}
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
                </TouchableOpacity>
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
          </>
        )}
      </ScrollView>
    </View>
  );
}
