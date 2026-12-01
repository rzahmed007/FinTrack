import { Text, View } from 'react-native';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react-native';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Button } from '@/components/ui/Button';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';

export default function AddTransactionTabFallback() {
  const { openQuickAdd } = useFinance();
  const { colors } = useTheme();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader title="Quick Entry" showMonthSelector={false} />
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          gap: 14,
        }}
      >
        <Text
          style={{
            fontFamily: FONTS.extrabold,
            fontSize: 22,
            color: colors.text,
          }}
        >
          Record Transaction
        </Text>
        <Text
          style={{
            fontFamily: FONTS.regular,
            fontSize: 14,
            color: colors.textSecondary,
            textAlign: 'center',
          }}
        >
          Add an expense or income entry in seconds.
        </Text>
        <Button
          onPress={() => openQuickAdd({ type: 'expense' })}
          leftIcon={<ArrowUpRight size={16} color={colors.primaryForeground} />}
          fullWidth
        >
          Add Expense
        </Button>
        <Button
          variant="outline"
          onPress={() => openQuickAdd({ type: 'income' })}
          leftIcon={<ArrowDownLeft size={16} color={colors.text} />}
          fullWidth
        >
          Add Income
        </Button>
      </View>
    </View>
  );
}
