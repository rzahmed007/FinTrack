import '../global.css';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/manrope';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QuickTransactionSheet } from '@/components/forms/QuickTransactionSheet';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ToastHost } from '@/components/ui/ToastHost';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { FinanceProvider } from '@/contexts/FinanceContext';
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext';
import { ToastProvider, useToast } from '@/contexts/ToastContext';

SplashScreen.preventAutoHideAsync().catch(() => {});

function AppNavigator() {
  const {
    isAuthenticated,
    isLoading,
    isPasswordRecovery,
    dismissPasswordRecovery,
    completePasswordRecovery,
    userSettings,
  } = useAuth();
  const { theme, setTheme, colors } = useTheme();
  const { showToast } = useToast();
  const segments = useSegments();
  const router = useRouter();
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (
      userSettings?.themeMode === 'light' ||
      userSettings?.themeMode === 'dark'
    ) {
      setTheme(userSettings.themeMode);
    }
  }, [userSettings?.themeMode, setTheme]);

  useEffect(() => {
    if (isLoading) return;
    const inLogin = segments[0] === 'login';
    if (!isAuthenticated && !inLogin) {
      router.replace('/login');
    } else if (isAuthenticated && inLogin) {
      router.replace('/(tabs)');
    }
  }, [isAuthenticated, isLoading, segments, router]);

  const handleCompleteRecovery = async () => {
    if (newPassword.length < 8) {
      showToast({
        variant: 'error',
        title: 'Password must be at least 8 characters',
      });
      return;
    }
    setSavingPassword(true);
    try {
      await completePasswordRecovery(newPassword);
      setNewPassword('');
      showToast({
        variant: 'success',
        title: 'Password updated',
        description: 'Your account password has been updated.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Update failed',
        description:
          err instanceof Error ? err.message : 'Unable to update password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="login" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="income" />
        <Stack.Screen name="expenses" />
        <Stack.Screen name="emi" />
        <Stack.Screen name="savings" />
        <Stack.Screen name="reports" />
        <Stack.Screen name="report-detail" />
        <Stack.Screen name="categories" />
        <Stack.Screen name="settings" />
      </Stack>

      {isLoading && (
        <View
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.background,
          }}
        >
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      )}

      <QuickTransactionSheet />
      <BottomSheet
        open={isPasswordRecovery}
        onClose={dismissPasswordRecovery}
        title="Set New Password"
        description="Enter a strong new password (8+ characters) for your FinTrack account."
      >
        <View style={{ gap: 14 }}>
          <Input
            label="New Password"
            secureTextEntry
            placeholder="Minimum 8 characters"
            value={newPassword}
            onChangeText={setNewPassword}
          />
          <Button
            isLoading={savingPassword}
            onPress={() => void handleCompleteRecovery()}
            fullWidth
          >
            Update Password
          </Button>
          <Button
            variant="outline"
            onPress={dismissPasswordRecovery}
            fullWidth
          >
            Cancel
          </Button>
        </View>
      </BottomSheet>
      <ToastHost />
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <FinanceProvider>
                <AppNavigator />
              </FinanceProvider>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
