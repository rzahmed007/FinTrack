import { TransactionForm } from '@/components/forms/TransactionForm';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useFinance } from '@/contexts/FinanceContext';

export function QuickTransactionSheet() {
  const { quickAddOpen, quickAddPreset, closeQuickAdd } = useFinance();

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
    >
      {quickAddOpen && (
        <TransactionForm
          initialType={quickAddPreset.type}
          initialCategoryId={quickAddPreset.categoryId}
          editingTransaction={editing}
          onSuccess={closeQuickAdd}
          onCancel={closeQuickAdd}
        />
      )}
    </BottomSheet>
  );
}
