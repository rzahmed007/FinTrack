import { Pressable, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Eye, EyeOff, User } from 'lucide-react-native';
import { MonthSelector } from '@/components/finance/MonthSelector';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';

export interface MobileHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  showMonthSelector?: boolean;
  showHideToggle?: boolean;
}

export function MobileHeader({
  title,
  subtitle,
  showBack = false,
  showMonthSelector = true,
  showHideToggle = false,
}: MobileHeaderProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const {
    selectedMonthYear,
    setSelectedMonthYear,
    hideBalances,
    toggleHideBalances,
  } = useFinance();

  return (
    <View
      style={{
        paddingTop: Math.max(insets.top, 8) + 8,
        paddingBottom: 14,
        paddingHorizontal: 20,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        backgroundColor: colors.background,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
        {showBack ? (
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            hitSlop={8}
            style={{
              height: 40,
              width: 40,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.card,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ChevronLeft size={20} color={colors.text} />
          </TouchableOpacity>
        ) : (
          <View
            style={{
              height: 36,
              width: 36,
              borderRadius: 12,
              backgroundColor: colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 13,
                color: colors.primaryForeground,
                letterSpacing: -0.5,
              }}
            >
              FT
            </Text>
          </View>
        )}

        <View style={{ flex: 1 }}>
          <Text
            numberOfLines={1}
            style={{
              fontFamily: FONTS.extrabold,
              fontSize: 17,
              color: colors.text,
            }}
          >
            {title}
          </Text>
          {subtitle && (
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONTS.regular,
                fontSize: 11,
                color: colors.textSecondary,
              }}
            >
              {subtitle}
            </Text>
          )}
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {showMonthSelector && (
          <MonthSelector
            value={selectedMonthYear}
            onChange={setSelectedMonthYear}
            compact
          />
        )}
        {showHideToggle && (
          <Pressable
            onPress={toggleHideBalances}
            accessibilityLabel={hideBalances ? 'Show amounts' : 'Hide amounts'}
            style={{
              height: 40,
              width: 40,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.card,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {hideBalances ? (
              <EyeOff size={16} color={colors.text} />
            ) : (
              <Eye size={16} color={colors.text} />
            )}
          </Pressable>
        )}
        <ThemeToggle />
        {!showBack && (
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => router.push('/settings')}
            accessibilityLabel="Profile and Settings"
            hitSlop={8}
            style={{
              height: 40,
              width: 40,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.card,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <User size={16} color={colors.text} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}
