import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/contexts/ThemeContext';

export function SkeletonLoader({ lines = 3 }: { lines?: number }) {
  const { colors } = useTheme();
  const opacity = useSharedValue(0.45);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.85, { duration: 650 }),
        withTiming(0.45, { duration: 650 }),
      ),
      -1,
      false,
    );
  }, [opacity]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <View
      style={{
        borderRadius: 24,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
        padding: 20,
        gap: 12,
      }}
    >
      {Array.from({ length: lines }).map((_, idx) => (
        <Animated.View
          key={idx}
          style={[
            {
              height: idx === 0 ? 18 : 13,
              width: idx === 0 ? '48%' : idx === lines - 1 ? '68%' : '100%',
              borderRadius: 9999,
              backgroundColor: colors.surface,
            },
            pulseStyle,
          ]}
        />
      ))}
    </View>
  );
}
