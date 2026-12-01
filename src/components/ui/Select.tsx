import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Check, ChevronDown } from 'lucide-react-native';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticLight, hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  error?: string;
  placeholder?: string;
  /** Renders expandable options inline instead of opening a nested Modal (use inside BottomSheet) */
  inlineDropdown?: boolean;
}

export function Select({
  label,
  value,
  onChange,
  options,
  error,
  placeholder = 'Select an option',
  inlineDropdown = false,
}: SelectProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);

  const selected = options.find((o) => o.value === value);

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
      <Pressable
        onPress={() => {
          void hapticLight();
          setOpen((prev) => (inlineDropdown ? !prev : true));
        }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: 46,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: error ? colors.text : colors.border,
          backgroundColor: colors.card,
          paddingHorizontal: 14,
          gap: 10,
        }}
      >
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            fontFamily: FONTS.medium,
            fontSize: 14,
            color: selected ? colors.text : colors.textSecondary,
          }}
        >
          {selected?.label ?? placeholder}
        </Text>
        <ChevronDown size={16} color={colors.textSecondary} />
      </Pressable>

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

      {inlineDropdown ? (
        open && (
          <View
            style={{
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              padding: 8,
            }}
          >
            <ScrollView
              style={{ maxHeight: 240 }}
              nestedScrollEnabled
              contentContainerStyle={{ gap: 6 }}
              keyboardShouldPersistTaps="handled"
            >
              {options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <Pressable
                    key={opt.value}
                    disabled={opt.disabled}
                    onPress={() => {
                      void hapticSelection();
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      minHeight: 42,
                      borderRadius: 12,
                      paddingHorizontal: 14,
                      borderWidth: 1,
                      borderColor: isSelected ? colors.primary : colors.border,
                      backgroundColor: isSelected ? colors.primary : colors.card,
                      opacity: opt.disabled ? 0.45 : 1,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: isSelected ? FONTS.bold : FONTS.medium,
                        fontSize: 13,
                        color: isSelected
                          ? colors.primaryForeground
                          : colors.text,
                      }}
                    >
                      {opt.label}
                    </Text>
                    {isSelected && (
                      <Check size={15} color={colors.primaryForeground} />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )
      ) : (
        <BottomSheet
          open={open}
          onClose={() => setOpen(false)}
          title={label ?? 'Select Option'}
        >
          <ScrollView
            style={{ maxHeight: 360 }}
            contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
            keyboardShouldPersistTaps="handled"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <Pressable
                  key={opt.value}
                  disabled={opt.disabled}
                  onPress={() => {
                    void hapticSelection();
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    minHeight: 48,
                    borderRadius: 16,
                    paddingHorizontal: 16,
                    borderWidth: 1,
                    borderColor: isSelected ? colors.primary : colors.border,
                    backgroundColor: isSelected ? colors.primary : colors.card,
                    opacity: opt.disabled ? 0.45 : 1,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: isSelected ? FONTS.bold : FONTS.medium,
                      fontSize: 14,
                      color: isSelected
                        ? colors.primaryForeground
                        : colors.text,
                    }}
                  >
                    {opt.label}
                  </Text>
                  {isSelected && (
                    <Check size={16} color={colors.primaryForeground} />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </BottomSheet>
      )}
    </View>
  );
}
