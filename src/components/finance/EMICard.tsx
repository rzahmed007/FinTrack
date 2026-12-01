import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Settings2,
} from 'lucide-react-native';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';
import type { EMIItem } from '@/types/finance';
import { getEMIDueDateForMonth } from '@/utils/calculations';
import { formatINR } from '@/utils/currency';
import { formatDateDisplay, toMonthKey } from '@/utils/date';

export interface EMICardProps {
  emi: EMIItem;
  year: number;
  month: number;
  hideBalances?: boolean;
  onMarkPaid: (emi: EMIItem, installmentKey: string) => void;
  onConfigure: (emi: EMIItem) => void;
}

export function EMICard({
  emi,
  year,
  month,
  hideBalances = false,
  onMarkPaid,
  onConfigure,
}: EMICardProps) {
  const { colors } = useTheme();
  const [showHistory, setShowHistory] = useState(false);

  const monthKey = toMonthKey(year, month);
  const isPaidThisMonth = emi.payments.some(
    (p) => p.installmentKey === monthKey,
  );
  const paidCount = emi.payments.length;
  const remainingCount =
    emi.totalInstallments !== null
      ? Math.max(0, emi.totalInstallments - paidCount)
      : null;
  const nextDueDate = getEMIDueDateForMonth(emi.dueDay, year, month);
  const isCompleted = emi.status === 'completed';

  return (
    <View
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
          gap: 12,
        }}
      >
        <View style={{ flex: 1, gap: 6 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Text
              style={{
                fontFamily: FONTS.bold,
                fontSize: 17,
                color: colors.text,
              }}
            >
              {emi.name}
            </Text>
            {isCompleted ? (
              <Badge variant="solid">Completed</Badge>
            ) : isPaidThisMonth ? (
              <Badge
                variant="default"
                icon={<CheckCircle2 size={11} color={colors.text} />}
              >
                Paid {monthKey}
              </Badge>
            ) : (
              <Badge variant="striped">
                Due {formatDateDisplay(nextDueDate, 'short')}
              </Badge>
            )}
          </View>
          <Text
            style={{
              fontFamily: FONTS.regular,
              fontSize: 12,
              color: colors.textSecondary,
            }}
          >
            Started {formatDateDisplay(emi.startDate, 'medium')} • Due day {emi.dueDay}
          </Text>
        </View>

        <View style={{ alignItems: 'flex-end' }}>
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 10,
              textTransform: 'uppercase',
              letterSpacing: 0.6,
              color: colors.textSecondary,
            }}
          >
            Monthly
          </Text>
          <Text
            style={{
              fontFamily: FONTS.extrabold,
              fontSize: 20,
              color: colors.text,
              fontVariant: ['tabular-nums'],
            }}
          >
            {formatINR(emi.monthlyInstallmentPaise, { hideValue: hideBalances })}
          </Text>
        </View>
      </View>

      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          borderRadius: 16,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          padding: 12,
          gap: 12,
        }}
      >
        <View style={{ width: '46%' }}>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 11, color: colors.textSecondary }}>
            Paid Installments
          </Text>
          <Text style={{ fontFamily: FONTS.bold, fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] }}>
            {paidCount}
          </Text>
        </View>
        <View style={{ width: '46%' }}>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 11, color: colors.textSecondary }}>
            Total Tenure
          </Text>
          <Text style={{ fontFamily: FONTS.bold, fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] }}>
            {emi.totalInstallments !== null ? `${emi.totalInstallments} months` : 'Not set'}
          </Text>
        </View>
        <View style={{ width: '46%' }}>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 11, color: colors.textSecondary }}>
            Remaining
          </Text>
          <Text style={{ fontFamily: FONTS.bold, fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] }}>
            {remainingCount !== null ? `${remainingCount} left` : 'Configure'}
          </Text>
        </View>
        <View style={{ width: '46%' }}>
          <Text style={{ fontFamily: FONTS.regular, fontSize: 11, color: colors.textSecondary }}>
            Total Loan
          </Text>
          <Text style={{ fontFamily: FONTS.bold, fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] }}>
            {emi.totalLoanPaise !== null
              ? formatINR(emi.totalLoanPaise, { hideValue: hideBalances })
              : 'Not set'}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          variant={isPaidThisMonth || isCompleted ? 'secondary' : 'primary'}
          size="sm"
          disabled={isPaidThisMonth || isCompleted || emi.status === 'paused'}
          onPress={() => onMarkPaid(emi, monthKey)}
          leftIcon={
            <CalendarCheck2
              size={14}
              color={
                isPaidThisMonth || isCompleted
                  ? colors.text
                  : colors.primaryForeground
              }
            />
          }
          style={{ flex: 1 }}
        >
          {isCompleted
            ? 'Completed'
            : isPaidThisMonth
              ? `Paid (${monthKey})`
              : `Mark ${monthKey} Paid`}
        </Button>

        <Button
          variant="outline"
          size="sm"
          onPress={() => onConfigure(emi)}
          leftIcon={<Settings2 size={14} color={colors.text} />}
        >
          Configure
        </Button>
      </View>

      <Pressable
        onPress={() => setShowHistory((s) => !s)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 4,
        }}
      >
        <Text
          style={{
            fontFamily: FONTS.semibold,
            fontSize: 12,
            color: colors.textSecondary,
          }}
        >
          Payment History ({paidCount})
        </Text>
        {showHistory ? (
          <ChevronUp size={16} color={colors.textSecondary} />
        ) : (
          <ChevronDown size={16} color={colors.textSecondary} />
        )}
      </Pressable>

      {showHistory && (
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: colors.border,
            paddingTop: 12,
            gap: 8,
          }}
        >
          {emi.payments.length === 0 ? (
            <Text
              style={{
                fontFamily: FONTS.regular,
                fontSize: 12,
                color: colors.textSecondary,
              }}
            >
              No EMI payments recorded yet.
            </Text>
          ) : (
            [...emi.payments]
              .sort((a, b) => b.paidDate.localeCompare(a.paidDate))
              .map((p) => (
                <View
                  key={p.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text
                      style={{
                        fontFamily: FONTS.bold,
                        fontSize: 12,
                        color: colors.text,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      #{p.installmentNumber}
                    </Text>
                    <Text
                      style={{
                        fontFamily: FONTS.regular,
                        fontSize: 12,
                        color: colors.textSecondary,
                      }}
                    >
                      {p.installmentKey} • {formatDateDisplay(p.paidDate, 'medium')}
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontFamily: FONTS.bold,
                      fontSize: 12,
                      color: colors.text,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {formatINR(p.amountPaise, { hideValue: hideBalances })}
                  </Text>
                </View>
              ))
          )}
        </View>
      )}
    </View>
  );
}
