import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';

export type BadgeVariant = 'default' | 'solid' | 'outline' | 'striped';

export function Badge({
  children,
  variant = 'default',
  icon,
  style,
}: {
  children: React.ReactNode;
  variant?: BadgeVariant;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();

  const backgroundColor =
    variant === 'solid'
      ? colors.primary
      : variant === 'default'
        ? colors.surface
        : variant === 'striped'
          ? colors.stripeTint
          : 'transparent';

  const borderColor =
    variant === 'solid'
      ? 'transparent'
      : variant === 'outline' || variant === 'striped'
        ? colors.textSecondary
        : colors.border;

  const textColor =
    variant === 'solid' ? colors.primaryForeground : colors.text;

  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          borderRadius: 9999,
          paddingHorizontal: 10,
          paddingVertical: 3,
          backgroundColor,
          borderWidth: variant === 'solid' ? 0 : 1,
          borderColor,
          borderStyle: variant === 'striped' ? 'dashed' : 'solid',
        },
        style,
      ]}
    >
      {icon}
      <Text
        numberOfLines={1}
        style={{
          color: textColor,
          fontFamily: FONTS.semibold,
          fontSize: 11,
          letterSpacing: 0.3,
        }}
      >
        {children}
      </Text>
    </View>
  );
}
