import { TouchableOpacity, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BarChart3, Home, ListOrdered, Plus, User /*, Wallet */ } from 'lucide-react-native';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticLight, hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';

export default function TabsLayout() {
  const { colors } = useTheme();
  const { openQuickAdd } = useFinance();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: {
          fontFamily: FONTS.semibold,
          fontSize: 11,
          marginTop: 2,
        },
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 62 + bottomInset,
          paddingTop: 6,
          paddingBottom: bottomInset,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Home size={size - 2} color={color} />,
        }}
        listeners={{
          tabPress: () => {
            void hapticSelection();
          },
        }}
      />

      <Tabs.Screen
        name="activity"
        options={{
          title: 'Activity',
          tabBarIcon: ({ color, size }) => (
            <ListOrdered size={size - 2} color={color} />
          ),
        }}
        listeners={{
          tabPress: () => {
            void hapticSelection();
          },
        }}
      />

      <Tabs.Screen
        name="add"
        options={{
          title: '',
          tabBarLabel: () => null,
          tabBarButton: () => (
            <View
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  void hapticLight();
                  openQuickAdd({ type: 'expense' });
                }}
                accessibilityLabel="Quick add transaction"
                style={{
                  height: 54,
                  width: 54,
                  borderRadius: 9999,
                  marginTop: -22,
                  borderWidth: 4,
                  borderColor: colors.background,
                  backgroundColor: colors.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: '#000',
                  shadowOpacity: 0.22,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 8,
                }}
              >
                <Plus size={26} color={colors.primaryForeground} strokeWidth={2.5} />
              </TouchableOpacity>
            </View>
          ),
        }}
      />

      {/* Budget tab hidden/commented out for now */}
      <Tabs.Screen
        name="budget"
        options={{
          href: null,
          // title: 'Budget',
          // tabBarIcon: ({ color, size }) => (
          //   <Wallet size={size - 2} color={color} />
          // ),
        }}
        // listeners={{
        //   tabPress: () => {
        //     void hapticSelection();
        //   },
        // }}
      />

      <Tabs.Screen
        name="reports"
        options={{
          title: 'Reports',
          tabBarIcon: ({ color, size }) => (
            <BarChart3 size={size - 2} color={color} />
          ),
        }}
        listeners={{
          tabPress: () => {
            void hapticSelection();
          },
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => <User size={size - 2} color={color} />,
        }}
        listeners={{
          tabPress: () => {
            void hapticSelection();
          },
        }}
      />
    </Tabs>
  );
}
