import { useState } from 'react';
import { Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { BarChart, LineChart, PieChart } from 'react-native-gifted-charts';
import { useReducedMotion } from 'react-native-reanimated';
import { useTheme } from '@/contexts/ThemeContext';
import { FONTS } from '@/lib/theme';
import type { CategoryBreakdownItem, YearlyMonthRow } from '@/utils/calculations';
import { formatINR } from '@/utils/currency';
import type { GroupedPeriodPoint } from '@/utils/reports';

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function SpendingTrendChart({
  data,
  hideBalances = false,
}: {
  data: { day: number; label: string; expensePaise: number; incomePaise: number }[];
  hideBalances?: boolean;
}) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const chartWidth = Math.max(220, width - 116);

  const maxPaise = data.reduce((m, d) => Math.max(m, d.expensePaise), 0);
  const maxValue = maxPaise > 0 ? maxPaise / 100 : 1000;

  const lineData = data.map((d) => ({
    value: d.expensePaise / 100,
    label: d.day === 1 || d.day % 5 === 0 || d.day === data.length ? d.label : '',
    dataPointText: '',
  }));

  const spacing = Math.max(8, Math.floor(chartWidth / Math.max(1, data.length)));

  return (
    <View style={{ overflow: 'hidden', paddingTop: 6 }}>
      <LineChart
        areaChart
        curved
        data={lineData}
        width={chartWidth}
        height={180}
        maxValue={maxValue * 1.15}
        noOfSections={4}
        spacing={spacing}
        initialSpacing={8}
        endSpacing={8}
        thickness={2}
        color={colors.primary}
        startFillColor={colors.primary}
        endFillColor={colors.background}
        startOpacity={0.22}
        endOpacity={0.0}
        hideDataPoints
        rulesColor={colors.grid}
        rulesType="dashed"
        xAxisColor={colors.border}
        yAxisColor="transparent"
        yAxisTextStyle={{
          color: colors.textSecondary,
          fontSize: 10,
          fontFamily: FONTS.medium,
        }}
        xAxisLabelTextStyle={{
          color: colors.textSecondary,
          fontSize: 10,
          fontFamily: FONTS.medium,
        }}
        formatYLabel={(val) => {
          if (hideBalances) return '••';
          const num = parseFloat(val);
          if (!Number.isFinite(num)) return '₹0';
          return formatINR(Math.round(num * 100), { compact: true });
        }}
        pointerConfig={{
          pointerStripColor: colors.textSecondary,
          pointerStripWidth: 1,
          pointerColor: colors.primary,
          radius: 4,
          pointerLabelWidth: 110,
          pointerLabelHeight: 44,
          activatePointersOnLongPress: false,
          autoAdjustPointerLabelPosition: true,
          pointerLabelComponent: (items: { value?: number }[]) => {
            const v = items[0]?.value ?? 0;
            return (
              <View
                style={{
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                }}
              >
                <Text
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 11,
                    color: colors.text,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {formatINR(Math.round(v * 100), { hideValue: hideBalances })}
                </Text>
              </View>
            );
          },
        }}
      />
    </View>
  );
}

