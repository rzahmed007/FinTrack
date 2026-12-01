import { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  FadeInDown,
  LinearTransition,
} from 'react-native-reanimated';
import {
  Check,
  Plus,
  Trash2,
} from 'lucide-react-native';
import { EMICard } from '@/components/finance/EMICard';
import { MonthSelector } from '@/components/finance/MonthSelector';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/contexts/AuthContext';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { DEFAULT_USER_ID } from '@/data/defaults';
import { hapticLight, hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import { generateId } from '@/lib/utils';
import type { EMIItem, MonthYear } from '@/types/finance';
import {
  formatINR,
  formatRupeeInputValue,
  rupeesToPaise,
} from '@/utils/currency';
import { getTodayIST, toMonthKey } from '@/utils/date';

const EMI_PRESET_CATEGORIES = [
  { key: 'AC', label: 'AC', icon: 'Wind' },
  { key: 'Laptop', label: 'Laptop', icon: 'Laptop' },
  { key: 'Phone', label: 'Phone', icon: 'Smartphone' },
  { key: 'Bike', label: 'Bike', icon: 'Car' },
  { key: 'Appliance', label: 'Appliance', icon: 'Zap' },
  { key: 'Other', label: 'Other', icon: 'Tag' },
] as const;

const PRESET_ICON_LOOKUP: Record<string, string> = {
  AC: 'Wind',
  Laptop: 'Laptop',
  Phone: 'Smartphone',
  Bike: 'Car',
  Appliance: 'Zap',
  Other: 'Tag',
};

function resolveEmiCategoryLabel(emi: EMIItem): string {
  if (emi.emiCategory?.trim()) return emi.emiCategory.trim();
  const lower = emi.name.toLowerCase();
  if (lower.includes('ac') || lower.includes('air')) return 'AC';
  if (lower.includes('laptop') || lower.includes('mac')) return 'Laptop';
  if (lower.includes('phone') || lower.includes('mobile')) return 'Phone';
  if (lower.includes('bike') || lower.includes('car')) return 'Bike';
  return 'Other';
}

export default function EMIScreen() {
  const { user } = useAuth();
  const {
    emis,
    categories,
    selectedMonthYear,
    hideBalances,
    isRefreshing,
    refreshAll,
    payEMIInstallment,
    upsertEMI,
    deleteEMI,
  } = useFinance();
  const { colors, isDark } = useTheme();
  const { showToast } = useToast();

  const [selectedFilter, setSelectedFilter] = useState<string>('All');
  const [configTarget, setConfigTarget] = useState<EMIItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EMIItem | null>(null);

  // Minimal Add / Edit EMI form state
  const [emiCategoryInput, setEmiCategoryInput] = useState('AC');
  const [nameInput, setNameInput] = useState('AC');
  const [monthlyInput, setMonthlyInput] = useState('');
  const [createMonthYear, setCreateMonthYear] =
    useState<MonthYear>(selectedMonthYear);
  const [isSaving, setIsSaving] = useState(false);

  const defaultLedgerCategoryId = useMemo(
    () =>
      categories.find((c) => c.id === 'ac_emi')?.id ??
      categories.find((c) => c.type === 'expense' && c.expenseGroup === 'fixed')
        ?.id ??
      categories.find((c) => c.type === 'expense')?.id ??
      'other_expenses',
    [categories],
  );

  const categoryTotals = useMemo(() => {
    const map = new Map<string, { paidPaise: number; count: number }>();
    for (const emi of emis) {
      const cat = resolveEmiCategoryLabel(emi);
      const paid = emi.payments.reduce((s, p) => s + p.amountPaise, 0);
      const prev = map.get(cat) ?? { paidPaise: 0, count: 0 };
      map.set(cat, {
        paidPaise: prev.paidPaise + paid,
        count: prev.count + 1,
      });
    }
    return map;
  }, [emis]);

  const filterChips = useMemo(() => {
    const keys = Array.from(categoryTotals.keys());
    return ['All', ...keys];
  }, [categoryTotals]);

  const filteredEmis = useMemo(() => {
    if (selectedFilter === 'All') return emis;
    return emis.filter((e) => resolveEmiCategoryLabel(e) === selectedFilter);
  }, [emis, selectedFilter]);

  const activeFilterStats = useMemo(() => {
    const list = filteredEmis;
    const totalPaid = list.reduce(
      (sum, e) => sum + e.payments.reduce((s, p) => s + p.amountPaise, 0),
      0,
    );
    const monthlyTotal = list
      .filter((e) => e.status === 'active')
      .reduce((sum, e) => sum + e.monthlyInstallmentPaise, 0);
    const totalPaymentsCount = list.reduce((s, e) => s + e.payments.length, 0);
    return { totalPaid, monthlyTotal, totalPaymentsCount };
  }, [filteredEmis]);

  const openConfigure = (emi: EMIItem) => {
    setConfigTarget(emi);
    setEmiCategoryInput(resolveEmiCategoryLabel(emi));
    setNameInput(emi.name);
    setMonthlyInput(formatRupeeInputValue(emi.monthlyInstallmentPaise));
  };

  const openCreate = () => {
    void hapticLight();
    setConfigTarget(null);
    const initialCat = selectedFilter !== 'All' ? selectedFilter : 'AC';
    setEmiCategoryInput(initialCat);
    setNameInput(initialCat === 'Other' ? '' : initialCat);
    setMonthlyInput('');
    setCreateMonthYear(selectedMonthYear);
    setCreateOpen(true);
  };

  const closeForm = () => {
    setConfigTarget(null);
    setCreateOpen(false);
  };

  const handleSaveEMI = async () => {
    const cleanName = nameInput.trim() || emiCategoryInput;
    const amountPaise = rupeesToPaise(monthlyInput);
    if (!cleanName || amountPaise <= 0) {
      showToast({
        variant: 'error',
        title: 'Enter EMI name and valid amount',
      });
      return;
    }

    setIsSaving(true);
    try {
      if (configTarget) {
        await upsertEMI({
          ...configTarget,
          name: cleanName,
          emiCategory: emiCategoryInput,
          monthlyInstallmentPaise: amountPaise,
        });
        closeForm();
        return;
      }

      const installmentKey = toMonthKey(
        createMonthYear.year,
        createMonthYear.month,
      );
      const todayIST = getTodayIST();

      const existing = emis.find(
        (e) =>
          e.status === 'active' &&
          e.name.trim().toLowerCase() === cleanName.toLowerCase() &&
          resolveEmiCategoryLabel(e) === emiCategoryInput,
      );

      if (existing) {
        await payEMIInstallment({
          emi: existing,
          installmentKey,
          paidDate: todayIST,
          amountPaise,
        });
        closeForm();
        setSelectedFilter(resolveEmiCategoryLabel(existing));
        return;
      }

      const nowIso = new Date().toISOString();
      const newEmi: EMIItem = {
        id: generateId('emi'),
        userId: user?.id ?? DEFAULT_USER_ID,
        name: cleanName,
        emiCategory: emiCategoryInput,
        categoryId: defaultLedgerCategoryId,
        monthlyInstallmentPaise: amountPaise,
        totalInstallments: null,
        totalLoanPaise: null,
        startDate: todayIST,
        dueDay: 5,
        status: 'active',
        payments: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const savedEmi = await upsertEMI(newEmi);
      await payEMIInstallment({
        emi: savedEmi,
        installmentKey,
        paidDate: todayIST,
        amountPaise,
      });
      closeForm();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Already paid',
        description:
          err instanceof Error
            ? err.message
            : 'Installment already recorded for this month.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const modalOpen = Boolean(configTarget) || createOpen;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader
        title="EMIs"
        subtitle="EMI Payments"
        showBack
        showMonthSelector={false}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void refreshAll(true)}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={{
          paddingTop: 18,
          paddingBottom: 48,
          gap: 18,
        }}
      >
        {/* Hero Card */}
        <Animated.View
          entering={FadeInDown.duration(220)}
          style={{
            marginHorizontal: 20,
            borderRadius: 28,
            backgroundColor: isDark ? colors.card : '#000000',
            borderWidth: isDark ? 1 : 0,
            borderColor: colors.border,
            padding: 24,
            gap: 16,
            shadowColor: '#000',
            shadowOpacity: isDark ? 0.35 : 0.14,
            shadowRadius: 18,
            shadowOffset: { width: 0, height: 8 },
            elevation: 5,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                textTransform: 'uppercase',
                letterSpacing: 1,
                color: 'rgba(255,255,255,0.65)',
              }}
            >
              {selectedFilter === 'All'
                ? 'Total EMI Paid'
                : `${selectedFilter} EMI Paid`}
            </Text>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={openCreate}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                borderRadius: 9999,
                backgroundColor: '#FFFFFF',
                paddingHorizontal: 15,
                paddingVertical: 9,
              }}
            >
              <Plus size={14} color="#000000" strokeWidth={2.5} />
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 12,
                  color: '#000000',
                }}
              >
                Add EMI
              </Text>
            </TouchableOpacity>
          </View>

          <Text
            style={{
              fontFamily: FONTS.extrabold,
              fontSize: 38,
              lineHeight: 44,
              letterSpacing: -0.8,
              color: '#FFFFFF',
              fontVariant: ['tabular-nums'],
            }}
          >
            {formatINR(activeFilterStats.totalPaid, {
              hideValue: hideBalances,
            })}
          </Text>

          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: 'rgba(255,255,255,0.14)',
              paddingTop: 14,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.medium,
                fontSize: 12,
                color: 'rgba(255,255,255,0.75)',
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatINR(activeFilterStats.monthlyTotal, {
                hideValue: hideBalances,
              })}
              /mo active
            </Text>
            <View
              style={{
                borderRadius: 9999,
                backgroundColor: 'rgba(255,255,255,0.12)',
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 11,
                  color: '#FFFFFF',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {activeFilterStats.totalPaymentsCount}{' '}
                {activeFilterStats.totalPaymentsCount === 1
                  ? 'payment'
                  : 'payments'}
              </Text>
            </View>
          </View>
        </Animated.View>

        {/* Category Filter Pills */}
        {emis.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingVertical: 2,
              gap: 10,
            }}
          >
            {filterChips.map((chip) => {
              const active = selectedFilter === chip;
              const stats = categoryTotals.get(chip);
              const iconName =
                chip !== 'All' ? PRESET_ICON_LOOKUP[chip] : undefined;
              return (
                <TouchableOpacity
                  key={chip}
                  activeOpacity={0.78}
                  onPress={() => {
                    void hapticSelection();
                    setSelectedFilter(chip);
                  }}
                  style={{
                    minHeight: 40,
                    paddingHorizontal: 16,
                    borderRadius: 9999,
                    borderWidth: 1,
                    borderColor: active ? colors.primary : colors.border,
                    backgroundColor: active ? colors.primary : colors.card,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 7,
                  }}
                >
                  {iconName && (
                    <CategoryIcon
                      icon={iconName}
                      size={13}
                      color={active ? colors.primaryForeground : colors.text}
                    />
                  )}
                  <Text
                    style={{
                      fontFamily: active ? FONTS.bold : FONTS.semibold,
                      fontSize: 12,
                      color: active ? colors.primaryForeground : colors.text,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {chip}
                    {chip !== 'All' && stats
                      ? ` • ${formatINR(stats.paidPaise, {
                          compact: true,
                          hideValue: hideBalances,
                        })}`
                      : ''}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* EMI List */}
        <Animated.View
          layout={LinearTransition.springify().damping(18)}
          style={{ paddingHorizontal: 20, gap: 14 }}
        >
          {filteredEmis.length === 0 ? (
            <EmptyState
              title="No EMIs yet"
              description="Add an EMI (like AC, Laptop, or Phone) to record your payment and track total paid per item."
              action={<Button onPress={openCreate}>Add EMI</Button>}
            />
          ) : (
            filteredEmis.map((emi, idx) => (
              <EMICard
                key={emi.id}
                emi={emi}
                index={idx}
                hideBalances={hideBalances}
                onConfigure={openConfigure}
                onDelete={(item) => setDeleteTarget(item)}
              />
            ))
          )}
        </Animated.View>
      </ScrollView>

      {/* Minimal Add / Edit EMI BottomSheet */}
      <BottomSheet
        open={modalOpen}
        onClose={closeForm}
        title={configTarget ? `Edit ${configTarget.name}` : 'Add EMI'}
        description={
          configTarget
            ? 'Update EMI name, category, or monthly amount.'
            : 'Saved immediately as paid and added to Total EMI Paid.'
        }
      >
        <View style={{ gap: 18, paddingBottom: 6 }}>
          <View style={{ gap: 10 }}>
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                letterSpacing: 0.8,
                textTransform: 'uppercase',
                color: colors.textSecondary,
              }}
            >
              Category
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {EMI_PRESET_CATEGORIES.map((preset) => {
                const selected = emiCategoryInput === preset.key;
                return (
                  <TouchableOpacity
                    key={preset.key}
                    activeOpacity={0.75}
                    onPress={() => {
                      void hapticSelection();
                      setEmiCategoryInput(preset.key);
                      if (!configTarget) {
                        const isPresetName =
                          !nameInput.trim() ||
                          EMI_PRESET_CATEGORIES.some(
                            (p) => p.label === nameInput.trim(),
                          );
                        if (isPresetName) {
                          setNameInput(
                            preset.key === 'Other' ? '' : preset.label,
                          );
                        }
                      }
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      minHeight: 40,
                      paddingHorizontal: 14,
                      borderRadius: 9999,
                      borderWidth: 1,
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? colors.primary : colors.card,
                    }}
                  >
                    <CategoryIcon
                      icon={preset.icon}
                      size={14}
                      color={selected ? colors.primaryForeground : colors.text}
                    />
                    <Text
                      style={{
                        fontFamily: selected ? FONTS.bold : FONTS.medium,
                        fontSize: 12,
                        color: selected
                          ? colors.primaryForeground
                          : colors.text,
                      }}
                    >
                      {preset.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <Input
            label="EMI Name"
            placeholder="e.g. AC, MacBook Pro, iPhone"
            value={nameInput}
            onChangeText={setNameInput}
          />

          <CurrencyInput
            label="Amount"
            size="hero"
            autoFocus={!configTarget}
            value={monthlyInput}
            onChange={setMonthlyInput}
          />

          {!configTarget && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderRadius: 18,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                paddingHorizontal: 16,
                paddingVertical: 12,
              }}
            >
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 13,
                  color: colors.text,
                }}
              >
                Month
              </Text>
              <MonthSelector
                value={createMonthYear}
                onChange={setCreateMonthYear}
                compact={false}
              />
            </View>
          )}

          <View style={{ gap: 10, paddingTop: 4 }}>
            <Button
              size="lg"
              onPress={() => void handleSaveEMI()}
              isLoading={isSaving}
              leftIcon={<Check size={16} color={colors.primaryForeground} />}
              fullWidth
            >
              {configTarget ? 'Save Changes' : 'Save EMI'}
            </Button>
            {configTarget && (
              <Button
                variant="danger"
                onPress={() => {
                  const target = configTarget;
                  closeForm();
                  setDeleteTarget(target);
                }}
                leftIcon={<Trash2 size={15} color={colors.text} />}
                fullWidth
              >
                Delete EMI
              </Button>
            )}
          </View>
        </View>
      </BottomSheet>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteEMI(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        title={`Delete "${deleteTarget?.name ?? ''}"?`}
        description="This removes the EMI schedule. Previously recorded expense transactions remain in your ledger."
        confirmLabel="Delete EMI"
      />
    </View>
  );
}
