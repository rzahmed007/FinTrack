import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { AlertTriangle, CheckCircle2 } from 'lucide-react-native';
import { Badge } from '@/components/ui/Badge';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';
import { formatINR } from '@/utils/currency';

export interface BudgetProgressCardProps {
  title: string;
  icon?: string;
  allocatedPaise: number;
  actualPaise: number;
  remainingPaise: number;
  utilizationPct: number;
  isOverspent: boolean;
  hasZeroBudget?: boolean;
  hideBalances?: boolean;
}

export function BudgetProgressCard({
  title,
  icon,
  allocatedPaise,
  actualPaise,
  remainingPaise,
  utilizationPct,
  isOverspent,
  hasZeroBudget = false,
  hideBalances = false,
}: BudgetProgressCardProps) {
  const { colors } = useTheme();
  const clampedWidth = Math.min(100, Math.max(0, utilizationPct));
  const widthPct = useSharedValue(clampedWidth);

  useEffect(() => {
    widthPct.value = withTiming(clampedWidth, { duration: 280 });
  }, [clampedWidth, widthPct]);

  const barStyle = useAnimatedStyle(() => ({
    width: `${widthPct.value}%`,
  }));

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
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          {icon && (
            <View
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
              <CategoryIcon icon={icon} size={16} color={colors.text} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONTS.bold,
                fontSize: 14,
                color: colors.text,
              }}
            >
              {title}
            </Text>
            <Text
              style={{
                fontFamily: FONTS.regular,
                fontSize: 12,
                color: colors.textSecondary,
                fontVariant: ['tabular-nums'],
              }}
            >
              {hasZeroBudget
                ? 'No budget allocated'
                : `Allocated: ${formatINR(allocatedPaise, { hideValue: hideBalances })}`}
            </Text>
          </View>
        </View>

        {isOverspent ? (
          <Badge
            variant="striped"
            icon={<AlertTriangle size={11} color={colors.text} />}
          >
            Overspent
          </Badge>
        ) : (
          <Badge
            variant="default"
            icon={<CheckCircle2 size={11} color={colors.text} />}
          >
            {Math.round(utilizationPct)}%
          </Badge>
        )}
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
        <Animated.View
          style={[
            {
              height: '100%',
              borderRadius: 9999,
              backgroundColor: colors.primary,
              opacity: isOverspent ? 0.78 : 1,
            },
            barStyle,
          ]}
        />
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Text
          style={{
            fontFamily: FONTS.regular,
            fontSize: 12,
            color: colors.textSecondary,
            fontVariant: ['tabular-nums'],
          }}
        >
          Spent:{' '}
          <Text style={{ fontFamily: FONTS.bold, color: colors.text }}>
            {formatINR(actualPaise, { hideValue: hideBalances })}
          </Text>
        </Text>
        <Text
          style={{
            fontFamily: FONTS.regular,
            fontSize: 12,
            color: colors.textSecondary,
            fontVariant: ['tabular-nums'],
          }}
        >
          {remainingPaise >= 0 ? 'Remaining: ' : 'Exceeded by: '}
          <Text style={{ fontFamily: FONTS.bold, color: colors.text }}>
            {formatINR(Math.abs(remainingPaise), { hideValue: hideBalances })}
          </Text>
        </Text>
      </View>
    </View>
  );
}
