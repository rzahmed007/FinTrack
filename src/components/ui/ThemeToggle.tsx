import { Text, TouchableOpacity } from 'react-native';
import { Moon, Sun } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';

export function ThemeToggle({ showLabel = false }: { showLabel?: boolean }) {
  const { theme, colors, toggleTheme } = useTheme();

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={toggleTheme}
      accessibilityLabel={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        minHeight: 40,
        paddingHorizontal: showLabel ? 14 : 10,
        borderRadius: 9999,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
      }}
    >
      {theme === 'light' ? (
        <Moon size={16} color={colors.text} />
      ) : (
        <Sun size={16} color={colors.text} />
      )}
      {showLabel && (
        <Text
          style={{
            fontFamily: FONTS.semibold,
            fontSize: 12,
            color: colors.text,
          }}
        >
          {theme === 'light' ? 'Dark' : 'Light'}
        </Text>
      )}
    </TouchableOpacity>
  );
}
