import { Text, View } from 'react-native';
import { Inbox } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  const { colors } = useTheme();

  return (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 24,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: colors.border,
        backgroundColor: colors.surface,
        paddingHorizontal: 24,
        paddingVertical: 32,
        gap: 10,
      }}
    >
      <View
        style={{
          height: 44,
          width: 44,
          borderRadius: 9999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Inbox size={20} color={colors.textSecondary} />
      </View>
      <Text
        style={{
          fontFamily: FONTS.bold,
          fontSize: 15,
          color: colors.text,
          textAlign: 'center',
        }}
      >
        {title}
      </Text>
      <Text
        style={{
          fontFamily: FONTS.regular,
          fontSize: 13,
          color: colors.textSecondary,
          textAlign: 'center',
          lineHeight: 19,
        }}
      >
        {description}
      </Text>
      {action && <View style={{ marginTop: 6 }}>{action}</View>}
    </View>
  );
}
