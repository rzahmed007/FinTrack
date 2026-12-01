import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticLight } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends Omit<PressableProps, 'style'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  fullWidth?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  leftIcon,
  rightIcon,
  children,
  style,
  fullWidth = false,
  onPress,
  ...props
}: ButtonProps) {
  const { colors } = useTheme();
  const isDisabled = Boolean(disabled || isLoading);

  const bgColor =
    variant === 'primary'
      ? colors.primary
      : variant === 'secondary'
        ? colors.surface
        : 'transparent';

  const borderColor =
    variant === 'secondary' || variant === 'outline'
      ? colors.border
      : variant === 'danger'
        ? colors.text
        : 'transparent';

  const textColor =
    variant === 'primary' ? colors.primaryForeground : colors.text;

  const heightStyle =
    size === 'sm'
      ? { minHeight: 40, paddingHorizontal: 14 }
      : size === 'lg'
        ? { minHeight: 50, paddingHorizontal: 24 }
        : size === 'icon'
          ? { height: 44, width: 44, paddingHorizontal: 0 }
          : { minHeight: 44, paddingHorizontal: 18 };

  const fontSize = size === 'sm' ? 12 : size === 'lg' ? 15 : 14;

  return (
    <Pressable
      disabled={isDisabled}
      onPress={(e) => {
        void hapticLight();
        onPress?.(e);
      }}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          borderRadius: 9999,
          backgroundColor: bgColor,
          borderWidth: variant === 'primary' || variant === 'ghost' ? 0 : 1,
          borderColor,
          opacity: isDisabled ? 0.45 : pressed ? 0.82 : 1,
          transform: [{ scale: pressed && !isDisabled ? 0.98 : 1 }],
          alignSelf: fullWidth ? 'stretch' : undefined,
        },
        heightStyle,
        style,
      ]}
      {...props}
    >
      {isLoading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        leftIcon && <View>{leftIcon}</View>
      )}
      {children !== undefined && children !== null && (
        <Text
          numberOfLines={1}
          style={{
            color: textColor,
            fontFamily: FONTS.semibold,
            fontSize,
          }}
        >
          {children}
        </Text>
      )}
      {!isLoading && rightIcon && <View>{rightIcon}</View>}
    </Pressable>
  );
}
