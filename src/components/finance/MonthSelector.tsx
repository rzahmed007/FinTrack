import { Pressable, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import type { MonthYear } from '@/types/finance';
import { addMonthsToMonthYear, formatMonthYear } from '@/utils/date';

export function MonthSelector({
  value,
  onChange,
  compact = true,
}: {
  value: MonthYear;
  onChange: (next: MonthYear) => void;
  compact?: boolean;
}) {
  const { colors } = useTheme();

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 9999,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
        padding: 3,
      }}
    >
      <Pressable
        onPress={() => {
          void hapticSelection();
          onChange(addMonthsToMonthYear(value, -1));
        }}
        accessibilityLabel="Previous month"
        hitSlop={6}
        style={({ pressed }) => ({
          height: 32,
          width: 32,
          borderRadius: 9999,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? colors.hover : 'transparent',
        })}
      >
        <ChevronLeft size={16} color={colors.text} />
      </Pressable>

      <Text
        style={{
          fontFamily: FONTS.semibold,
          fontSize: 12,
          color: colors.text,
          minWidth: compact ? 74 : 114,
          textAlign: 'center',
          fontVariant: ['tabular-nums'],
        }}
      >
        {formatMonthYear(value.year, value.month, compact)}
      </Text>

      <Pressable
        onPress={() => {
          void hapticSelection();
          onChange(addMonthsToMonthYear(value, 1));
        }}
        accessibilityLabel="Next month"
        hitSlop={6}
        style={({ pressed }) => ({
          height: 32,
          width: 32,
          borderRadius: 9999,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? colors.hover : 'transparent',
        })}
      >
        <ChevronRight size={16} color={colors.text} />
      </Pressable>
    </View>
  );
}
