import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { TransactionCard } from '@/components/finance/TransactionCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';
import type { Transaction } from '@/types/finance';
import { formatINR } from '@/utils/currency';

export default function EMICategoryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const {
    transactions,
    categories,
    hideBalances,
    openQuickAdd,
  } = useFinance();
  const [, setSelectedTx] = useState<Transaction | null>(null);

  const category = useMemo(
    () => categories.find((c) => c.id === id),
    [categories, id]
  );

  const categoryTransactions = useMemo(
    () =>
      transactions
        .filter(
          (tx) =>
            tx.type === 'expense' &&
            tx.categoryId === id &&
            tx.status !== 'pending' &&
            !tx.isInternalTransfer
        )
        .sort((a, b) => (a.date < b.date ? 1 : -1)),
    [transactions, id]
  );

  const totalPaidPaise = useMemo(
    () => categoryTransactions.reduce((sum, tx) => sum + tx.amountPaise, 0),
    [categoryTransactions]
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader
        title={category?.name ?? 'EMI Details'}
        subtitle="Historical EMI payments"
        showBack
        showMonthSelector={false}
        showHideToggle
      />

      <FlatList
        data={categoryTransactions}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 20, paddingBottom: 80, gap: 10 }}
        ListHeaderComponent={
          <View
            style={{
              borderRadius: 20,
              padding: 20,
              backgroundColor: colors.primary,
              marginBottom: 12,
              gap: 4,
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 12,
                color: colors.primaryForeground,
                opacity: 0.75,
                textTransform: 'uppercase',
                letterSpacing: 0.6,
              }}
            >
              Total Paid ({categoryTransactions.length}{' '}
              {categoryTransactions.length === 1 ? 'payment' : 'payments'})
            </Text>
            <Text
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 28,
                color: colors.primaryForeground,
              }}
            >
              {hideBalances ? '••••••' : formatINR(totalPaidPaise)}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title="No payments recorded"
            description="Payments added under this EMI category will appear here."
          />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              setSelectedTx(item);
              openQuickAdd({ editingTransaction: item });
            }}
          >
            <TransactionCard transaction={item} category={category} />
          </Pressable>
        )}
      />
    </View>
  );
}
