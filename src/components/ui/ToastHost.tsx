import { Pressable, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { FONTS } from '@/lib/theme';

export function ToastHost() {
  const { toasts, dismissToast } = useToast();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  if (toasts.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: Math.max(insets.top, 12) + 6,
        left: 16,
        right: 16,
        zIndex: 999,
        gap: 8,
      }}
    >
      {toasts.map((toast) => {
        const isSolid = toast.variant === 'success' || toast.variant === 'error';
        const bg = isSolid ? colors.primary : colors.card;
        const fg = isSolid ? colors.primaryForeground : colors.text;
        const sub = isSolid ? colors.primaryForeground : colors.textSecondary;

        return (
          <Animated.View
            key={toast.id}
            entering={FadeInUp.duration(180)}
            exiting={FadeOutUp.duration(160)}
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 10,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: isSolid ? colors.primary : colors.border,
              backgroundColor: bg,
              paddingHorizontal: 14,
              paddingVertical: 12,
              shadowColor: '#000',
              shadowOpacity: 0.14,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 6 },
              elevation: 6,
            }}
          >
            <View style={{ marginTop: 1 }}>
              {toast.variant === 'success' ? (
                <CheckCircle2 size={16} color={fg} />
              ) : toast.variant === 'error' || toast.variant === 'warning' ? (
                <AlertCircle size={16} color={fg} />
              ) : (
                <Info size={16} color={fg} />
              )}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 13,
                  color: fg,
                }}
              >
                {toast.title}
              </Text>
              {toast.description && (
                <Text
                  style={{
                    fontFamily: FONTS.regular,
                    fontSize: 12,
                    color: sub,
                    opacity: isSolid ? 0.82 : 1,
                  }}
                >
                  {toast.description}
                </Text>
              )}
            </View>
            <Pressable onPress={() => dismissToast(toast.id)} hitSlop={8}>
              <X size={15} color={fg} />
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}
