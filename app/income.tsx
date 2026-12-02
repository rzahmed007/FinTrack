import { useMemo } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import {
  Briefcase,
  HeartHandshake,
  Laptop,
  Plus,
  TrendingUp,
} from 'lucide-react-native';
import { StatCard } from '@/components/finance/StatCard';
import { TransactionCard } from '@/components/finance/TransactionCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';
import { formatINR } from '@/utils/currency';
import { formatMonthYear } from '@/utils/date';

export default function IncomeScreen() {
  const {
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

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const resolveIncomeCategoryId = (slug: string) =>
    categories.find((c) => (c.slug === slug || c.id === slug) && c.type === 'income')
      ?.id ?? slug;

  const incomeTransactions = useMemo(
    () => monthTransactions.filter((tx) => tx.type === 'income'),
    [monthTransactions],
  );

  const salaryHistory = useMemo(
    () =>
      incomeTransactions.filter(
        (tx) => (categoryMap.get(tx.categoryId)?.slug ?? tx.categoryId) === 'salary',
      ),
    [incomeTransactions, categoryMap],
  );

  const parentSupportHistory = useMemo(
    () =>
      incomeTransactions.filter(
        (tx) =>
          (categoryMap.get(tx.categoryId)?.slug ?? tx.categoryId) ===
          'parent_support',
      ),
    [incomeTransactions, categoryMap],
  );

  const otherIncomeHistory = useMemo(
    () =>
      incomeTransactions.filter((tx) => {
        const slug = categoryMap.get(tx.categoryId)?.slug ?? tx.categoryId;
        return slug !== 'salary' && slug !== 'parent_support';
      }),
    [incomeTransactions, categoryMap],
  );

  const monthLabel = formatMonthYear(
    selectedMonthYear.year,
    selectedMonthYear.month,
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader title="Income" subtitle={monthLabel} showBack />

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
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            variant="outline"
            size="sm"
            onPress={() =>
              openQuickAdd({
                type: 'income',
                categoryId: resolveIncomeCategoryId('parent_support'),
              })
            }
            leftIcon={<HeartHandshake size={14} color={colors.text} />}
            style={{ flex: 1 }}
          >
            Parent Support
          </Button>
          <Button
            size="sm"
            onPress={() =>
              openQuickAdd({
                type: 'income',
                categoryId: resolveIncomeCategoryId('salary'),
              })
            }
            leftIcon={<Plus size={14} color={colors.primaryForeground} />}
            style={{ flex: 1 }}
          >
            Add Income
          </Button>
        </View>

        {/* Income Summary Cards */}
        <StatCard
          label="Total Monthly Income"
          value={formatINR(summary.totalIncomePaise, { hideValue: hideBalances })}
          icon={<TrendingUp size={16} color={colors.text} />}
          subtitle={`${incomeTransactions.length} entries recorded`}
          emphasized
        />

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <StatCard
            label="Salary Income"
            value={formatINR(summary.salaryPaise, { hideValue: hideBalances })}
            icon={<Briefcase size={16} color={colors.text} />}
            badge="Earned"
            subtitle={`Plan: ${formatINR(summary.plannedSalaryPaise, {
              hideValue: hideBalances,
            })}`}
            style={{ flex: 1 }}
          />
          <StatCard
            label="Parent Support"
            value={formatINR(summary.parentSupportPaise, {
              hideValue: hideBalances,
            })}
            icon={<HeartHandshake size={16} color={colors.text} />}
            badge="Separate"
            subtitle="Kept separate"
            style={{ flex: 1 }}
          />
        </View>

        <StatCard
          label="Additional Income"
          value={formatINR(summary.freelancePaise + summary.otherIncomePaise, {
            hideValue: hideBalances,
          })}
          icon={<Laptop size={16} color={colors.text} />}
          subtitle="Freelance & other sources"
        />

        {/* Salary Received Section */}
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
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View
                style={{
                  height: 38,
                  width: 38,
                  borderRadius: 9999,
                  backgroundColor: colors.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Briefcase size={16} color={colors.primaryForeground} />
              </View>
              <View>
                <Text
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 15,
                    color: colors.text,
                  }}
                >
                  Salary Received
                </Text>
                <Text
                  style={{
                    fontFamily: FONTS.regular,
                    fontSize: 12,
                    color: colors.textSecondary,
                  }}
                >
                  Primary monthly earnings
                </Text>
              </View>
            </View>
            <Text
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 16,
                color: colors.text,
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatINR(summary.salaryPaise, { hideValue: hideBalances })}
            </Text>
          </View>

          {salaryHistory.length === 0 ? (
            <EmptyState
              title="No salary recorded yet"
              description={`Record your ${monthLabel} salary when credited.`}
              action={
                <Button
                  size="sm"
                  onPress={() =>
                    openQuickAdd({
                      type: 'income',
                      categoryId: resolveIncomeCategoryId('salary'),
                    })
                  }
                >
                  Record Salary
                </Button>
              }
            />
          ) : (
            <View style={{ gap: 8 }}>
              {salaryHistory.map((tx) => (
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
        </View>

        {/* Extra from Parents Section (Visually Separated Dashed Card) */}
        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: colors.textSecondary,
            backgroundColor: colors.surface,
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
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View
                style={{
                  height: 38,
                  width: 38,
                  borderRadius: 9999,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <HeartHandshake size={16} color={colors.text} />
              </View>
              <View>
                <Text
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 15,
                    color: colors.text,
                  }}
                >
                  Extra from Parents
                </Text>
                <Text
                  style={{
                    fontFamily: FONTS.regular,
                    fontSize: 12,
                    color: colors.textSecondary,
                  }}
                >
                  Family support tracked independently
                </Text>
              </View>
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
          </View>

          {parentSupportHistory.length === 0 ? (
            <EmptyState
              title="No parent support this month"
              description="Any additional money received from parents appears here separately."
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() =>
                    openQuickAdd({
                      type: 'income',
                      categoryId: resolveIncomeCategoryId('parent_support'),
                    })
                  }
                >
                  Add Parent Support
                </Button>
              }
            />
          ) : (
            <View style={{ gap: 8 }}>
              {parentSupportHistory.map((tx) => (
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
        </View>

        {/* Freelance & Other Income */}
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
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 15,
                  color: colors.text,
                }}
              >
                Freelance & Other Income
              </Text>
              <Text
                style={{
                  fontFamily: FONTS.regular,
                  fontSize: 12,
                  color: colors.textSecondary,
                }}
              >
                Side projects & miscellaneous credits
              </Text>
            </View>
            <Button
              size="sm"
              variant="outline"
              onPress={() =>
                openQuickAdd({
                  type: 'income',
                  categoryId: resolveIncomeCategoryId('freelance'),
                })
              }
            >
              Add Entry
            </Button>
          </View>

          {otherIncomeHistory.length === 0 ? (
            <EmptyState
              title="No additional income entries"
              description={`Freelance or other income recorded in ${monthLabel} will show here.`}
            />
          ) : (
            <View style={{ gap: 8 }}>
              {otherIncomeHistory.map((tx) => (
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
        </View>
      </ScrollView>
    </View>
  );
}
