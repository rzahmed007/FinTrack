import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { Appearance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme } from 'nativewind';
import { hapticSelection } from '@/lib/haptics';
import { getThemeColors, type ThemeColors } from '@/lib/theme';
import type { ThemeMode } from '@/types/finance';

interface ThemeContextValue {
  theme: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const THEME_STORAGE_KEY = 'fintrack_theme_v1';

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { setColorScheme } = useColorScheme();
  const [theme, setThemeState] = useState<ThemeMode>(() =>
    Appearance.getColorScheme() === 'dark' ? 'dark' : 'light',
  );

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (!active) return;
        if (saved === 'light' || saved === 'dark') {
          setThemeState(saved);
          setColorScheme(saved);
        } else {
          const system: ThemeMode =
            Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
          setThemeState(system);
          setColorScheme(system);
        }
      })
      .catch(() => {
        // Ignore storage read error
      });
    return () => {
      active = false;
    };
  }, [setColorScheme]);

  const setTheme = useCallback(
    (next: ThemeMode) => {
      setThemeState(next);
      setColorScheme(next);
      AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
    },
    [setColorScheme],
  );

  const toggleTheme = useCallback(() => {
    void hapticSelection();
    setTheme(theme === 'light' ? 'dark' : 'light');
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === 'dark',
        colors: getThemeColors(theme),
        setTheme,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
