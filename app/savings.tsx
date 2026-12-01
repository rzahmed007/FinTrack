import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import {
  ArrowDownLeft,
  ArrowUpRight,
  PiggyBank,
  Plus,
  Target,
  Trash2,
} from 'lucide-react-native';
import { StatCard } from '@/components/finance/StatCard';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Badge } from '@/components/ui/Badge';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/contexts/AuthContext';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { DEFAULT_USER_ID } from '@/data/defaults';
import { generateId } from '@/lib/utils';
import { FONTS } from '@/lib/theme';
import type { SavingsGoal, SavingsTransferType } from '@/types/finance';
import { formatINR, rupeesToPaise } from '@/utils/currency';
import { formatDateDisplay, getTodayIST } from '@/utils/date';

export default function SavingsScreen() {
  const { user } = useAuth();
  const {
    savingsSummary,
    savingsTransfers,
    hideBalances,
    isRefreshing,
    refreshAll,
    upsertSavingsGoal,
    deleteSavingsGoal,
    addSavingsTransfer,
  } = useFinance();
  const { colors } = useTheme();
  const { showToast } = useToast();

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalDate, setGoalDate] = useState('');
  const [goalNote, setGoalNote] = useState('');

  const [transferGoal, setTransferGoal] = useState<SavingsGoal | null>(null);
  const [transferType, setTransferType] =
    useState<SavingsTransferType>('deposit');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferDate, setTransferDate] = useState(getTodayIST());
  const [transferNote, setTransferNote] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<SavingsGoal | null>(null);

  const handleCreateGoal = async () => {
    const targetPaise = rupeesToPaise(goalTarget);
    if (!goalName.trim() || targetPaise <= 0) {
      showToast({
        variant: 'error',
        title: 'Enter goal name and valid target amount',
      });
      return;
    }
    const nowIso = new Date().toISOString();
    await upsertSavingsGoal({
      id: generateId('goal'),
      userId: user?.id ?? DEFAULT_USER_ID,
      name: goalName.trim(),
      targetPaise,
      targetDate: goalDate || undefined,
      note: goalNote.trim() || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    setGoalName('');
    setGoalTarget('');
    setGoalDate('');
    setGoalNote('');
    setGoalModalOpen(false);
  };

  const openTransfer = (goal: SavingsGoal, type: SavingsTransferType) => {
    setTransferGoal(goal);
    setTransferType(type);
    setTransferAmount('');
    setTransferDate(getTodayIST());
    setTransferNote('');
  };

  const handleSubmitTransfer = async () => {
    if (!transferGoal) return;
    const amountPaise = rupeesToPaise(transferAmount);
    if (amountPaise <= 0) {
      showToast({ variant: 'error', title: 'Enter an amount above ₹0' });
      return;
    }

    const currentGoalSummary = savingsSummary.goals.find(
      (g) => g.goal.id === transferGoal.id,
    );
    if (
      transferType === 'withdrawal' &&
      currentGoalSummary &&
      amountPaise > currentGoalSummary.currentSavedPaise
    ) {
      showToast({
        variant: 'error',
        title: 'Withdrawal exceeds saved balance',
        description: `Available in ${transferGoal.name}: ${formatINR(
          currentGoalSummary.currentSavedPaise,
        )}`,
      });
      return;
    }

    await addSavingsTransfer({
      goalId: transferGoal.id,
      type: transferType,
      amountPaise,
      date: transferDate,
      note: transferNote.trim() || undefined,
    });
    setTransferGoal(null);
  };

  const goalNameMap = new Map(
    savingsSummary.goals.map((g) => [g.goal.id, g.goal.name]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader
        title="Savings"
        subtitle="Goal Reserves"
        showBack
        showMonthSelector={false}
      />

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
          onPress={() => setGoalModalOpen(true)}
          leftIcon={<Plus size={16} color={colors.primaryForeground} />}
          fullWidth
        >
          New Savings Goal
        </Button>

        <StatCard
          label="Total Saved"
          value={formatINR(savingsSummary.totalSavedPaise, {
            hideValue: hideBalances,
          })}
          icon={<PiggyBank size={16} color={colors.text} />}
          subtitle="Tracked separately from expenses (no double counting)"
          emphasized
        />

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <StatCard
            label="Combined Target"
            value={formatINR(savingsSummary.totalTargetPaise, {
              hideValue: hideBalances,
            })}
            icon={<Target size={16} color={colors.text} />}
            subtitle={`${savingsSummary.goals.length} goal(s)`}
            style={{ flex: 1 }}
          />
          <StatCard
            label="Remaining"
            value={formatINR(
              Math.max(
                0,
                savingsSummary.totalTargetPaise - savingsSummary.totalSavedPaise,
              ),
              { hideValue: hideBalances },
            )}
            icon={<ArrowUpRight size={16} color={colors.text} />}
            subtitle="To reach target"
            style={{ flex: 1 }}
          />
        </View>

        {/* Goals */}
        {savingsSummary.goals.length === 0 ? (
          <EmptyState
            title="No savings goals yet"
            description="Create a savings goal to set aside funds separately from daily expenses."
            action={
              <Button onPress={() => setGoalModalOpen(true)}>
                Create Savings Goal
              </Button>
            }
          />
        ) : (
          <View style={{ gap: 14 }}>
            {savingsSummary.goals.map((item) => (
              <View
                key={item.goal.id}
                style={{
                  borderRadius: 24,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  padding: 18,
                  gap: 14,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text
                        style={{
                          fontFamily: FONTS.bold,
                          fontSize: 17,
                          color: colors.text,
                        }}
                      >
                        {item.goal.name}
                      </Text>
                      <Badge variant="default">{item.progressPct}%</Badge>
                    </View>
                    {item.goal.note && (
                      <Text
                        style={{
                          fontFamily: FONTS.regular,
                          fontSize: 12,
                          color: colors.textSecondary,
                        }}
                      >
                        {item.goal.note}
                      </Text>
                    )}
                  </View>

                  <Pressable
                    onPress={() => setDeleteTarget(item.goal)}
                    hitSlop={8}
                    style={{
                      height: 36,
                      width: 36,
                      borderRadius: 9999,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Trash2 size={15} color={colors.text} />
                  </Pressable>
                </View>

                <View
                  style={{
                    height: 10,
                    width: '100%',
                    overflow: 'hidden',
                    borderRadius: 9999,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                  }}
                >
                  <View
                    style={{
                      height: '100%',
                      width: `${item.progressPct}%`,
                      borderRadius: 9999,
                      backgroundColor: colors.primary,
                    }}
                  />
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View>
                    <Text style={{ fontFamily: FONTS.regular, fontSize: 11, color: colors.textSecondary }}>
                      Saved
                    </Text>
                    <Text style={{ fontFamily: FONTS.extrabold, fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] }}>
                      {formatINR(item.currentSavedPaise, { hideValue: hideBalances })}
                    </Text>
                  </View>
                  <View>
                    <Text style={{ fontFamily: FONTS.regular, fontSize: 11, color: colors.textSecondary }}>
                      Target
                    </Text>
                    <Text style={{ fontFamily: FONTS.bold, fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] }}>
                      {formatINR(item.goal.targetPaise, { hideValue: hideBalances })}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontFamily: FONTS.regular, fontSize: 11, color: colors.textSecondary }}>
                      Remaining
                    </Text>
                    <Text style={{ fontFamily: FONTS.bold, fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] }}>
                      {formatINR(item.remainingPaise, { hideValue: hideBalances })}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Button
                    size="sm"
                    onPress={() => openTransfer(item.goal, 'deposit')}
                    leftIcon={
                      <ArrowDownLeft size={14} color={colors.primaryForeground} />
                    }
                    style={{ flex: 1 }}
                  >
                    Add Savings
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={item.currentSavedPaise <= 0}
                    onPress={() => openTransfer(item.goal, 'withdrawal')}
                    leftIcon={<ArrowUpRight size={14} color={colors.text} />}
                    style={{ flex: 1 }}
                  >
                    Withdraw
                  </Button>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Transfer History */}
        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            padding: 18,
            gap: 12,
          }}
        >
          <View>
            <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: colors.text }}>
              Savings Transfer History
            </Text>
            <Text style={{ fontFamily: FONTS.regular, fontSize: 12, color: colors.textSecondary }}>
              Deposits and withdrawals are isolated from expense reports
            </Text>
          </View>

          {savingsTransfers.length === 0 ? (
            <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: colors.textSecondary }}>
              No savings transfers recorded yet.
            </Text>
          ) : (
            <View style={{ gap: 8 }}>
              {savingsTransfers.map((tr) => (
                <View
                  key={tr.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                  }}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: FONTS.bold,
                          fontSize: 14,
                          color: colors.text,
                        }}
                      >
                        {goalNameMap.get(tr.goalId) ?? 'Savings Goal'}
                      </Text>
                      <Badge
                        variant={tr.type === 'deposit' ? 'solid' : 'outline'}
                      >
                        {tr.type === 'deposit' ? 'Deposit' : 'Withdrawal'}
                      </Badge>
                    </View>
                    <Text
                      style={{
                        fontFamily: FONTS.regular,
                        fontSize: 12,
                        color: colors.textSecondary,
                      }}
                    >
                      {formatDateDisplay(tr.date, 'medium')}
                      {tr.note ? ` • ${tr.note}` : ''}
                    </Text>
                  </View>

                  <Text
                    style={{
                      fontFamily: FONTS.extrabold,
                      fontSize: 14,
                      color: colors.text,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {formatINR(
                      tr.type === 'deposit' ? tr.amountPaise : -tr.amountPaise,
                      { showSign: true, hideValue: hideBalances },
                    )}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <BottomSheet
        open={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title="New Savings Goal"
      >
        <View style={{ gap: 14 }}>
          <Input
            label="Goal Name"
            placeholder="e.g. Emergency Reserve"
            value={goalName}
            onChangeText={setGoalName}
          />
          <CurrencyInput
            label="Target Amount"
            value={goalTarget}
            onChange={setGoalTarget}
          />
          <DatePicker
            label="Target Date (Optional)"
            inlineMode
            value={goalDate}
            allowClear
            placeholder="No deadline"
            onChange={setGoalDate}
          />
          <Input
            label="Note (Optional)"
            placeholder="Purpose of this goal"
            value={goalNote}
            onChangeText={setGoalNote}
          />
          <Button onPress={() => void handleCreateGoal()} fullWidth>
            Create Goal
          </Button>
          <Button
            variant="outline"
            onPress={() => setGoalModalOpen(false)}
            fullWidth
          >
            Cancel
          </Button>
        </View>
      </BottomSheet>

      <BottomSheet
        open={Boolean(transferGoal)}
        onClose={() => setTransferGoal(null)}
        title={
          transferGoal
            ? `${transferType === 'deposit' ? 'Add to' : 'Withdraw from'} ${transferGoal.name}`
            : ''
        }
      >
        <View style={{ gap: 14 }}>
          <CurrencyInput
            label={
              transferType === 'deposit'
                ? 'Amount to Save'
                : 'Amount to Withdraw'
            }
            size="hero"
            autoFocus
            value={transferAmount}
            onChange={setTransferAmount}
          />
          <DatePicker
            label="Date"
            inlineMode
            value={transferDate}
            onChange={setTransferDate}
            showQuickToday
          />
          <Input
            label="Note (Optional)"
            placeholder="e.g. Monthly surplus transfer"
            value={transferNote}
            onChangeText={setTransferNote}
          />
          <Button onPress={() => void handleSubmitTransfer()} fullWidth>
            {transferType === 'deposit' ? 'Add to Savings' : 'Withdraw Savings'}
          </Button>
          <Button
            variant="outline"
            onPress={() => setTransferGoal(null)}
            fullWidth
          >
            Cancel
          </Button>
        </View>
      </BottomSheet>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteSavingsGoal(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        title="Delete Savings Goal?"
        description={
          deleteTarget
            ? `This removes "${deleteTarget.name}" and its savings transfer records.`
            : ''
        }
        confirmLabel="Delete Goal"
      />
    </View>
  );
}
