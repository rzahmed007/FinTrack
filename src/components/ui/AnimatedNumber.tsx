import { useEffect, useRef, useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { type FormatINROptions, formatINR } from '@/utils/currency';

export interface AnimatedNumberProps extends FormatINROptions {
  valuePaise: number;
  durationMs?: number;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
}

/**
 * Smoothly animates INR currency numbers using Indian grouping while respecting reduced-motion preferences.
 */
export function AnimatedNumber({
  valuePaise,
  durationMs = 380,
  style,
  numberOfLines = 1,
  adjustsFontSizeToFit = false,
  ...formatOptions
}: AnimatedNumberProps) {
  const reducedMotion = useReducedMotion();
  const [displayPaise, setDisplayPaise] = useState(valuePaise);
  const currentRef = useRef(valuePaise);
  const skipAnimation = Boolean(
    reducedMotion || formatOptions.hideValue || durationMs <= 0,
  );

  useEffect(() => {
    if (skipAnimation) {
      currentRef.current = valuePaise;
      return;
    }

    const from = currentRef.current;
    const to = valuePaise;
    if (from === to) return;

    let frameId: number | null = null;
    const startTime = Date.now();

    const tick = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + (to - from) * eased);
      currentRef.current = next;
      setDisplayPaise(next);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => {
      if (frameId !== null) cancelAnimationFrame(frameId);
    };
  }, [valuePaise, durationMs, skipAnimation]);

  const shownPaise = skipAnimation ? valuePaise : displayPaise;

  return (
    <Text
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={adjustsFontSizeToFit}
      style={[style, { fontVariant: ['tabular-nums'] }]}
    >
      {formatINR(shownPaise, formatOptions)}
    </Text>
  );
}
