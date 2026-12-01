import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { CalendarClock, Check, Plus, ShieldCheck, Trash2 } from 'lucide-react-native';
import { EMICard } from '@/components/finance/EMICard';
import { StatCard } from '@/components/finance/StatCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useAuth } from '@/contexts/AuthContext';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { DEFAULT_USER_ID } from '@/data/defaults';
import { generateId } from '@/lib/utils';
import type { EMIItem } from '@/types/finance';
import {
  formatINR,
  formatRupeeInputValue,
  rupeesToPaise,
} from '@/utils/currency';
import { getTodayIST, toMonthKey } from '@/utils/date';

export default function EMIScreen() {
  const { user } = useAuth();
  const {
    emis,
    categories,
    selectedMonthYear,
    hideBalances,
    isRefreshing,
    refreshAll,
    payEMIInstallment,
    upsertEMI,
    deleteEMI,
  } = useFinance();
  const { colors } = useTheme();
  const { showToast } = useToast();

  const [configTarget, setConfigTarget] = useState<EMIItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EMIItem | null>(null);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );

  const defaultEmiCategory = useMemo(
    () =>
      expenseCategories.find((c) => c.id === 'ac_emi')?.id ??
      expenseCategories.find((c) => c.expenseGroup === 'fixed')?.id ??
      expenseCategories[0]?.id ??
      'other_expenses',
    [expenseCategories],
  );

  const [nameInput, setNameInput] = useState('');
  const [monthlyInput, setMonthlyInput] = useState('');
  const [tenureInput, setTenureInput] = useState('');
  const [totalLoanInput, setTotalLoanInput] = useState('');
  const [dueDayInput, setDueDayInput] = useState('5');
  const [startDateInput, setStartDateInput] = useState(getTodayIST());
  const [categoryInput, setCategoryInput] = useState(defaultEmiCategory);
  const [isSaving, setIsSaving] = useState(false);

  const openConfigure = (emi: EMIItem) => {
    setConfigTarget(emi);
    setNameInput(emi.name);
    setMonthlyInput(formatRupeeInputValue(emi.monthlyInstallmentPaise));
    setTenureInput(
      emi.totalInstallments !== null ? String(emi.totalInstallments) : '',
    );
    setTotalLoanInput(
      emi.totalLoanPaise !== null
        ? formatRupeeInputValue(emi.totalLoanPaise)
        : '',
    );
    setDueDayInput(String(emi.dueDay));
    setStartDateInput(emi.startDate);
    setCategoryInput(emi.categoryId);
  };

  const openCreate = () => {
    setConfigTarget(null);
    setNameInput('');
    setMonthlyInput('');
    setTenureInput('');
    setTotalLoanInput('');
    setDueDayInput('5');
    setStartDateInput(getTodayIST());
    setCategoryInput(defaultEmiCategory);
    setCreateOpen(true);
  };

  const closeForm = () => {
    setConfigTarget(null);
    setCreateOpen(false);
  };

  const handleSaveEMI = async () => {
    const monthlyPaise = rupeesToPaise(monthlyInput);
    if (!nameInput.trim() || monthlyPaise <= 0) {
      showToast({
        variant: 'error',
        title: 'Enter EMI name and valid monthly installment',
      });
      return;
    }

    const parsedTenure = tenureInput.trim()
      ? parseInt(tenureInput.trim(), 10)
      : null;
    const parsedTotalLoan = totalLoanInput.trim()
      ? rupeesToPaise(totalLoanInput.trim())
      : null;
    const dueDay = Math.min(28, Math.max(1, parseInt(dueDayInput, 10) || 5));

    setIsSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const base: EMIItem = configTarget ?? {
        id: generateId('emi'),
        userId: user?.id ?? DEFAULT_USER_ID,
        name: nameInput.trim(),
        categoryId: categoryInput,
        monthlyInstallmentPaise: monthlyPaise,
        totalInstallments: parsedTenure,
        totalLoanPaise: parsedTotalLoan,
        startDate: startDateInput,
        dueDay,
        status: 'active',
        payments: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextPaidCount = base.payments.length;
      const isCompleted =
        parsedTenure !== null && parsedTenure > 0 && nextPaidCount >= parsedTenure;

      await upsertEMI({
        ...base,
        name: nameInput.trim(),
        categoryId: categoryInput,
        monthlyInstallmentPaise: monthlyPaise,
        totalInstallments:
          parsedTenure && parsedTenure > 0 ? parsedTenure : null,
        totalLoanPaise:
          parsedTotalLoan && parsedTotalLoan > 0 ? parsedTotalLoan : null,
        startDate: startDateInput,
        dueDay,
        status: isCompleted ? 'completed' : 'active',
      });
      closeForm();
    } finally {
      setIsSaving(false);
    }
  };

  const handleMarkPaid = async (emi: EMIItem, installmentKey: string) => {
    try {
      await payEMIInstallment({
        emi,
        installmentKey,
        paidDate: getTodayIST(),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Duplicate payment prevented',
        description: err instanceof Error ? err.message : 'Already paid.',
      });
    }
  };

  const monthKey = toMonthKey(selectedMonthYear.year, selectedMonthYear.month);
  const totalMonthlyCommitment = emis
    .filter((e) => e.status === 'active')
    .reduce((sum, e) => sum + e.monthlyInstallmentPaise, 0);
  const paidThisMonthCount = emis.filter((e) =>
    e.payments.some((p) => p.installmentKey === monthKey),
  ).length;
  const lifetimePaid = emis.reduce(
    (sum, e) => sum + e.payments.reduce((s, p) => s + p.amountPaise, 0),
    0,
  );

  const modalOpen = Boolean(configTarget) || createOpen;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader title="EMI Management" subtitle={monthKey} showBack />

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
          padding: 16,
          paddingBottom: 40,
          gap: 16,
        }}
      >
        <Button
          onPress={openCreate}
          leftIcon={<Plus size={16} color={colors.primaryForeground} />}
          fullWidth
        >
          Add EMI Schedule
        </Button>

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <StatCard
            label="Active EMIs"
            value={formatINR(totalMonthlyCommitment, { hideValue: hideBalances })}
            icon={<CalendarClock size={16} color={colors.text} />}
            subtitle={`${emis.filter((e) => e.status === 'active').length} active`}
            style={{ flex: 1 }}
          />
          <StatCard
            label={`Status (${monthKey})`}
            value={`${paidThisMonthCount} / ${emis.length}`}
            icon={<ShieldCheck size={16} color={colors.text} />}
            subtitle="Duplicate-safe"
            style={{ flex: 1 }}
          />
        </View>

        <StatCard
          label="Lifetime EMI Paid"
          value={formatINR(lifetimePaid, { hideValue: hideBalances })}
          icon={<Check size={16} color={colors.text} />}
          subtitle="Across all recorded installments"
        />

        {emis.length === 0 ? (
          <EmptyState
            title="No EMI schedules configured"
            description="Add an EMI schedule to track installments and record monthly payments cleanly."
            action={<Button onPress={openCreate}>Add EMI</Button>}
          />
        ) : (
          <View style={{ gap: 14 }}>
            {emis.map((emi) => (
              <EMICard
                key={emi.id}
                emi={emi}
                year={selectedMonthYear.year}
                month={selectedMonthYear.month}
                hideBalances={hideBalances}
                onMarkPaid={handleMarkPaid}
                onConfigure={openConfigure}
              />
            ))}
          </View>
        )}
      </ScrollView>

      <BottomSheet
        open={modalOpen}
        onClose={closeForm}
        title={configTarget ? `Configure ${configTarget.name}` : 'Add New EMI'}
        description="Loan tenure and total loan amount are optional."
      >
        <View style={{ gap: 14 }}>
          <Input
            label="EMI Name"
            placeholder="e.g. AC EMI"
            value={nameInput}
            onChangeText={setNameInput}
          />
          <CurrencyInput
            label="Monthly Installment"
            value={monthlyInput}
            onChange={setMonthlyInput}
          />
          <Select
            label="Expense Category"
            value={categoryInput}
            onChange={setCategoryInput}
            options={expenseCategories.map((c) => ({
              value: c.id,
              label: c.name,
            }))}
          />
          <Input
            label="Total Tenure (Months, Optional)"
            keyboardType="number-pad"
            placeholder="Leave blank if unknown"
            value={tenureInput}
            onChangeText={setTenureInput}
          />
          <CurrencyInput
            label="Total Loan Amount (Optional)"
            placeholder="Leave blank if unknown"
            value={totalLoanInput}
            onChange={setTotalLoanInput}
          />
          <DatePicker
            label="Start Date"
            value={startDateInput}
            onChange={setStartDateInput}
          />
          <Input
            label="Monthly Due Day (1–28)"
            keyboardType="number-pad"
            value={dueDayInput}
            onChangeText={setDueDayInput}
          />

          <View style={{ gap: 10, paddingTop: 6 }}>
            <Button
              onPress={() => void handleSaveEMI()}
              isLoading={isSaving}
              leftIcon={<Check size={16} color={colors.primaryForeground} />}
              fullWidth
            >
              Save EMI Settings
            </Button>
            {configTarget && (
              <Button
                variant="danger"
                onPress={() => {
                  const target = configTarget;
                  closeForm();
                  setDeleteTarget(target);
                }}
                leftIcon={<Trash2 size={15} color={colors.text} />}
                fullWidth
              >
                Delete EMI Schedule
              </Button>
            )}
            <Button variant="outline" onPress={closeForm} fullWidth>
              Cancel
            </Button>
          </View>
        </View>
      </BottomSheet>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteEMI(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        title={`Delete "${deleteTarget?.name ?? ''}"?`}
        description="This removes the EMI schedule. Previously recorded expense transactions remain in your ledger."
        confirmLabel="Delete EMI"
      />
    </View>
  );
}