export function CategoryBreakdownChart({
  items,
  hideBalances = false,
}: {
  items: CategoryBreakdownItem[];
  hideBalances?: boolean;
}) {
  const { colors } = useTheme();
  const topItems = items.slice(0, 6);

  const pieData = topItems.map((item, idx) => ({
    value: Math.max(1, item.totalPaise),
    color: colors.chartPalette[idx % colors.chartPalette.length],
    text: `${Math.round(item.percentage)}%`,
  }));

  const totalPaise = topItems.reduce((sum, i) => sum + i.totalPaise, 0);

  return (
    <View style={{ gap: 16 }}>
      <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 4 }}>
        <PieChart
          donut
          data={pieData}
          radius={76}
          innerRadius={50}
          innerCircleColor={colors.card}
          centerLabelComponent={() => (
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 10,
                  textTransform: 'uppercase',
                  color: colors.textSecondary,
                }}
              >
                Total
              </Text>
              <Text
                style={{
                  fontFamily: FONTS.extrabold,
                  fontSize: 13,
                  color: colors.text,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {formatINR(totalPaise, { compact: true, hideValue: hideBalances })}
              </Text>
            </View>
          )}
        />
      </View>

      <View style={{ gap: 8 }}>
        {topItems.map((item, idx) => (
          <View
            key={item.categoryId}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <View
                style={{
                  height: 10,
                  width: 10,
                  borderRadius: 9999,
                  backgroundColor:
                    colors.chartPalette[idx % colors.chartPalette.length],
                }}
              />
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: FONTS.medium,
                  fontSize: 13,
                  color: colors.text,
                  flex: 1,
                }}
              >
                {item.categoryName}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text
                style={{
                  fontFamily: FONTS.bold,
                  fontSize: 13,
                  color: colors.text,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {formatINR(item.totalPaise, { hideValue: hideBalances })}
              </Text>
              <Text
                style={{
                  fontFamily: FONTS.medium,
                  fontSize: 12,
                  color: colors.textSecondary,
                  width: 42,
                  textAlign: 'right',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {item.percentage}%
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function IncomeVsExpenseBarChart({
  months,
  hideBalances = false,
}: {
  months: YearlyMonthRow[];
  hideBalances?: boolean;
}) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const chartWidth = Math.max(220, width - 116);

  const barData = months.flatMap((m) => [
    {
      value: m.incomePaise / 100,
      label: MONTH_SHORT[m.month - 1],
      spacing: 3,
      labelWidth: 26,
      frontColor: colors.primary,
    },
    {
      value: m.expensesPaise / 100,
      frontColor: colors.textSecondary,
    },
  ]);

  const maxPaise = months.reduce(
    (max, m) => Math.max(max, m.incomePaise, m.expensesPaise),
    0,
  );
  const maxValue = maxPaise > 0 ? (maxPaise / 100) * 1.15 : 1000;

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View
            style={{
              height: 10,
              width: 10,
              borderRadius: 3,
              backgroundColor: colors.primary,
            }}
          />
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 12,
              color: colors.text,
            }}
          >
            Income
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View
            style={{
              height: 10,
              width: 10,
              borderRadius: 3,
              backgroundColor: colors.textSecondary,
            }}
          />
          <Text
            style={{
              fontFamily: FONTS.semibold,
              fontSize: 12,
              color: colors.textSecondary,
            }}
          >
            Expenses
          </Text>
        </View>
      </View>

      <View style={{ overflow: 'hidden' }}>
        <BarChart
          data={barData}
          width={chartWidth}
          height={190}
          barWidth={9}
          spacing={14}
          roundedTop
          noOfSections={4}
          maxValue={maxValue}
          rulesColor={colors.grid}
          rulesType="dashed"
          xAxisColor={colors.border}
          yAxisColor="transparent"
          yAxisTextStyle={{
            color: colors.textSecondary,
            fontSize: 10,
            fontFamily: FONTS.medium,
          }}
          xAxisLabelTextStyle={{
            color: colors.textSecondary,
            fontSize: 10,
            fontFamily: FONTS.medium,
          }}
          formatYLabel={(val) => {
            if (hideBalances) return '••';
            const num = parseFloat(val);
            if (!Number.isFinite(num)) return '₹0';
            return formatINR(Math.round(num * 100), { compact: true });
          }}
        />
      </View>
    </View>
  );
}

/**
 * Interactive monochrome grouped bar chart comparing Income vs Expenses for any range.
 */
export function ReportGroupedBarChart({
  series,
  hideBalances = false,
}: {
  series: GroupedPeriodPoint[];
  hideBalances?: boolean;
}) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const chartWidth = Math.max(220, width - 116);

  const safeSelectedIdx =
    selectedIdx !== null && selectedIdx < series.length ? selectedIdx : null;
  const activePoint =
    safeSelectedIdx !== null ? series[safeSelectedIdx] : null;

  const isDense = series.length > 9;
  const barWidth = isDense ? 8 : series.length <= 5 ? 16 : 11;
  const groupSpacing = isDense ? 12 : series.length <= 5 ? 24 : 16;

  const barData = series.flatMap((point, idx) => [
    {
      value: point.incomePaise / 100,
      label: point.label,
      spacing: 3,
      labelWidth: isDense ? 24 : 32,
      frontColor:
        safeSelectedIdx === null || safeSelectedIdx === idx
          ? colors.primary
          : colors.border,
      onPress: () => setSelectedIdx(safeSelectedIdx === idx ? null : idx),
    },
    {
      value: point.expensePaise / 100,
      frontColor:
        safeSelectedIdx === null || safeSelectedIdx === idx
          ? colors.textSecondary
          : colors.surface,
      onPress: () => setSelectedIdx(safeSelectedIdx === idx ? null : idx),
    },
  ]);

  const maxPaise = series.reduce(
    (max, pt) => Math.max(max, pt.incomePaise, pt.expensePaise),
    0,
  );
  const maxValue = maxPaise > 0 ? (maxPaise / 100) * 1.18 : 1000;

  return (
    <View style={{ gap: 12 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View
              style={{
                height: 10,
                width: 10,
                borderRadius: 3,
                backgroundColor: colors.primary,
              }}
            />
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 12,
                color: colors.text,
              }}
            >
              Income
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View
              style={{
                height: 10,
                width: 10,
                borderRadius: 3,
                backgroundColor: colors.textSecondary,
              }}
            />
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 12,
                color: colors.textSecondary,
              }}
            >
              Expenses
            </Text>
          </View>
        </View>

        {activePoint ? (
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setSelectedIdx(null)}
            style={{
              borderRadius: 9999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              paddingHorizontal: 10,
              paddingVertical: 4,
            }}
          >
            <Text
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 11,
                color: colors.text,
                fontVariant: ['tabular-nums'],
              }}
            >
              {activePoint.fullLabel}: +{formatINR(activePoint.incomePaise, { compact: true, hideValue: hideBalances })} / −{formatINR(activePoint.expensePaise, { compact: true, hideValue: hideBalances })}
            </Text>
          </TouchableOpacity>
        ) : (
          <Text
            style={{
              fontFamily: FONTS.regular,
              fontSize: 11,
              color: colors.textSecondary,
            }}
          >
            Tap a bar to inspect
          </Text>
        )}
      </View>

      <View style={{ overflow: 'hidden' }}>
        <BarChart
          data={barData}
          width={chartWidth}
          height={190}
          barWidth={barWidth}
          spacing={groupSpacing}
          roundedTop
          isAnimated={!reducedMotion}
          animationDuration={420}
          noOfSections={4}
          maxValue={maxValue}
          rulesColor={colors.grid}
          rulesType="dashed"
          xAxisColor={colors.border}
          yAxisColor="transparent"
          yAxisTextStyle={{
            color: colors.textSecondary,
            fontSize: 10,
            fontFamily: FONTS.medium,
          }}
          xAxisLabelTextStyle={{
            color: colors.textSecondary,
            fontSize: 10,
            fontFamily: FONTS.medium,
          }}
          formatYLabel={(val) => {
            if (hideBalances) return '••';
            const num = parseFloat(val);
            if (!Number.isFinite(num)) return '₹0';
            return formatINR(Math.round(num * 100), { compact: true });
          }}
        />
      </View>
    </View>
  );
}

