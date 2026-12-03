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
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  Eye,
  EyeOff,
  Search,
} from 'lucide-react-native';
import { MonthSelector } from '@/components/finance/MonthSelector';
import { TransactionCard } from '@/components/finance/TransactionCard';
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

function getISTGreeting(): string {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      hour12: false,
    }).format(new Date());
    const hour = parseInt(hourStr, 10);
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  } catch {
    return 'Welcome back';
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
    syncError,
    refreshAll,
    selectedMonthYear,
    setSelectedMonthYear,
    hideBalances,
    toggleHideBalances,
    summary,
    monthTransactions,
    categories,
    emis,
    openQuickAdd,
  } = useFinance();

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const recentTransactions = useMemo(
    () => monthTransactions.slice(0, 5),
    [monthTransactions],
  );

  const upcomingEmi = useMemo(() => {
    const active = emis.filter((e) => e.status === 'active');
    if (active.length === 0) return null;
    return [...active].sort((a, b) => (a.dueDay ?? 5) - (b.dueDay ?? 5))[0];
  }, [emis]);

  const maskValue = (paise: number) =>
    hideBalances ? '₹•••••' : formatINR(paise);

  if (isLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          paddingTop: insets.top + 16,
          paddingHorizontal: 20,
          gap: 16,
        }}
      >
        <SkeletonLoader lines={4} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 20,
          gap: 18,
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void refreshAll()}
            tintColor={colors.text}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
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
                fontFamily: FONTS.medium,
                fontSize: 13,
                color: colors.textSecondary,
              }}
            >
              {getISTGreeting()},
            </Text>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONTS.bold,
                fontSize: 20,
                color: colors.text,
              }}
            >
              {user?.name ?? 'FinTrack'}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <TouchableOpacity
              onPress={() => {
                void hapticLight();
                router.push('/(tabs)/activity');
              }}
              accessibilityLabel="Search transactions"
              style={{
                height: 40,
                width: 40,
                borderRadius: 9999,
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Search size={18} color={colors.text} />
            </TouchableOpacity>
            <ThemeToggle />
          </View>
        </View>

        {/* Sync Error Banner */}
        {syncError ? (
          <View
            style={{
              backgroundColor: isDark ? 'rgba(239,68,68,0.14)' : '#FEF2F2',
              borderColor: '#DC2626',
              borderWidth: 1,
              borderRadius: 16,
              padding: 14,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <Text
              style={{
                flex: 1,
                fontFamily: FONTS.medium,
                fontSize: 13,
                color: '#DC2626',
              }}
            >
              {syncError}
            </Text>
            <Button size="sm" onPress={() => void refreshAll()}>
              Retry
            </Button>
          </View>
        ) : null}

        {/* Hero Available Balance Card */}
        <Animated.View
          entering={FadeInDown.duration(300)}
          style={{
            backgroundColor: colors.primary,
            borderRadius: 24,
            padding: 20,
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
            <Text
              style={{
                fontFamily: FONTS.medium,
                fontSize: 13,
                color: isDark ? 'rgba(0,0,0,0.65)' : 'rgba(255,255,255,0.75)',
              }}
            >
              Available Balance
            </Text>
            <TouchableOpacity
              onPress={() => {
                void hapticLight();
                void toggleHideBalances();
              }}
              hitSlop={10}
              accessibilityLabel={hideBalances ? 'Show balances' : 'Hide balances'}
            >
              {hideBalances ? (
                <EyeOff size={18} color={colors.primaryForeground} />
              ) : (
                <Eye size={18} color={colors.primaryForeground} />
              )}
            </TouchableOpacity>
          </View>

          <Text
            style={{
              fontFamily: FONTS.extrabold,
              fontSize: 34,
              letterSpacing: -0.8,
              color: colors.primaryForeground,
            }}
          >
            {maskValue(summary.availableBalancePaise)}
          </Text>

          <MonthSelector
            value={selectedMonthYear}
            onChange={setSelectedMonthYear}
          />
        </Animated.View>

        {/* Monthly Income & Expenses */}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View
            style={{
              flex: 1,
              backgroundColor: colors.card,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 16,
              gap: 6,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ArrowDownLeft size={16} color="#16A34A" />
              <Text
                style={{
                  fontFamily: FONTS.medium,
                  fontSize: 12,
                  color: colors.textSecondary,
                }}
              >
                Income
              </Text>
            </View>
            <Text
              style={{
                fontFamily: FONTS.bold,
                fontSize: 18,
                color: '#16A34A',
              }}
            >
              {maskValue(summary.totalIncomePaise)}
            </Text>
          </View>

          <View
            style={{
              flex: 1,
              backgroundColor: colors.card,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 16,
              gap: 6,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ArrowUpRight size={16} color="#DC2626" />
              <Text
                style={{
                  fontFamily: FONTS.medium,
                  fontSize: 12,
                  color: colors.textSecondary,
                }}
              >
                Expenses
              </Text>
            </View>
            <Text
              style={{
                fontFamily: FONTS.bold,
                fontSize: 18,
                color: colors.text,
              }}
            >
              {maskValue(summary.totalExpensesPaise)}
            </Text>
          </View>
        </View>

        {/* Primary Actions: Add Income & Add Expense */}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() => {
              void hapticLight();
              openQuickAdd({ type: 'income' });
            }}
          >
            + Add Income
          </Button>
          <Button
            variant="primary"
            style={{ flex: 1 }}
            onPress={() => {
              void hapticLight();
              openQuickAdd({ type: 'expense' });
            }}
          >
            + Add Expense
          </Button>
        </View>

        {/* Upcoming EMI (only when applicable) */}
        {upcomingEmi ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              void hapticLight();
              router.push('/(tabs)/emi');
            }}
            style={{
              backgroundColor: colors.card,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 16,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
              <View
                style={{
                  height: 40,
                  width: 40,
                  borderRadius: 12,
                  backgroundColor: colors.surface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CalendarClock size={20} color={colors.text} />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    fontFamily: FONTS.medium,
                    fontSize: 12,
                    color: colors.textSecondary,
                  }}
                >
                  Upcoming EMI • Due day {upcomingEmi.dueDay ?? 5}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: FONTS.semibold,
                    fontSize: 15,
                    color: colors.text,
                  }}
                >
                  {upcomingEmi.name}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 15,
                  color: colors.text,
                }}
              >
                {maskValue(upcomingEmi.monthlyInstallmentPaise)}
              </Text>
              <ChevronRight size={16} color={colors.textSecondary} />
            </View>
          </TouchableOpacity>
        ) : null}

        {/* Recent Transactions */}
        <View style={{ gap: 12 }}>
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
                fontSize: 17,
                color: colors.text,
              }}
            >
              Recent Transactions
            </Text>
            <TouchableOpacity
              onPress={() => {
                void hapticLight();
                router.push('/(tabs)/activity');
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 13,
                  color: colors.textSecondary,
                }}
              >
                View All Transactions
              </Text>
            </TouchableOpacity>
          </View>

          {recentTransactions.length === 0 ? (
            <EmptyState
              title="No transactions yet"
              description="Tap Add Income or Add Expense to record your first transaction this month."
            />
          ) : (
            <View style={{ gap: 10 }}>
              {recentTransactions.map((tx) => (
                <TransactionCard
                  key={tx.id}
                  transaction={tx}
                  category={categoryMap.get(tx.categoryId)}
                  onEdit={() => openQuickAdd({ editingTransaction: tx })}
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
