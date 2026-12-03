import { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { TransactionCard } from '@/components/finance/TransactionCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import type { Transaction } from '@/types/finance';
import { formatINR } from '@/utils/currency';
import { formatMonthYear, getMonthKeyFromDate } from '@/utils/date';

type ActivityFilter = 'all' | 'income' | 'expense' | 'emi';

const FILTER_OPTIONS: { key: ActivityFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'income', label: 'Income' },
  { key: 'expense', label: 'Expenses' },
  { key: 'emi', label: 'EMI' },
];

export default function ActivityScreen() {
  const {
    transactions,
    categories,
    hideBalances,
    isRefreshing,
    refreshAll,
    openQuickAdd,
    deleteTransaction,
  } = useFinance();
  const { colors } = useTheme();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (filter === 'income' && tx.type !== 'income') return false;
        if (filter === 'expense' && tx.type !== 'expense') return false;
        if (filter === 'emi') {
          const cat = categoryMap.get(tx.categoryId);
          const isEmi = Boolean(tx.emiId) || cat?.slug === 'emi' || cat?.id === 'emi';
          if (!isEmi) return false;
        }
        if (q) {
          const catName = categoryMap.get(tx.categoryId)?.name?.toLowerCase() ?? '';
          const note = tx.note?.toLowerCase() ?? '';
          const amountStr = String(tx.amountPaise / 100);
          if (!catName.includes(q) && !note.includes(q) && !amountStr.includes(q)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [transactions, filter, search, categoryMap]);

  const monthGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        monthKey: string;
        label: string;
        incomePaise: number;
        expensePaise: number;
        items: Transaction[];
      }
    >();

    for (const tx of filtered) {
      const mk = getMonthKeyFromDate(tx.date);
      let group = groups.get(mk);
      if (!group) {
        const [y, m] = mk.split('-').map(Number);
        group = {
          monthKey: mk,
          label: formatMonthYear(y, m),
          incomePaise: 0,
          expensePaise: 0,
          items: [],
        };
        groups.set(mk, group);
      }
      if (tx.status !== 'pending' && !tx.isInternalTransfer) {
        if (tx.type === 'income') group.incomePaise += tx.amountPaise;
        else group.expensePaise += tx.amountPaise;
      }
      group.items.push(tx);
    }

    return Array.from(groups.values());
  }, [filtered]);

  const maskValue = (paise: number) =>
    hideBalances ? '₹•••••' : formatINR(paise);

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
      <MobileHeader title="Activity" />

      <View style={{ paddingHorizontal: 20, paddingBottom: 12, gap: 12 }}>
        {/* Search */}
        <View style={{ position: 'relative' }}>
          <Input
            placeholder="Search transactions..."
            value={search}
            onChangeText={setSearch}
          />
        </View>

        {/* Filter Pills: All / Income / Expenses / EMI */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                onPress={() => {
                  void hapticSelection();
                  setFilter(opt.key);
                }}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  borderRadius: 9999,
                  backgroundColor: active ? colors.primary : colors.card,
                  borderWidth: 1,
                  borderColor: active ? colors.primary : colors.border,
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.semibold,
                    fontSize: 13,
                    color: active ? colors.primaryForeground : colors.text,
                  }}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: 32,
          gap: 20,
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
        {monthGroups.length === 0 ? (
          <EmptyState
            title="No matching transactions"
            description="Try clearing your search or switching the filter above."
          />
        ) : (
          monthGroups.map((group) => (
            <View key={group.monthKey} style={{ gap: 10 }}>
              {/* Month-wise header with monthly totals */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingVertical: 6,
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 16,
                    color: colors.text,
                  }}
                >
                  {group.label}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 12,
                      color: '#16A34A',
                    }}
                  >
                    +{maskValue(group.incomePaise)}
                  </Text>
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 12,
                      color: colors.textSecondary,
                    }}
                  >
                    -{maskValue(group.expensePaise)}
                  </Text>
                </View>
              </View>

              {group.items.map((tx) => (
                <TransactionCard
                  key={tx.id}
                  transaction={tx}
                  category={categoryMap.get(tx.categoryId)}
                  onEdit={() => openQuickAdd({ editingTransaction: tx })}
                  onDelete={() => setDeleteTarget(tx)}
                />
              ))}
            </View>
          ))
        )}
      </ScrollView>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete Transaction"
        description="Are you sure you want to delete this transaction? Your available balance will be updated."
        confirmLabel="Delete"
        isLoading={isDeleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </View>
  );
}
