import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';
import { formatINR } from '@/utils/currency';
import { getTodayIST } from '@/utils/date';

export default function EMIDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { emis, summary, payEMIInstallment, reverseEMIInstallment } = useFinance();
  const { colors } = useTheme();

  const [isPaying, setIsPaying] = useState(false);
  const [reverseTargetId, setReverseTargetId] = useState<string | null>(null);
  const [isReversing, setIsReversing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const emi = useMemo(() => emis.find((e) => e.id === id), [emis, id]);

  if (!emi) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <MobileHeader title="EMI Details" showBack />
        <View style={{ padding: 20 }}>
          <EmptyState
            title="EMI plan not found"
            description="This EMI plan may have been removed or archived."
          />
        </View>
      </View>
    );
  }

  const paidCount = emi.payments.length;
  const totalPaidPaise = emi.payments.reduce((acc, p) => acc + p.amountPaise, 0);
  const totalPayablePaise =
    emi.totalLoanPaise ??
    (emi.totalInstallments ? emi.monthlyInstallmentPaise * emi.totalInstallments : totalPaidPaise);
  const remainingPaise = Math.max(0, totalPayablePaise - totalPaidPaise);
  const remainingInstallments = emi.totalInstallments
    ? Math.max(0, emi.totalInstallments - paidCount)
    : null;

  const handleRecordPayment = async () => {
    setErrorMsg(null);
    if (emi.monthlyInstallmentPaise > summary.availableBalancePaise) {
      const diff = emi.monthlyInstallmentPaise - summary.availableBalancePaise;
      setErrorMsg(
        `Insufficient balance. You need ₹${(diff / 100).toLocaleString('en-IN')} more to record this EMI payment.`,
      );
      return;
    }

    setIsPaying(true);
    try {
      const today = getTodayIST();
      await payEMIInstallment({
        emi,
        installmentKey: today.slice(0, 7),
        amountPaise: emi.monthlyInstallmentPaise,
        paidDate: today,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record EMI payment.');
    } finally {
      setIsPaying(false);
    }
  };

  const handleConfirmReverse = async () => {
    if (!reverseTargetId) return;
    setIsReversing(true);
    try {
      await reverseEMIInstallment(reverseTargetId);
      setReverseTargetId(null);
    } finally {
      setIsReversing(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader title={emi.name} showBack />

      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Summary Card */}
        <View
          style={{
            backgroundColor: colors.card,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 18,
            gap: 12,
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontFamily: FONTS.bold, fontSize: 18, color: colors.text }}>
              {emi.name}
            </Text>
            <Badge>
              {emi.status === 'completed' ? 'Completed' : 'Active'}
            </Badge>
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <View>
              <Text style={{ fontFamily: FONTS.medium, fontSize: 12, color: colors.textSecondary }}>
                Total Paid
              </Text>
              <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: '#16A34A' }}>
                {formatINR(totalPaidPaise)}
              </Text>
            </View>
            <View>
              <Text style={{ fontFamily: FONTS.medium, fontSize: 12, color: colors.textSecondary }}>
                Remaining
              </Text>
              <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: colors.text }}>
                {formatINR(remainingPaise)}
              </Text>
            </View>
            <View>
              <Text style={{ fontFamily: FONTS.medium, fontSize: 12, color: colors.textSecondary }}>
                Total Payable
              </Text>
              <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: colors.text }}>
                {formatINR(totalPayablePaise)}
              </Text>
            </View>
          </View>

          <Text style={{ fontFamily: FONTS.medium, fontSize: 13, color: colors.textSecondary }}>
            Monthly Installment: {formatINR(emi.monthlyInstallmentPaise)} • Paid {paidCount}
            {emi.totalInstallments ? ` of ${emi.totalInstallments}` : ''} installments
            {remainingInstallments !== null ? ` (${remainingInstallments} left)` : ''}
          </Text>

          {errorMsg ? (
            <Text style={{ fontFamily: FONTS.semibold, fontSize: 13, color: '#DC2626' }}>
              {errorMsg}
            </Text>
          ) : null}

          {emi.status === 'active' ? (
            <Button
              variant="primary"
              isLoading={isPaying}
              onPress={() => void handleRecordPayment()}
            >
              Record EMI Payment ({formatINR(emi.monthlyInstallmentPaise)})
            </Button>
          ) : null}
        </View>

        {/* Payment History */}
        <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: colors.text }}>
          Payment History
        </Text>

        {emi.payments.length === 0 ? (
          <EmptyState
            title="No payments recorded yet"
            description="Tap Record EMI Payment above when you pay an installment."
          />
        ) : (
          <View style={{ gap: 10 }}>
            {[...emi.payments]
              .sort((a, b) => b.installmentNumber - a.installmentNumber)
              .map((p) => (
                <View
                  key={p.id}
                  style={{
                    backgroundColor: colors.card,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: colors.border,
                    padding: 14,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <View style={{ gap: 2 }}>
                    <Text style={{ fontFamily: FONTS.semibold, fontSize: 14, color: colors.text }}>
                      Installment #{p.installmentNumber}
                    </Text>
                    <Text style={{ fontFamily: FONTS.medium, fontSize: 12, color: colors.textSecondary }}>
                      {p.paidDate} {p.note ? `• ${p.note}` : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    <Text style={{ fontFamily: FONTS.bold, fontSize: 14, color: colors.text }}>
                      {formatINR(p.amountPaise)}
                    </Text>
                    {p.transactionId ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() => setReverseTargetId(p.id)}
                      >
                        Reverse
                      </Button>
                    ) : null}
                  </View>
                </View>
              ))}
          </View>
        )}
      </ScrollView>

      <ConfirmationDialog
        open={Boolean(reverseTargetId)}
        title="Reverse EMI Payment"
        description="This will remove the payment from your EMI history and restore the amount to your available balance."
        confirmLabel="Reverse"
        isLoading={isReversing}
        onClose={() => setReverseTargetId(null)}
        onConfirm={() => void handleConfirmReverse()}
      />
    </View>
  );
}
