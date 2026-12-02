import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { zodResolver } from '@hookform/resolvers/zod';
import { Redirect } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { z } from 'zod';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from 'lucide-react-native';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { hapticSelection } from '@/lib/haptics';
import { getSupabaseConfigIssue, isSupabaseConfigured } from '@/lib/supabase';
import { FONTS } from '@/lib/theme';

const loginSchema = z.object({
  phone: z
    .string()
    .transform((v) => v.replace(/[\s\-()]/g, ''))
    .refine((v) => /^(\+91)?[6-9]\d{9}$/.test(v), {
      message: 'Enter a valid 10-digit Indian mobile number (+91)',
    }),
  password: z.string().min(4, 'Password must be at least 4 characters'),
  rememberMe: z.boolean(),
});

type LoginValues = z.infer<typeof loginSchema>;

export default function LoginScreen() {
  const { isAuthenticated, authError, clearAuthError, signIn, requestPasswordReset } =
    useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const [showPassword, setShowPassword] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isSendingReset, setIsSendingReset] = useState(false);
  const configIssue = getSupabaseConfigIssue();

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      phone: '',
      password: '',
      rememberMe: true,
    },
  });

  const rememberMe = watch('rememberMe');

  if (isAuthenticated) {
    return <Redirect href="/(tabs)" />;
  }

  const onSubmit = async (values: LoginValues) => {
    clearAuthError();
    try {
      await signIn(values);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Sign in failed',
        description:
          err instanceof Error ? err.message : 'Check your credentials.',
      });
    }
  };

  const handleSendReset = async () => {
    const email = resetEmail.trim();
    if (!email || !email.includes('@')) {
      showToast({
        variant: 'error',
        title: 'Enter a valid account email',
      });
      return;
    }
    setIsSendingReset(true);
    try {
      await requestPasswordReset(email);
      setForgotOpen(false);
      showToast({
        variant: 'success',
        title: 'Reset email sent',
        description: 'Open the email link on this device to set a new password.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Reset failed',
        description:
          err instanceof Error ? err.message : 'Could not send reset email.',
      });
    } finally {
      setIsSendingReset(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: Math.max(insets.top, 16) + 8,
          paddingBottom: Math.max(insets.bottom, 20) + 16,
          paddingHorizontal: 22,
          justifyContent: 'space-between',
          gap: 24,
        }}
      >
        {/* Top Brand + Theme Toggle */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View
              style={{
                height: 42,
                width: 42,
                borderRadius: 14,
                backgroundColor: colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.extrabold,
                  fontSize: 15,
                  color: colors.primaryForeground,
                }}
              >
                FT
              </Text>
            </View>
            <View>
              <Text
                style={{
                  fontFamily: FONTS.extrabold,
                  fontSize: 17,
                  color: colors.text,
                }}
              >
                FinTrack
              </Text>
              <Text
                style={{
                  fontFamily: FONTS.regular,
                  fontSize: 11,
                  color: colors.textSecondary,
                }}
              >
                Track. Manage. Save.
              </Text>
            </View>
          </View>

          <ThemeToggle showLabel />
        </View>

        {/* Form Content */}
        <View style={{ gap: 20 }}>
          <View style={{ gap: 8 }}>
            <View
              style={{
                alignSelf: 'flex-start',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                paddingHorizontal: 12,
                paddingVertical: 5,
              }}
            >
              <ShieldCheck size={14} color={colors.text} />
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 11,
                  color: colors.text,
                }}
              >
                Single-User Private Workspace
              </Text>
            </View>

            <Text
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 30,
                lineHeight: 36,
                color: colors.text,
                marginTop: 4,
              }}
            >
              Sign in to FinTrack
            </Text>
            <Text
              style={{
                fontFamily: FONTS.regular,
                fontSize: 14,
                lineHeight: 20,
                color: colors.textSecondary,
              }}
            >
              Clarity over every rupee you earn, commit, and spend.
            </Text>
          </View>

          <View
            style={{
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              padding: 14,
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.regular,
                fontSize: 12,
                lineHeight: 18,
                color: colors.textSecondary,
              }}
            >
              <Text style={{ fontFamily: FONTS.bold, color: colors.text }}>
                {isSupabaseConfigured()
                  ? 'Supabase Cloud Connected: '
                  : 'Local Device Mode: '}
              </Text>
              {isSupabaseConfigured()
                ? 'Your JWT session is persisted in Expo SecureStore and synced with Supabase Cloud.'
                : configIssue
                  ? `${configIssue} Using offline AsyncStorage mode until .env is configured.`
                  : 'Your ledger is stored offline in AsyncStorage with session tokens secured in Expo SecureStore.'}
            </Text>
          </View>

          {authError && (
            <View
              style={{
                borderRadius: 16,
                borderWidth: 1,
                borderColor: colors.text,
                backgroundColor: colors.card,
                padding: 12,
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 12,
                  color: colors.text,
                }}
              >
                {authError}
              </Text>
            </View>
          )}

          <View style={{ gap: 14 }}>
            <Controller
              control={control}
              name="phone"
              render={({ field }) => (
                <Input
                  label="Mobile Number"
                  keyboardType="phone-pad"
                  autoCapitalize="none"
                  autoComplete="tel"
                  placeholder="+91 98765 43210"
                  value={field.value}
                  onChangeText={field.onChange}
                  leftAdornment={<Phone size={16} color={colors.textSecondary} />}
                  error={errors.phone?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="password"
              render={({ field }) => (
                <Input
                  label="Password"
                  secureTextEntry={!showPassword}
                  autoComplete="password"
                  placeholder="Minimum 4 characters"
                  value={field.value}
                  onChangeText={field.onChange}
                  leftAdornment={<Lock size={16} color={colors.textSecondary} />}
                  rightAdornment={
                    <Pressable
                      onPress={() => setShowPassword((s) => !s)}
                      hitSlop={8}
                      accessibilityLabel={
                        showPassword ? 'Hide password' : 'Show password'
                      }
                    >
                      {showPassword ? (
                        <EyeOff size={18} color={colors.textSecondary} />
                      ) : (
                        <Eye size={18} color={colors.textSecondary} />
                      )}
                    </Pressable>
                  }
                  error={errors.password?.message}
                />
              )}
            />

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 4,
              }}
            >
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  setValue('rememberMe', !rememberMe);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
              >
                <View
                  style={{
                    height: 22,
                    width: 22,
                    borderRadius: 6,
                    borderWidth: 1.5,
                    borderColor: rememberMe ? colors.primary : colors.border,
                    backgroundColor: rememberMe ? colors.primary : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {rememberMe && (
                    <Check size={14} color={colors.primaryForeground} />
                  )}
                </View>
                <Text
                  style={{
                    fontFamily: FONTS.medium,
                    fontSize: 14,
                    color: colors.text,
                  }}
                >
                  Remember me
                </Text>
              </Pressable>

              <Pressable onPress={() => setForgotOpen(true)} hitSlop={8}>
                <Text
                  style={{
                    fontFamily: FONTS.semibold,
                    fontSize: 13,
                    color: colors.text,
                    textDecorationLine: 'underline',
                  }}
                >
                  Forgot password?
                </Text>
              </Pressable>
            </View>

            <Button
              size="lg"
              isLoading={isSubmitting}
              onPress={() => void handleSubmit(onSubmit)()}
              rightIcon={<ArrowRight size={16} color={colors.primaryForeground} />}
              fullWidth
            >
              Sign In to FinTrack
            </Button>
          </View>
        </View>

        <Text
          style={{
            fontFamily: FONTS.regular,
            fontSize: 12,
            color: colors.textSecondary,
            textAlign: 'center',
          }}
        >
          Private single-user mobile application • Public registration disabled
        </Text>
      </ScrollView>

      <BottomSheet
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Password Recovery"
        description={
          isSupabaseConfigured()
            ? 'Send a deep-link reset email to update your password.'
            : 'Authentication details for FinTrack Mobile.'
        }
      >
        <View style={{ gap: 16 }}>
          {isSupabaseConfigured() ? (
            <>
              <Input
                label="Account Email"
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="you@example.com"
                value={resetEmail}
                onChangeText={setResetEmail}
                leftAdornment={<Mail size={16} color={colors.textSecondary} />}
              />
              <Button
                isLoading={isSendingReset}
                onPress={() => void handleSendReset()}
                fullWidth
              >
                Send Reset Link
              </Button>
              <Button
                variant="outline"
                onPress={() => setForgotOpen(false)}
                fullWidth
              >
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Text
                style={{
                  fontFamily: FONTS.regular,
                  fontSize: 14,
                  lineHeight: 21,
                  color: colors.textSecondary,
                }}
              >
                FinTrack is running in Local Mode without a remote server. Any
                valid email and password (4+ characters) opens your device
                ledger.
              </Text>
              <Button onPress={() => setForgotOpen(false)} fullWidth>
                Got it
              </Button>
            </>
          )}
        </View>
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}
