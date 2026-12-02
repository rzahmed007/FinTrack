import { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Plus, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { TransactionCard } from '@/components/finance/TransactionCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import type { Transaction } from '@/types/finance';
import { formatINR } from '@/utils/currency';
import {
  formatDateDisplay,
  formatMonthYear,
  getMonthKeyFromDate,
  toMonthKey,
} from '@/utils/date';
import {
  type PaymentMethodBucketKey,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_OPTIONS,
} from '@/utils/reports';

export default function ActivityScreen() {
  const {
    transactions,
    categories,
    selectedMonthYear,
    hideBalances,
    isRefreshing,
    refreshAll,
    openQuickAdd,
    deleteTransaction,
  } = useFinance();
  const { colors } = useTheme();

  const [search, setSearch] = useState('');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<
    'all' | PaymentMethodBucketKey
  >('all');
  const [scopeFilter, setScopeFilter] = useState<'month' | 'all'>('month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(40);

  const monthKey = toMonthKey(selectedMonthYear.year, selectedMonthYear.month);
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (scopeFilter === 'month' && getMonthKeyFromDate(tx.date) !== monthKey) {
        return false;
      }
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) {
        return false;
      }
      if (paymentMethodFilter !== 'all') {
        const methodKey: PaymentMethodBucketKey =
          tx.paymentMethod ?? 'unspecified';
        if (methodKey !== paymentMethodFilter) return false;
      }
      if (startDate && tx.date < startDate) return false;
      if (endDate && tx.date > endDate) return false;

      if (q) {
        const catName = (
          categoryMap.get(tx.categoryId)?.name ?? tx.categoryId
        ).toLowerCase();
        const note = (tx.note ?? '').toLowerCase();
        if (!catName.includes(q) && !note.includes(q) && !tx.date.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [
    transactions,
    scopeFilter,
    monthKey,
    typeFilter,
    categoryFilter,
    paymentMethodFilter,
    startDate,
    endDate,
    search,
    categoryMap,
  ]);

  const paginatedFiltered = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit],
  );
  const hasMore = filtered.length > visibleLimit;

  const groupedByDate = useMemo(() => {
    const groups = new Map<
      string,
      {
        date: string;
        items: Transaction[];
        incomePaise: number;
        expensePaise: number;
      }
    >();

    for (const tx of paginatedFiltered) {
      const existing = groups.get(tx.date) ?? {
        date: tx.date,
        items: [],
        incomePaise: 0,
        expensePaise: 0,
      };
      existing.items.push(tx);
      if (tx.type === 'income') {
        existing.incomePaise += tx.amountPaise;
      } else {
        existing.expensePaise += tx.amountPaise;
      }
      groups.set(tx.date, existing);
    }

    return Array.from(groups.values()).sort((a, b) =>
      b.date.localeCompare(a.date),
    );
  }, [paginatedFiltered]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') income += tx.amountPaise;
      else expense += tx.amountPaise;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const hasActiveFilterCriteria =
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    paymentMethodFilter !== 'all' ||
    Boolean(startDate) ||
    Boolean(endDate) ||
    scopeFilter !== 'month';

  const hasFilters = Boolean(search) || hasActiveFilterCriteria;

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setPaymentMethodFilter('all');
    setStartDate('');
    setEndDate('');
    setScopeFilter('month');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteTransaction(deleteTarget.id);
      setDeleteTarget(null);
    } catch {
      // Error toast displayed by FinanceContext
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader
        title="Activity"
        subtitle={
          scopeFilter === 'month'
            ? formatMonthYear(selectedMonthYear.year, selectedMonthYear.month)
            : 'All Months'
        }
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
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
        {/* Search & Quick Action */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Input
              placeholder="Search notes, category, date..."
              value={search}
              onChangeText={setSearch}
              leftAdornment={<Search size={16} color={colors.textSecondary} />}
            />
          </View>
          <Button
            variant={hasActiveFilterCriteria ? 'primary' : 'outline'}
            size="icon"
            onPress={() => setFilterSheetOpen(true)}
            accessibilityLabel="Filter transactions"
            style={{ height: 48, width: 48 }}
          >
            <SlidersHorizontal
              size={18}
              color={
                hasActiveFilterCriteria ? colors.primaryForeground : colors.text
              }
            />
          </Button>
          <Button
            size="icon"
            onPress={() => openQuickAdd({ type: 'expense' })}
            accessibilityLabel="Add transaction"
            style={{ height: 48, width: 48 }}
          >
            <Plus size={18} color={colors.primaryForeground} />
          </Button>
        </View>

        {/* Active Filter Summary Strip */}
        {hasActiveFilterCriteria && (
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
              {scopeFilter === 'all' ? 'All Months' : monthKey}
              {typeFilter !== 'all' ? ` • ${typeFilter.toUpperCase()}` : ''}
              {categoryFilter !== 'all'
                ? ` • ${categoryMap.get(categoryFilter)?.name ?? categoryFilter}`
                : ''}
              {paymentMethodFilter !== 'all'
                ? ` • ${PAYMENT_METHOD_LABELS[paymentMethodFilter]}`
                : ''}
              {startDate || endDate
                ? ` • ${startDate || '...'} to ${endDate || '...'}`
                : ''}
            </Text>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                void hapticSelection();
                resetFilters();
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

        {/* Filtered Totals Bar */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            borderRadius: 20,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            paddingHorizontal: 16,
            paddingVertical: 14,
          }}
        >
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontFamily: FONTS.medium, fontSize: 11, color: colors.textSecondary }}>
              In
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 14,
                color: colors.text,
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatINR(totals.income, { showSign: true, hideValue: hideBalances })}
            </Text>
          </View>
          <View
            style={{
              width: 1,
              height: 28,
              backgroundColor: colors.border,
              marginHorizontal: 12,
            }}
          />
          <View style={{ flex: 1, alignItems: 'center', gap: 3 }}>
            <Text style={{ fontFamily: FONTS.medium, fontSize: 11, color: colors.textSecondary }}>
              Out
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 14,
                color: colors.text,
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatINR(-totals.expense, { showSign: true, hideValue: hideBalances })}
            </Text>
          </View>
          <View
            style={{
              width: 1,
              height: 28,
              backgroundColor: colors.border,
              marginHorizontal: 12,
            }}
          />
          <View style={{ flex: 1, alignItems: 'flex-end', gap: 3 }}>
            <Text style={{ fontFamily: FONTS.medium, fontSize: 11, color: colors.textSecondary }}>
              Net ({filtered.length})
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 14,
                color: colors.text,
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatINR(totals.net, { showSign: true, hideValue: hideBalances })}
            </Text>
          </View>
        </View>

        <Text
          style={{
            fontFamily: FONTS.regular,
            fontSize: 11,
            color: colors.textSecondary,
            paddingHorizontal: 2,
          }}
        >
          Tip: Tap a transaction to edit, or swipe left to edit/delete.
        </Text>

        {/* Grouped List */}
        {groupedByDate.length === 0 ? (
          <EmptyState
            title="No matching transactions"
            description="Try clearing filters or add a new transaction."
            action={
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {hasFilters && (
                  <Button variant="outline" size="sm" onPress={resetFilters}>
                    Clear Filters
                  </Button>
                )}
                <Button
                  size="sm"
                  onPress={() => openQuickAdd({ type: 'expense' })}
                >
                  Add Transaction
                </Button>
              </View>
            }
          />
        ) : (
          <View style={{ gap: 20 }}>
            {groupedByDate.map((group) => (
              <View key={group.date} style={{ gap: 10 }}>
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
                      fontSize: 11,
                      letterSpacing: 0.8,
                      textTransform: 'uppercase',
                      color: colors.textSecondary,
                    }}
                  >
                    {formatDateDisplay(group.date, 'dayHeader')}
                  </Text>
                  <Text
                    style={{
                      fontFamily: FONTS.bold,
                      fontSize: 12,
                      color: colors.text,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    Day Net:{' '}
                    {formatINR(group.incomePaise - group.expensePaise, {
                      showSign: true,
                      hideValue: hideBalances,
                    })}
                  </Text>
                </View>

                <View style={{ gap: 10 }}>
                  {group.items.map((tx) => (
                    <TransactionCard
                      key={tx.id}
                      transaction={tx}
                      category={categoryMap.get(tx.categoryId)}
                      hideBalances={hideBalances}
                      onEdit={(item) =>
                        openQuickAdd({ editingTransaction: item })
                      }
                      onDelete={(item) => setDeleteTarget(item)}
                    />
                  ))}
                </View>
              </View>
            ))}
            {hasMore && (
              <Button
                variant="outline"
                onPress={() => setVisibleLimit((prev) => prev + 40)}
                fullWidth
              >
                Load More ({filtered.length - paginatedFiltered.length} remaining)
              </Button>
            )}
          </View>
        )}
      </ScrollView>

      {/* Filter BottomSheet */}
      <BottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter Activity"
        description="Filter by period, type, category, payment method, or dates"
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
              Period Scope
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { id: 'month', label: `This Month (${monthKey})` },
                  { id: 'all', label: 'All Months' },
                ] as const
              ).map((opt) => {
                const active = scopeFilter === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    activeOpacity={0.8}
                    onPress={() => {
                      void hapticSelection();
                      setScopeFilter(opt.id);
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
                      paddingHorizontal: 10,
                    }}
                  >
                    <Text
                      numberOfLines={1}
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
              Transaction Type
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'expense', label: 'Expenses' },
                  { id: 'income', label: 'Income' },
                ] as const
              ).map((opt) => {
                const active = typeFilter === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    activeOpacity={0.8}
                    onPress={() => {
                      void hapticSelection();
                      setTypeFilter(opt.id);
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
                  setCategoryFilter('all');
                }}
                style={{
                  minHeight: 36,
                  paddingHorizontal: 14,
                  borderRadius: 9999,
                  borderWidth: 1,
                  borderColor:
                    categoryFilter === 'all' ? colors.primary : colors.border,
                  backgroundColor:
                    categoryFilter === 'all' ? colors.primary : colors.card,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.semibold,
                    fontSize: 12,
                    color:
                      categoryFilter === 'all'
                        ? colors.primaryForeground
                        : colors.text,
                  }}
                >
                  All Categories
                </Text>
              </TouchableOpacity>

              {categories
                .filter((c) => typeFilter === 'all' || c.type === typeFilter)
                .map((cat) => {
                  const active = categoryFilter === cat.id;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      activeOpacity={0.8}
                      onPress={() => {
                        void hapticSelection();
                        setCategoryFilter(cat.id);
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
                ] as { value: 'all' | PaymentMethodBucketKey; label: string }[]
              ).map((pm) => {
                const active = paymentMethodFilter === pm.value;
                return (
                  <TouchableOpacity
                    key={pm.value}
                    activeOpacity={0.8}
                    onPress={() => {
                      void hapticSelection();
                      setPaymentMethodFilter(pm.value);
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

          <DatePicker
            label="From Date"
            inlineMode
            value={startDate}
            allowClear
            placeholder="Any start date"
            onChange={(val) => {
              setStartDate(val);
              if (val) setScopeFilter('all');
            }}
          />

          <DatePicker
            label="To Date"
            inlineMode
            value={endDate}
            allowClear
            placeholder="Any end date"
            onChange={(val) => {
              setEndDate(val);
              if (val) setScopeFilter('all');
            }}
          />

          <View style={{ flexDirection: 'row', gap: 10, paddingTop: 4 }}>
            <Button
              variant="outline"
              onPress={() => {
                resetFilters();
                setFilterSheetOpen(false);
              }}
              leftIcon={<X size={14} color={colors.text} />}
              style={{ flex: 1 }}
            >
              Reset All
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

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        isLoading={isDeleting}
        title="Delete Transaction?"
        description={
          deleteTarget
            ? `This will permanently remove the ${deleteTarget.type} of ${formatINR(
                deleteTarget.amountPaise,
              )} on ${formatDateDisplay(deleteTarget.date, 'medium')} and recalculate all balances.`
            : ''
        }
        confirmLabel="Delete"
      />
    </View>
  );
}
