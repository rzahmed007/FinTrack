import { useState } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';

export interface CurrencyInputProps
  extends Omit<TextInputProps, 'value' | 'onChange' | 'onChangeText' | 'keyboardType'> {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  error?: string;
  size?: 'md' | 'hero';
}

export function CurrencyInput({
  value,
  onChange,
  label,
  error,
  size = 'md',
  placeholder = '0',
  onFocus,
  onBlur,
  ...props
}: CurrencyInputProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  const handleChangeText = (raw: string) => {
    const sanitized = raw.replace(/[^0-9.]/g, '');
    const parts = sanitized.split('.');
    if (parts.length > 2) return;
    if (parts[1] && parts[1].length > 2) {
      onChange(`${parts[0]}.${parts[1].slice(0, 2)}`);
      return;
    }
    onChange(sanitized);
  };

  const isHero = size === 'hero';

  return (
    <View style={{ width: '100%', gap: 6 }}>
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
          alignItems: 'center',
          minHeight: isHero ? 68 : 46,
          borderRadius: 18,
          borderWidth: focused || error ? 1.5 : 1,
          borderColor: error
            ? colors.text
            : focused
              ? colors.text
              : colors.border,
          backgroundColor: colors.card,
          paddingHorizontal: isHero ? 18 : 14,
          gap: 8,
        }}
      >
        <Text
          style={{
            fontFamily: FONTS.bold,
            fontSize: isHero ? 26 : 16,
            color: colors.textSecondary,
          }}
        >
          ₹
        </Text>
        <TextInput
          value={value}
          onChangeText={handleChangeText}
          keyboardType="decimal-pad"
          placeholder={placeholder}
          placeholderTextColor={colors.textSecondary}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={{
            flex: 1,
            fontFamily: isHero ? FONTS.extrabold : FONTS.semibold,
            fontSize: isHero ? 32 : 15,
            color: colors.text,
            paddingVertical: isHero ? 8 : 10,
            fontVariant: ['tabular-nums'],
          }}
          {...props}
        />
      </View>
      {error && (
        <Text
          style={{
            fontFamily: FONTS.medium,
            fontSize: 12,
            color: colors.text,
          }}
        >
          {error}
        </Text>
      )}
    </View>
  );
}
