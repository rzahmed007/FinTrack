import { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, Plus } from 'lucide-react-native';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { FONTS } from '@/lib/theme';
import type { Category } from '@/types/finance';
import { formatINR, rupeesToPaise } from '@/utils/currency';
import { formatMonthYear, getTodayIST, toMonthKey } from '@/utils/date';

interface EMICategoryGroup {
  category: Category;
  monthPaidPaise: number;
  allTimePaidPaise: number;
  paymentCount: number;
  latestDate: string;
}

function isEMICategory(cat: Category): boolean {
  const nameLower = cat.name.toLowerCase();
  const slugLower = (cat.slug ?? cat.id).toLowerCase();
  return (
    cat.type === 'expense' &&
    (nameLower.includes('emi') || slugLower.includes('emi'))
  );
}

export default function EMIDashboardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const {
    transactions,
    categories,
    selectedMonthYear,
    hideBalances,
    isRefreshing,
    refreshAll,
    addTransaction,
    saveCategories,
  } = useFinance();

  const [addOpen, setAddOpen] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingNewCategory, setCreatingNewCategory] = useState(false);
  const [date, setDate] = useState(getTodayIST());
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const emiCategories = useMemo(
    () => categories.filter(isEMICategory),
    [categories]
  );

  const selectedMonthKey = toMonthKey(
    selectedMonthYear.year,
    selectedMonthYear.month
  );
  const selectedMonthLabel = formatMonthYear(
    selectedMonthYear.year,
    selectedMonthYear.month,
    true
  );

  const emiCategoryIds = useMemo(
    () => new Set(emiCategories.map((c) => c.id)),
    [emiCategories]
  );

  const { monthTotalPaise, groups } = useMemo(() => {
    let monthTotal = 0;
    const map = new Map<string, EMICategoryGroup>();

    for (const cat of emiCategories) {
      map.set(cat.id, {
        category: cat,
        monthPaidPaise: 0,
        allTimePaidPaise: 0,
        paymentCount: 0,
        latestDate: '',
      });
    }

    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      if (tx.status === 'pending' || tx.isInternalTransfer) continue;
      if (!emiCategoryIds.has(tx.categoryId) && !tx.emiId) continue;

      const existing = map.get(tx.categoryId);
      if (!existing) continue;

      existing.allTimePaidPaise += tx.amountPaise;
      existing.paymentCount += 1;
      if (!existing.latestDate || tx.date > existing.latestDate) {
        existing.latestDate = tx.date;
      }

      if (tx.date.startsWith(selectedMonthKey)) {
        existing.monthPaidPaise += tx.amountPaise;
        monthTotal += tx.amountPaise;
      }
    }

    const sorted = Array.from(map.values()).sort(
      (a, b) => b.monthPaidPaise - a.monthPaidPaise || b.allTimePaidPaise - a.allTimePaidPaise
    );

    return { monthTotalPaise: monthTotal, groups: sorted };
  }, [transactions, emiCategories, emiCategoryIds, selectedMonthKey]);

  const handleOpenAdd = () => {
    setAmountInput('');
    setSelectedCategoryId(emiCategories[0]?.id ?? '');
    setNewCategoryName('');
    setCreatingNewCategory(emiCategories.length === 0);
    setDate(getTodayIST());
    setNote('');
    setAddOpen(true);
  };

  const handleSavePayment = async () => {
    const amountPaise = rupeesToPaise(amountInput);
    if (amountPaise <= 0) {
      showToast({ variant: 'error', title: 'Enter a valid amount' });
      return;
    }

    setSubmitting(true);
    try {
      let targetCategoryId = selectedCategoryId;

      if (creatingNewCategory) {
        const trimmed = newCategoryName.trim();
        if (!trimmed) {
          showToast({ variant: 'error', title: 'Enter an EMI category name' });
          setSubmitting(false);
          return;
        }
        const finalName = trimmed.toLowerCase().includes('emi')
          ? trimmed
          : `${trimmed} EMI`;
        const newId = finalName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        const newCat: Category = {
          id: newId,
          slug: newId,
          name: finalName,
          type: 'expense',
          icon: 'CalendarClock',
          isDefault: false,
          sortOrder: categories.length + 1,
        };
        await saveCategories([...categories, newCat]);
        targetCategoryId = newId;
      }

      if (!targetCategoryId) {
        showToast({ variant: 'error', title: 'Select an EMI category' });
        setSubmitting(false);
        return;
      }

      await addTransaction({
        type: 'expense',
        amountPaise,
        categoryId: targetCategoryId,
        date,
        note: note.trim() || undefined,
      });

      showToast({
        variant: 'success',
        title: 'EMI payment recorded',
        description: `${formatINR(amountPaise)} added to your expenses.`,
      });
      setAddOpen(false);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Failed to record payment',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader
        title="EMI"
        subtitle="Track monthly EMI payments by category"
        showHideToggle
      />

      <FlatList
        data={groups}
        keyExtractor={(item) => item.category.id}
        contentContainerStyle={{ padding: 20, paddingBottom: 100, gap: 12 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void refreshAll(true)}
            tintColor={colors.text}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: 16, marginBottom: 8 }}>
            {/* Total EMI Paid Card */}
            <View
              style={{
                borderRadius: 20,
                padding: 20,
                backgroundColor: colors.primary,
                gap: 6,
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
                Total EMI Paid ({selectedMonthLabel})
              </Text>
              <Text
                style={{
                  fontFamily: FONTS.extrabold,
                  fontSize: 30,
                  color: colors.primaryForeground,
                }}
              >
                {hideBalances ? '••••••' : formatINR(monthTotalPaise)}
              </Text>
            </View>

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
                  fontSize: 15,
                  color: colors.text,
                }}
              >
                EMI Categories
              </Text>
              <Button
                size="sm"
                onPress={handleOpenAdd}
                leftIcon={<Plus size={15} color={colors.primaryForeground} />}
              >
                Add EMI Payment
              </Button>
            </View>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title="No EMI categories yet"
            description="Add an EMI payment to create your first EMI category (e.g. Laptop EMI)."
          />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/emi/${item.category.id}`)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 16,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.card,
              gap: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
              <CategoryIcon icon={item.category.icon} size={18} />
              <View style={{ flex: 1 }}>
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 15,
                    color: colors.text,
                  }}
                >
                  {item.category.name}
                </Text>
                <Text
                  style={{
                    fontFamily: FONTS.regular,
                    fontSize: 12,
                    color: colors.textSecondary,
                    marginTop: 2,
                  }}
                >
                  {item.paymentCount} {item.paymentCount === 1 ? 'payment' : 'payments'} · All-time{' '}
                  {hideBalances ? '••••' : formatINR(item.allTimePaidPaise)}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 15,
                  color: colors.text,
                }}
              >
                {hideBalances ? '••••' : formatINR(item.monthPaidPaise)}
              </Text>
              <ChevronRight size={16} color={colors.textSecondary} />
            </View>
          </Pressable>
        )}
      />

      <BottomSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add EMI Payment"
        description="Recorded as a normal expense under your selected EMI category."
      >
        <View style={{ gap: 14 }}>
          <CurrencyInput
            label="Amount"
            value={amountInput}
            onChange={setAmountInput}
          />

          <View style={{ gap: 8 }}>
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
                  fontSize: 13,
                  color: colors.text,
                }}
              >
                EMI Category
              </Text>
              <Pressable
                onPress={() => setCreatingNewCategory((prev) => !prev)}
              >
                <Text
                  style={{
                    fontFamily: FONTS.semibold,
                    fontSize: 12,
                    color: colors.textSecondary,
                    textDecorationLine: 'underline',
                  }}
                >
                  {creatingNewCategory ? 'Choose existing' : '+ New EMI category'}
                </Text>
              </Pressable>
            </View>

            {creatingNewCategory ? (
              <Input
                placeholder="e.g. Laptop EMI"
                value={newCategoryName}
                onChangeText={setNewCategoryName}
              />
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {emiCategories.map((cat) => {
                  const active = cat.id === selectedCategoryId;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setSelectedCategoryId(cat.id)}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                        borderRadius: 9999,
                        borderWidth: 1,
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active ? colors.primary : colors.card,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: FONTS.semibold,
                          fontSize: 13,
                          color: active ? colors.primaryForeground : colors.text,
                        }}
                      >
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          <DatePicker label="Date" value={date} onChange={setDate} />

          <Input
            label="Note (optional)"
            placeholder="e.g. November installment"
            value={note}
            onChangeText={setNote}
          />

          <Button
            fullWidth
            isLoading={submitting}
            onPress={() => void handleSavePayment()}
          >
            Save EMI Payment
          </Button>
        </View>
      </BottomSheet>
    </View>
  );
}
