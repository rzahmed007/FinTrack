import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';

export interface StatCardProps {
  label: string;
  value: string;
  subtitle?: string;
  icon?: React.ReactNode;
  badge?: string;
  emphasized?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function StatCard({
  label,
  value,
  subtitle,
  icon,
  badge,
  emphasized = false,
  style,
}: StatCardProps) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        {
          borderRadius: 24,
          borderWidth: 1,
          borderColor: emphasized ? colors.textSecondary : colors.border,
          backgroundColor: colors.card,
          padding: 18,
          gap: 10,
        },
        style,
      ]}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Text
          style={{
            flex: 1,
            fontFamily: FONTS.semibold,
            fontSize: 11,
            letterSpacing: 0.7,
            textTransform: 'uppercase',
            color: colors.textSecondary,
          }}
        >
          {label}
        </Text>
        {icon && (
          <View
            style={{
              height: 34,
              width: 34,
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {icon}
          </View>
        )}
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{
            flex: 1,
            fontFamily: FONTS.extrabold,
            fontSize: 22,
            color: colors.text,
            fontVariant: ['tabular-nums'],
          }}
        >
          {value}
        </Text>
        {badge && (
          <View
            style={{
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              paddingHorizontal: 10,
              paddingVertical: 3,
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                color: colors.text,
              }}
            >
              {badge}
            </Text>
          </View>
        )}
      </View>

      {subtitle && (
        <Text
          style={{
            fontFamily: FONTS.regular,
            fontSize: 12,
            lineHeight: 17,
            color: colors.textSecondary,
          }}
        >
          {subtitle}
        </Text>
      )}
    </View>
  );
}
