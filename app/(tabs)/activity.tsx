import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { Plus, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { TransactionCard } from '@/components/finance/TransactionCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Button } from '@/components/ui/Button';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';
import type { Transaction } from '@/types/finance';
import { formatINR } from '@/utils/currency';
import {
  formatDateDisplay,
  formatMonthYear,
  getMonthKeyFromDate,
  toMonthKey,
} from '@/utils/date';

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
  const [showFilters, setShowFilters] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [scopeFilter, setScopeFilter] = useState<'month' | 'all'>('month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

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
    startDate,
    endDate,
    search,
    categoryMap,
  ]);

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

    for (const tx of filtered) {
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
  }, [filtered]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') income += tx.amountPaise;
      else expense += tx.amountPaise;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const hasFilters =
    Boolean(search) ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    Boolean(startDate) ||
    Boolean(endDate) ||
    scopeFilter !== 'month';

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setCategoryFilter('all');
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
            variant={showFilters || hasFilters ? 'primary' : 'outline'}
            size="icon"
            onPress={() => setShowFilters((s) => !s)}
            accessibilityLabel="Toggle filters"
            style={{ height: 48, width: 48 }}
          >
            <SlidersHorizontal
              size={18}
              color={
                showFilters || hasFilters
                  ? colors.primaryForeground
                  : colors.text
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

        {/* Collapsible Filters Card */}
        {showFilters && (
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
            <Select
              label="Period Scope"
              value={scopeFilter}
              onChange={(v) => setScopeFilter(v as 'month' | 'all')}
              options={[
                { value: 'month', label: `Selected Month (${monthKey})` },
                { value: 'all', label: 'All Months' },
              ]}
            />

            <Select
              label="Transaction Type"
              value={typeFilter}
              onChange={(v) =>
                setTypeFilter(v as 'all' | 'income' | 'expense')
              }
              options={[
                { value: 'all', label: 'All Types' },
                { value: 'expense', label: 'Expenses Only' },
                { value: 'income', label: 'Income Only' },
              ]}
            />

            <Select
              label="Category"
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={[
                { value: 'all', label: 'All Categories' },
                ...categories.map((c) => ({
                  value: c.id,
                  label: `${c.name} (${c.type})`,
                })),
              ]}
            />

            <DatePicker
              label="From Date"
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
              value={endDate}
              allowClear
              placeholder="Any end date"
              onChange={(val) => {
                setEndDate(val);
                if (val) setScopeFilter('all');
              }}
            />

            {hasFilters && (
              <Button
                variant="outline"
                size="sm"
                onPress={resetFilters}
                leftIcon={<X size={14} color={colors.text} />}
                fullWidth
              >
                Reset All Filters
              </Button>
            )}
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
          </View>
        )}
      </ScrollView>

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
