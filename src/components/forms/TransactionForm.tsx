import { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { ArrowDownLeft, ArrowUpRight, Check } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { Input } from '@/components/ui/Input';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import type {
  CategoryId,
  PaymentMethod,
  Transaction,
  TransactionStatus,
  TransactionType,
} from '@/types/finance';
import { formatRupeeInputValue, rupeesToPaise } from '@/utils/currency';
import { getTodayIST } from '@/utils/date';
import { PAYMENT_METHOD_OPTIONS } from '@/utils/reports';

const transactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z
    .string()
    .min(1, 'Enter an amount')
    .refine((val) => rupeesToPaise(val) > 0, {
      message: 'Amount must be greater than ₹0',
    }),
  categoryId: z.string().min(1, 'Select a category'),
  paymentMethod: z
    .enum(['upi', 'cash', 'debit_card', 'credit_card', 'bank_transfer'])
    .optional(),
  status: z.enum(['completed', 'pending']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid date'),
  note: z.string().max(160, 'Note must be 160 characters or less').optional(),
});

type TransactionFormValues = z.infer<typeof transactionSchema>;

export interface TransactionFormProps {
  initialType?: TransactionType;
  initialCategoryId?: CategoryId;
  editingTransaction?: Transaction | null;
  hideButtons?: boolean;
  submitRef?: React.MutableRefObject<(() => void) | null>;
  onSubmittingChange?: (isSubmitting: boolean) => void;
  onSuccess?: () => void;
  onCancel?: () => void;
}

