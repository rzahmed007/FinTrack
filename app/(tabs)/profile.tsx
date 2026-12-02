import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  ChevronRight,
  LogOut,
  // PiggyBank,
  Settings,
  Tags,
  // Wallet,
} from 'lucide-react-native';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticLight } from '@/lib/haptics';
import { isSupabaseConfigured } from '@/lib/supabase';
import { FONTS } from '@/lib/theme';

const MODULE_LINKS = [
  {
    title: 'Income',
    subtitle: 'Salary, parent support & additional income',
    route: '/income',
    icon: ArrowDownLeft,
  },
  {
    title: 'Expenses',
    subtitle: 'Fixed commitments & daily personal spending',
    route: '/expenses',
    icon: ArrowUpRight,
  },
  // {
  //   title: 'Monthly Budget',
  //   subtitle: 'Planned budget, allocations & daily allowance',
  //   route: '/(tabs)/budget',
  //   icon: Wallet,
  // },
  {
    title: 'EMI Management',
    subtitle: 'Installments & duplicate-safe tracking',
    route: '/emi',
    icon: CalendarClock,
  },
  // {
  //   title: 'Savings',
  //   subtitle: 'Goal reserves separated from expenses',
  //   route: '/savings',
  //   icon: PiggyBank,
  // },
  {
    title: 'Reports',
    subtitle: 'Daily, weekly, monthly, yearly & CSV export',
    route: '/(tabs)/reports',
    icon: BarChart3,
  },
  {
    title: 'Categories',
    subtitle: 'Manage income & expense classifications',
    route: '/categories',
    icon: Tags,
  },
  {
    title: 'Settings & Backup',
    subtitle: 'Opening balance, JSON migration & reset',
    route: '/settings',
    icon: Settings,
  },
] as const;

export default function ProfileScreen() {
  const { user, signOut } = useAuth();
  const { colors } = useTheme();
  const router = useRouter();

  const initials = (user?.name ?? 'FT')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader
        title="Profile & Modules"
        showMonthSelector={false}
        showHideToggle
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 96,
          gap: 20,
        }}
      >
        {/* User Identity Card */}
        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            padding: 18,
            gap: 16,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View
              style={{
                height: 54,
                width: 54,
                borderRadius: 9999,
                backgroundColor: colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.extrabold,
                  fontSize: 18,
                  color: colors.primaryForeground,
                }}
              >
                {initials}
              </Text>
            </View>

            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <Text
                  style={{
                    fontFamily: FONTS.extrabold,
                    fontSize: 18,
                    color: colors.text,
                  }}
                >
                  {user?.name ?? 'FinTrack User'}
                </Text>
                <Badge variant="outline">
                  {isSupabaseConfigured() ? 'Supabase Cloud' : 'Local Device'}
                </Badge>
              </View>
              {user?.email ? (
                <Text
                  style={{
                    fontFamily: FONTS.regular,
                    fontSize: 12,
                    color: colors.textSecondary,
                  }}
                >
                  {user.email}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <ThemeToggle showLabel />
            <Button
              variant="outline"
              size="sm"
              onPress={() => void signOut()}
              leftIcon={<LogOut size={15} color={colors.text} />}
            >
              Sign Out
            </Button>
          </View>
        </View>

        {/* All Modules Directory */}
        <View style={{ gap: 10 }}>
          <Text
            style={{
              fontFamily: FONTS.bold,
              fontSize: 11,
              letterSpacing: 1.1,
              textTransform: 'uppercase',
              color: colors.textSecondary,
              paddingHorizontal: 4,
            }}
          >
            All FinTrack Modules
          </Text>

          <View style={{ gap: 10 }}>
            {MODULE_LINKS.map((mod) => {
              const Icon = mod.icon;
              return (
                <TouchableOpacity
                  key={mod.route}
                  activeOpacity={0.75}
                  onPress={() => {
                    void hapticLight();
                    router.push(mod.route);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    borderRadius: 20,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.card,
                    padding: 14,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      flex: 1,
                    }}
                  >
                    <View
                      style={{
                        height: 40,
                        width: 40,
                        borderRadius: 9999,
                        borderWidth: 1,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Icon size={18} color={colors.text} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontFamily: FONTS.bold,
                          fontSize: 14,
                          color: colors.text,
                        }}
                      >
                        {mod.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: FONTS.regular,
                          fontSize: 12,
                          color: colors.textSecondary,
                        }}
                      >
                        {mod.subtitle}
                      </Text>
                    </View>
                  </View>
                  <ChevronRight size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
