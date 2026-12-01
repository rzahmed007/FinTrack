import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { Calendar, X } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticLight } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import { formatDateDisplay, getTodayIST } from '@/utils/date';

export interface DatePickerProps {
  label?: string;
  value: string;
  onChange: (dateStr: string) => void;
  error?: string;
  showQuickToday?: boolean;
  allowClear?: boolean;
  placeholder?: string;
  /** Renders iOS spinner inline instead of a nested Modal (use inside BottomSheet) */
  inlineMode?: boolean;
}

function parseDateValue(dateStr: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  const today = getTodayIST();
  const [y, m, d] = today.split('-').map((n) => parseInt(n, 10));
  return new Date(y, m - 1, d, 12, 0, 0);
}

function formatDateToYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function DatePicker({
  label,
  value,
  onChange,
  error,
  showQuickToday = false,
  allowClear = false,
  placeholder = 'Select date',
  inlineMode = false,
}: DatePickerProps) {
  const { colors, isDark } = useTheme();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [iosDraft, setIosDraft] = useState<Date>(() => parseDateValue(value));
  const today = getTodayIST();

  const openPicker = () => {
    void hapticLight();
    setIosDraft(parseDateValue(value));
    setPickerOpen(true);
  };

  const handleAndroidChange = (
    event: DateTimePickerEvent,
    selected?: Date,
  ) => {
    setPickerOpen(false);
    if (event.type === 'set' && selected) {
      onChange(formatDateToYYYYMMDD(selected));
    }
  };

  return (
    <View style={{ width: '100%', gap: 6 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        {label ? (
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
        ) : (
          <View />
        )}
        {showQuickToday && value !== today && (
          <Pressable
            onPress={() => {
              void hapticLight();
              onChange(today);
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 12,
                color: colors.text,
                textDecorationLine: 'underline',
              }}
            >
              Set Today
            </Text>
          </Pressable>
        )}
      </View>

      <Pressable
        onPress={openPicker}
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <Calendar size={16} color={colors.textSecondary} />
          <Text
            numberOfLines={1}
            style={{
              fontFamily: FONTS.medium,
              fontSize: 14,
              color: value ? colors.text : colors.textSecondary,
              fontVariant: ['tabular-nums'],
            }}
          >
            {value ? `${formatDateDisplay(value, 'medium')} (${value})` : placeholder}
          </Text>
        </View>
        {allowClear && Boolean(value) && (
          <Pressable
            hitSlop={8}
            onPress={(e) => {
              e.stopPropagation();
              void hapticLight();
              onChange('');
            }}
          >
            <X size={16} color={colors.textSecondary} />
          </Pressable>
        )}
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

      {pickerOpen && Platform.OS === 'android' && (
        <DateTimePicker
          value={parseDateValue(value)}
          mode="date"
          display="default"
          onChange={handleAndroidChange}
        />
      )}

      {pickerOpen && Platform.OS === 'ios' && inlineMode && (
        <View
          style={{
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            padding: 12,
            gap: 8,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 4,
            }}
          >
            <TouchableOpacity onPress={() => setPickerOpen(false)}>
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 13,
                  color: colors.textSecondary,
                }}
              >
                Cancel
              </Text>
            </TouchableOpacity>
            <Text
              style={{
                fontFamily: FONTS.bold,
                fontSize: 13,
                color: colors.text,
              }}
            >
              {label ?? 'Choose Date'}
            </Text>
            <TouchableOpacity
              onPress={() => {
                onChange(formatDateToYYYYMMDD(iosDraft));
                setPickerOpen(false);
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 13,
                  color: colors.text,
                }}
              >
                Done
              </Text>
            </TouchableOpacity>
          </View>
          <DateTimePicker
            value={iosDraft}
            mode="date"
            display="spinner"
            themeVariant={isDark ? 'dark' : 'light'}
            onChange={(_, selected) => {
              if (selected) setIosDraft(selected);
            }}
          />
        </View>
      )}

      {pickerOpen && Platform.OS === 'ios' && !inlineMode && (
        <Modal
          transparent
          animationType="fade"
          visible={pickerOpen}
          onRequestClose={() => setPickerOpen(false)}
        >
          <Pressable
            onPress={() => setPickerOpen(false)}
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.55)',
              justifyContent: 'flex-end',
            }}
          >
            <Pressable
              onPress={(e) => e.stopPropagation()}
              style={{
                backgroundColor: colors.card,
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                borderTopWidth: 1,
                borderColor: colors.border,
                padding: 20,
                paddingBottom: 34,
                gap: 12,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Pressable onPress={() => setPickerOpen(false)}>
                  <Text
                    style={{
                      fontFamily: FONTS.semibold,
                      fontSize: 15,
                      color: colors.textSecondary,
                    }}
                  >
                    Cancel
                  </Text>
                </Pressable>
                <Text
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 16,
                    color: colors.text,
                  }}
                >
                  {label ?? 'Choose Date'}
                </Text>
                <Pressable
                  onPress={() => {
                    onChange(formatDateToYYYYMMDD(iosDraft));
                    setPickerOpen(false);
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONTS.bold,
                      fontSize: 15,
                      color: colors.text,
                    }}
                  >
                    Done
                  </Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={iosDraft}
                mode="date"
                display="spinner"
                themeVariant={isDark ? 'dark' : 'light'}
                onChange={(_, selected) => {
                  if (selected) setIosDraft(selected);
                }}
              />
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </View>
  );
}