export function TransactionForm({
  initialType = 'expense',
  initialCategoryId,
  editingTransaction,
  hideButtons = false,
  submitRef,
  onSubmittingChange,
  onSuccess,
  onCancel,
}: TransactionFormProps) {
  const { categories, addTransaction, editTransaction, summary, emis, payEMIInstallment, saveCategories } =
    useFinance();
  const { colors } = useTheme();
  const [pendingExpenseDraft, setPendingExpenseDraft] =
    useState<TransactionFormValues | null>(null);
  const [selectedEmiId, setSelectedEmiId] = useState<string>('');
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [showQuickCategory, setShowQuickCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);

  const isLinkedEmi = Boolean(editingTransaction?.emiId);
  const defaultType: TransactionType = editingTransaction?.type ?? initialType;

  const getDefaultCategory = (t: TransactionType) => {
    if (editingTransaction && editingTransaction.type === t) {
      return editingTransaction.categoryId;
    }
    if (initialCategoryId) {
      const matched = categories.find(
        (c) =>
          (c.id === initialCategoryId || c.slug === initialCategoryId) &&
          c.type === t,
      );
      if (matched) return matched.id;
    }
    const preferredSlug = t === 'income' ? 'salary' : 'food';
    const preferred = categories.find(
      (c) => (c.slug === preferredSlug || c.id === preferredSlug) && c.type === t,
    );
    if (preferred) return preferred.id;
    return categories.find((c) => c.type === t)?.id ?? '';
  };

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      type: defaultType,
      amount: editingTransaction
        ? formatRupeeInputValue(editingTransaction.amountPaise)
        : '',
      categoryId: getDefaultCategory(defaultType),
      paymentMethod: editingTransaction?.paymentMethod ?? 'upi',
      status: editingTransaction?.status ?? 'completed',
      date: editingTransaction?.date ?? getTodayIST(),
      note: editingTransaction?.note ?? '',
    },
  });

  const activeType = watch('type');
  const activeCategory = watch('categoryId');
  const activePaymentMethod = watch('paymentMethod');
  const activeAmountStr = watch('amount');

  const selectedCategoryObj = categories.find((c) => c.id === activeCategory);
  const isEmiCategorySelected =
    activeType === 'expense' &&
    !editingTransaction &&
    (selectedCategoryObj?.slug === 'emi' || selectedCategoryObj?.id === 'emi');
  const activeEmis = emis.filter((e) => e.status === 'active');

  const enteredPaise = rupeesToPaise(activeAmountStr || '0');
  const shortfallPaise =
    activeType === 'expense' && !editingTransaction && enteredPaise > summary.availableBalancePaise
      ? enteredPaise - summary.availableBalancePaise
      : 0;

  const filteredCategories = categories.filter((c) => c.type === activeType && !c.isArchived);

  useEffect(() => {
    const valid = filteredCategories.some((c) => c.id === activeCategory);
    if (!valid && filteredCategories[0]) {
      setValue('categoryId', filteredCategories[0].id);
    }
  }, [activeType, activeCategory, filteredCategories, setValue]);

  useEffect(() => {
    onSubmittingChange?.(isSubmitting);
  }, [isSubmitting, onSubmittingChange]);

  const onSubmit = async (values: TransactionFormValues) => {
    setBalanceError(null);
    const amountPaise = rupeesToPaise(values.amount);

    if (values.type === 'expense' && !editingTransaction) {
      if (amountPaise > summary.availableBalancePaise) {
        const diff = amountPaise - summary.availableBalancePaise;
        setBalanceError(
          `Insufficient balance. You need ₹${(diff / 100).toLocaleString('en-IN')} more to record this expense.`,
        );
        return;
      }
    }

    if (editingTransaction) {
      await editTransaction(editingTransaction.id, {
        type: values.type,
        amountPaise,
        categoryId: values.categoryId,
        paymentMethod: values.paymentMethod,
        status: isLinkedEmi ? 'completed' : (values.status as TransactionStatus),
        date: values.date,
        note: values.note,
      });
    } else if (isEmiCategorySelected && selectedEmiId) {
      const selectedEmi = activeEmis.find((e) => e.id === selectedEmiId);
      if (!selectedEmi) throw new Error('Please select an EMI plan.');
      await payEMIInstallment({
        emi: selectedEmi,
        installmentKey: values.date.slice(0, 7),
        amountPaise,
        paidDate: values.date,
        paymentMethod: values.paymentMethod,
        note: values.note,
      });
    } else {
      await addTransaction({
        type: values.type,
        amountPaise,
        categoryId: values.categoryId,
        paymentMethod: values.paymentMethod,
        status: values.status as TransactionStatus,
        date: values.date,
        note: values.note,
      });
    }

    if (values.type === 'income' && pendingExpenseDraft) {
      const draft = pendingExpenseDraft;
      setPendingExpenseDraft(null);
      setValue('type', 'expense');
      setValue('amount', draft.amount);
      setValue('categoryId', draft.categoryId);
      setValue('date', draft.date);
      setValue('note', draft.note ?? '');
      setValue('paymentMethod', draft.paymentMethod);
      setBalanceError(null);
      return;
    }

    onSuccess?.();
  };

  useEffect(() => {
    if (!submitRef) return;
    submitRef.current = () => {
      void handleSubmit(onSubmit)();
    };
    return () => {
      submitRef.current = null;
    };
  });

  return (
    <View style={{ gap: 16 }}>
      {(shortfallPaise > 0 || balanceError) && activeType === 'expense' && !editingTransaction ? (
        <View
          style={{
            backgroundColor: '#FEF2F2',
            borderColor: '#DC2626',
            borderWidth: 1,
            borderRadius: 14,
            padding: 12,
            gap: 8,
          }}
        >
          <Text style={{ color: '#DC2626', fontSize: 13, fontWeight: '600' }}>
            {balanceError ??
              `Insufficient balance. You need ₹${(shortfallPaise / 100).toLocaleString('en-IN')} more to record this expense.`}
          </Text>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => {
              setPendingExpenseDraft(watch());
              setValue('type', 'income');
              setBalanceError(null);
            }}
          >
            Add Income
          </Button>
        </View>
      ) : null}

      {isEmiCategorySelected && activeEmis.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
            Select EMI Plan
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {activeEmis.map((emi) => {
              const selected = selectedEmiId === emi.id;
              return (
                <TouchableOpacity
                  key={emi.id}
                  onPress={() => {
                    setSelectedEmiId(emi.id);
                    setValue('amount', formatRupeeInputValue(emi.monthlyInstallmentPaise));
                  }}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 9999,
                    borderWidth: 1,
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.primary : colors.card,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '600',
                      color: selected ? colors.primaryForeground : colors.text,
                    }}
                  >
                    {emi.name} (₹{(emi.monthlyInstallmentPaise / 100).toLocaleString('en-IN')})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Segmented Income / Expense Toggle */}
      <View
        style={{
          flexDirection: 'row',
          borderRadius: 9999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          padding: 4,
          gap: 6,
          opacity: isLinkedEmi ? 0.6 : 1,
        }}
      >
        <Pressable
          disabled={isLinkedEmi}
          onPress={() => {
            void hapticSelection();
            setValue('type', 'expense');
          }}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            minHeight: 42,
            borderRadius: 9999,
            backgroundColor:
              activeType === 'expense' ? colors.primary : 'transparent',
          }}
        >
          <ArrowUpRight
            size={16}
            color={
              activeType === 'expense'
                ? colors.primaryForeground
                : colors.textSecondary
            }
          />
          <Text
            style={{
              fontFamily: FONTS.bold,
              fontSize: 14,
              color:
                activeType === 'expense'
                  ? colors.primaryForeground
                  : colors.textSecondary,
            }}
          >
            Expense
          </Text>
        </Pressable>

        <Pressable
          disabled={isLinkedEmi}
          onPress={() => {
            void hapticSelection();
            setValue('type', 'income');
          }}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            minHeight: 42,
            borderRadius: 9999,
            backgroundColor:
              activeType === 'income' ? colors.primary : 'transparent',
          }}
        >
          <ArrowDownLeft
            size={16}
            color={
              activeType === 'income'
                ? colors.primaryForeground
                : colors.textSecondary
            }
          />
          <Text
            style={{
              fontFamily: FONTS.bold,
              fontSize: 14,
              color:
                activeType === 'income'
                  ? colors.primaryForeground
                  : colors.textSecondary,
            }}
          >
            Income
          </Text>
        </Pressable>
      </View>

      {/* Large Hero Currency Input */}
      <Controller
        control={control}
        name="amount"
        render={({ field }) => (
          <CurrencyInput
            label="Amount (INR)"
            size="hero"
            autoFocus={!editingTransaction}
            placeholder="0"
            value={field.value}
            onChange={field.onChange}
            error={errors.amount?.message}
          />
        )}
      />

      {/* Horizontal Category Selector (No expanding vertical card) */}
      {isLinkedEmi ? (
        <View
          style={{
            borderRadius: 14,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 14,
            paddingVertical: 10,
          }}
        >
          <Text
            style={{
              fontFamily: FONTS.medium,
              fontSize: 12,
              color: colors.textSecondary,
            }}
          >
            Linked EMI installment: amount, date, payment method, and note sync directly with EMI history.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 11,
              letterSpacing: 0.8,
              textTransform: 'uppercase',
              color: colors.textSecondary,
            }}
          >
            Category
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 8 }}
          >
            {filteredCategories.map((cat) => {
              const selected = cat.id === activeCategory;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => {
                    void hapticSelection();
                    setValue('categoryId', cat.id);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    minHeight: 38,
                    paddingHorizontal: 14,
                    borderRadius: 9999,
                    borderWidth: 1,
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.primary : colors.card,
                  }}
                >
                  <CategoryIcon
                    icon={cat.icon}
                    size={14}
                    color={selected ? colors.primaryForeground : colors.text}
                  />
                  <Text
                    style={{
                      fontFamily: selected ? FONTS.bold : FONTS.medium,
                      fontSize: 12,
                      color: selected ? colors.primaryForeground : colors.text,
                    }}
                  >
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
            {!isLinkedEmi ? (
              <Pressable
                onPress={() => setShowQuickCategory((prev) => !prev)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  minHeight: 38,
                  paddingHorizontal: 14,
                  borderRadius: 9999,
                  borderWidth: 1,
                  borderStyle: 'dashed',
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                }}
              >
                <Text style={{ fontFamily: FONTS.semibold, fontSize: 12, color: colors.text }}>
                  + Create Category
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>
          {showQuickCategory ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 6 }}>
              <View style={{ flex: 1 }}>
                <Input
                  placeholder={`New ${activeType} category`}
                  value={newCategoryName}
                  onChangeText={setNewCategoryName}
                />
              </View>
              <Button
                size="sm"
                isLoading={creatingCategory}
                onPress={async () => {
                  const trimmed = newCategoryName.trim();
                  if (!trimmed) return;
                  const exists = categories.some(
                    (c) =>
                      c.type === activeType &&
                      c.name.trim().toLowerCase() === trimmed.toLowerCase(),
                  );
                  if (exists) return;
                  setCreatingCategory(true);
                  try {
                    const newCat = {
                      id: `cat_${Date.now()}`,
                      slug: trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
                      name: trimmed,
                      type: activeType,
                      expenseGroup: activeType === 'expense' ? ('variable' as const) : undefined,
                      icon: activeType === 'income' ? 'Briefcase' : 'Tag',
                      color: '#18181B',
                      isDefault: false,
                      isArchived: false,
                      sortOrder: categories.length + 1,
                    };
                    await saveCategories([...categories, newCat]);
                    setValue('categoryId', newCat.id);
                    setNewCategoryName('');
                    setShowQuickCategory(false);
                  } finally {
                    setCreatingCategory(false);
                  }
                }}
              >
                Add
              </Button>
            </View>
          ) : null}
          {errors.categoryId?.message && (
            <Text
              style={{
                fontFamily: FONTS.medium,
                fontSize: 12,
                color: colors.text,
              }}
            >
              {errors.categoryId.message}
            </Text>
          )}
        </View>
      )}

      {/* Payment Method */}
      <View style={{ gap: 8 }}>
        <Text
          style={{
            fontFamily: FONTS.semibold,
            fontSize: 11,
            letterSpacing: 0.8,
            textTransform: 'uppercase',
            color: colors.textSecondary,
          }}
        >
          Payment Method
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 8 }}
        >
          {PAYMENT_METHOD_OPTIONS.map((opt) => {
            const selected = activePaymentMethod === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                activeOpacity={0.8}
                onPress={() => {
                  void hapticSelection();
                  setValue('paymentMethod', opt.value as PaymentMethod);
                }}
                style={{
                  minHeight: 36,
                  paddingHorizontal: 13,
                  borderRadius: 9999,
                  borderWidth: 1,
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: selected ? colors.primary : colors.card,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: selected ? FONTS.bold : FONTS.medium,
                    fontSize: 12,
                    color: selected ? colors.primaryForeground : colors.text,
                  }}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <Controller
        control={control}
        name="date"
        render={({ field }) => (
          <DatePicker
            label="Date"
            inlineMode
            value={field.value}
            onChange={field.onChange}
            showQuickToday
            error={errors.date?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="note"
        render={({ field }) => (
          <Input
            label="Note (Optional)"
            placeholder="e.g. Petrol refill, lunch"
            value={field.value ?? ''}
            onChangeText={field.onChange}
            error={errors.note?.message}
          />
        )}
      />

      {!hideButtons && (
        <View style={{ gap: 10, paddingTop: 4 }}>
          <Button
            onPress={() => void handleSubmit(onSubmit)()}
            isLoading={isSubmitting}
            leftIcon={<Check size={16} color={colors.primaryForeground} />}
            fullWidth
          >
            {editingTransaction ? 'Save Changes' : 'Save Transaction'}
          </Button>
          {onCancel && (
            <Button variant="outline" onPress={onCancel} fullWidth>
              Cancel
            </Button>
          )}
        </View>
      )}
    </View>
  );
}