/**
 * Interactive monochrome donut chart displaying total center value and tap-slice focus.
 */
export function ReportDonutChart({
  items,
  totalLabel = 'Total Expenses',
  totalPaise,
  hideBalances = false,
}: {
  items: CategoryBreakdownItem[];
  totalLabel?: string;
  totalPaise: number;
  hideBalances?: boolean;
}) {
  const { colors } = useTheme();
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);
  const topItems = items.slice(0, 6);

  const safeFocused =
    focusedIdx !== null && focusedIdx < topItems.length ? topItems[focusedIdx] : null;

  const pieData = topItems.map((item, idx) => ({
    value: Math.max(1, item.totalPaise),
    color: colors.chartPalette[idx % colors.chartPalette.length],
    focused: focusedIdx === idx,
    onPress: () => setFocusedIdx(focusedIdx === idx ? null : idx),
  }));

  return (
    <View style={{ alignItems: 'center', gap: 14 }}>
      <PieChart
        donut
        focusOnPress
        data={pieData}
        radius={84}
        innerRadius={56}
        innerCircleColor={colors.card}
        extraRadius={5}
        centerLabelComponent={() => (
          <View
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 8,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONTS.semibold,
                fontSize: 10,
                textTransform: 'uppercase',
                letterSpacing: 0.4,
                color: colors.textSecondary,
              }}
            >
              {safeFocused ? safeFocused.categoryName : totalLabel}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                fontFamily: FONTS.extrabold,
                fontSize: 14,
                color: colors.text,
                fontVariant: ['tabular-nums'],
                marginTop: 2,
              }}
            >
              {formatINR(safeFocused ? safeFocused.totalPaise : totalPaise, {
                compact: true,
                hideValue: hideBalances,
              })}
            </Text>
            {safeFocused && (
              <Text
                style={{
                  fontFamily: FONTS.semibold,
                  fontSize: 10,
                  color: colors.textSecondary,
                }}
              >
                {safeFocused.percentage}%
              </Text>
            )}
          </View>
        )}
      />

      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 10,
        }}
      >
        {topItems.map((item, idx) => {
          const isSelected = focusedIdx === idx;
          return (
            <TouchableOpacity
              key={item.categoryId}
              activeOpacity={0.75}
              onPress={() => setFocusedIdx(isSelected ? null : idx)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: isSelected ? colors.primary : colors.border,
                backgroundColor: isSelected ? colors.surface : colors.card,
                paddingHorizontal: 10,
                paddingVertical: 5,
              }}
            >
              <View
                style={{
                  height: 8,
                  width: 8,
                  borderRadius: 9999,
                  backgroundColor:
                    colors.chartPalette[idx % colors.chartPalette.length],
                }}
              />
              <Text
                style={{
                  fontFamily: isSelected ? FONTS.bold : FONTS.medium,
                  fontSize: 11,
                  color: colors.text,
                }}
              >
                {item.categoryName} ({item.percentage}%)
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Smooth period-aware spending trend line chart with interactive tooltip.
 */
export function ReportExpenseTrendChart({
  series,
  hideBalances = false,
}: {
  series: GroupedPeriodPoint[];
  hideBalances?: boolean;
}) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const chartWidth = Math.max(220, width - 116);

  const maxPaise = series.reduce((m, d) => Math.max(m, d.expensePaise), 0);
  const maxValue = maxPaise > 0 ? maxPaise / 100 : 1000;

  const lineData = series.map((d, idx) => ({
    value: d.expensePaise / 100,
    label:
      series.length <= 8 || idx === 0 || idx % 2 === 0 || idx === series.length - 1
        ? d.label
        : '',
    fullLabel: d.fullLabel,
  }));

  const spacing = Math.max(
    18,
    Math.floor((chartWidth - 16) / Math.max(1, series.length - 1)),
  );

  return (
    <View style={{ overflow: 'hidden', paddingTop: 6 }}>
      <LineChart
        areaChart
        curved
        data={lineData}
        width={chartWidth}
        height={175}
        maxValue={maxValue * 1.18}
        noOfSections={4}
        spacing={spacing}
        initialSpacing={10}
        endSpacing={10}
        isAnimated={!reducedMotion}
        animationDuration={420}
        thickness={2.2}
        color={colors.primary}
        startFillColor={colors.primary}
        endFillColor={colors.background}
        startOpacity={0.22}
        endOpacity={0.0}
        dataPointsColor={colors.primary}
        dataPointsRadius={3.5}
        rulesColor={colors.grid}
        rulesType="dashed"
        xAxisColor={colors.border}
        yAxisColor="transparent"
        yAxisTextStyle={{
          color: colors.textSecondary,
          fontSize: 10,
          fontFamily: FONTS.medium,
        }}
        xAxisLabelTextStyle={{
          color: colors.textSecondary,
          fontSize: 10,
          fontFamily: FONTS.medium,
        }}
        formatYLabel={(val) => {
          if (hideBalances) return '••';
          const num = parseFloat(val);
          if (!Number.isFinite(num)) return '₹0';
          return formatINR(Math.round(num * 100), { compact: true });
        }}
        pointerConfig={{
          pointerStripColor: colors.textSecondary,
          pointerStripWidth: 1,
          pointerColor: colors.primary,
          radius: 5,
          pointerLabelWidth: 132,
          pointerLabelHeight: 50,
          activatePointersOnLongPress: false,
          autoAdjustPointerLabelPosition: true,
          pointerLabelComponent: (
            items: { value?: number; fullLabel?: string }[],
          ) => {
            const first = items[0];
            const v = first?.value ?? 0;
            return (
              <View
                style={{
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                }}
              >
                {first?.fullLabel && (
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: FONTS.medium,
                      fontSize: 10,
                      color: colors.textSecondary,
                    }}
                  >
                    {first.fullLabel}
                  </Text>
                )}
                <Text
                  style={{
                    fontFamily: FONTS.bold,
                    fontSize: 12,
                    color: colors.text,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {formatINR(Math.round(v * 100), { hideValue: hideBalances })}
                </Text>
              </View>
            );
          },
        }}
      />
    </View>
  );
}
