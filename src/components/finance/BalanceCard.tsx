import { Pressable, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  Eye,
  EyeOff,
  TrendingDown,
  TrendingUp,
} from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticLight } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import { formatINR } from '@/utils/currency';

export interface BalanceCardProps {
  availableBalancePaise: number;
  openingBalancePaise: number;
  netCashFlowPaise: number;
  monthLabel: string;
  hideBalances: boolean;
  onToggleHide: () => void;
  onAddIncome: () => void;
  onAddExpense: () => void;
  onRecordEMI?: () => void;
}

export function BalanceCard({
  availableBalancePaise,
  openingBalancePaise,
  netCashFlowPaise,
  monthLabel,
  hideBalances,
  onToggleHide,
  onAddIncome,
  onAddExpense,
  onRecordEMI,
}: BalanceCardProps) {
  const { isDark, colors } = useTheme();
  const cardBg = isDark ? '#171717' : '#000000';
  const cardBorder = isDark ? colors.border : '#000000';

  return (
    <Animated.View
      entering={FadeInDown.duration(240)}
      style={{
        borderRadius: 24,
        borderWidth: 1,
        borderColor: cardBorder,
        backgroundColor: cardBg,
        padding: 22,
        gap: 18,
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
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                letterSpacing: 1.2,
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.68)',
              }}
            >
              Available Balance
            </Text>
            <View
              style={{
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.22)',
                paddingHorizontal: 10,
                paddingVertical: 2,
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.medium,
                  fontSize: 11,
                  color: 'rgba(255,255,255,0.85)',
                }}
              >
                {monthLabel}
              </Text>
            </View>
          </View>

          <Text
            style={{
              fontFamily: FONTS.extrabold,
              fontSize: 36,
              lineHeight: 42,
              color: '#FFFFFF',
              fontVariant: ['tabular-nums'],
            }}
          >
            {formatINR(availableBalancePaise, { hideValue: hideBalances })}
          </Text>
        </View>

        <Pressable
          onPress={onToggleHide}
          accessibilityLabel={
            hideBalances ? 'Reveal financial amounts' : 'Hide financial amounts'
          }
          style={({ pressed }) => ({
            height: 44,
            width: 44,
            borderRadius: 9999,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.22)',
            backgroundColor: 'rgba(255,255,255,0.1)',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.75 : 1,
          })}
        >
          {hideBalances ? (
            <EyeOff size={18} color="#FFFFFF" />
          ) : (
            <Eye size={18} color="#FFFFFF" />
          )}
        </Pressable>
      </View>

      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: 'rgba(255,255,255,0.14)',
          paddingTop: 14,
          gap: 6,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Text
            style={{
              fontFamily: FONTS.regular,
              fontSize: 12,
              color: 'rgba(255,255,255,0.72)',
            }}
          >
            Opening carried forward
          </Text>
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 13,
              color: '#FFFFFF',
              fontVariant: ['tabular-nums'],
            }}
          >
            {formatINR(openingBalancePaise, { hideValue: hideBalances })}
          </Text>
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {netCashFlowPaise >= 0 ? (
              <TrendingUp size={14} color="#FFFFFF" />
            ) : (
              <TrendingDown size={14} color="#FFFFFF" />
            )}
            <Text
              style={{
                fontFamily: FONTS.regular,
                fontSize: 12,
                color: 'rgba(255,255,255,0.72)',
              }}
            >
              Monthly net cash flow
            </Text>
          </View>
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 13,
              color: '#FFFFFF',
              fontVariant: ['tabular-nums'],
            }}
          >
            {formatINR(netCashFlowPaise, {
              showSign: true,
              hideValue: hideBalances,
            })}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable
          onPress={() => {
            void hapticLight();
            onAddExpense();
          }}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            minHeight: 44,
            borderRadius: 9999,
            backgroundColor: '#FFFFFF',
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <ArrowUpRight size={16} color="#000000" />
          <Text
            style={{
              fontFamily: FONTS.bold,
              fontSize: 13,
              color: '#000000',
            }}
          >
            Add Expense
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            void hapticLight();
            onAddIncome();
          }}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            minHeight: 44,
            borderRadius: 9999,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.32)',
            backgroundColor: 'transparent',
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <ArrowDownLeft size={16} color="#FFFFFF" />
          <Text
            style={{
              fontFamily: FONTS.bold,
              fontSize: 13,
              color: '#FFFFFF',
            }}
          >
            Add Income
          </Text>
        </Pressable>
      </View>

      {onRecordEMI && (
        <Pressable
          onPress={() => {
            void hapticLight();
            onRecordEMI();
          }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            minHeight: 40,
            borderRadius: 9999,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.2)',
            backgroundColor: 'rgba(255,255,255,0.06)',
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <CalendarClock size={15} color="#FFFFFF" />
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 12,
              color: '#FFFFFF',
            }}
          >
            Record EMI Payment
          </Text>
        </Pressable>
      )}
    </Animated.View>
  );
}
