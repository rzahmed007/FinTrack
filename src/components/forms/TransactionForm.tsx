import { useEffect } from 'react';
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
import { Select } from '@/components/ui/Select';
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
  onSuccess?: () => void;
  onCancel?: () => void;
}

export function TransactionForm({
  initialType = 'expense',
  initialCategoryId,
  editingTransaction,
  onSuccess,
  onCancel,
}: TransactionFormProps) {
  const { categories, addTransaction, editTransaction } = useFinance();
  const { colors } = useTheme();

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
  const activeStatus = watch('status');

  const filteredCategories = categories.filter((c) => c.type === activeType);

  useEffect(() => {
    const valid = filteredCategories.some((c) => c.id === activeCategory);
    if (!valid && filteredCategories[0]) {
      setValue('categoryId', filteredCategories[0].id);
    }
  }, [activeType, activeCategory, filteredCategories, setValue]);

  const onSubmit = async (values: TransactionFormValues) => {
    const amountPaise = rupeesToPaise(values.amount);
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
    onSuccess?.();
  };

  return (
    <View style={{ gap: 16 }}>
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

      {/* Quick Category Pills for 5-10s one-handed entry */}
      {!isLinkedEmi ? (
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
            Quick Category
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
          </ScrollView>
        </View>
      ) : (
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
      )}

      {/* Full Category Picker */}
      {!isLinkedEmi && (
        <Controller
          control={control}
          name="categoryId"
          render={({ field }) => (
            <Select
              label="Category"
              inlineDropdown
              value={field.value}
              onChange={field.onChange}
              error={errors.categoryId?.message}
              options={filteredCategories.map((cat) => ({
                value: cat.id,
                label:
                  activeType === 'expense' && cat.expenseGroup
                    ? `${cat.name} (${cat.expenseGroup === 'fixed' ? 'Fixed' : 'Personal'})`
                    : cat.name,
              }))}
            />
          )}
        />
      )}

      {/* Transaction Status */}
      {!isLinkedEmi && (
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
            Status
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(
              [
                { value: 'completed', label: 'Completed' },
                { value: 'pending', label: 'Pending' },
              ] as const
            ).map((opt) => {
              const selected = activeStatus === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  activeOpacity={0.8}
                  onPress={() => {
                    void hapticSelection();
                    setValue('status', opt.value);
                  }}
                  style={{
                    flex: 1,
                    minHeight: 36,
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
          </View>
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
    </View>
  );
}
