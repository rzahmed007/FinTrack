import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { FileDown } from 'lucide-react-native';
import { MonthSelector } from '@/components/finance/MonthSelector';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useFinance } from '@/contexts/FinanceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { hapticSelection } from '@/lib/haptics';
import { FONTS } from '@/lib/theme';
import { buildReportPDF } from '@/services/reportExportService';
import { formatINR } from '@/utils/currency';
import { formatMonthYear, getMonthDateBounds, toMonthKey } from '@/utils/date';
import {
  calculateEMIReportAnalysis,
  calculatePaymentMethodBreakdown,
  calculateReportSummaryMetrics,
  getReportDateRange,
} from '@/utils/reports';
import {
  calculateExpenseBreakdown,
  calculateIncomeBreakdown,
} from '@/utils/calculations';

type ReportTab = 'expense' | 'income';

export function ReportsView({ showBack = false }: { showBack?: boolean }) {
  const {
    selectedMonthYear,
    setSelectedMonthYear,
    monthTransactions,
    categories,
    emis,
    summary,
    hideBalances,
    isRefreshing,
    refreshAll,
  } = useFinance();
  const { colors } = useTheme();

  const [tab, setTab] = useState<ReportTab>('expense');
  const [showEmiBreakdown, setShowEmiBreakdown] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );
  const emiMap = useMemo(() => new Map(emis.map((e) => [e.id, e])), [emis]);

  const completedTxs = useMemo(
    () =>
      monthTransactions.filter(
        (tx) => tx.status !== 'pending' && !tx.isInternalTransfer,
      ),
    [monthTransactions],
  );

  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, { id: string; name: string; isEmi: boolean; amountPaise: number }>();
    for (const tx of completedTxs) {
      if (tx.type !== 'expense') continue;
      const cat = categoryMap.get(tx.categoryId);
      const isEmi = Boolean(tx.emiId) || cat?.slug === 'emi' || cat?.id === 'emi';
      const key = isEmi ? '__emi__' : tx.categoryId;
      const name = isEmi ? 'EMI' : (cat?.name ?? 'Other');
      const existing = map.get(key) ?? { id: key, name, isEmi, amountPaise: 0 };
      existing.amountPaise += tx.amountPaise;
      map.set(key, existing);
    }
    const items = Array.from(map.values()).sort((a, b) => b.amountPaise - a.amountPaise);
    const total = items.reduce((acc, i) => acc + i.amountPaise, 0);
    return { items, total };
  }, [completedTxs, categoryMap]);

  const emiProductBreakdown = useMemo(() => {
    const map = new Map<string, { id: string; name: string; amountPaise: number }>();
    for (const tx of completedTxs) {
      if (tx.type !== 'expense' || !tx.emiId) continue;
      const emiName = emiMap.get(tx.emiId)?.name ?? 'EMI Plan';
      const existing = map.get(tx.emiId) ?? { id: tx.emiId, name: emiName, amountPaise: 0 };
      existing.amountPaise += tx.amountPaise;
      map.set(tx.emiId, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.amountPaise - a.amountPaise);
  }, [completedTxs, emiMap]);

  const incomeBreakdown = useMemo(() => {
    const map = new Map<string, { id: string; name: string; amountPaise: number }>();
    for (const tx of completedTxs) {
      if (tx.type !== 'income') continue;
      const cat = categoryMap.get(tx.categoryId);
      const name = cat?.name ?? 'Other Income';
      const existing = map.get(tx.categoryId) ?? { id: tx.categoryId, name, amountPaise: 0 };
      existing.amountPaise += tx.amountPaise;
      map.set(tx.categoryId, existing);
    }
    const items = Array.from(map.values()).sort((a, b) => b.amountPaise - a.amountPaise);
    const total = items.reduce((acc, i) => acc + i.amountPaise, 0);
    return { items, total };
  }, [completedTxs, categoryMap]);

  const maskValue = (paise: number) =>
    hideBalances ? '₹•••••' : formatINR(paise);

  const activeItems = tab === 'expense' ? expenseBreakdown.items : incomeBreakdown.items;
  const activeTotal = tab === 'expense' ? summary.totalExpensesPaise : summary.totalIncomePaise;

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const { start, end } = getMonthDateBounds(selectedMonthYear.year, selectedMonthYear.month);
      const label = formatMonthYear(selectedMonthYear.year, selectedMonthYear.month);
      const range = getReportDateRange('custom', start, end, start);
      const reportSummary = calculateReportSummaryMetrics(completedTxs, [], range.elapsedDays);
      const expBreakdown = calculateExpenseBreakdown(completedTxs, categories);
      const incBreakdown = calculateIncomeBreakdown(completedTxs, categories);
      const emiAnalysis = calculateEMIReportAnalysis(
        emis,
        completedTxs,
        selectedMonthYear.year,
        toMonthKey(selectedMonthYear.year, selectedMonthYear.month),
      );
      const paymentMethods = calculatePaymentMethodBreakdown(completedTxs);

      const pdfBytes = buildReportPDF({
        range,
        transactions: completedTxs,
        categories,
        summary: reportSummary,
        expenseBreakdown: expBreakdown,
        incomeBreakdown: incBreakdown,
        emiAnalysis,
        paymentMethods,
      });

      const mk = toMonthKey(selectedMonthYear.year, selectedMonthYear.month);
      const file = new File(Paths.cache, `fintrack-report-${mk}.pdf`);
      file.write(pdfBytes);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/pdf',
          dialogTitle: `FinTrack Report (${label})`,
        });
      }
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MobileHeader title="Reports" showBack={showBack} />

      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 36 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void refreshAll()}
            tintColor={colors.text}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <MonthSelector value={selectedMonthYear} onChange={setSelectedMonthYear} />

        <Button
          variant="secondary"
          leftIcon={<FileDown size={16} color={colors.text} />}
          isLoading={exportingPdf}
          onPress={() => void handleExportPdf()}
          fullWidth
        >
          Export PDF Report
        </Button>

        {/* Expense / Income Toggle */}
        <View
          style={{
            flexDirection: 'row',
            backgroundColor: colors.card,
            borderRadius: 9999,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 4,
          }}
        >
          {(['expense', 'income'] as const).map((key) => {
            const active = tab === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => {
                  void hapticSelection();
                  setTab(key);
                }}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 9999,
                  backgroundColor: active ? colors.primary : 'transparent',
                  alignItems: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.semibold,
                    fontSize: 13,
                    color: active ? colors.primaryForeground : colors.textSecondary,
                  }}
                >
                  {key === 'expense' ? 'Expenses' : 'Income'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Total Summary Card */}
        <View
          style={{
            backgroundColor: colors.card,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 18,
            gap: 6,
          }}
        >
          <Text style={{ fontFamily: FONTS.medium, fontSize: 13, color: colors.textSecondary }}>
            {tab === 'expense' ? 'Total Monthly Expenses' : 'Total Monthly Income'}
          </Text>
          <Text
            style={{
              fontFamily: FONTS.extrabold,
              fontSize: 28,
              color: tab === 'income' ? '#16A34A' : colors.text,
            }}
          >
            {maskValue(activeTotal)}
          </Text>
          {tab === 'expense' && expenseBreakdown.items[0] ? (
            <Text style={{ fontFamily: FONTS.medium, fontSize: 12, color: colors.textSecondary }}>
              Highest spending: {expenseBreakdown.items[0].name} (
              {maskValue(expenseBreakdown.items[0].amountPaise)})
            </Text>
          ) : null}
        </View>

        {/* Category Breakdown */}
        {activeItems.length === 0 ? (
          <EmptyState
            title={`No ${tab} recorded`}
            description={`No ${tab} transactions found for this month.`}
          />
        ) : (
          <View style={{ gap: 10 }}>
            {activeItems.map((item) => {
              const pct = activeTotal > 0 ? Math.round((item.amountPaise / activeTotal) * 100) : 0;
              const isEmiRow = 'isEmi' in item && item.isEmi;
              return (
                <View key={item.id} style={{ gap: 8 }}>
                  <TouchableOpacity
                    activeOpacity={isEmiRow ? 0.75 : 1}
                    onPress={() => {
                      if (isEmiRow) setShowEmiBreakdown((prev) => !prev);
                    }}
                    style={{
                      backgroundColor: colors.card,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: colors.border,
                      padding: 14,
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontFamily: FONTS.semibold, fontSize: 14, color: colors.text }}>
                        {item.name} {isEmiRow ? (showEmiBreakdown ? '▲' : '▼') : ''}
                      </Text>
                      <Text style={{ fontFamily: FONTS.bold, fontSize: 14, color: colors.text }}>
                        {maskValue(item.amountPaise)} ({pct}%)
                      </Text>
                    </View>
                    <View
                      style={{
                        height: 6,
                        borderRadius: 9999,
                        backgroundColor: colors.surface,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          height: '100%',
                          width: `${Math.min(100, pct)}%`,
                          backgroundColor: tab === 'income' ? '#16A34A' : colors.primary,
                          borderRadius: 9999,
                        }}
                      />
                    </View>
                  </TouchableOpacity>

                  {isEmiRow && showEmiBreakdown && emiProductBreakdown.length > 0 ? (
                    <View style={{ paddingLeft: 16, gap: 6 }}>
                      {emiProductBreakdown.map((prod) => (
                        <View
                          key={prod.id}
                          style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            paddingVertical: 6,
                            paddingHorizontal: 12,
                            backgroundColor: colors.surface,
                            borderRadius: 12,
                          }}
                        >
                          <Text style={{ fontFamily: FONTS.medium, fontSize: 13, color: colors.text }}>
                            {prod.name}
                          </Text>
                          <Text style={{ fontFamily: FONTS.semibold, fontSize: 13, color: colors.text }}>
                            {maskValue(prod.amountPaise)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
