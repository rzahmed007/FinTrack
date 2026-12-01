import { useState } from 'react';
import {
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';

export interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  hint?: string;
  leftAdornment?: React.ReactNode;
  rightAdornment?: React.ReactNode;
  containerStyle?: ViewStyle;
}

export function Input({
  label,
  error,
  hint,
  leftAdornment,
  rightAdornment,
  containerStyle,
  style,
  multiline,
  onFocus,
  onBlur,
  ...props
}: InputProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={[{ width: '100%', gap: 6 }, containerStyle]}>
      {label && (
        <Text
          style={{
            fontFamily: FONTS.semibold,
            fontSize: 11,
            letterSpacing: 0.8,
            textTransform: 'uppercase',
            color: colors.textSecondary,
          }}
        >
          {label}
        </Text>
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: multiline ? 'flex-start' : 'center',
          minHeight: multiline ? 96 : 46,
          borderRadius: 16,
          borderWidth: focused || error ? 1.5 : 1,
          borderColor: error
            ? colors.text
            : focused
              ? colors.text
              : colors.border,
          backgroundColor: colors.card,
          paddingHorizontal: 14,
          paddingVertical: multiline ? 10 : 0,
          gap: 10,
        }}
      >
        {leftAdornment && <View>{leftAdornment}</View>}
        <TextInput
          placeholderTextColor={colors.textSecondary}
          multiline={multiline}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            {
              flex: 1,
              fontFamily: FONTS.medium,
              fontSize: 14,
              color: colors.text,
              paddingVertical: multiline ? 0 : 10,
              textAlignVertical: multiline ? 'top' : 'center',
            },
            style,
          ]}
          {...props}
        />
        {rightAdornment && <View>{rightAdornment}</View>}
      </View>
      {error ? (
        <Text
          style={{
            fontFamily: FONTS.medium,
            fontSize: 12,
            color: colors.text,
          }}
        >
          {error}
        </Text>
      ) : hint ? (
        <Text
          style={{
            fontFamily: FONTS.regular,
            fontSize: 12,
            color: colors.textSecondary,
          }}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
