import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Check } from 'lucide-react-native';
import { TransactionForm } from '@/components/forms/TransactionForm';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';

export function QuickTransactionSheet() {
  const { quickAddOpen, quickAddPreset, closeQuickAdd } = useFinance();
  const { colors } = useTheme();
  const submitRef = useRef<(() => void) | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const editing = quickAddPreset.editingTransaction ?? null;
  const title = editing ? 'Edit Transaction' : 'Quick Transaction';
  const description = editing
    ? 'Update the amount, category, date, or note.'
    : 'Record an expense or income in seconds.';

  return (
    <BottomSheet
      open={quickAddOpen}
      onClose={closeQuickAdd}
      title={title}
      description={description}
      footer={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            variant="outline"
            onPress={closeQuickAdd}
            disabled={isSubmitting}
            style={{ flex: 1 }}
          >
            Cancel
          </Button>
          <Button
            onPress={() => submitRef.current?.()}
            isLoading={isSubmitting}
            leftIcon={<Check size={16} color={colors.primaryForeground} />}
            style={{ flex: 1.5 }}
          >
            {editing ? 'Save Changes' : 'Save Transaction'}
          </Button>
        </View>
      }
    >
      {quickAddOpen && (
        <TransactionForm
          initialType={quickAddPreset.type}
          initialCategoryId={quickAddPreset.categoryId}
          editingTransaction={editing}
          hideButtons
          submitRef={submitRef}
          onSubmittingChange={setIsSubmitting}
          onSuccess={closeQuickAdd}
          onCancel={closeQuickAdd}
        />
      )}
    </BottomSheet>
  );
}
