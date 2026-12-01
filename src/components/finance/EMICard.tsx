import { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  ChevronDown,
  Pencil,
  Trash2,
} from 'lucide-react-native';
import { Badge } from '@/components/ui/Badge';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticLight } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import type { EMIItem } from '@/types/finance';
import { formatINR } from '@/utils/currency';
import {
  formatDateDisplay,
  formatMonthYear,
  parseMonthKey,
} from '@/utils/date';

const EMI_CATEGORY_ICONS: Record<string, string> = {
  AC: 'Wind',
  Laptop: 'Laptop',
  Phone: 'Smartphone',
  Bike: 'Car',
  Appliance: 'Zap',
  Card: 'CreditCard',
  Other: 'Tag',
};

export function getEMICategoryIcon(emi: EMIItem): string {
  if (emi.emiCategory && EMI_CATEGORY_ICONS[emi.emiCategory]) {
    return EMI_CATEGORY_ICONS[emi.emiCategory];
  }
  const lower = emi.name.toLowerCase();
  if (lower.includes('ac') || lower.includes('air')) return 'Wind';
  if (lower.includes('laptop') || lower.includes('mac')) return 'Laptop';
  if (lower.includes('phone') || lower.includes('mobile')) return 'Smartphone';
  if (lower.includes('bike') || lower.includes('car')) return 'Car';
  return 'CreditCard';
}

export interface EMICardProps {
  emi: EMIItem;
  index?: number;
  hideBalances?: boolean;
  onConfigure: (emi: EMIItem) => void;
  onDelete: (emi: EMIItem) => void;
}

export function EMICard({
  emi,
  index = 0,
  hideBalances = false,
  onConfigure,
  onDelete,
}: EMICardProps) {
  const { colors, isDark } = useTheme();
  const [showHistory, setShowHistory] = useState(false);

  const chevronRotate = useSharedValue(0);
  useEffect(() => {
    chevronRotate.value = withTiming(showHistory ? 180 : 0, { duration: 200 });
  }, [showHistory, chevronRotate]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronRotate.value}deg` }],
  }));

  const paidCount = emi.payments.length;
  const totalPaidPaise = emi.payments.reduce((sum, p) => sum + p.amountPaise, 0);

  const categoryLabel = emi.emiCategory?.trim() || '';
  const showCategoryBadge =
    Boolean(categoryLabel) &&
    categoryLabel.toLowerCase() !== emi.name.trim().toLowerCase();

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index * 55, 220)).duration(240)}
      layout={LinearTransition.springify().damping(18).stiffness(160)}
      style={{
        borderRadius: 24,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
        padding: 20,
        gap: 14,
        shadowColor: '#000',
        shadowOpacity: isDark ? 0.24 : 0.045,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 5 },
        elevation: 2,
      }}
    >
      {/* Top Row: Category Icon + Name on left, Total Paid + Edit/Delete on right */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            flex: 1,
          }}
        >
          <View
            style={{
              height: 46,
              width: 46,
              borderRadius: 9999,
              backgroundColor: colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CategoryIcon
              icon={getEMICategoryIcon(emi)}
              size={20}
              color={colors.primaryForeground}
            />
          </View>

          <View style={{ flex: 1, gap: 4 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: FONTS.extrabold,
                  fontSize: 17,
                  color: colors.text,
                }}
              >
                {emi.name}
              </Text>
              {showCategoryBadge && (
                <Badge variant="default">{categoryLabel}</Badge>
              )}
            </View>
            <Text
              style={{
                fontFamily: FONTS.medium,
                fontSize: 12,
                color: colors.textSecondary,
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatINR(emi.monthlyInstallmentPaise, {
                hideValue: hideBalances,
              })}
              /mo • {paidCount} {paidCount === 1 ? 'month' : 'months'} paid
            </Text>
          </View>
        </View>

        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 10,
              textTransform: 'uppercase',
              letterSpacing: 0.7,
              color: colors.textSecondary,
            }}
          >
            Total Paid
          </Text>
          <Text
            style={{
              fontFamily: FONTS.extrabold,
              fontSize: 20,
              color: colors.text,
              fontVariant: ['tabular-nums'],
            }}
          >
            {formatINR(totalPaidPaise, { hideValue: hideBalances })}
          </Text>
        </View>
      </View>

      {/* Footer Row: Payment History Toggle + Edit & Delete Icons */}
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: colors.border,
          paddingTop: 12,
          gap: 10,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <TouchableOpacity
            activeOpacity={0.7}
            disabled={paidCount === 0}
            onPress={() => {
              void hapticLight();
              setShowHistory((s) => !s);
            }}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 6,
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 12,
                color: colors.textSecondary,
              }}
            >
              {paidCount === 0
                ? 'No payments recorded'
                : `${paidCount} ${paidCount === 1 ? 'payment' : 'payments'} recorded`}
            </Text>
            {paidCount > 0 && (
              <Animated.View style={chevronStyle}>
                <ChevronDown size={16} color={colors.textSecondary} />
              </Animated.View>
            )}
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                void hapticLight();
                onConfigure(emi);
              }}
              accessibilityLabel={`Edit ${emi.name}`}
              style={{
                height: 38,
                width: 38,
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Pencil size={14} color={colors.text} />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                void hapticLight();
                onDelete(emi);
              }}
              accessibilityLabel={`Delete ${emi.name}`}
              style={{
                height: 38,
                width: 38,
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Trash2 size={14} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        {showHistory && paidCount > 0 && (
          <Animated.View
            entering={FadeIn.duration(180)}
            exiting={FadeOut.duration(120)}
            style={{ gap: 8 }}
          >
            {[...emi.payments]
              .sort((a, b) => b.installmentKey.localeCompare(a.installmentKey))
              .map((p) => {
                const parsed = parseMonthKey(p.installmentKey);
                const label = /^\d{4}-\d{2}$/.test(p.installmentKey)
                  ? formatMonthYear(parsed.year, parsed.month, true)
                  : p.installmentKey;
                return (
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
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: FONTS.semibold,
                        fontSize: 12,
                        color: colors.text,
                      }}
                    >
                      #{p.installmentNumber} • {label}{' '}
                      <Text
                        style={{
                          fontFamily: FONTS.regular,
                          color: colors.textSecondary,
                        }}
                      >
                        ({formatDateDisplay(p.paidDate, 'short')})
                      </Text>
                    </Text>
                    <Text
                      style={{
                        fontFamily: FONTS.extrabold,
                        fontSize: 13,
                        color: colors.text,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {formatINR(p.amountPaise, { hideValue: hideBalances })}
                    </Text>
                  </View>
                );
              })}
          </Animated.View>
        )}
      </View>
    </Animated.View>
  );
}
